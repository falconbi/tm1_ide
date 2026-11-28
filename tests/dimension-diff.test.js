'use strict'

// Review's View change: a dimension reads as a list of element and link changes,
// not as two JSON files side by side.

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { describeDimensionDiff, dimensionSummaryLines } = require('../shared/dimension-diff.cjs')

const doc = ({ elements = [], edges = [] } = {}) => JSON.stringify({
    Elements: elements.map(([Name, Type]) => ({ Name, Type })),
    Edges: edges.map(([ParentName, ComponentName, Weight]) => ({ ParentName, ComponentName, Weight })),
})

test('the lab example: one element added, two links added, nothing removed', () => {
    const before = doc({ elements: [['E10016', 'Numeric'], ['E10022', 'Numeric'], ['Prod New Starter', 'Numeric'], ['All Employees', 'Consolidated']] })
    const after = doc({
        elements: [['E10016', 'Numeric'], ['E10022', 'Numeric'], ['Prod New Starter', 'Numeric'], ['All Employees', 'Consolidated'], ['Contract Staff', 'Consolidated']],
        edges: [['Contract Staff', 'E10016', 1], ['Contract Staff', 'E10022', 1]],
    })
    const d = describeDimensionDiff(before, after)
    assert.deepEqual(d.added, [{ name: 'Contract Staff', type: 'consolidated' }])
    assert.equal(d.removed.length, 0)
    assert.equal(d.linksAdded.length, 2)
    const lines = dimensionSummaryLines(d)
    assert.ok(lines.some(l => /element added: Contract Staff/.test(l)))
    assert.ok(lines.some(l => /link added: E10016 under Contract Staff, weight 1/.test(l)))
    assert.equal(d.empty, false)
})

test('a type change and a weight change each show up', () => {
    const before = doc({ elements: [['A', 'Numeric'], ['B', 'Numeric'], ['G', 'Consolidated']], edges: [['G', 'B', 1]] })
    const after = doc({ elements: [['A', 'Consolidated'], ['B', 'Numeric'], ['G', 'Consolidated']], edges: [['G', 'B', -1]] })
    const d = describeDimensionDiff(before, after)
    assert.deepEqual(d.typeChanges, [{ name: 'A', from: 'numeric', to: 'consolidated' }])
    assert.deepEqual(d.weightChanges, [{ child: 'B', parent: 'G', weight: -1, from: 1 }])
})

test('removals and removed links are named', () => {
    const before = doc({ elements: [['A', 'Numeric'], ['G', 'Consolidated']], edges: [['G', 'A', 1]] })
    const after = doc({ elements: [['G', 'Consolidated']] })
    const d = describeDimensionDiff(before, after)
    assert.deepEqual(d.removed, [{ name: 'A', type: 'numeric' }])
    assert.equal(d.linksRemoved.length, 1)
})

test('identical files produce no lines', () => {
    const same = doc({ elements: [['A', 'Numeric']] })
    assert.equal(describeDimensionDiff(same, same).empty, true)
    assert.deepEqual(dimensionSummaryLines(describeDimensionDiff(same, same)), [])
})
