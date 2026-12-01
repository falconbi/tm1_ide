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

// Names each cell's column and row, so the AI never has to work out from the order of the query
// which number belongs to which member — easy to get wrong on a multi-row result. Cells run
// columns fastest, then rows, then any further axis (the same arithmetic as guard.cellMembers).
// A multi-dimension tuple reads "A / B". Axes beyond rows that hold a single tuple (a view's
// titles) are the same for every cell, so they are returned once as `context`, not per cell.
function labelCells(axes, cells) {
    const sorted = [...(axes ?? [])].sort((a, b) => (a?.Ordinal ?? 0) - (b?.Ordinal ?? 0))
    const name = t => (t?.Members ?? []).map(m => m.Name).filter(Boolean).join(' / ')
    const fixed = sorted.slice(2).filter(ax => (ax?.Tuples?.length ?? 0) <= 1)
    const context = fixed.map(ax => name(ax?.Tuples?.[0])).filter(Boolean)
    const labelled = (cells ?? []).map(cell => {
        let rest = cell.ordinal
        const parts = sorted.map(ax => {
            const tuples = ax?.Tuples ?? []
            const n = tuples.length || 1
            const t = tuples[rest % n]
            rest = Math.floor(rest / n)
            return name(t)
        })
        const [column, row, ...more] = parts
        const extra = more.filter((p, i) => p && !fixed.includes(sorted[i + 2]))
        return {
            ...(column ? { column } : {}),
            ...(row ? { row } : {}),
            ...(extra.length ? { page: extra.join(' | ') } : {}),
            ...cell,
        }
    })
    return { ...(context.length ? { context: context.join(' | ') } : {}), cells: labelled }
}

module.exports = { readCoverage, labelCells }
