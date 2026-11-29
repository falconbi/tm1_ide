'use strict'

// Saves made with no change set open (deploy switched off, or none started) are
// logged with no owner, and nothing deploys them. Adopting moves them into a
// change set — the person's open one, or a new one — with their before/after,
// so they travel as if they had been recorded there. Only the person's own,
// still-unowned saves on that server are ever moved.

const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')

const realBetterSqlite = require('better-sqlite3')
const bsqPath = require.resolve('better-sqlite3')
require.cache[bsqPath] = { id: bsqPath, filename: bsqPath, loaded: true, exports: function () { return realBetterSqlite(':memory:') } }

const cl = require(path.join(__dirname, '..', 'core', 'change-log'))

const save = (server, user, name, extra = {}) => cl.writeLog({
    server, user, action: 'ELEMENT_ADDED', objectType: 'dimension', objectName: name,
    detail: 'Contract Staff', beforeState: null, afterState: { element: 'Contract Staff', type: 'C' }, ...extra,
})

test('a save with no open change set is listed as unowned, with its before/after', () => {
    save('ADOPT1', 'jo', 'WFP Employee')
    const list = cl.getUnownedEntries('ADOPT1', 'jo')
    assert.equal(list.length, 1)
    assert.equal(list[0].object_name, 'WFP Employee')
    assert.deepEqual(list[0].after_state, { element: 'Contract Staff', type: 'C' })
})

test('only the person\'s own saves are listed', () => {
    save('ADOPT2', 'jo', 'Dim A')
    save('ADOPT2', 'sam', 'Dim B')
    assert.deepEqual(cl.getUnownedEntries('ADOPT2', 'jo').map(e => e.object_name), ['Dim A'])
    assert.deepEqual(cl.getUnownedEntries('ADOPT2', 'sam').map(e => e.object_name), ['Dim B'])
})

test('a save made while a change set is open is not unowned', () => {
    const s = cl.startSession('Open one', 'ADOPT3', 'jo')
    save('ADOPT3', 'jo', 'Dim A')
    assert.equal(cl.getUnownedEntries('ADOPT3', 'jo').length, 0)
    cl.closeSession(s.id)
})

test('with no open set, adopting starts a new one named by the person and moves the saves', () => {
    save('ADOPT4', 'jo', 'Dim A')
    save('ADOPT4', 'jo', 'Dim B')
    const ids = cl.getUnownedEntries('ADOPT4', 'jo').map(e => e.id)
    const r = cl.adoptEntries('ADOPT4', 'jo', ids, { name: 'Simple-mode work' })
    assert.equal(r.started, true)
    assert.equal(r.adopted, 2)
    assert.equal(r.session.name, 'Simple-mode work')
    assert.equal(cl.getUnownedEntries('ADOPT4', 'jo').length, 0)
    const log = cl.getSessionLog(r.session.id)
    assert.deepEqual(log.map(e => e.object_name).sort(), ['Dim A', 'Dim B'])
    cl.closeSession(r.session.id)
})

test('with an open set, adopting adds to it and starts nothing', () => {
    const open = cl.startSession('Contract staff rollup', 'ADOPT5', 'jo')
    // A save from before the set was opened is unowned.
    cl.closeSession(open.id)
    save('ADOPT5', 'jo', 'Dim A')
    cl.resumeSession(open.id)
    const ids = cl.getUnownedEntries('ADOPT5', 'jo').map(e => e.id)
    const r = cl.adoptEntries('ADOPT5', 'jo', ids, { name: 'ignored' })
    assert.equal(r.started, false)
    assert.equal(r.session.id, open.id)
    assert.equal(r.adopted, 1)
    cl.closeSession(open.id)
})

test('a new set needs a name', () => {
    save('ADOPT6', 'jo', 'Dim A')
    const ids = cl.getUnownedEntries('ADOPT6', 'jo').map(e => e.id)
    assert.throws(() => cl.adoptEntries('ADOPT6', 'jo', ids, {}), /give the new one a name/)
    assert.equal(cl.getUnownedEntries('ADOPT6', 'jo').length, 1)
})

test('another person\'s save, or one already owned, is skipped — never taken', () => {
    save('ADOPT7', 'jo', 'Mine')
    save('ADOPT7', 'sam', 'Sams')
    const all = [...cl.getUnownedEntries('ADOPT7', 'jo'), ...cl.getUnownedEntries('ADOPT7', 'sam')].map(e => e.id)
    const r = cl.adoptEntries('ADOPT7', 'jo', all, { name: 'Jo work' })
    assert.equal(r.adopted, 1)
    assert.equal(r.skipped.length, 1)
    assert.equal(cl.getUnownedEntries('ADOPT7', 'sam').length, 1)
    cl.closeSession(r.session.id)
})

test('nothing adoptable is refused, and nothing is started', () => {
    const before = cl.getSessions('ADOPT8').length
    assert.throws(() => cl.adoptEntries('ADOPT8', 'jo', [999999], { name: 'Empty' }), /None of those changes can be adopted/)
    assert.equal(cl.getSessions('ADOPT8').length, before)
})

test('an empty choice is refused', () => {
    assert.throws(() => cl.adoptEntries('ADOPT9', 'jo', [], { name: 'x' }), /at least one/)
})

test('the window: saves older than the days asked for are not listed', () => {
    save('ADOPT10', 'jo', 'Recent')
    const far = Date.now() + 40 * 86_400_000   // pretend "now" is 40 days on
    assert.equal(cl.getUnownedEntries('ADOPT10', 'jo', { now: far }).length, 0)
    assert.equal(cl.getUnownedEntries('ADOPT10', 'jo', { now: far, days: 60 }).length, 1)
})
