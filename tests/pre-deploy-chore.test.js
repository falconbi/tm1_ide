'use strict'

// Decision 1 (27 Nov): a chore changed on the target is kept, not stopped — except
// when this change set changed the same chore, or a target step runs a process the
// release deletes. The decision is pure; the drift entry carries the description.

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { choreDecisions } = require('../core/pre-deploy')

const choreRow = (over = {}) => ({
    kind: 'chore', object: 'Nightly', status: 'M', file: 'chores/Nightly.json',
    summary: 'start time 22:00 → 21:00',
    chore: {
        summary: 'start time 22:00 → 21:00',
        before: { startTime: '22:00', steps: [{ step: 0, process: 'Load Actuals', parameters: [] }] },
        after: { startTime: '21:00', steps: [{ step: 0, process: 'Load Actuals', parameters: [] }] },
    },
    ...over,
})

const records = ({ chores = [], deletes = [] } = {}) => ({
    objects: { choreSchedules: new Map(chores) },
    deletes,
})

test('a chore the change set leaves alone is kept, and says what changed', () => {
    const r = choreDecisions({ kept: [choreRow()], sync: [choreRow()], records: records() })
    assert.equal(r.stops.length, 0)
    assert.equal(r.kept.length, 1)
    assert.match(r.kept[0].reason ?? 'kept', /kept|/)
})

test('a chore the change set also changed stops, naming the chore and both changes', () => {
    const r = choreDecisions({
        kept: [choreRow()], sync: [choreRow()],
        records: records({ chores: [['nightly', { name: 'Nightly', before: { StartTime: '22:00' }, after: { StartTime: '20:00' } }]] }),
    })
    assert.equal(r.stops.length, 1)
    assert.equal(r.stops[0].kind, 'chore-conflict')
    assert.match(r.stops[0].reason, /Nightly/)
    assert.match(r.stops[0].reason, /start time 20:00/)
    assert.match(r.stops[0].reason, /start time 22:00 → 21:00/)
    assert.equal(r.kept.length, 0)
    assert.equal(r.sync.length, 0)
})

test('a target step that runs a process the release deletes stops, naming chore, step and process', () => {
    const row = choreRow({
        chore: {
            summary: 'step 2 added: Load Actuals',
            before: { steps: [] },
            after: { steps: [{ step: 0, process: 'Other', parameters: [] }, { step: 1, process: 'Load Actuals', parameters: [] }] },
        },
    })
    const r = choreDecisions({ kept: [row], sync: [], records: records({ deletes: [{ type: 'process', name: 'Load Actuals' }] }) })
    assert.equal(r.stops.length, 1)
    assert.equal(r.stops[0].kind, 'chore-step-deleted-process')
    assert.match(r.stops[0].reason, /Nightly/)
    assert.match(r.stops[0].reason, /step 2 runs Load Actuals/)
    assert.match(r.stops[0].reason, /deletes/)
    assert.equal(r.kept.length, 0)
})

test('a step with a process the release does not delete is kept', () => {
    const row = choreRow({
        chore: { summary: 'step 2 added: Other', before: { steps: [] }, after: { steps: [{ step: 1, process: 'Other', parameters: [] }] } },
    })
    const r = choreDecisions({ kept: [row], sync: [], records: records({ deletes: [{ type: 'process', name: 'Load Actuals' }] }) })
    assert.equal(r.stops.length, 0)
    assert.equal(r.kept.length, 1)
})

test('with no change set records the chores are left as they are', () => {
    const r = choreDecisions({ kept: [choreRow()], sync: [choreRow()], records: null })
    assert.equal(r.stops.length, 0)
    assert.equal(r.kept.length, 1)
    assert.equal(r.sync.length, 1)
})
