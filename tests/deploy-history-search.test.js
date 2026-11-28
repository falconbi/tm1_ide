'use strict'

// History's object search: "which deploys shipped WFP Employee?" is answered by
// reading the deploy records already kept for the target — no new storage.

const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('path')

const { matchByObject } = require(path.join(__dirname, '..', 'core', 'deploy-records'))

const rec = (commit, at, objects) => ({
    commit, at, objects,
    changeSet: { name: `set ${commit}` },
    approval: { by: 'jo' },
})

const RECORDS = [
    rec('aaa', '2026-11-27T10:00:00Z', [
        { type: 'dimension', name: 'WFP Employee' },
        { type: 'subset', name: 'Default', parent: 'WFP Employee' },
    ]),
    rec('bbb', '2026-11-26T10:00:00Z', [{ type: 'rules', name: 'WFP Workforce Cost' }]),
    rec('ccc', '2026-11-25T10:00:00Z', [
        { type: 'dimension', name: 'WFP Department' },
    ]),
]

test('finds the deploys that shipped an object by name, case-insensitively', () => {
    const hits = matchByObject(RECORDS, 'wfp employee')
    assert.deepEqual(hits.map(h => h.commit), ['aaa'])
    // The subset on that dimension is a different object — it is not the dimension.
    assert.deepEqual(hits[0].matched, [{ type: 'dimension', name: 'WFP Employee' }])
})

test('only the matching objects are carried on the hit, not the whole ship list', () => {
    const records = [rec('ddd', '2026-11-27T10:00:00Z', [
        { type: 'dimension', name: 'WFP Employee' },
        { type: 'process', name: 'Load Staff' },
    ])]
    const hits = matchByObject(records, 'employee')
    assert.equal(hits.length, 1)
    assert.deepEqual(hits[0].matched.map(o => o.type), ['dimension'])
})

test('a type word lists every deploy that shipped that kind of object', () => {
    const hits = matchByObject(RECORDS, 'dimension')
    assert.deepEqual(hits.map(h => h.commit), ['aaa', 'ccc'])
})

test('an explicit type filter narrows it further', () => {
    const hits = matchByObject(RECORDS, 'default', { type: 'dimension' })
    assert.equal(hits.length, 0, 'Default is a subset, not a dimension')
    const subsetHits = matchByObject(RECORDS, 'default', { type: 'subset' })
    assert.equal(subsetHits.length, 1)
})

test('no match, empty query and records without objects are all safe', () => {
    assert.deepEqual(matchByObject(RECORDS, 'nothing here'), [])
    assert.deepEqual(matchByObject(RECORDS, '   '), [])
    assert.deepEqual(matchByObject([{ commit: 'x', at: 'now' }], 'wfp'), [])
    assert.deepEqual(matchByObject(null, 'wfp'), [])
})

test('order is the caller’s (newest first), never re-sorted here', () => {
    const hits = matchByObject(RECORDS, 'wfp')
    assert.deepEqual(hits.map(h => h.commit), ['aaa', 'bbb', 'ccc'])
})
