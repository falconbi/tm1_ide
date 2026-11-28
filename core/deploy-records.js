'use strict'

// ── Deploy reports ──────────────────────────────────────────────────────────
// What each deployment ACTUALLY did, written once when the deploy ends.
//
// Why this exists: the deploy state (core/git-state) records only "which commit
// the target last received" — it needs that one fact for the drift check and
// nothing else. Everything a person wants afterwards (what shipped, who
// approved, which checks ran, what drifted, what reconcile touched) lived only
// in the HTTP response of the deploy request and was discarded. So after the
// completion card closed, "what did this deploy change?" was unanswerable.
//
// One file per deploy, keyed by (target, commit). The commit already appears on
// the change set (release_commit), the approval (commit) and the deploy state
// (lastDeployedCommit), so every one of those resolves to a report with no new
// identifiers anywhere.
//
// Storage follows the other governance records: the local file is the fallback,
// and on a target whose deploy state is model-owned the record is also written
// into the model (Applications/Governance/Deployments/record-*.json) — loudly,
// because a record that silently failed to write is worse than no record.

const fs = require('fs')
const path = require('path')

const FILE = path.join(require('./data-dir').DATA_DIR, 'deploy-records.json')
const PREFIX = 'record-'
const KEEP_PER_TARGET = 100

function loadLocal() {
    try { return JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch { return {} }
}
function saveLocal(d) {
    fs.mkdirSync(path.dirname(FILE), { recursive: true })
    fs.writeFileSync(FILE, JSON.stringify(d, null, 2))
}

// Approvals use the same rule: an exact id, or a prefix of at least 7 characters
// (Git's default abbreviation length — anything shorter is too ambiguous).
function sameCommit(a, b) {
    if (!a || !b) return false
    if (a === b) return true
    const short = a.length <= b.length ? a : b
    const long = a.length <= b.length ? b : a
    return short.length >= 7 && long.startsWith(short)
}

function stamp(iso) {
    return String(iso).replace(/[:.]/g, '-')
}

function docName(rec) {
    return `${PREFIX}${rec.target}-${String(rec.commit ?? 'none').slice(0, 8)}-${stamp(rec.at)}.json`
}

// ── Building the record ─────────────────────────────────────────────────────

// The one thing a reader needs to know first: how far did it get, and is the
// target right? Deliberately the same vocabulary as the outcome cards.
function classify(out) {
    // A restore is not a deploy, and says so rather than borrowing 'ok'.
    if (out.outcome) return out.outcome
    if (out.refused || out.executed === false) {
        if (/^Pull failed/i.test(String(out.error ?? ''))) return 'pull-failed'
        return 'refused'
    }
    if (out.recorded === false) return 'unrecorded'
    if ((out.subsetsViews?.errors?.length ?? 0) > 0) return 'subsets-views'
    if ((out.incomplete?.length ?? 0) > 0 || out.incompleteCheckError) return 'incomplete'
    if (out.controlOk === false) return 'checks-failed'
    return 'ok'
}

// Pure: everything comes from the deploy result, so it can be tested without a
// TM1 server or a model.
function buildRecord(out, { startedAt } = {}) {
    const at = new Date().toISOString()
    const verification = out.verification && !out.verification.error
        ? {
            total: out.verification.total,
            passed: out.verification.passed,
            failed: out.verification.failed,
            failures: out.verification.failures ?? [],
        }
        : (out.verification?.error ? { error: out.verification.error } : null)

    const reconcile = out.reconcile
        ? {
            error: out.reconcile.error ?? null,
            deletes: out.reconcile.deletes
                ? { done: out.reconcile.deletes.done ?? null, error: out.reconcile.deletes.error ?? null, flagged: out.reconcile.deletes.flagged ?? [] }
                : null,
            attributeValues: out.reconcile.attributeValues
                ? { error: out.reconcile.attributeValues.error ?? null, errors: out.reconcile.attributeValues.errors ?? [], flagged: out.reconcile.attributeValues.flagged ?? [] }
                : null,
        }
        : null

    return {
        at,
        target: out.target ?? null,
        source: out.source ?? null,
        branch: out.branch ?? null,
        base: out.baseCommit ?? null,
        release: out.releaseCommit ?? null,
        commit: out.targetCommit ?? null,
        changeSet: out.changeSetName ? { id: out.changeSetId ?? null, name: out.changeSetName } : null,
        approval: out.approvedBy ? { by: out.approvedBy, at: out.approvedAt ?? null, note: out.approvalNote ?? null } : null,
        outcome: classify(out),
        executed: !!out.executed,
        refused: !!out.refused,
        error: out.error ?? null,
        objects: (out.shippedObjects ?? []).map(o => ({ type: o.type ?? null, name: o.name ?? null, parent: o.parent ?? null })),
        drift: {
            before: out.drift ?? null,
            blocking: out.driftEntries ?? [],
            reported: out.driftNonBlocking ?? [],
        },
        checks: verification,
        controlOk: out.controlOk ?? null,
        subsetsViews: {
            errors: (out.subsetsViews?.errors ?? []).map(e => ({ type: e.type, name: e.name, error: e.error })),
            applied: out.subsetsViews?.applied ?? null,
        },
        incomplete: out.incomplete ?? [],
        incompleteCheckError: out.incompleteCheckError ?? null,
        reconcile,
        // What the deploy removed from the target's dimensions, when it could be
        // measured before the pull (see compareTargetWithRepo).
        elementLoss: out.elementLoss ?? [],
        loss: out.loss ?? null,
        // Protection: the target's data written to disk, and the backup that was
        // required first (a process that ran, or the person's stated time).
        saveData: out.saveData ?? null,
        backup: out.backup ?? null,
        // The confirmation shown when Ship stopped: who said yes, when, and what
        // they were shown.
        lossAck: out.lossAck ?? null,
        // Element type changes and the person's acceptance of them (values cleared).
        typeChanges: out.typeChanges ?? [],
        typeAck: out.typeAck ?? null,
        restoreCommit: out.restoreCommit ?? null,
        // Part Q — after the deploy: feeders, DEV's tests on the target, and the
        // developer's manual sign-off (filled in later by POST .../signoff).
        feeders: out.feeders ?? null,
        devTests: out.devTests ?? null,
        needsChecking: !!out.needsChecking,
        needsCheckingTests: out.needsCheckingTests ?? [],
        signoff: out.signoff ?? null,
        startedAt: startedAt ?? null,
        finishedAt: at,
        durationMs: startedAt ? Math.max(0, Date.parse(at) - Date.parse(startedAt)) : null,
    }
}

// A short plain-English summary a developer can send to users, asking them to
// check the model. Kept next to the record so every screen shows the same text.
function userSummary(rec) {
    if (!rec) return ''
    const bits = []
    const n = rec.objects?.length ?? 0
    bits.push(`${rec.target} was updated${n ? ` with ${n} change${n === 1 ? '' : 's'}` : ''}.`)
    if (rec.changeSet?.name) bits.push(`It includes "${rec.changeSet.name}".`)
    if (rec.loss?.elements > 0) bits.push(`${rec.loss.elements} element${rec.loss.elements === 1 ? ' was' : 's were'} removed.`)
    if (rec.needsChecking) bits.push(`Some checks need attention: ${(rec.needsCheckingTests ?? []).join(', ') || 'see the deploy report'}.`)
    if (!rec.signoff) bits.push('The developer has not signed it off on PROD yet.')
    else bits.push(`Tested on PROD by ${rec.signoff.by}${rec.signoff.at ? ` at ${rec.signoff.at}` : ''}.`)
    bits.push('Please check the parts you use and tell the developer if anything looks wrong.')
    return bits.join(' ')
}

// Record the developer's manual sign-off ("tested on PROD", name and time) on
// the deploy's record. Local file first, then the model copy when it owns one.
async function updateSignoff(target, commit, { by = null, at = null, note = null } = {}, { ideToken } = {}) {
    if (!target || !commit) return null
    const signoff = { by: by ?? 'unknown', at: at ?? new Date().toISOString(), note: note ?? null }
    const d = loadLocal()
    const arr = Array.isArray(d[target]) ? d[target] : []
    const rec = arr.find(r => sameCommit(r.commit, commit))
    if (rec) { rec.signoff = signoff; saveLocal(d) }
    if (await modelOwned(target, { ideToken })) {
        const model = await fromModel(target, { ideToken }).catch(() => [])
        const found = model.find(r => sameCommit(r.commit, commit))
        if (found) {
            const store = require('./model-store')
            await store.writeDoc(target, AREA, docName(found), { ...found, signoff }, { ideToken })
        }
    }
    if (!rec) return null
    return { ...rec, signoff }
}

// ── Writing ─────────────────────────────────────────────────────────────────
// The AREA must have no fixed document name: model-store's docNameFor() resolves
// an area with a `doc` (deployState → state.json) to that one file whatever name
// it is given. Writing a per-deploy document through it rewrote the deploy state
// itself — which is exactly what happened on the first live restore. 'lock' is
// the Deployments folder with no fixed name, so each record keeps its own file.
const AREA = 'lock'

async function modelOwned(target, { ideToken } = {}) {
    try { return await require('./model-store').isMigrated(target, 'deployState', { ideToken }) } catch { return false }
}

async function record(out, { ideToken, startedAt } = {}) {
    const rec = buildRecord(out, { startedAt })
    rec.userSummary = userSummary(rec)

    // Local first — the fallback every read can use, and what a non-migrated
    // target relies on entirely.
    const d = loadLocal()
    const arr = Array.isArray(d[rec.target]) ? d[rec.target] : []
    arr.push(rec)
    d[rec.target] = arr.slice(-KEEP_PER_TARGET)
    saveLocal(d)

    // On a model-owned target the model is the truth; a failure here is loud.
    if (await modelOwned(rec.target, { ideToken })) {
        const store = require('./model-store')
        await store.writeDoc(rec.target, AREA, docName(rec), rec, { ideToken })
    }
    return rec
}

// ── Reading ─────────────────────────────────────────────────────────────────

async function fromModel(target, { ideToken } = {}) {
    const store = require('./model-store')
    const names = (await store.listDocs(target, AREA, { ideToken })).filter(n => n.startsWith(PREFIX))
    const out = []
    for (const n of names) {
        const rec = await store.readOptional(target, AREA, n, { ideToken })
        if (rec && rec.at) out.push(rec)
    }
    return out
}

// Every record for a target, newest first. Model records win on a duplicate
// (same target+commit+at) — the model is the truth where it owns the area.
async function list(target, { ideToken } = {}) {
    if (!target) return []
    let model = []
    if (await modelOwned(target, { ideToken })) {
        model = await fromModel(target, { ideToken }).catch(() => [])
    }
    const local = (loadLocal()[target] ?? [])
    const seen = new Set(model.map(r => `${r.commit}::${r.at}`))
    return [...model, ...local.filter(r => !seen.has(`${r.commit}::${r.at}`))]
        .sort((a, b) => String(b.at).localeCompare(String(a.at)))
        .map(r => r.userSummary ? r : { ...r, userSummary: userSummary(r) })
}

// Which deploys shipped an object someone is looking for, newest first (the
// caller passes records already sorted). Matches the object name or its type,
// case-insensitive substring, so "wfp employee" finds the dimension and
// "dimension" lists every dimension any deploy shipped. Each hit carries only
// the objects that matched, so the row says why it is there.
function matchByObject(records, query, { type = null } = {}) {
    const q = String(query ?? '').trim().toLowerCase()
    if (!q) return []
    const wantType = type ? String(type).toLowerCase() : null
    const out = []
    for (const r of records ?? []) {
        const matched = (r.objects ?? []).filter(o => {
            if (wantType && String(o.type ?? '').toLowerCase() !== wantType) return false
            return String(o.name ?? '').toLowerCase().includes(q)
                || String(o.type ?? '').toLowerCase().includes(q)
        })
        if (matched.length) out.push({ ...r, matched })
    }
    return out
}

// The report for one deployment. Newest wins when a commit was deployed twice
// (a retry) — both stay in list().
async function get(target, commit, { ideToken } = {}) {
    const all = await list(target, { ideToken })
    return all.find(r => sameCommit(r.commit, commit)) ?? null
}

module.exports = { record, list, get, matchByObject, buildRecord, classify, userSummary, updateSignoff, sameCommit, FILE, PREFIX, AREA }
