'use strict'

// A capped cell read must say how much of the query it covered: "500 of 4.2 million",
// not just "there were more" — otherwise an AI can mistake a sample of a big cube for the whole.

const test = require('node:test')
const assert = require('node:assert/strict')
const { TM1Client } = require('../core/tm1-client')

function fakeClient({ cardinalities, cellsReturned }) {
    const c = Object.create(TM1Client.prototype)
    c.post = async () => ({ ID: 'X' })
    c.delete = async () => {}
    c.get = async (path) => {
        if (path.endsWith('/Axes')) return { value: cardinalities.map((n, i) => (n == null ? { Ordinal: i } : { Ordinal: i, Cardinality: n })) }
        if (path.endsWith('/Cells')) return { value: Array.from({ length: cellsReturned }, (_, i) => ({ Ordinal: i, Value: 1 })) }
        return {}
    }
    return c
}

test('executeMDX reports the full cellset size and truncation', async () => {
    const res = await fakeClient({ cardinalities: [12, 2000, 1], cellsReturned: 500 }).executeMDX('SELECT ...', 500)
    assert.equal(res.totalCells, 24000)
    assert.equal(res.truncated, true)
})

test('a read that returns every cell is not truncated, even when it lands exactly on the cap', async () => {
    const res = await fakeClient({ cardinalities: [10, 50], cellsReturned: 500 }).executeMDX('SELECT ...', 500)
    assert.equal(res.totalCells, 500)
    assert.equal(res.truncated, false)
})

test('without a Cardinality, hitting the cap is still treated as truncated', async () => {
    const res = await fakeClient({ cardinalities: [null, null], cellsReturned: 500 }).executeMDX('SELECT ...', 500)
    assert.equal(res.totalCells, null)
    assert.equal(res.truncated, true)
})

test('executeView reports the same coverage', async () => {
    const res = await fakeClient({ cardinalities: [12, 400000], cellsReturned: 2000 }).executeView('Cube', 'View', 2000)
    assert.equal(res.totalCells, 4_800_000)
    assert.equal(res.truncated, true)
})

const { readCoverage } = require('../tools/tm1mcp/coverage')

test('the MCP tells the agent a partial read is partial, and how partial', () => {
    const r = readCoverage(500, { totalCells: 4_200_000, truncated: true })
    assert.equal(r.total_cells, 4_200_000)
    assert.match(r.warning, /500 of 4200000 cells/)
    assert.equal(readCoverage(4, { totalCells: 4, truncated: false }).warning, undefined)
})
