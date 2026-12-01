'use strict'

// A capped cell read must say how much of the query it covered: "500 of 4.2 million",
// not just "there were more" — otherwise an AI can mistake a sample of a big cube for the whole.
// And it must not download every row label of a huge query just to use the first few hundred.

const test = require('node:test')
const assert = require('node:assert/strict')
const { TM1Client, axisTupleTop } = require('../core/tm1-client')
const { cellMembers } = require('../tools/tm1mcp/guard')

// A fake cellset: cardinalities per axis (null = TM1 reports none); member names are "A<axis>-<i>".
function fakeClient({ cardinalities, cellsReturned }) {
    const c = Object.create(TM1Client.prototype)
    c.requests = []
    c.post = async () => ({ ID: 'X' })
    c.delete = async () => {}
    c.get = async (path, params = {}) => {
        c.requests.push([path, params])
        if (path.endsWith('/Axes')) {
            const top = Number(/\$top=(\d+)/.exec(params.$expand ?? '')?.[1] ?? Infinity)
            return { value: cardinalities.map((n, i) => ({
                Ordinal: i,
                ...(n == null ? {} : { Cardinality: n }),
                ...(params.$expand ? { Tuples: Array.from({ length: Math.min(n ?? 3, top) }, (_, t) => ({ Members: [{ Name: `A${i}-${t}` }] })) } : {}),
            })) }
        }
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

test('a capped read of a huge query fetches only the row labels its cells reach', async () => {
    const c = fakeClient({ cardinalities: [12, 4_000_000, 1], cellsReturned: 500 })
    const res = await c.executeMDX('SELECT ...', 500)
    const rows = res.Axes.find(a => a.Ordinal === 1)
    assert.equal(rows.Tuples.length, 42)                       // ceil(500 / 12), not 4 million
    assert.equal(res.Axes.find(a => a.Ordinal === 0).Tuples.length, 12)   // columns whole
    // the last returned cell still maps to the right members
    assert.deepEqual(cellMembers(res.Axes, 499), ['A0-7', 'A1-41', 'A2-0'])
})

test('axisTupleTop keeps inner axes whole and cuts only the outermost', () => {
    const ax = (...cards) => cards.map((Cardinality, Ordinal) => ({ Ordinal, Cardinality }))
    assert.equal(axisTupleTop(ax(12, 4_000_000), 500), 42)
    assert.equal(axisTupleTop(ax(12, 4_000_000, 1), 500), 42)        // WHERE axis ignored
    assert.equal(axisTupleTop(ax(5000, 4_000_000), 500), 5000)        // wide columns stay whole
    assert.equal(axisTupleTop(ax(12, 30), 500), null)                 // small query: fetch all
    assert.equal(axisTupleTop(ax(0, 1_000_000), 500), null)           // {} ON 0 existence checks
    assert.equal(axisTupleTop([{ Ordinal: 0 }], 500), null)           // no Cardinality reported
    assert.equal(axisTupleTop(ax(3_000_000), 1), 1)                   // single-axis, cap 1
})

const { readCoverage } = require('../tools/tm1mcp/coverage')

test('the MCP tells the agent a partial read is partial, and how partial', () => {
    const r = readCoverage(500, { totalCells: 4_200_000, truncated: true })
    assert.equal(r.total_cells, 4_200_000)
    assert.match(r.warning, /500 of 4200000 cells/)
    assert.equal(readCoverage(4, { totalCells: 4, truncated: false }).warning, undefined)
})

const { labelCells } = require('../tools/tm1mcp/coverage')
const { setup } = require('./_mcp-harness')

test('each cell comes back with its column and row names, titles once as context', () => {
    const axes = [
        { Ordinal: 0, Tuples: [{ Members: [{ Name: 'Forecast' }] }, { Members: [{ Name: 'Budget' }] }] },
        { Ordinal: 1, Tuples: [{ Members: [{ Name: 'CC100' }, { Name: 'Senior' }] }, { Members: [{ Name: 'CC200' }, { Name: 'Senior' }] }] },
        { Ordinal: 2, Tuples: [{ Members: [{ Name: '2026-06' }, { Name: 'UK' }] }] },
    ]
    const out = labelCells(axes, [0, 1, 2, 3].map(o => ({ ordinal: o, value: o * 10 })))
    assert.equal(out.context, '2026-06 / UK')
    assert.deepEqual(out.cells.map(c => [c.column, c.row, c.value]), [
        ['Forecast', 'CC100 / Senior', 0], ['Budget', 'CC100 / Senior', 10],
        ['Forecast', 'CC200 / Senior', 20], ['Budget', 'CC200 / Senior', 30],
    ])
})

test('read_cells returns labelled cells through the real tool, masking unchanged', async () => {
    const AXES = [
        { Ordinal: 0, Tuples: [{ Members: [{ Name: 'Salary' }] }, { Members: [{ Name: 'Headcount' }] }] },
        { Ordinal: 1, Tuples: [{ Members: [{ Name: 'Alice' }] }, { Members: [{ Name: 'Bob' }] }] },
    ]
    const CELLS = [0, 1, 2, 3].map(o => ({ Ordinal: o, Value: o, FormattedValue: String(o) }))
    const h = setup({ policyRaw: { '*': { redact: { cells: [{ cube: 'Payroll', members: ['Salary'], action: 'mask' }] } } } })
    Object.assign(h.builder, { async executeMDX() { return { Axes: AXES, Cells: CELLS, totalCells: 4, truncated: false } } })
    const { data } = await h.call('read_cells', { mdx: 'SELECT {[M].[M].[Salary],[M].[M].[Headcount]} ON 0, {[E].[E].[Alice],[E].[E].[Bob]} ON 1 FROM [Payroll]' })
    assert.deepEqual(data.cells.map(c => [c.column, c.row, c.formatted]), [
        ['Salary', 'Alice', '***'], ['Headcount', 'Alice', '1'], ['Salary', 'Bob', '***'], ['Headcount', 'Bob', '3'],
    ])
})
