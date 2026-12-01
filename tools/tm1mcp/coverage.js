'use strict'

// What a cell read covered: how many cells came back, how many the query really holds, and —
// when cut short — a plain warning, so the AI cannot mistake a sample of a large cube for the
// whole of it. Totals and screening belong in the MDX (FILTER, TOPCOUNT, aggregates), not here.
function readCoverage(returned, res) {
    const total = res?.totalCells ?? null
    const truncated = res?.truncated ?? false
    return {
        cell_count: returned,
        total_cells: total,
        truncated,
        ...(truncated ? {
            warning: `Partial read: ${returned} of ${total ?? 'an unknown number of'} cells. ` +
                'Do not draw conclusions about the whole from these cells — let TM1 screen with MDX ' +
                '(FILTER on a threshold, TOPCOUNT, or totals) and read only the result.',
        } : {}),
    }
}

module.exports = { readCoverage }
