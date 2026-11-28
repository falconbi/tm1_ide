'use strict'

// What changed between two hierarchy files, in words a person reads.
// Used by the Review "View change" diff: a dimension is a list of element and
// link changes, not a wall of JSON. Pure: two parsed documents in, one summary out.

const norm = (s) => String(s ?? '').toLowerCase()
const nameOf = (e) => e?.Name ?? e?.name ?? null
const typeOf = (e) => {
    const t = String(e?.Type ?? e?.type ?? '').toLowerCase()
    if (t.startsWith('con')) return 'consolidated'
    if (t.startsWith('str')) return 'string'
    return 'numeric'
}
const parentOf = (e) => e?.ParentName ?? e?.parent ?? null
const childOf = (e) => e?.ComponentName ?? e?.child ?? null
const weightOf = (e) => Number(e?.Weight ?? e?.weight ?? 1)

function describeDimensionDiff(beforeText, afterText) {
    const parse = (t) => { try { return t ? JSON.parse(t) : null } catch { return null } }
    const b = parse(beforeText)
    const a = parse(afterText)
    if (!b && !a) return { added: [], removed: [], typeChanges: [], linksAdded: [], linksRemoved: [], weightChanges: [], empty: true }

    const bEls = new Map((b?.Elements ?? []).map(e => [norm(nameOf(e)), e]))
    const aEls = new Map((a?.Elements ?? []).map(e => [norm(nameOf(e)), e]))
    const bEdges = new Map((b?.Edges ?? []).map(e => [`${norm(parentOf(e))}::${norm(childOf(e))}`, e]))
    const aEdges = new Map((a?.Edges ?? []).map(e => [`${norm(parentOf(e))}::${norm(childOf(e))}`, e]))

    const added = []
    const removed = []
    const typeChanges = []
    for (const [k, e] of aEls) {
        const was = bEls.get(k)
        if (!was) added.push({ name: nameOf(e), type: typeOf(e) })
        else if (typeOf(was) !== typeOf(e)) typeChanges.push({ name: nameOf(e), from: typeOf(was), to: typeOf(e) })
    }
    for (const [k, e] of bEls) if (!aEls.has(k)) removed.push({ name: nameOf(e), type: typeOf(e) })

    const linksAdded = []
    const linksRemoved = []
    const weightChanges = []
    for (const [k, e] of aEdges) {
        const was = bEdges.get(k)
        const link = { child: childOf(e), parent: parentOf(e), weight: weightOf(e) }
        if (!was) linksAdded.push(link)
        else if (weightOf(was) !== weightOf(e)) weightChanges.push({ ...link, from: weightOf(was) })
    }
    for (const [k, e] of bEdges) if (!aEdges.has(k)) linksRemoved.push({ child: childOf(e), parent: parentOf(e), weight: weightOf(e) })

    const empty = !added.length && !removed.length && !typeChanges.length && !linksAdded.length && !linksRemoved.length && !weightChanges.length
    return { added, removed, typeChanges, linksAdded, linksRemoved, weightChanges, empty }
}

// One line per change, for the modal's summary.
function dimensionSummaryLines(diff) {
    const lines = []
    for (const e of diff.added ?? []) lines.push(`element added: ${e.name} (${e.type})`)
    for (const e of diff.removed ?? []) lines.push(`element removed: ${e.name}`)
    for (const e of diff.typeChanges ?? []) lines.push(`type changed: ${e.name} (${e.from} → ${e.to})`)
    for (const l of diff.linksAdded ?? []) lines.push(`link added: ${l.child} under ${l.parent}, weight ${l.weight}`)
    for (const l of diff.linksRemoved ?? []) lines.push(`link removed: ${l.child} under ${l.parent}`)
    for (const l of diff.weightChanges ?? []) lines.push(`weight changed: ${l.child} under ${l.parent}, ${l.from} → ${l.weight}`)
    return lines
}

module.exports = { describeDimensionDiff, dimensionSummaryLines }
