const Database  = require('better-sqlite3')
const path      = require('path')
const { randomUUID } = require('crypto')

// data/ is git-ignored runtime state, so a fresh clone doesn't have it yet.
const { DATA_DIR } = require('./data-dir')
require('fs').mkdirSync(DATA_DIR, { recursive: true })
const db = new Database(path.join(DATA_DIR, 'change_log.db'))

db.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    server      TEXT NOT NULL,
    user        TEXT,
    started_at  TEXT NOT NULL,
    closed_at   TEXT,
    description TEXT
  );

  CREATE TABLE IF NOT EXISTS log_entries (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id   TEXT,
    timestamp    TEXT NOT NULL,
    server       TEXT NOT NULL,
    action       TEXT NOT NULL,
    object_type  TEXT NOT NULL,
    object_name  TEXT NOT NULL,
    detail       TEXT,
    before_state TEXT,
    after_state  TEXT,
    user         TEXT,
    FOREIGN KEY (session_id) REFERENCES sessions(id)
  );

  CREATE INDEX IF NOT EXISTS idx_log_session   ON log_entries(session_id);
  CREATE INDEX IF NOT EXISTS idx_log_server    ON log_entries(server, timestamp);
  CREATE INDEX IF NOT EXISTS idx_sessions_srv  ON sessions(server, started_at);
  CREATE INDEX IF NOT EXISTS idx_log_object    ON log_entries(server, object_type, object_name);

  -- One deploy record per (change set, target). A change set can reach several
  -- servers (TEST, then PROD), and each server gets its own release and its own
  -- outcome. The old single-value columns (deployed_target / deployed_at) are
  -- kept as the "last target" for compatibility; nothing decides from them.
  CREATE TABLE IF NOT EXISTS session_deploys (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id     TEXT NOT NULL,
    target         TEXT NOT NULL,
    release_commit TEXT,
    base_commit    TEXT,
    attrs_commit   TEXT,
    backup_tag     TEXT,
    deployed_at    TEXT NOT NULL,
    by             TEXT,
    status         TEXT NOT NULL,        -- complete | incomplete | reverted | superseded
    status_reason  TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_session_deploys_target ON session_deploys(session_id, target);
  CREATE INDEX IF NOT EXISTS idx_session_deploys_srv ON session_deploys(target, deployed_at);

  -- One Build Release per (change set, target): building for PROD must never
  -- overwrite the release already built for TEST.
  CREATE TABLE IF NOT EXISTS session_releases (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id     TEXT NOT NULL,
    target         TEXT NOT NULL,
    release_commit TEXT NOT NULL,
    built_at       TEXT NOT NULL,
    by             TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_session_releases_target ON session_releases(session_id, target);

  -- Part L — every "TEST was re-cloned from PROD" event. The open cycle is derived
  -- from the latest event plus the TEST deploys after it (never an admin list).
  CREATE TABLE IF NOT EXISTS test_cycles (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    server     TEXT NOT NULL,
    started_at TEXT NOT NULL,
    by         TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_test_cycles_srv ON test_cycles(server, started_at);
`)

// Lifecycle columns (added after the fact — ignore "duplicate column" on existing DBs).
for (const [col, type] of [
    ['closed_by',       'TEXT'],
    ['close_tests',     'TEXT'],
    ['commit_ref',      'TEXT'],
    ['deployed_target', 'TEXT'],
    ['deployed_at',     'TEXT'],
    ['release_commit',  'TEXT'],
    ['release_target',  'TEXT'],
    ['release_added_by_user',       'TEXT'],
    ['release_added_as_dependency', 'TEXT'],
    ['release_excluded_by_user',    'TEXT'],
    ['no_change_at',                'TEXT'],
    ['no_change_reason',            'TEXT'],
    ['wont_deploy_at',              'TEXT'],
    ['wont_deploy_by',              'TEXT'],
    ['wont_deploy_reason',          'TEXT'],
    ['kind',                        'TEXT'],
    ['covered_sets',                'TEXT'],
    ['covered_by',                  'TEXT'],
    ['covered_at',                  'TEXT'],
    ['release_target_only',         'TEXT'],
    ['release_target_notes',        'TEXT'],
    ['release_attrs',               'TEXT'],
    ['release_live_commit',         'TEXT'],
    ['release_attrs_live',          'TEXT'],
]) {
    try { db.exec(`ALTER TABLE sessions ADD COLUMN ${col} ${type}`) } catch { /* already exists */ }
}

// ── Internal helpers ──────────────────────────────────────────────────────────

function parseEntry(e) {
    if (!e) return e
    return {
        ...e,
        before_state: e.before_state ? JSON.parse(e.before_state) : null,
        after_state:  e.after_state  ? JSON.parse(e.after_state)  : null,
    }
}

// ── Sessions ──────────────────────────────────────────────────────────────────

// One open change set per person per server, enforced rather than assumed.
// A second open set would capture nothing — every save goes to the newest open
// set — so the first would sit there looking live while its work went elsewhere.
// `sync` and `carry-back` are system sets and are never blocked by this.
function openSessionError(existing, server) {
    const e = new Error(`"${existing.name}" is already open on ${server}. Close or retire it before starting another.`)
    e.status = 409
    e.code = 'SESSION_OPEN'
    e.openSession = { id: existing.id, name: existing.name }
    return e
}

// The rule is checked at the entry points a person or an agent uses to start a
// set (the start route, the MCP tool, resume). startSession stays the storage
// primitive: system sets (sync, carry-back) and test fixtures may hold more than
// one, and they are not the case this protects against.
function assertNoOpenSession(server, user) {
    if (!server || !user) return null
    const open = getActiveSession(server, user)
    if (open) throw openSessionError(open, server)
    return null
}

function startSession(name, server, user, kind = 'change') {
    const k = kind ?? 'change'
    const id  = randomUUID()
    const now = new Date().toISOString()
    db.prepare(`INSERT INTO sessions (id, name, server, user, started_at, kind) VALUES (?, ?, ?, ?, ?, ?)`)
      .run(id, name, server, user ?? 'unknown', now, k)
    return db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id)
}

function closeSession(id, { user, tests } = {}) {
    db.prepare(`UPDATE sessions SET closed_at = ?, closed_by = ?, close_tests = ? WHERE id = ?`)
        .run(new Date().toISOString(), user ?? null, tests ? JSON.stringify(tests) : null, id)
    return db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id)
}

function resumeSession(id) {
    // Resuming is the other way to end up with two open sets: reopen one while
    // another is already open and saves start splitting between them.
    const sess = getSession(id)
    if (sess && (sess.kind ?? 'change') === 'change' && sess.user) {
        const open = getActiveSession(sess.server, sess.user)
        if (open && open.id !== id) throw openSessionError(open, sess.server)
    }
    db.prepare(`UPDATE sessions SET closed_at = NULL WHERE id = ?`).run(id)
    return db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id)
}

// Link a change set to the commit it was filed as, and to the target it shipped to.
function setSessionCommit(id, commit) {
    db.prepare(`UPDATE sessions SET commit_ref = ? WHERE id = ?`).run(commit ?? null, id)
}
// Link a change set to its build release commit (branch release-<target>), and
// record what the release carried beyond the change set: items the person added
// from "Left on DEV", and files pulled in because a link needed them.
function setSessionRelease(id, commit, target, { addedByUser, addedAsDependency, excludedByUser, coveredSets, targetOnly, targetNotes, attrsPlan, liveCommit = null, attrsLiveCommit = null, by = null } = {}) {
    db.prepare(`UPDATE sessions SET release_commit = ?, release_target = ?, release_added_by_user = ?, release_added_as_dependency = ?, release_excluded_by_user = ?, covered_sets = ?, release_target_only = ?, release_target_notes = ?, release_attrs = ?, release_live_commit = ?, release_attrs_live = ? WHERE id = ?`)
        .run(commit ?? null, target ?? null,
            addedByUser ? JSON.stringify(addedByUser) : null,
            addedAsDependency ? JSON.stringify(addedAsDependency) : null,
            excludedByUser ? JSON.stringify(excludedByUser) : null,
            coveredSets ? JSON.stringify(coveredSets) : null,
            targetOnly ? JSON.stringify(targetOnly) : null,
            targetNotes ? JSON.stringify(targetNotes) : null,
            attrsPlan ? JSON.stringify(attrsPlan) : null,
            liveCommit ?? null,
            attrsLiveCommit ?? null,
            id)
    // Per-target release record (Part A.2): a PROD build never overwrites TEST's.
    if (commit && target) recordSessionRelease(id, { target, release_commit: commit, by })
    return db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id)
}

// ── Per-target deploy / release records (Part A) ─────────────────────────────

const DEPLOY_STATUSES = new Set(['complete', 'incomplete', 'reverted', 'superseded'])

function normaliseStatus(status) {
    const s = String(status ?? 'complete').toLowerCase()
    return DEPLOY_STATUSES.has(s) ? s : 'complete'
}

// Records (or replaces) this change set's deploy to one target. One row per
// (change set, target): a revert then a redeploy updates the same row, which is
// what "where has this change set been?" asks for. History across change sets is
// the deploy reports (core/deploy-records), not this table.
function recordSessionDeploy(sessionId, {
    target, release_commit = null, base_commit = null, attrs_commit = null,
    backup_tag = null, deployed_at = null, by = null, status = 'complete', status_reason = null,
} = {}) {
    if (!sessionId || !target) return null
    const at = deployed_at ?? new Date().toISOString()
    db.prepare(`
        INSERT INTO session_deploys
            (session_id, target, release_commit, base_commit, attrs_commit, backup_tag, deployed_at, by, status, status_reason)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(session_id, target) DO UPDATE SET
            release_commit = excluded.release_commit,
            base_commit    = excluded.base_commit,
            attrs_commit   = excluded.attrs_commit,
            backup_tag     = excluded.backup_tag,
            deployed_at    = excluded.deployed_at,
            by             = excluded.by,
            status         = excluded.status,
            status_reason  = excluded.status_reason
    `).run(sessionId, target, release_commit ?? null, base_commit ?? null, attrs_commit ?? null,
        backup_tag ?? null, at, by ?? null, normaliseStatus(status), status_reason ?? null)

    // Keep the old single-slot column alive for compatibility. It means "the
    // last server this change set reached", never a decision input any more.
    const st = normaliseStatus(status)
    if (st === 'complete' || st === 'incomplete') {
        db.prepare(`UPDATE sessions SET deployed_target = ?, deployed_at = ? WHERE id = ?`).run(target, at, sessionId)
    } else if (st === 'reverted' || st === 'superseded') {
        db.prepare(`UPDATE sessions SET deployed_target = NULL WHERE id = ? AND deployed_target = ?`).run(sessionId, target)
    }
    return getSessionDeploy(sessionId, target)
}

function getSessionDeploy(sessionId, target) {
    return db.prepare(`SELECT * FROM session_deploys WHERE session_id = ? AND target = ?`).get(sessionId, target) ?? null
}

function getSessionDeploys(sessionId) {
    return db.prepare(`SELECT * FROM session_deploys WHERE session_id = ? ORDER BY deployed_at DESC`).all(sessionId)
}

// Every deploy record for a set of change sets, keyed by session id. The change
// set list uses this to say where each set has been, per target.
function getDeploysForSessions(ids = []) {
    const clean = (ids ?? []).filter(Boolean)
    if (!clean.length) return {}
    const placeholders = clean.map(() => '?').join(',')
    const rows = db.prepare(`SELECT * FROM session_deploys WHERE session_id IN (${placeholders}) ORDER BY deployed_at DESC`).all(...clean)
    const out = {}
    for (const r of rows) (out[r.session_id] ??= []).push(r)
    return out
}

// The targets this change set has reached at all (complete or incomplete).
// Reopening and retiring are refused once a set has reached any server.
function deployTargets(sessionId) {
    return db.prepare(`SELECT target FROM session_deploys WHERE session_id = ? AND status IN ('complete','incomplete')`).all(sessionId).map(r => r.target)
}

function hasAnyDeploy(sessionId) {
    return !!db.prepare(`SELECT 1 FROM session_deploys WHERE session_id = ? AND status IN ('complete','incomplete') LIMIT 1`).get(sessionId)
}

// A complete deploy to THIS target. A build may not be made again for it.
function hasCompleteDeploy(sessionId, target) {
    return !!db.prepare(`SELECT 1 FROM session_deploys WHERE session_id = ? AND target = ? AND status = 'complete' LIMIT 1`).get(sessionId, target)
}

function setSessionDeployStatus(sessionId, target, status, reason = null) {
    const st = normaliseStatus(status)
    db.prepare(`UPDATE session_deploys SET status = ?, status_reason = ? WHERE session_id = ? AND target = ?`)
        .run(st, reason ?? null, sessionId, target)
    if (st === 'reverted' || st === 'superseded') {
        db.prepare(`UPDATE sessions SET deployed_target = NULL WHERE id = ? AND deployed_target = ?`).run(sessionId, target)
    }
    return getSessionDeploy(sessionId, target)
}

// All deploys to a target whose status is 'complete' or 'incomplete' — used by
// the restore-from-backup action to mark the bad deploy reverted.
function latestDeployTo(target) {
    return db.prepare(`SELECT * FROM session_deploys WHERE target = ? ORDER BY deployed_at DESC LIMIT 1`).get(target) ?? null
}

// Every deploy record on a target, newest first. Re-cloning TEST walks these to
// supersede the deploys that never reached PROD (Part L.3).
function getDeploysForTarget(target) {
    return db.prepare(`SELECT * FROM session_deploys WHERE target = ? ORDER BY deployed_at DESC`).all(target)
}

// ── TEST cycle markers (Part L) ─────────────────────────────────────────────
// A re-clone starts a new cycle. We store only the event; which change sets are
// in the cycle is derived from the TEST deploy records after it, so there is no
// admin-maintained list that can drift from what actually happened.
function recordTestReclone(server, { by = null, at = null } = {}) {
    if (!server) return null
    const when = at ?? new Date().toISOString()
    db.prepare(`INSERT INTO test_cycles (server, started_at, by) VALUES (?, ?, ?)`).run(server, when, by ?? null)
    return latestTestReclone(server)
}

function latestTestReclone(server) {
    const r = db.prepare(`SELECT started_at FROM test_cycles WHERE server = ? ORDER BY started_at DESC, id DESC LIMIT 1`).get(server)
    return r?.started_at ?? null
}

function recordSessionRelease(sessionId, { target, release_commit, built_at = null, by = null } = {}) {
    if (!sessionId || !target || !release_commit) return null
    const at = built_at ?? new Date().toISOString()
    db.prepare(`
        INSERT INTO session_releases (session_id, target, release_commit, built_at, by)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(session_id, target) DO UPDATE SET
            release_commit = excluded.release_commit,
            built_at       = excluded.built_at,
            by             = excluded.by
    `).run(sessionId, target, release_commit, at, by ?? null)
    return getSessionRelease(sessionId, target)
}

function getSessionRelease(sessionId, target) {
    return db.prepare(`SELECT * FROM session_releases WHERE session_id = ? AND target = ?`).get(sessionId, target) ?? null
}

function getSessionReleases(sessionId) {
    return db.prepare(`SELECT * FROM session_releases WHERE session_id = ? ORDER BY built_at DESC`).all(sessionId)
}
// A change set whose objects already match the target at release time: it has
// nothing to deploy, so it is recorded as done with the reason. Without this it
// could never be released ("nothing changed") yet still blocked later sets through
// the ordering check — a deadlock with no exit in the UI.
function markSessionNoChange(id, { reason, at } = {}) {
    db.prepare(`UPDATE sessions SET no_change_at = ?, no_change_reason = ? WHERE id = ?`)
        .run(at ?? new Date().toISOString(), String(reason ?? '').trim() || null, id)
    return db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id)
}

function markSessionDeployed(id, target, { status = 'complete', status_reason = null, release_commit = null, base_commit = null, attrs_commit = null, backup_tag = null, by = null } = {}) {
    const at = new Date().toISOString()
    db.prepare(`UPDATE sessions SET deployed_target = ?, deployed_at = ? WHERE id = ?`).run(target ?? null, at, id)
    if (target) {
        recordSessionDeploy(id, {
            target, release_commit, base_commit, attrs_commit, backup_tag,
            deployed_at: at, by, status, status_reason,
        })
    }
}

// A change set that must never ship (a proof, lab work, a throwaway). It is
// closed and stays in the list as a record, but it owns nothing: releases skip
// it, and the wizard refuses to commit or release it.
function markSessionWontDeploy(id, { by, reason, at } = {}) {
    db.prepare(`UPDATE sessions SET wont_deploy_at = ?, wont_deploy_by = ?, wont_deploy_reason = ? WHERE id = ?`)
        .run(at ?? new Date().toISOString(), by ?? null, String(reason ?? '').trim() || null, id)
    return db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id)
}

function unmarkSessionWontDeploy(id) {
    db.prepare(`UPDATE sessions SET wont_deploy_at = NULL, wont_deploy_by = NULL, wont_deploy_reason = NULL WHERE id = ?`).run(id)
    return db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id)
}

// A set whose work was carried by a catch-up release. It counts as released:
// ownerOf skips it and the Change Sets list hides it with the deployed ones.
function markSessionCovered(id, { by, at } = {}) {
    db.prepare(`UPDATE sessions SET covered_by = ?, covered_at = ? WHERE id = ?`)
        .run(by ?? null, at ?? new Date().toISOString(), id)
    return db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id)
}

function updateSessionDescription(id, description) {
    db.prepare(`UPDATE sessions SET description = ? WHERE id = ?`).run(description ?? null, id)
    return db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id)
}

function getActiveSession(server, user = null) {
    // One open change set per person per server — a save goes into the saver's
    // own change set (keyed by server+user). With no user, falls back to the
    // newest open on the server (legacy single-developer behaviour).
    if (user) {
        // Case-insensitive ownership: "JDLove" and "jdlove" are the same person (the
        // TM1 user identity a change set was started under must match the identity
        // signed in to the server now, regardless of capitalisation).
        return db.prepare(`SELECT * FROM sessions WHERE server = ? AND LOWER(user) = LOWER(?) AND closed_at IS NULL ORDER BY started_at DESC LIMIT 1`)
            .get(server, user) ?? null
    }
    return db.prepare(`SELECT * FROM sessions WHERE server = ? AND closed_at IS NULL ORDER BY started_at DESC LIMIT 1`).get(server) ?? null
}

function getSession(id) {
    return db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id) ?? null
}

// The deploy manifest for a change set: what it deleted, which dimensions'
// attribute values it touched, and — when the log records them — the specific
// element/attribute pairs. This is what scopes the reconcile — deletes and
// value syncs are NEVER inferred from the whole source, only from what the
// change set actually did.
function getSessionManifest(sessionId) {
    const entries = getSessionLog(sessionId)
    const created = new Set()
    for (const e of entries) {
        if (/_CREATED$/.test(e.action ?? '')) created.add(`${e.object_type}:${e.object_name}:${e.detail ?? ''}`)
    }
    const deletes = []
    const attrElements = []
    const dimSet = new Set()
    for (const e of entries) {
        // Objects deleted here that were NOT created inside the session pre-existed
        // it — deleting them on the target is this change set's doing.
        if (/^(PROCESS|DIMENSION|CUBE|SUBSET|VIEW|CHORE)_DELETED$/.test(e.action ?? '') && !created.has(`${e.object_type}:${e.object_name}:${e.detail ?? ''}`)) {
            deletes.push({ type: e.object_type, name: e.object_name, detail: e.detail ?? null })
        }
        // Attribute-value writes carry an object detail with the dimension,
        // element and attribute. Older attribute-definition entries only give the
        // dimension (their object_name is the attribute; detail is the dimension).
        if (e.action === 'ATTRIBUTE_VALUE_SET' || e.object_type === 'attribute-value') {
            let d = e.detail
            if (typeof d === 'string') { try { d = JSON.parse(d) } catch { d = null } }
            const dim = d?.dimension
            if (dim) {
                dimSet.add(dim)
                if (d.element && d.attribute) {
                    attrElements.push({ dim, element: d.element, attribute: d.attribute, hierarchy: d.hierarchy ?? dim })
                }
            }
        } else if ((e.action ?? '').startsWith('ATTRIBUTE') || e.object_type === 'elementAttribute') {
            const dim = typeof e.detail === 'string' ? e.detail : e.detail?.dimension
            if (dim) dimSet.add(dim)
        }
    }
    const dims = [...dimSet]
    // Dimensions we only know by name (no element/attribute recorded) will be
    // copied wholesale — surfaced in Review so it is never silent.
    const wholesaleDims = dims.filter(d => !attrElements.some(p => p.dim === d))
    return { deletes, dims, attrElements, wholesaleDims }
}

// A change set's size is the number of OBJECTS it touched, not the number of
// log rows: five element edits on one dimension are one change, and saving the
// same rule twice is one change. A subset or view needs its parent in the key
// (two `Default` subsets on different dimensions are two objects); a rule belongs
// to its cube. Runs and refresh decisions are not objects and never count.
const COUNT_CHANGES = `COUNT(DISTINCT CASE WHEN l.object_type IN ('process-run', 'decision') THEN NULL ELSE
    (CASE WHEN l.object_type = 'rules' THEN 'cube' ELSE l.object_type END) || '|' ||
    IFNULL(l.object_name, '') || '|' ||
    (CASE WHEN l.object_type IN ('subset', 'view') THEN IFNULL(l.detail, '') ELSE '' END)
END)`

// The same rule in JS, for a session read one by one (the open set's header).
// Keep the two in step: tests/change-set-object-count.test.js asserts they agree.
function changeObjectCount(entries = []) {
    const keys = new Set()
    for (const e of entries ?? []) {
        const type = String(e.object_type ?? '')
        if (!type || type === 'process-run' || type === 'decision') continue
        const object = `${type === 'rules' ? 'cube' : type}|${String(e.object_name ?? '')}|${(type === 'subset' || type === 'view') ? String(e.detail ?? '') : ''}`
        keys.add(object)
    }
    return keys.size
}

function getSessions(server, limit = 50) {
    return db.prepare(`
        SELECT s.*, ${COUNT_CHANGES} as entry_count, MAX(l.id) as max_entry_id
        FROM sessions s
        LEFT JOIN log_entries l ON l.session_id = s.id
        WHERE s.server = ?
        GROUP BY s.id
        ORDER BY s.started_at DESC
        LIMIT ?
    `).all(server, limit)
}

function getAllSessions(limit = 200) {
    return db.prepare(`
        SELECT s.*, ${COUNT_CHANGES} as entry_count
        FROM sessions s
        LEFT JOIN log_entries l ON l.session_id = s.id
        GROUP BY s.id
        ORDER BY s.started_at DESC
        LIMIT ?
    `).all(limit)
}

// `detail` is part of the object identity: it holds the dimension for a subset,
// the cube for a view. Without it, "Default" on two dimensions collapse to one
// entry and the packager only ever sees one of them.
function getSessionLog(sessionId) {
    return db.prepare(`
        SELECT * FROM log_entries
        WHERE session_id = ?
        AND id IN (
            SELECT MAX(id) FROM log_entries
            WHERE session_id = ?
            GROUP BY object_type, object_name, action, IFNULL(detail, '')
        )
        ORDER BY timestamp ASC
    `).all(sessionId, sessionId).map(parseEntry)
}

// For each object this session touched, has any OTHER session also logged a
// change to that exact object (same type + name + detail) since this session
// started? Surfaces the "Sarah also touched Period dimension" case at
// diff/package time — packaging captures live state, not a per-session field
// diff, so this is the only signal a concurrent, unrelated edit exists before
// it silently rides along in the deploy.
function getCrossSessionTouches(server, sessionId, objects) {
    const session = db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(sessionId)
    if (!session) return []

    const seen = new Set()
    const results = []
    for (const { object_type, object_name, detail } of objects) {
        const key = `${object_type}::${object_name}::${detail ?? ''}`
        if (seen.has(key)) continue
        seen.add(key)

        const row = db.prepare(`
            SELECT l.timestamp, s.id as session_id, s.name as session_name, s.user
            FROM log_entries l
            JOIN sessions s ON s.id = l.session_id
            WHERE l.server = ? AND l.object_type = ? AND l.object_name = ? AND IFNULL(l.detail, '') = ?
              AND l.session_id != ? AND l.timestamp > ?
            ORDER BY l.timestamp DESC
            LIMIT 1
        `).get(server, object_type, object_name, detail ?? '', sessionId, session.started_at)

        if (row) results.push({
            object_type, object_name, detail: detail ?? null,
            touchedBy: row.user, sessionName: row.session_name, sessionId: row.session_id, at: row.timestamp,
        })
    }
    return results
}

// Every object touched on this server since `sinceIso` (typically the baseline's
// seeded_at), collapsed to the latest entry per object+action — the union of all
// change sets in a release window. Feeds the same diff/package path as
// getSessionLog; diff.js dedups further by object identity across actions.
function getEntriesSince(server, sinceIso) {
    const since = sinceIso || '1970-01-01T00:00:00.000Z'
    return db.prepare(`
        SELECT * FROM log_entries
        WHERE server = ? AND timestamp >= ?
        AND id IN (
            SELECT MAX(id) FROM log_entries
            WHERE server = ? AND timestamp >= ?
            GROUP BY object_type, object_name, action, IFNULL(detail, '')
        )
        ORDER BY timestamp ASC
    `).all(server, since, server, since).map(parseEntry)
}

// Highest log_entries.id for a server — the monotonic "change-log position".
// Stamped into a baseline at seed time so a release window can be defined by
// id (deterministic) instead of a wall-clock timestamp (skew-prone).
function getMaxEntryId(server) {
    const r = db.prepare(`SELECT MAX(id) AS m FROM log_entries WHERE server = ?`).get(server)
    return r?.m ?? 0
}

// Every object touched on this server AFTER change-log position `sinceId`,
// collapsed to the latest entry per object+action. The id-based counterpart to
// getEntriesSince — used for release packaging when the baseline carries a
// last_entry_id.
function getEntriesSinceId(server, sinceId) {
    const since = sinceId || 0
    return db.prepare(`
        SELECT * FROM log_entries
        WHERE server = ? AND id > ?
        AND id IN (
            SELECT MAX(id) FROM log_entries
            WHERE server = ? AND id > ?
            GROUP BY object_type, object_name, action, IFNULL(detail, '')
        )
        ORDER BY id ASC
    `).all(server, since, server, since).map(parseEntry)
}

function getSessionLogVerbose(sessionId) {
    return db.prepare(`
        SELECT * FROM log_entries
        WHERE session_id = ?
        ORDER BY timestamp ASC
    `).all(sessionId).map(parseEntry)
}

function getRecentLog(server, limit = 100) {
    return db.prepare(`SELECT * FROM log_entries WHERE server = ? ORDER BY timestamp DESC LIMIT ?`).all(server, limit).map(parseEntry)
}

// ── Object history ────────────────────────────────────────────────────────────

// For a set of objects, the latest change-log time each SESSION has touched them
// — this session and every other on the same server. Ordering deploys needs the
// other sessions' deploy state too, which is joined here so the caller does not
// re-query per object.
function getObjectOrdering(server, sessionId, objects) {
    const out = []
    const stmt = db.prepare(`
        SELECT s.id AS session_id, s.name AS session_name, s.user,
               s.deployed_target, s.wont_deploy_at, s.covered_by, s.kind, s.closed_at, s.no_change_at,
               (SELECT group_concat(d.target) FROM session_deploys d
                 WHERE d.session_id = s.id AND d.status IN ('complete','incomplete')) AS deployed_targets,
               MAX(l.timestamp) AS at
        FROM log_entries l
        JOIN sessions s ON s.id = l.session_id
        WHERE l.server = ? AND l.object_type = ? AND l.object_name = ? AND IFNULL(l.detail, '') = ?
        GROUP BY s.id
    `)
    for (const o of objects) {
        const rows = stmt.all(server, o.object_type, o.object_name, o.detail ?? '')
        const mine = rows.find(r => r.session_id === sessionId) ?? null
        out.push({ ...o, mineAt: mine?.at ?? null, others: rows.filter(r => r.session_id !== sessionId) })
    }
    return out
}

// The change set whose work is on this server for one object — the latest session
// that logged a change to it. Used by a sync to tell the developer when PROD's
// value replaces theirs. `anyDetail` matches every log row for the object (a
// dimension logs its elements with a detail, but all belong to the dimension).
function getObjectOwner(server, { objectType, objectName, detail = null, anyDetail = false } = {}) {
    if (!server || !objectType || !objectName) return null
    const r = db.prepare(`
        SELECT s.id, s.name, s.user
        FROM log_entries l
        JOIN sessions s ON s.id = l.session_id
        WHERE l.server = ? AND l.object_type = ? AND LOWER(l.object_name) = LOWER(?)
          AND (? = 1 OR IFNULL(l.detail, '') = ?)
          AND IFNULL(s.kind, '') <> 'sync'
        ORDER BY l.timestamp DESC, l.id DESC
        LIMIT 1
    `).get(server, objectType, objectName, anyDetail ? 1 : 0, detail ?? '')
    return r ? { id: r.id, name: r.name, user: r.user ?? null } : null
}

function getObjectHistory(server, objectType, objectName) {    // Fetch one extra row to detect truncation instead of silently hiding history.
    const rows = db.prepare(`
        SELECT l.*, s.name as session_name
        FROM log_entries l
        LEFT JOIN sessions s ON s.id = l.session_id
        WHERE l.server = ? AND l.object_type = ? AND l.object_name = ?
        ORDER BY l.timestamp DESC
        LIMIT 201
    `).all(server, objectType, objectName).map(parseEntry)
    return { entries: rows.slice(0, 200), truncated: rows.length > 200 }
}

function getEntryById(id) {
    return parseEntry(db.prepare(`SELECT * FROM log_entries WHERE id = ?`).get(id) ?? null)
}

// ── Log writer ────────────────────────────────────────────────────────────────

// History is independent of session — every save is its own row with its own
// accurate before/after, full stop. (Previously, saves within the same session
// collapsed into one row, freezing before_state at whenever the session
// started and stamping every later save's user with the session's original
// user — wrong on both counts, and wrong specifically *because* it made
// history depend on session state, which it must never do.)
function writeLog({ server, action, objectType, objectName, detail, beforeState, afterState, user, identity }) {
    // Keyed by the saver's own open change set (server+user), so per-person
    // change sets on a shared DEV stay separate.
    const session = getActiveSession(server, user)

    db.prepare(`
        INSERT INTO log_entries (session_id, timestamp, server, action, object_type, object_name, detail, before_state, after_state, user, identity)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
        session?.id ?? null,
        new Date().toISOString(),
        server,
        action,
        objectType,
        objectName,
        detail == null ? null : (typeof detail === 'object' ? JSON.stringify(detail) : detail),
        beforeState  ? JSON.stringify(beforeState)  : null,
        afterState   ? JSON.stringify(afterState)   : null,
        user ?? null,
        identity ?? null
    )
    return { hasSession: !!session }
}

// ── Saves that belong to no change set ─────────────────────────────────────
// A save made while no change set was open — with the deploy process switched
// off (Simple mode), or before one was started — is logged with no owner. It is
// on DEV, but nothing carries it to a target: a release is built from a change
// set's own records. Adopting puts those records into a change set, so they
// travel exactly as if they had been recorded there (before/after included).
//
// Only the person's own saves are listed and adopted: change sets are personal,
// and one person's unowned work is never pulled into another's set.
function getUnownedEntries(server, user, { days = 30, now = Date.now() } = {}) {
    if (!server || !user) return []
    const since = new Date(now - Math.max(1, Number(days) || 30) * 86_400_000).toISOString()
    return db.prepare(`
        SELECT * FROM log_entries
        WHERE server = ? AND user = ? AND session_id IS NULL AND timestamp >= ?
        ORDER BY id ASC
    `).all(server, user, since).map(parseEntry)
}

// Move the chosen unowned entries into a change set: the person's open one, or
// a new one named `name` when none is open. Only entries that are still
// unowned, on this server and the person's own are moved; anything else in
// `ids` is reported back as skipped, never silently taken.
function adoptEntries(server, user, ids = [], { name = null } = {}) {
    if (!server || !user) throw Object.assign(new Error('server and user required'), { status: 400 })
    const wanted = [...new Set((ids ?? []).map(Number).filter(n => Number.isInteger(n) && n > 0))]
    if (!wanted.length) throw Object.assign(new Error('Choose at least one change to put in a change set.'), { status: 400 })

    const run = db.transaction(() => {
        let session = getActiveSession(server, user)
        let started = false
        if (!session) {
            if (!String(name ?? '').trim()) throw Object.assign(new Error('No change set is open — give the new one a name.'), { status: 400 })
            session = startSession(String(name).trim(), server, user)
            started = true
        }
        const placeholders = wanted.map(() => '?').join(',')
        const eligible = db.prepare(`
            SELECT id FROM log_entries
            WHERE id IN (${placeholders}) AND server = ? AND user = ? AND session_id IS NULL
        `).all(...wanted, server, user).map(r => r.id)
        if (!eligible.length) throw Object.assign(new Error('None of those changes can be adopted: they are already in a change set, or not yours.'), { status: 409 })
        const marks = eligible.map(() => '?').join(',')
        db.prepare(`UPDATE log_entries SET session_id = ? WHERE id IN (${marks})`).run(session.id, ...eligible)
        const skipped = wanted.filter(id => !eligible.includes(id))
        return { session: db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(session.id), started, adopted: eligible.length, skipped }
    })
    return run()
}

// ── MCP read audit ─────────────────────────────────────────────────────────
// Every MCP read tool call: who asked (developer + the TM1 login the read ran
// as), which tool, which object, how many rows came back, and whether it was
// served, refused by policy, or failed. Its own table — reads never touch a
// change set, so they can never end up in a diff, package or deploy.

db.exec(`
  CREATE TABLE IF NOT EXISTS read_audit (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp  TEXT NOT NULL,
    server     TEXT NOT NULL,
    user       TEXT,
    identity   TEXT,
    tool       TEXT NOT NULL,
    object     TEXT,
    rows       INTEGER,
    redacted   INTEGER,
    outcome    TEXT NOT NULL,
    detail     TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_read_audit_srv ON read_audit(server, timestamp);
`)

function writeReadAudit({ server, user, identity, tool, object, rows, redacted, outcome, detail }) {
    db.prepare(`
        INSERT INTO read_audit (timestamp, server, user, identity, tool, object, rows, redacted, outcome, detail)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(new Date().toISOString(), server, user ?? null, identity ?? null, tool, object ?? null,
        rows ?? null, redacted ?? null, outcome, detail ?? null)
}

// Retention: drop read-audit rows older than `days` (0 or less = keep forever).
// Returns how many rows went.
function pruneReadAudit(days, { server = null, now = Date.now() } = {}) {
    if (!(days > 0)) return 0
    const cutoff = new Date(now - days * 86_400_000).toISOString()
    return server
        ? db.prepare(`DELETE FROM read_audit WHERE timestamp < ? AND server = ?`).run(cutoff, server).changes
        : db.prepare(`DELETE FROM read_audit WHERE timestamp < ?`).run(cutoff).changes
}

function getReadAudit(server, { limit = 200, tool } = {}) {
    return tool
        ? db.prepare(`SELECT * FROM read_audit WHERE server = ? AND tool = ? ORDER BY id DESC LIMIT ?`).all(server, tool, limit)
        : db.prepare(`SELECT * FROM read_audit WHERE server = ? ORDER BY id DESC LIMIT ?`).all(server, limit)
}

// ── Retention / archive ────────────────────────────────────────────────────

// Entries eligible for archiving: older than `cutoffIso`, at or before
// `floorId` (the caller's safety floor — e.g. the oldest baseline still on
// disk's last_entry_id, so nothing a future release-window diff might still
// need ever gets pruned), and not tied to a still-open session (an open
// session's full history is needed for its eventual diff/package).
function findArchivableEntries(server, cutoffIso, floorId = 0) {
    return db.prepare(`
        SELECT l.* FROM log_entries l
        WHERE l.server = ? AND l.timestamp < ? AND l.id <= ?
          AND (l.session_id IS NULL OR l.session_id NOT IN (
              SELECT id FROM sessions WHERE server = ? AND closed_at IS NULL
          ))
        ORDER BY l.id ASC
    `).all(server, cutoffIso, floorId, server).map(parseEntry)
}

function pruneEntries(ids) {
    if (!ids.length) return 0
    const placeholders = ids.map(() => '?').join(',')
    return db.prepare(`DELETE FROM log_entries WHERE id IN (${placeholders})`).run(...ids).changes
}

// SQLite doesn't add columns to existing tables via CREATE TABLE — migrate if needed
try { db.exec(`ALTER TABLE sessions ADD COLUMN description TEXT`) } catch { /* already migrated */ }
try { db.exec(`ALTER TABLE log_entries ADD COLUMN user TEXT`) } catch { /* already migrated */ }
// The TM1 login a change was made with (the MCP's builder identity), next to the developer in `user`.
try { db.exec(`ALTER TABLE log_entries ADD COLUMN identity TEXT`) } catch { /* already migrated */ }

module.exports = {
    openSessionError, assertNoOpenSession, startSession, getSession, getSessionManifest, closeSession, resumeSession, updateSessionDescription, setSessionCommit, setSessionRelease, markSessionDeployed, markSessionNoChange, markSessionWontDeploy, unmarkSessionWontDeploy, markSessionCovered, getActiveSession, getSessions, getAllSessions, getSessionLog, getCrossSessionTouches, getObjectOrdering, getObjectOwner, getEntriesSince, getMaxEntryId, getEntriesSinceId, getSessionLogVerbose, getRecentLog, getObjectHistory, getEntryById, writeLog, writeReadAudit, getReadAudit, pruneReadAudit, findArchivableEntries, pruneEntries, changeObjectCount,
    recordSessionDeploy, getSessionDeploy, getSessionDeploys, getDeploysForSessions, deployTargets, hasAnyDeploy, hasCompleteDeploy, setSessionDeployStatus, latestDeployTo, getDeploysForTarget, recordSessionRelease, getSessionRelease, getSessionReleases,
    recordTestReclone, latestTestReclone, getUnownedEntries, adoptEntries }
