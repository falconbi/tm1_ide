'use strict'

// One open change set per person per server, enforced at the way in.
// A second one would capture nothing — every save goes to the newest open set —
// so the first would sit there looking live while its work landed elsewhere.

const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')

const realBetterSqlite = require('better-sqlite3')
const bsqPath = require.resolve('better-sqlite3')
require.cache[bsqPath] = { id: bsqPath, filename: bsqPath, loaded: true, exports: function () { return realBetterSqlite(':memory:') } }

const cl = require(path.join(__dirname, '..', 'core', 'change-log'))
const { createStartSessionRoute } = require(path.join(__dirname, '..', 'core', 'session_routes'))

const SERVER = 'ONEOPEN'

function fakeRes() {
    const res = { code: 200, body: null }
    res.status = (c) => { res.code = c; return res }
    res.json = (b) => { res.body = b; return res }
    return res
}

test('a second start is refused and names the open set', () => {
    const first = cl.startSession('Contract staff rollup', SERVER, 'jo')
    assert.throws(() => cl.assertNoOpenSession(SERVER, 'jo'), /Contract staff rollup.*already open/s)
    try { cl.assertNoOpenSession(SERVER, 'jo') } catch (e) {
        assert.equal(e.code, 'SESSION_OPEN')
        assert.equal(e.status, 409)
    }
    cl.closeSession(first.id)
})

test('the rule is per person, not per server', () => {
    const jo = cl.startSession('Jo rules', SERVER, 'jo')
    const sam = cl.startSession('Sam views', SERVER, 'sam')   // different person: allowed
    assert.ok(sam.id)
    cl.closeSession(jo.id)
    cl.closeSession(sam.id)
})

test('ownership is case-insensitive: JDLove and jdlove are one person', () => {
    const s = cl.startSession('Mixed case', SERVER, 'JDLove')
    assert.throws(() => cl.assertNoOpenSession(SERVER, 'jdlove'), /already open/)
    cl.closeSession(s.id)
})

test('a closed set never blocks the next one', () => {
    const a = cl.startSession('first', SERVER, 'jo')
    cl.closeSession(a.id)
    assert.doesNotThrow(() => cl.assertNoOpenSession(SERVER, 'jo'))
    const b = cl.startSession('second', SERVER, 'jo')
    cl.closeSession(b.id)
})

test('no user (legacy single-developer path) is not blocked', () => {
    const s = cl.startSession('no owner', SERVER, null)
    assert.doesNotThrow(() => cl.assertNoOpenSession(SERVER, null))
    cl.closeSession(s.id)
})

test('the start route answers 409 and writes nothing', () => {
    const open = cl.startSession('Already here', SERVER, 'jo')
    const route = createStartSessionRoute({
        gateReadOnly: () => true,
        startSession: cl.startSession,
        assertNoOpenSession: cl.assertNoOpenSession,
    })
    const res = fakeRes()
    route({ body: { name: 'A second one', server: SERVER }, user: 'jo' }, res)
    assert.equal(res.code, 409)
    assert.match(res.body.error, /Already here/)
    assert.equal(res.body.openSession.name, 'Already here')
    // still exactly one open set on that server for that person
    assert.equal(cl.getSessions(SERVER, 50).filter(s => !s.closed_at && s.user === 'jo').length, 1)
    cl.closeSession(open.id)
})

test('the start route succeeds when nothing is open', () => {
    const route = createStartSessionRoute({
        gateReadOnly: () => true,
        startSession: cl.startSession,
        assertNoOpenSession: cl.assertNoOpenSession,
    })
    const res = fakeRes()
    route({ body: { name: 'Fresh', server: SERVER }, user: 'jo' }, res)
    assert.equal(res.code, 200)
    assert.equal(res.body.name, 'Fresh')
    cl.closeSession(res.body.id)
})

test('resuming a set is refused while another is open', () => {
    const a = cl.startSession('old one', SERVER, 'jo')
    cl.closeSession(a.id)
    const b = cl.startSession('live one', SERVER, 'jo')
    assert.throws(() => cl.resumeSession(a.id), /live one.*already open/s)
    assert.ok(cl.getSession(a.id).closed_at, 'the old set stays closed')
    cl.closeSession(b.id)
})
