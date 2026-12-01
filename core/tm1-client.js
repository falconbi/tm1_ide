'use strict'

const { odataKey, odataLit } = require('./odata-key')
const { extractMembersFromExpression } = require('./view-axes')
const SAVE_DATA_ALL = require('../ti-processes/save-data-all/process.json')
const BACKUP = require('../ti-processes/backup/process.json')
const { rebuildProcess, referencesHierarchy } = require('./hierarchy-gen')

// How many cells a cellset holds in full: the product of its axis sizes (the WHERE/title axis
// counts 1). Lets a capped read say "500 of 4.2 million", not just "there were more".
// null when TM1 does not report a Cardinality.
function cellsetSize(axes) {
    if (!Array.isArray(axes) || !axes.length) return null
    let total = 1
    for (const a of axes) {
        if (typeof a?.Cardinality !== 'number') return null
        total *= a.Cardinality
    }
    return total
}

// How many tuples to fetch per axis when only the first maxCells cells are read — or null to
// fetch them all. Cell ordinals run column-fastest, so callers map a cell to its members from the
// length of each inner axis (guard.cellMembers, shared/pivot): inner axes must come back whole.
// Only the outermost axis with more than one tuple (normally the rows) can be cut, to the rows the
// returned cells reach. One $top applies to every axis, so it is never below an inner axis' size.
function axisTupleTop(axes, maxCells) {
    if (!Array.isArray(axes) || !axes.length) return null
    if (axes.some(a => typeof a?.Cardinality !== 'number' || a.Cardinality === 0)) return null
    const sorted = [...axes].sort((a, b) => a.Ordinal - b.Ordinal)
    let outer = -1
    sorted.forEach((a, i) => { if (a.Cardinality > 1) outer = i })
    if (outer < 0) return null
    const inner = sorted.slice(0, outer).map(a => a.Cardinality)
    const innerCells = inner.reduce((p, n) => p * n, 1)
    const needed = Math.min(sorted[outer].Cardinality, Math.ceil(maxCells / innerCells))
    const top = Math.max(needed, ...inner, 1)
    return top >= Math.max(...sorted.map(a => a.Cardinality)) ? null : top
}

// With the full size known, truncated is exact; without it, hitting the cap is the only clue.
function isTruncated(returned, total, maxCells) {
    return total != null ? total > returned : returned >= maxCells
}

class TM1Client {
    constructor(server, adapter) {
        this.server = server
        this._adapter = adapter
    }

    async get(path, params = {}, opts = {}) {
        return this._adapter.get(path, params, opts)
    }

    async post(path, body = {}, opts = {}) {
        return this._adapter.post(path, body, opts)
    }

    async patch(path, body = {}) {
        return this._adapter.patch(path, body)
    }

    async delete(path) {
        return this._adapter.delete(path)
    }

    async put(path, data, contentType = 'application/octet-stream') {
        return this._adapter.put(path, data, contentType)
    }

    // ── Dimensions ────────────────────────────────────────────────────────────

    async deleteDimension(name) {
        return this.delete(`Dimensions('${odataKey(name)}')`)
    }

    async deleteCube(name) {
        return this.delete(`Cubes('${odataKey(name)}')`)
    }

    async deleteProcess(name) {
        return this.delete(`Processes('${odataKey(name)}')`)
    }

    async deleteChore(name) {
        return this.delete(`Chores('${odataKey(name)}')`)
    }

    async deleteSubset(dim, name, hierarchy = dim) {
        return this.delete(`Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Subsets('${odataKey(name)}')`)
    }

    async deleteView(cube, name) {
        return this.delete(`Cubes('${odataKey(cube)}')/Views('${odataKey(name)}')`)
    }

    async getDimension(name) {
        try {
            return await this.get(`Dimensions('${odataKey(name)}')`, { '$select': 'Name' })
        } catch (e) {
            if (e.response?.status === 404) return null
            throw e
        }
    }

    async getElements(dim, hierarchy = dim) {
        const TYPE = { Numeric: 'N', Consolidated: 'C', String: 'S', N: 'N', C: 'C', S: 'S', 1: 'N', 2: 'S', 3: 'C' }
        const d = await this.get(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements`,

            // Index is always selected: the dimension editor orders the tree by it (the
            // position an insert-before actually changes), not by whatever order the
            // collection happens to come back in.
            { '$select': 'Name,Type,Level,Index' }
        )
        return (d.value ?? [])
            .map(e => ({ ...e, Type: TYPE[e.Type] ?? e.Type }))
            .sort((a, b) => (a.Index ?? 0) - (b.Index ?? 0))
    }

    async getElementsWithTree(dim, hierarchy = dim) {
        const TYPE = { Numeric: 'N', Consolidated: 'C', String: 'S', N: 'N', C: 'C', S: 'S', 1: 'N', 2: 'S', 3: 'C' }
        try {
            const d = await this.get(
                `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements`,
                { '$select': 'Name,Type,Level', '$expand': 'Components($select=Name)' }
            )
            return (d.value ?? []).map(e => ({
                Name:       e.Name,
                Type:       TYPE[e.Type] ?? e.Type,
                Level:      e.Level ?? 0,
                Components: (e.Components ?? []).map(c => c.Name),
            }))
        } catch {
            // $expand=Components not supported — return flat list
            return this.getElements(dim, hierarchy)
        }
    }

    async getElementsWithAttributes(dim, hierarchy = dim) {
        // PAW does not support $expand=Attributes on the collection (returns 400).
        // Return elements with empty attributes — callers that need values use getElementAttributeValues per element.
        const TYPE = { Numeric: 'N', Consolidated: 'C', String: 'S', N: 'N', C: 'C', S: 'S' }
        const d = await this.get(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements`,
            { '$select': 'Name,Type,Level' }
        )
        return (d.value ?? []).map(e => ({
            Name: e.Name,
            Type: TYPE[e.Type] ?? e.Type,
            Level: e.Level,
            Attributes: {},
        }))
    }

    async getElementAttributeValues(dim, element, hierarchy = dim) {
        // Returns flat object: { Caption: "...", signswitch: 0, ... }
        // Filters out @odata.* metadata keys.
        const raw = await this.get(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements('${odataKey(element)}')/Attributes`
        )
        return Object.fromEntries(Object.entries(raw).filter(([k]) => !k.startsWith('@')))
    }

    async createDimension(name) {
        await this.post('Dimensions', { Name: name })
        // TM1 does not reliably auto-create the leaf hierarchy on this version —
        // ensure it exists (400/409 = already there).
        await this.post(`Dimensions('${odataKey(name)}')/Hierarchies`, { Name: name, Dimension: { Name: name } })
            .catch(e => { if (![400, 409].includes(e.response?.status)) throw e })
    }

    async getEdges(dim, hierarchy = dim) {
        const d = await this.get(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Edges`,
            { '$select': 'ParentName,ComponentName,Weight' }
        )
        return d.value ?? []
    }

    async getElementChildren(dim, elemName, hierarchy = dim) {
        const d = await this.get(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Edges`,
            { '$filter': `ParentName eq '${odataLit(elemName)}'`, '$select': 'ComponentName,Weight' }
        )
        return (d.value ?? []).map(e => ({ name: e.ComponentName, weight: e.Weight ?? 1 }))
    }

    async addElement(dim, name, type, hierarchy = dim) {
        const TYPE_MAP = { N: 'Numeric', C: 'Consolidated', S: 'String' }
        return this.post(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements`,
            { Name: name, Type: TYPE_MAP[type] ?? type }
        )
    }

    // Best-effort: make the hierarchy keep input order, so an insertion point is
    // actually honoured. Done through }DimensionProperties because HierarchySortOrder
    // is unreliable on classic dimensions (and rejects some named-hierarchy spellings).
    // If the control cube refuses the write, the insert still goes ahead.
    async _setInputOrder(dim, hierarchy = dim) {
        const holder = String(hierarchy) === String(dim) ? dim : `${dim}:${hierarchy}`
        const set = async (property, value) => {
            await this.post(`Cubes('}DimensionProperties')/tm1.Update`, {
                Cells: [{
                    'Tuple@odata.bind': [
                        `Dimensions('}Dimensions')/Hierarchies('}Dimensions')/Elements('${odataKey(holder)}')`,
                        `Dimensions('}DimensionProperties')/Hierarchies('}DimensionProperties')/Elements('${odataKey(property)}')`,
                    ]
                }],
                Value: value,
            })
        }
        try {
            await set('SortElementsType', 'ByInput')
            await set('SortElementsSense', 'Ascending')
            await set('SortComponentsType', 'ByInput')
            await set('SortComponentsSense', 'Ascending')
        } catch (e) {
            console.warn(`[dimension] could not set input order for ${holder}: ${e.message}`)
        }
    }

    // Add an element at a chosen position: a child before a sibling (tm1.SetComponent),
    // or a top-level element before another root (DimensionElementInsert via TI).
    async addElementAt(dim, name, type, hierarchy = dim, { parent = null, before = null } = {}) {
        const TYPE_MAP = { N: 'Numeric', C: 'Consolidated', S: 'String' }
        const e = s => String(s).replace(/'/g, "''")
        if (parent && before) {
            // SetComponent creates the child itself (with its type). Do NOT create it
            // first: it treats its Element as a new element and fails "already exists".
            if (type === 'S') throw new Error('String elements cannot be added under a consolidation')
            const exists = await this.get(
                `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements('${odataKey(name)}')`,
                { '$select': 'Name' }
            ).catch(() => null)
            if (exists?.Name) throw new Error(`Element "${name}" already exists`)
            await this._setInputOrder(dim, hierarchy)
            await this.post(
                `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements('${odataKey(parent)}')/tm1.SetComponent`,
                {
                    Element: { Name: name, Type: TYPE_MAP[type] ?? type },
                    'Before@odata.bind': `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements('${odataKey(before)}')`,
                    Weight: 1,
                }
            )
            return
        }
        if (parent) {
            await this.addElement(dim, name, type, hierarchy)
            try {
                await this.addEdge(dim, parent, name, 1, hierarchy)
            } catch (err) {
                await this.deleteElement(dim, name, hierarchy).catch(() => {})
                throw err
            }
            return
        }
        if (before) {
            // DimensionElementInsert only inserts into the main hierarchy, and its
            // insertion point must be a top-level element.
            if (String(hierarchy) !== String(dim)) {
                throw new Error('Inserting before another top-level element is only supported in the main hierarchy')
            }
            const exists = await this.get(
                `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements('${odataKey(name)}')`,
                { '$select': 'Name' }
            ).catch(() => null)
            if (exists?.Name) throw new Error(`Element "${name}" already exists`)
            await this._setInputOrder(dim, hierarchy)
            await this._runTI(
                `DimensionElementInsertDirect('${e(dim)}', '${e(before)}', '${e(name)}', '${e(type)}');`
            )
            return
        }
        await this.addElement(dim, name, type, hierarchy)
    }

    // Bulk-create elements in one POST — far faster than addElement() in a loop
    async bulkSetElements(dim, elements, hierarchy = dim) {
        const TYPE_MAP = { N: 'Numeric', C: 'Consolidated', S: 'String' }
        const body = elements.map(({ name, type }) => ({
            Element: { Name: name, Type: TYPE_MAP[type] ?? type ?? 'Numeric' },
        }))
        return this.post(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/tm1.SetElement`,
            body
        )
    }

    async deleteElement(dim, name, hierarchy = dim) {
        return this.delete(`Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements('${odataKey(name)}')`)
    }

    async renameElement(dim, name, newName, hierarchy = dim) {
        await this.patch(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements('${odataKey(name)}')`,
            { Name: newName }
        )
        // Some TM1 versions NO-OP a rename (PATCH returns 200 but the name never
        // changes). Verify it actually took before callers report it — otherwise a
        // rename that didn't happen is reported as success and logged as a change.
        const check = await this.get(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements('${odataKey(newName)}')`,
            { '$select': 'Name' }
        ).catch(() => null)
        const renameFailed = () => {
            throw new Error("Element rename isn't supported on this TM1 version — create the new element and move its data instead")
        }
        if (!check || String(check.Name) !== String(newName)) return renameFailed()
        // Case/space-only renames refer to the SAME TM1 element (TM1 treats them as
        // one) — its old name can never disappear, so those skip the old-gone check
        // and keep the exact new-name comparison above. Everything else must prove
        // the old name is gone too: renaming A → B when an element B already exists
        // would otherwise pass the new-name check even though nothing was renamed.
        const norm = s => String(s).replace(/\s+/g, '').toLowerCase()
        if (norm(name) === norm(newName)) return true
        const oldCheck = await this.get(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements('${odataKey(name)}')`,
            { '$select': 'Name' }
        ).catch(() => null)
        if (oldCheck && norm(String(oldCheck.Name)) === norm(name)) return renameFailed()
        return true
    }

    async addEdge(dim, parent, child, weight = 1, hierarchy = dim) {
        return this.post(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Edges`,
            { ParentName: parent, ComponentName: child, Weight: weight }
        )
    }

    // Place an EXISTING element under a parent, before `before` (or at the end when
    // `before` is null). Element@odata.bind references the existing element — the
    // inline Element form creates a new one and fails "already exists".
    async setComponent(dim, parent, child, before = null, weight = 1, hierarchy = dim) {
        await this._setInputOrder(dim, hierarchy)
        const body = {
            'Element@odata.bind': `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements('${odataKey(child)}')`,
            Weight: weight,
        }
        if (before) {
            body['Before@odata.bind'] = `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements('${odataKey(before)}')`
        }
        return this.post(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements('${odataKey(parent)}')/tm1.SetComponent`,
            body
        )
    }

    async deleteEdge(dim, parent, child, hierarchy = dim) {
        return this.delete(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Edges(ParentName='${odataKey(parent)}',ComponentName='${odataKey(child)}')`
        )
    }

    async updateEdgeWeight(dim, parent, child, weight, hierarchy = dim) {
        return this.patch(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Edges(ParentName='${odataKey(parent)}',ComponentName='${odataKey(child)}')`,
            { Weight: weight }
        )
    }

    async getHierarchies(dim) {
        const d = await this.get(`Dimensions('${odataKey(dim)}')/Hierarchies`, { '$select': 'Name' })
        return (d.value ?? []).map(h => h.Name)
    }

    async createHierarchy(dim, name) {
        return this.post(`Dimensions('${odataKey(dim)}')/Hierarchies`, { Name: name })
    }

    async deleteHierarchy(dim, name) {
        return this.delete(`Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(name)}')`)
    }

    // ── Alternate Hierarchies ─────────────────────────────────────────────────
    // A second named hierarchy in a dimension: same leaves (so the same data), another rollup.
    // 'Leaves' is TM1's own automatic hierarchy of every leaf — not something anyone builds.

    // What a hierarchy is, and which processes build it (TI that names 'Dim:Hierarchy').
    async hierarchyInfo(dim, hier) {
        const kind = hier === dim ? 'default' : hier === 'Leaves' ? 'leaves' : 'alternate'
        let builtBy = []
        if (kind === 'alternate') {
            const r = await this.get('Processes', { '$select': 'Name,PrologProcedure,MetadataProcedure,DataProcedure,EpilogProcedure' })
            builtBy = (r.value ?? []).filter(p => !p.Name.startsWith('}') && referencesHierarchy(
                [p.PrologProcedure, p.MetadataProcedure, p.DataProcedure, p.EpilogProcedure].join('\n'), dim, hier)).map(p => p.Name)
        }
        return { dimension: dim, hierarchy: hier, kind, builtBy }
    }

    // An element's parents in each hierarchy it belongs to (Leaves left out).
    async elementHierarchyParents(dim, element) {
        const out = {}
        for (const h of await this.getHierarchies(dim)) {
            if (h === 'Leaves') continue
            const el = await this.get(`Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(h)}')/Elements('${odataKey(element)}')`,
                { '$select': 'Name', '$expand': 'Parents($select=Name)' }).catch(() => null)
            if (el) out[h] = (el.Parents ?? []).map(p => p.Name)
        }
        return out
    }

    // Build (or re-point) an Alternate Hierarchy from an attribute: write its rebuild process,
    // run it once, and optionally call it from another process's Epilog so it stays in step.
    async buildHierarchyFromAttribute({ dimension, hierarchy, attribute, levelDimension = '', hookProcess = '' }) {
        if (!dimension || !hierarchy || !attribute) throw new Error('dimension, hierarchy and attribute are required')
        if (hierarchy === dimension || hierarchy === 'Leaves') throw new Error(`"${hierarchy}" is not a name an Alternate Hierarchy can have`)
        const attrs = await this.getElementAttributes(dimension)
        const attr = attrs.find(a => a.Name === attribute)
        if (!attr) throw new Error(`${dimension} has no attribute "${attribute}"`)
        const leaves = new Set((await this.getElements(dimension)).map(e => e.Name.toLowerCase()))
        // the group names must not be names the dimension already uses
        let top = `All ${hierarchy}`, groups
        if (levelDimension) {
            const lv = await this.get(`Dimensions('${odataKey(levelDimension)}')/Hierarchies('${odataKey(levelDimension)}')/Elements`, { '$select': 'Name', '$expand': 'Parents($select=Name)' })
            groups = (lv.value ?? []).map(e => e.Name)
            const roots = (lv.value ?? []).filter(e => !(e.Parents ?? []).length).map(e => e.Name)
            if (roots.length === 1) top = roots[0]
        } else {
            const vals = await this.get(`Dimensions('${odataKey(dimension)}')/Hierarchies('${odataKey(dimension)}')/Elements`, { '$select': 'Name,Attributes', '$filter': 'Level eq 0' })
            groups = [...new Set((vals.value ?? []).map(e => String(e.Attributes?.[attribute] ?? '')).filter(Boolean))]
        }
        const clash = [top, `${attribute} not set`, ...groups].filter(g => leaves.has(String(g).toLowerCase()))
        if (clash.length) throw new Error(`these names already exist in ${dimension}, so they can't be groups: ${clash.slice(0, 5).join(', ')}`)
        const proc = rebuildProcess({ dimension, hierarchy, attribute, attributeType: /numeric/i.test(attr.Type) ? 'Numeric' : 'String', levelDimension, top })
        await this.createOrReplaceProcess({ name: proc.name, prolog: proc.prolog })
        const run = await this.executeProcess(proc.name)
        let hooked = null
        if (hookProcess) {
            const p = await this.getProcess(hookProcess)
            const ep = String(p.EpilogProcedure ?? '').replace(/\r\n/g, '\n')
            if (!ep.includes(proc.name)) {
                await this.patch(`Processes('${odataKey(hookProcess)}')`, { EpilogProcedure: ep.replace(/\s*$/, '') + `\n# keep the "${hierarchy}" Alternate Hierarchy in step\nExecuteProcess( '${proc.name.replace(/'/g, "''")}' );\n` })
            }
            hooked = hookProcess
        }
        return { process: proc.name, status: run?.ProcessExecuteStatusCode ?? null, top, groups: groups.length, hooked }
    }

    // ── Attribute value write probe ───────────────────────────────────────────
    // Tests PATCH on Elements('name')/Attributes — the sub-resource we confirmed
    // works for reads. Writes back the SAME value already there (safe no-op).
    // Tries two body formats: flat object and array.
    // ── Attribute write probe (TM1py-derived approaches) ─────────────────────
    async createElementAttribute(dim, name, type, hierarchy = dim) {
        // type: 'String' | 'Numeric' | 'Alias'
        return this.post(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/ElementAttributes`,
            { Name: name, Type: type }
        )
    }

    async deleteElementAttribute(dim, name, hierarchy = dim) {
        return this.delete(`Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/ElementAttributes('${odataKey(name)}')`)
    }

    async writeElementAttribute(dim, element, attribute, value, attrType = 'S', _hierarchy = dim) {
        const attrCube = `}ElementAttributes_${dim}`
        return this.post(`Cubes('${odataKey(attrCube)}')/tm1.Update`, {
            Cells: [{
                'Tuple@odata.bind': [
                    `Dimensions('${odataKey(attrCube)}')/Hierarchies('${odataKey(attrCube)}')/Elements('${odataKey(attribute)}')`,
                    `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(dim)}')/Elements('${odataKey(element)}')`,
                ]
            }],
            Value: attrType === 'N' ? Number(value) : String(value),
        })
    }

    async getElementAttributes(dim, hierarchy = dim) {
        const d = await this.get(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/ElementAttributes`,
            { '$select': 'Name,Type' }
        )
        return d.value ?? []
    }

    async getAliasValues(dim, aliasAttr, hierarchy = dim) {
        const attrDim = `}ElementAttributes_${dim}`
        const mdx = `SELECT {[${attrDim}].[${attrDim}].[${aliasAttr}]} ON COLUMNS, {TM1SUBSETALL([${dim}].[${hierarchy}])} ON ROWS FROM [${attrDim}]`
        try {
            const result = await this.executeMDX(mdx, 200000)
            const rowTuples = result.Axes?.find(a => a.Ordinal === 1)?.Tuples ?? []
            const map = {}
            rowTuples.forEach((tuple, i) => {
                const el  = tuple.Members?.[0]?.Name
                const val = result.Cells?.[i]?.Value ?? result.Cells?.[i]?.FormattedValue
                if (el && val !== null && val !== undefined && val !== '') map[el] = String(val)
            })
            return map
        } catch { return {} }
    }

    async getFormatAttrs(dim, hierarchy = dim) {
        try {
            const elements = await this.getElements(dim, hierarchy)
            const formatMap = {}
            for (let i = 0; i < elements.length; i += 50) {
                const chunk = elements.slice(i, i + 50)
                const entries = await Promise.all(chunk.map(async el => {
                    try {
                        const attrs = await this.getElementAttributeValues(dim, el.Name, hierarchy)
                        return [el.Name, attrs.Format]
                    } catch { return [el.Name, undefined] }
                }))
                entries.forEach(([name, fmt]) => {
                    if (fmt != null && fmt !== '') formatMap[name] = fmt
                })
            }
            return formatMap
        } catch { return {} }
    }

    async getDimensions() {
        const d = await this.get('Dimensions', { '$select': 'Name' })
        return (d.value ?? []).map(r => r.Name).filter(n => !n.startsWith('}'))
    }

    async getControlObjects() {
        const [cubesRaw, dimsRaw, procsRaw] = await Promise.all([
            this.get('Cubes',      { '$select': 'Name' }),
            this.get('Dimensions', { '$select': 'Name' }),
            this.get('Processes',  { '$select': 'Name' }),
        ])
        return {
            cubes:      (cubesRaw.value  ?? []).map(r => r.Name).filter(n => n.startsWith('}')).sort(),
            dimensions: (dimsRaw.value   ?? []).map(r => r.Name).filter(n => n.startsWith('}')).sort(),
            processes:  (procsRaw.value  ?? []).map(r => r.Name).filter(n => n.startsWith('}')).sort(),
        }
    }

    // ── Current user ─────────────────────────────────────────────────────────

    // ── Cubes ─────────────────────────────────────────────────────────────────

    async getCube(name) {
        try {
            return await this.get(`Cubes('${odataKey(name)}')`, {
                '$select': 'Name,Rules',
                '$expand': 'Dimensions($select=Name)'
            })
        } catch (e) {
            if (e.response?.status === 404) return null
            throw e
        }
    }

    async getCubesForDimension(dim) {
        const names = await this.getCubes()
        const cubes = await Promise.all(names.map(n => this.getCube(n)))
        return cubes
            .filter(c => c && (c.Dimensions ?? []).some(d => d.Name === dim))
            .map(c => c.Name)
    }

    async getCubes() {
        const d = await this.get('Cubes', { '$select': 'Name' })
        return (d.value ?? []).map(r => r.Name).filter(n => !n.startsWith('}'))
    }

    async getAllCubesWithRules() {
        const d = await this.get('ModelCubes()', {
            '$select': 'Name,Rules',
            '$expand': 'Dimensions($select=Name)',
        })
        return (d.value ?? [])
    }

    async getModelCubes() {
        const d = await this.get('ModelCubes()', { '$select': 'Name' })
        return (d.value ?? []).map(r => r.Name)
    }

    async getModelDimensions() {
        const d = await this.get('ModelDimensions()', { '$select': 'Name' })
        return (d.value ?? []).map(r => r.Name)
    }

    // ── Processes ─────────────────────────────────────────────────────────────

    async getProcesses() {
        const d = await this.get('Processes', { '$select': 'Name' })
        return (d.value ?? []).map(r => r.Name).filter(n => !n.startsWith('}'))
    }

    async getProcess(name) {
        return this.get(`Processes('${odataKey(name)}')`)
    }

    async executeProcess(name, params = {}, opts = {}) {
        // TM1 expects Parameters: [{ Name, Value }]. Accept an object, an array of
        // those objects, or a flat [name, value, name, value] array (the shape the
        // backup helper used) — a flat array sent as-is is rejected with
        // "NameValuePair ... Expecting Object but was String".
        let paramArray
        if (Array.isArray(params)) {
            const allObjects = params.length > 0 && params.every(p => p && typeof p === 'object' && !Array.isArray(p) && 'Name' in p)
            if (params.length === 0 || allObjects) {
                paramArray = params
            } else {
                paramArray = []
                for (let i = 0; i < params.length; i += 2) {
                    paramArray.push({ Name: String(params[i]), Value: String(params[i + 1] ?? '') })
                }
            }
        } else {
            paramArray = Object.entries(params ?? {}).map(([Name, Value]) => ({ Name, Value: String(Value) }))
        }
        // ExecuteWithReturn returns status + ErrorLogFile reference inline — better than tm1.Execute
        return this.post(
            `Processes('${odataKey(name)}')/tm1.ExecuteWithReturn?$expand=ErrorLogFile`,
            { Parameters: paramArray },
            opts
        )
    }

    // Archive the data folder into the sibling 'backup' folder, before a deploy replaces
    // the model. Same shape as saveDataAll: install the hidden process on demand, run it,
    // and treat a non-success status as a failure — a backup that did not happen must never
    // read as one that did (the process itself calls ProcessError when its archive is not
    // confirmed, so the deploy that asked for it stops).
    async backupData({ keep = 5, targetDir = null, format = null, fileName = null } = {}) {
        const name = BACKUP.name
        const existing = await this.getProcess(name).catch(e => {
            if (e.response?.status === 404) return null
            throw e
        })
        if (!existing) await this.createOrReplaceProcess(BACKUP)
        const params = { pKeep: Number(keep) || 5 }
        if (targetDir) params.pTargetDir = String(targetDir)
        if (format) params.pFormat = String(format)
        // The deploy records the archive by the exact name it asked for (Part I.3).
        if (fileName) params.pBackupFile = String(fileName)
        const result = await this.executeProcess(name, params)
        const status = result?.ProcessExecuteStatusCode ?? result?.['odata.ProcessExecuteStatusCode']
        const ok = status === undefined || status === 0 || status === 'CompletedSuccessfully' || status === 'HasMinorErrors'
        if (!ok) {
            const errFile = result?.ErrorLogFile?.Filename ?? ''
            throw new Error(`}IDE.Backup failed on ${this.server} (status ${status})${errFile ? ` — see ${errFile}` : ''}`)
        }
        return { ok: true, status: status ?? 'CompletedSuccessfully', process: name }
    }

    // Write all changed cube data to disk. TM1 11.8 supports the REST action;
    // if a server does not, fall back to the hidden core TI whose Prolog is SaveDataAll;.
    async saveDataAll() {
        try {
            await this.post('tm1.SaveDataAll', {})
            return { method: 'rest' }
        } catch (e) {
            const status = e.response?.status
            if (![400, 404, 405, 501].includes(status)) throw e
        }

        const name = SAVE_DATA_ALL.name
        const existing = await this.getProcess(name).catch(e => {
            if (e.response?.status === 404) return null
            throw e
        })
        if (!existing) await this.createOrReplaceProcess(SAVE_DATA_ALL)
        const result = await this.executeProcess(name)
        const status = result?.ProcessExecuteStatusCode ?? result?.['odata.ProcessExecuteStatusCode']
        const ok = status === undefined || status === 0 || status === 'CompletedSuccessfully' || status === 'HasMinorErrors'
        if (!ok) {
            const errFile = result?.ErrorLogFile?.Filename ?? ''
            let detail = `SaveDataAll TI failed (status ${status})`
            if (errFile) {
                try { detail += '\n' + (await this.getErrorLogContent(errFile))?.Content } catch { detail += ': ' + errFile }
            }
            throw new Error(detail)
        }
        return { method: 'ti', result }
    }

    async createOrReplaceProcess(proc) {
        // proc: { name, prolog, metadata, data, epilog, parameters }
        const body = {
            Name:               proc.name,
            PrologProcedure:    proc.prolog   ?? '',
            MetadataProcedure:  proc.metadata ?? '',
            DataProcedure:      proc.data     ?? '',
            EpilogProcedure:    proc.epilog   ?? '',
            HasSecurityAccess:  false,
            DataSource:         proc.datasource ?? { Type: 'None' },
            Parameters:         (proc.parameters ?? []).map(p => ({
                Name:   p.Name,
                Type:   p.Type ?? 'String',
                Value:  p.Type === 'Numeric' ? Number(p.Value ?? 0) : String(p.Value ?? ''),
                Prompt: p.Prompt ?? '',
            })),
            Variables: proc.variables ?? [],
        }
        try {
            await this.post('Processes', body)
        } catch (e) {
            // TM1 v11 answers "already exists" with 400 (error code 278), not 409. Any OTHER 400 is a real
            // rejection (e.g. code 178 "Failed to register object" for a Windows-reserved name like CON.xxx)
            // and must surface as-is — falling through to PATCH turned it into a misleading 404.
            const tm1Err  = e.response?.data?.error
            const exists  = e.response?.status === 409 ||
                (e.response?.status === 400 && (String(tm1Err?.code) === '278' || /already exists/i.test(tm1Err?.message ?? '')))
            if (exists) {
                // PATCH is atomic — no delete+recreate risk
                await this.patch(`Processes('${odataKey(proc.name)}')`, body)
            } else {
                if (tm1Err?.message) e.message = `TM1 rejected process "${proc.name}": ${tm1Err.message}`
                throw e
            }
        }
    }

    // ── Chores ────────────────────────────────────────────────────────────────

    async getChores() {
        const d = await this.get('Chores', { '$select': 'Name' })
        return (d.value ?? []).map(r => r.Name).filter(n => !n.startsWith('}'))
    }

    async getChore(name) {
        // TM1 v11: the navigation property is `Tasks` (not `Steps`); Parameters is an
        // inline complex property so it must NOT be in $expand — only Process is a nav prop.
        return this.get(`Chores('${odataKey(name)}')`, {
            '$expand': 'Tasks($expand=Process($select=Name))'
        })
    }

    // Every chore with its task order — one call, for the Cube Map's Show playback
    async getChoresWithTasks() {
        const d = await this.get('Chores', { '$select': 'Name,Active', '$expand': 'Tasks($expand=Process($select=Name))' })
        return (d.value ?? []).filter(c => !c.Name.startsWith('}')).map(c => ({
            name: c.Name, active: !!c.Active,
            processes: (c.Tasks ?? []).map(t => t.Process?.Name).filter(Boolean),
        }))
    }

    async updateChore(name, data) {
        // TM1 v11 APPENDS the Tasks in a PATCH instead of replacing them (tested Nov 2026 — every
        // Chore Editor save duplicated the steps). So when the steps are being saved, remove the
        // existing ones first (highest step first), then PATCH the full list.
        if (Array.isArray(data?.Tasks)) {
            const tasks = (await this.get(`Chores('${odataKey(name)}')/Tasks`, { '$select': 'Step' })).value ?? []
            for (const t of tasks.map(x => x.Step).sort((a, b) => b - a)) {
                await this.delete(`Chores('${odataKey(name)}')/Tasks(${t})`)
            }
        }
        return this.patch(`Chores('${odataKey(name)}')`, data)
    }

    async createChore(data) {
        // One path for every caller (the chore route, the editor, any agent): TM1
        // wants the task's process as an entity bind and the parameter counts to
        // match, so the body is normalised here rather than in each caller.
        const { toCreateChoreBody } = require('./chore-payload')
        const names = new Set((data?.Tasks ?? []).map(t => t?.Process?.Name ?? t?.ProcessName ?? null).filter(Boolean))
        const defs = new Map()
        for (const name of names) {
            try { defs.set(name, await this.getProcess(name)) } catch { /* let TM1 report it */ }
        }
        return this.post('Chores', toCreateChoreBody(data, (n) => defs.get(n) ?? null))
    }

    async executeChore(name) {
        return this.post(`Chores('${odataKey(name)}')/tm1.Execute`, {})
    }

    // ── Subset usage scan ─────────────────────────────────────────────────────

    async scanSubsetUsage(dim, subsetName, hierarchy = dim) {
        const cubeUsage = []
        const tiUsage   = []
        const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const safeSubset = esc(subsetName)
        const safeDim    = esc(dim)
        const safeHier   = esc(hierarchy)

        // 1. Scan cube views
        const cubes = await this.getCubes()
        for (const cube of cubes) {
            const views = await this.getViews(cube)
            for (const { name: view } of views) {
                try {
                    const base = await this.getView(cube, view)
                    if (!base) continue
                    // MDX views: look for the subset in the query text
                    if (base['@odata.type']?.includes('MDXView')) {
                        const mdx = base.MDX ?? ''
                        if (!mdx) continue
                        if (hierarchy !== dim && !new RegExp(`\\[${safeDim}\\]\\s*\\.\\s*\\[${safeHier}\\]`, 'i').test(mdx)) continue
                        const usesSubset =
                            new RegExp(`TM1SubsetToSet\\s*\\([^)]*['"]?${safeSubset}`, 'i').test(mdx) ||
                            new RegExp(`\\[${safeDim}\\]\\s*\\.\\s*\\[${safeSubset}\\]`, 'i').test(mdx)
                        if (usesSubset) cubeUsage.push({ cube, view, axis: 'MDX' })
                        continue
                    }
                    // Native view: placement-level Subset is only reliable when the
                    // placement collection is expanded; getView alone never reports it.
                    const full = await this.getViewWithSubsets(cube, view)
                    for (const [axis, placements] of [['Rows', full?._rows], ['Columns', full?._columns], ['Titles', full?._titles]]) {
                        for (const p of placements ?? []) {
                            if (p.subset !== subsetName || p.dimension !== dim) continue
                            // a native view can't carry an alternate hierarchy
                            if (hierarchy !== dim) continue
                            cubeUsage.push({ cube, view, axis })
                        }
                    }
                } catch { /* skip inaccessible views */ }
            }
        }

        // 2. Scan TI processes
        const processes = await this.getProcesses()
        for (const proc of processes) {
            try {
                const p = await this.getProcess(proc)
                const code = [
                    p.PrologProcedure   ?? '',
                    p.MetadataProcedure ?? '',
                    p.DataProcedure     ?? '',
                    p.EpilogProcedure   ?? '',
                ].join('\n')
                // Quick string test first (TM1 names are case-insensitive)
                if (!code.toLowerCase().includes(subsetName.toLowerCase())) continue
                // Check multiple usage patterns
                const patterns = [
                    // Direct subset functions: SubsetCreate, SubsetDelete, SubsetGet, etc.
                    new RegExp(`Subset[^\\s(]*\\s*\\([^)]*['"]?${safeSubset}['"]?`, 'i'),
                    // View functions referencing subset
                    new RegExp(`View[^\\s(]*\\s*\\([^)]*['"]?${safeSubset}['"]?`, 'i'),
                    // Dimension + subset as separate args
                    new RegExp(`['"]?${safeDim}['"]?,\\s*['"]?${safeSubset}['"]?`, 'i'),
                    // MDX subset reference: [Dim].[Subset] or [Dim].[Dim].[Subset]
                    new RegExp(`\\[${safeDim}\\]\\s*\\.\\s*\\[${safeSubset}\\]`, 'i'),
                    // TM1SubsetToSet
                    new RegExp(`TM1SubsetToSet\\s*\\([^)]*['"]?${safeSubset}['"]?`, 'i'),
                    // ViewCreateByMDX containing subset name anywhere in MDX
                    new RegExp(`ViewCreateByMDX[^;]*${safeSubset}`, 'is'),
                    // CellClearView or similar using subset
                    new RegExp(`CellClear[^;]*${safeSubset}`, 'is'),
                ]
                const matched = patterns.some(rx => rx.test(code))
                if (matched) {
                    tiUsage.push({ process: proc })
                }
            } catch { /* skip inaccessible processes */ }
        }

        return { cubes: cubeUsage, processes: tiUsage }
    }

    async scanViewUsage(cube, viewName) {
        const tiUsage   = []
        const viewUsage = []
        const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const safeView = esc(viewName)
        const safeCube = esc(cube)

        // 1. Scan TI processes
        const processes = await this.getProcesses()
        for (const proc of processes) {
            try {
                const p = await this.getProcess(proc)
                const code = [
                    p.PrologProcedure   ?? '',
                    p.MetadataProcedure ?? '',
                    p.DataProcedure     ?? '',
                    p.EpilogProcedure   ?? '',
                ].join('\n')
                if (!code.includes(viewName)) continue
                const patterns = [
                    new RegExp(`View(?:Create|Delete|Exists|ZeroOut|Apply|Construct|Export|Import)[^;\\n]*['"]${safeView}['"]`, 'i'),
                    new RegExp(`ViewCreateByMDX[^;\\n]*['"]${safeView}['"]`, 'i'),
                    new RegExp(`ViewAdd(?:Row|Col|Sup)|ViewDimensionSet|ViewSubsetAssign[^;\\n]*['"]${safeView}['"]`, 'i'),
                    new RegExp(`Cell(?:Get|Put|Clear|Zero)View[^;\\n]*['"]${safeView}['"]`, 'i'),
                    new RegExp(`['"]${safeCube}['"][^;\\n]*['"]${safeView}['"]`, 'i'),
                    new RegExp(`['"]${safeView}['"][^;\\n]*['"]${safeCube}['"]`, 'i'),
                ]
                if (patterns.some(rx => rx.test(code))) {
                    tiUsage.push({ process: proc })
                }
            } catch { /* skip inaccessible */ }
        }

        // 2. Scan MDX views across all cubes for text references
        const cubes = await this.getCubes()
        for (const c of cubes) {
            const views = await this.getViews(c)
            for (const vMeta of views) {
                if (c === cube && vMeta.name === viewName) continue
                if (vMeta.type !== 'mdx') continue
                try {
                    const vDef = await this.getView(c, vMeta.name)
                    if (vDef?.MDX?.includes(viewName)) {
                        viewUsage.push({ cube: c, view: vMeta.name })
                    }
                } catch { /* skip */ }
            }
        }

        return { processes: tiUsage, views: viewUsage }
    }

    async scanDimensionUsage(dim) {
        const cubes = await this.getCubesForDimension(dim)
        const tiUsage = []
        const processes = await this.getProcesses()
        for (const proc of processes) {
            try {
                const p = await this.getProcess(proc)
                const code = [p.PrologProcedure ?? '', p.MetadataProcedure ?? '', p.DataProcedure ?? '', p.EpilogProcedure ?? ''].join('\n')
                if (code.includes(dim)) tiUsage.push({ process: proc })
            } catch { /* skip */ }
        }
        return { cubes, processes: tiUsage }
    }

    async scanCubeUsage(cube) {
        const tiUsage = []
        const processes = await this.getProcesses()
        for (const proc of processes) {
            try {
                const p = await this.getProcess(proc)
                const code = [p.PrologProcedure ?? '', p.MetadataProcedure ?? '', p.DataProcedure ?? '', p.EpilogProcedure ?? ''].join('\n')
                if (code.includes(cube)) tiUsage.push({ process: proc })
            } catch { /* skip */ }
        }
        return { processes: tiUsage }
    }

    async scanProcessUsage(processName) {
        const choreUsage = []
        const chores = await this.getChores()
        for (const choreName of chores) {
            try {
                const chore = await this.getChore(choreName)
                if ((chore.Tasks ?? chore.Steps ?? []).some(s => s.Process?.Name === processName)) {
                    choreUsage.push({ chore: choreName })
                }
            } catch { /* skip */ }
        }
        return { chores: choreUsage }
    }

    // ── Pre-delete element check ──────────────────────────────────────────────

    async preDeleteElementCheck(dim, element, hierarchy = dim) {
        const blockers = []
        const warnings = []
        const info     = []
        const esc      = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const safeEl   = esc(element)
        const elRx     = new RegExp(`['"]${safeEl}['"]`, 'i')

        // 1. Cubes using this dimension — check for data (BLOCKER)
        const cubeNames = await this.getCubesForDimension(dim)
        await Promise.all(cubeNames.map(async cubeName => {
            try {
                const hasData = await this._checkElementHasData(cubeName, dim, hierarchy, element)
                if (hasData) blockers.push({
                    type: 'data', cube: cubeName,
                    message: `"${element}" has data in "${cubeName}" — zero out before deleting`,
                })
            } catch { /* skip unreadable cubes */ }
        }))

        // 2. TI process scan — creates element (BLOCKER) or references it (WARNING)
        const processNames = await this.getProcesses()
        await Promise.all(processNames.map(async procName => {
            try {
                const p = await this.getProcess(procName)
                const sections = {
                    Prolog:   p.PrologProcedure                              ?? '',
                    Metadata: p.MetaDataProcedure ?? p.MetadataProcedure    ?? '',
                    Data:     p.DataProcedure                                ?? '',
                    Epilog:   p.EpilogProcedure                              ?? '',
                }
                const allCode = Object.values(sections).join('\n')
                if (!allCode.includes(element)) return
                for (const [section, code] of Object.entries(sections)) {
                    code.split('\n').forEach((line, i) => {
                        const t = line.trim()
                        if (!t.includes(element) || t.startsWith('#')) return
                        if (!elRx.test(t)) return
                        if (/DimensionElement(?:Insert|Create|ComponentAdd)/i.test(t)) {
                            blockers.push({
                                type: 'ti_creates', process: procName, section, line: i + 1, code: t,
                                message: `Process "${procName}" (${section} line ${i + 1}) creates "${element}" — will be recreated on next run`,
                            })
                        } else {
                            warnings.push({
                                type: 'ti_reference', process: procName, section, line: i + 1, code: t,
                                message: `Process "${procName}" (${section} line ${i + 1}) references "${element}"`,
                            })
                        }
                    })
                }
            } catch { /* skip inaccessible */ }
        }))

        // 3. Rules scan on cubes using this dimension (WARNING)
        await Promise.all(cubeNames.map(async cubeName => {
            try {
                const cube  = await this.getCube(cubeName)
                const rules = cube.Rules ?? ''
                if (!rules.includes(element)) return
                rules.split('\n').forEach((line, i) => {
                    const t = line.trim()
                    if (!t.includes(element) || t.startsWith('#') || t.startsWith('//')) return
                    if (elRx.test(t)) warnings.push({
                        type: 'rules_reference', cube: cubeName, line: i + 1, code: t,
                        message: `Rules on "${cubeName}" (line ${i + 1}) reference "${element}"`,
                    })
                })
            } catch { /* skip */ }
        }))

        // 4. Subset check — MDX subsets referencing element (WARNING), static count (INFO)
        try {
            const subsets = await this.getSubsets(dim, hierarchy)
            let staticCount = 0
            for (const s of subsets) {
                if (s.Expression) {
                    if (s.Expression.includes(element)) warnings.push({
                        type: 'subset_mdx', subset: s.Name,
                        message: `MDX subset "${s.Name}" expression references "${element}" — update the expression`,
                    })
                } else {
                    staticCount++
                }
            }
            if (staticCount > 0) info.push({
                type: 'subset_static',
                message: `${staticCount} static subset(s) on "${dim}" — TM1 removes "${element}" from them automatically`,
            })
        } catch { /* skip */ }

        return { blockers, warnings, info, can_delete: blockers.length === 0 }
    }

    async _checkElementHasData(cubeName, dimName, hierarchy, elementName) {
        const cube      = await this.getCube(cubeName)
        const dims      = (cube.Dimensions ?? []).map(d => d.Name)
        const otherDims = dims.filter(d => d !== dimName)
        if (!otherDims.length) return false

        let colExpr = `{TM1FILTERBYLEVEL({TM1SUBSETALL([${otherDims[0]}].[${otherDims[0]}])}, 0)}`
        for (let i = 1; i < otherDims.length; i++) {
            const d = otherDims[i]
            colExpr = `CROSSJOIN(${colExpr}, {TM1FILTERBYLEVEL({TM1SUBSETALL([${d}].[${d}])}, 0)})`
        }
        const mdx = [
            `SELECT NON EMPTY ${colExpr} ON COLUMNS,`,
            `  NON EMPTY {[${dimName}].[${hierarchy}].[${elementName}]} ON ROWS`,
            `FROM [${cubeName}]`,
        ].join('\n')

        try {
            const result  = await this.executeMDX(mdx, 1)
            const rowAxis = result.Axes?.find(a => a.Ordinal === 1)
            return (rowAxis?.Tuples?.length ?? 0) > 0
        } catch {
            return false
        }
    }

    // ── Subsets ───────────────────────────────────────────────────────────────

    async getSubsets(dim, hierarchy = dim) {
        const d = await this.get(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Subsets`,
            { '$select': 'Name,Expression' }
        )
        return (d.value ?? []).filter(s => !s.Name.startsWith('}'))
    }

    async getSubset(dim, name, hierarchy = dim) {
        return this.get(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Subsets('${odataKey(name)}')`,
            { '$select': 'Name,Expression' }
        )
    }

    async saveSubset(dim, name, mdx, hierarchy = dim) {
        const body = { '@odata.type': '#ibm.tm1.api.v1.MDXSubset', Name: name, Expression: mdx, Hierarchy: { Name: hierarchy, Dimension: { Name: dim } } }
        try {
            await this.patch(
                `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Subsets('${odataKey(name)}')`,
                body
            )
        } catch (e) {
            if (e.response?.status === 404) {
                await this.post(`Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Subsets`, body)
            } else throw e
        }
    }

    async previewMDX(dim, mdx, limit = 100, hierarchy = dim) {
        // Primary: ExecuteMDXSetExpression — single call, no subset created
        try {
            const expand = `Tuples($expand=Members($select=Name,Type);$top=${limit})`
            const d = await this.post(`ExecuteMDXSetExpression?$expand=${expand}`, { MDX: mdx })
            const tuples = d.Tuples ?? d.value ?? []
            return tuples.map(t => {
                const m = t.Members?.[0] ?? {}
                return { name: m.Name, type: m.Type ?? 'Numeric' }
            }).filter(e => e.name)
        } catch {
            // Fallback: session subset (auto-expires, no cleanup risk)
            const created = await this.post(
                `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/tm1.CreateSessionSubset`,
                { Subset: { Expression: mdx } }
            )
            const id = created?.Name ?? created?.ID
            if (!id) throw new Error('Session subset creation returned no ID')
            const d = await this.get(
                `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/SessionSubsets('${odataKey(id)}')/Elements`,
                { '$select': 'Name,Type', '$top': limit }
            )
            return (d.value ?? []).map(e => ({ name: e.Name, type: e.Type }))
        }
    }

    // ── Views ─────────────────────────────────────────────────────────────────

    async getViews(cube) {
        const d = await this.get(`Cubes('${odataKey(cube)}')/Views`)
return (d.value ?? [])
            .filter(r => !r.Name.startsWith('}'))
            .map(r => ({
                name: r.Name,
                type: r['@odata.type']?.includes('MDXView') ? 'mdx' : 'native',
            }))
    }

    async getView(cube, name) {
        try {
            return await this.get(`Cubes('${odataKey(cube)}')/Views('${odataKey(name)}')`)
        } catch (e) {
            if (e.response?.status === 404) return null
            throw e
        }
    }

    async getViewWithSubsets(cube, name) {
        const result = await this._getViewWithSubsetsRaw(cube, name)
        if (result) await this._resolveAxisDimensions(cube, result)
        return result
    }

    // A placement bound to a NAMED subset never reports its own parent dimension
    // (the API omits it), and a STATIC named subset has no Expression to parse a
    // dimension out of either -- so every consumer of getViewWithSubsets used to
    // see dimension: null for these axes. That bug was silently baked into every
    // baseline seeded for a view like this (dimension: null -> axesDiffNote's
    // "[] -> [RealDim]") and made every future drift check on it a false positive.
    // Resolve it once here, for every caller, instead of packager.js's one-off
    // per-call workaround (removed — this replaces it).
    async _resolveAxisDimensions(cube, vws) {
        const axes = [...(vws._rows ?? []), ...(vws._columns ?? []), ...(vws._titles ?? [])]
        const unresolved = axes.filter(a => a.subset && !a.dimension)
        if (!unresolved.length) return
        const cubeMeta = await this.getCube(cube).catch(() => null)
        const cubeDims = (cubeMeta?.Dimensions ?? []).map(d => d.Name ?? d)
        const cache = new Map()
        for (const axis of unresolved) {
            if (!cache.has(axis.subset)) {
                let found = null
                for (const d of cubeDims) {
                    if (await this.getSubset(d, axis.subset).catch(() => null)) { found = d; break }
                }
                cache.set(axis.subset, found)
            }
            axis.dimension = cache.get(axis.subset)
        }
    }

    async _getViewWithSubsetsRaw(cube, name) {
        const getSubset = (placements) => {
            if (!placements) return []
            return placements.map(p => {
                const expr = p.Subset?.Expression
                // Extract dimension name from Expression if placement-level props are missing
                // Handles: {[Dim].[Hier]...} and TM1SubsetAll([Dim].[Hier]...)
                const dimFromExpr = expr ? (expr.match(/\[([^\]]+)\]/)?.[1] ?? null) : null
                const hasNamedSubset = !!(p.SubsetName ?? (p.Subset?.Name || null))
                const axis = {
                    dimension: p.DimensionName ?? p.Name ?? dimFromExpr,
                    subset:    p.SubsetName ?? (p.Subset?.Name || null),
                    memberSet: !hasNamedSubset && /^TM1SubsetAll\(/i.test(expr ?? '') ? 'all'
                             : !hasNamedSubset && /^TM1FILTERBYLEVEL\s*\(/i.test(expr ?? '') ? 'leaf'
                             : null,
                    members:   !hasNamedSubset ? this._extractMembersFromExpression(expr) : null,
                }
                // An axis that resolved to nothing at all — no named subset, no
                // memberSet, no member list, and (title check) no single member —
                // means the read failed, NOT "all members". Flag it so the
                // packager refuses to ship a view it couldn't read.
                if (!axis.subset && !axis.memberSet && !(axis.members?.length) && !p.Members?.length && !p.Subset?.Expression) {
                    axis._unresolved = true
                }
                return axis
            })
        }
        // Try expanding Subset within each placement collection (most reliable)
        try {
            const [rowsRes, colsRes, titlesRes, base] = await Promise.all([
                this.get(`Cubes('${odataKey(cube)}')/Views('${odataKey(name)}')/Rows?%24expand=Subset`),
                this.get(`Cubes('${odataKey(cube)}')/Views('${odataKey(name)}')/Columns?%24expand=Subset`),
                this.get(`Cubes('${odataKey(cube)}')/Views('${odataKey(name)}')/Titles?%24expand=Subset`),
                this.getView(cube, name).catch(() => null),
            ])
            const rows    = getSubset(rowsRes.value)
            const columns = getSubset(colsRes.value)
            const titles  = getSubset(titlesRes.value)
            return {
                _rows: rows, _columns: columns, _titles: titles, '@odata.type': 'NativeView',
                SuppressEmptyRows:    base?.SuppressEmptyRows    ?? false,
                SuppressEmptyColumns: base?.SuppressEmptyColumns ?? false,
            }
        } catch (e) {
            console.log('[getViewWithSubsets] placement expand failed:', e.message)
        }
        // Try direct entity with $expand
        try {
            const view = await this.get(`Cubes('${odataKey(cube)}')/Views('${odataKey(name)}')`, { '$expand': 'Rows,Columns,Titles' })
            if (view) {
                return { ...view, _rows: getSubset(view.Rows), _columns: getSubset(view.Columns), _titles: getSubset(view.Titles) }
            }
        } catch { /* try the collection endpoint */ }
        // Try collection endpoint with $expand
        try {
            const d = await this.get(`Cubes('${odataKey(cube)}')/Views`, { '$expand': 'Rows,Columns,Titles' })
            const view = (d.value ?? []).find(v => v.Name === name)
            if (view) {
                return { ...view, _rows: getSubset(view.Rows), _columns: getSubset(view.Columns), _titles: getSubset(view.Titles) }
            }
        } catch { /* try the basic view */ }
        // Basic fallback
        const basic = await this.getView(cube, name)
        if (basic) {
            // Try fetching placements separately (may not have Subset expanded)
            try {
                const [rr, cr] = await Promise.all([
                    this.get(`Cubes('${odataKey(cube)}')/Views('${odataKey(name)}')/Rows`),
                    this.get(`Cubes('${odataKey(cube)}')/Views('${odataKey(name)}')/Columns`),
                ])
                return { ...basic, _rows: getSubset(rr.value), _columns: getSubset(cr.value), _titles: [] }
            } catch { /* keep the basic view */ }
        }
        return basic
    }

    _extractMembersFromExpression(expr) {
        return extractMembersFromExpression(expr)
    }

    async getSubsetElements(dim, name, hierarchy = dim) {
        const TYPE = { Numeric: 'N', Consolidated: 'C', String: 'S', N: 'N', C: 'C', S: 'S', 1: 'N', 2: 'S', 3: 'C' }
        const d = await this.get(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Subsets('${odataKey(name)}')/Elements`,
            { '$select': 'Name,Type,Level' }
        )
        return (d.value ?? []).map(e => ({ name: e.Name, type: TYPE[e.Type] ?? e.Type, level: e.Level }))
    }

    async saveStaticSubset(dim, name, elements, hierarchy = dim) {
        const e = s => String(s).replace(/'/g, "''")
        const els = (elements ?? []).map(x => x?.Name ?? x?.name ?? x).filter(Boolean)

        // Does it already exist?
        const existing = await this.get(
            `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Subsets('${odataKey(name)}')`,
            { '$select': 'Name' }
        ).then(s => !!s?.Name).catch(() => false)

        if (!existing) {
            // Fresh POST — Elements@odata.bind on a new subset has nothing to append to.
            await this.post(`Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Subsets`, {
                '@odata.type': '#ibm.tm1.api.v1.StaticSubset',
                Name: name,
                Hierarchy: { Name: hierarchy, Dimension: { Name: dim } },
                'Elements@odata.bind': els.map(el =>
                    `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(hierarchy)}')/Elements('${odataKey(el)}')`),
            })
            return
        }

        // Exists — on v11 a PATCH of Elements@odata.bind APPENDS, it never replaces.
        // Rebuild in place via a TI (SubsetDeleteAllElements + ordered insert); the
        // subset object identity is preserved so views referencing it keep working.
        const code = [
            `SubsetDeleteAllElements('${e(dim)}', '${e(name)}');`,
            ...els.map((el, i) =>
                `IF( DIMIX('${e(dim)}', '${e(el)}') > 0 );`
                + ` SubsetElementInsert('${e(dim)}', '${e(name)}', '${e(el)}', ${i + 1}); ENDIF;`),
        ].join('\n')
        await this._runTI(code)
    }

    async saveView(cube, name, mdx) {
        const body = { MDX: mdx }
        try {
            await this.patch(`Cubes('${odataKey(cube)}')/Views('${odataKey(name)}')`, body)
        } catch (e) {
            if (e.response?.status === 404) {
                await this.post(`Cubes('${odataKey(cube)}')/Views`, {
                    '@odata.type': '#ibm.tm1.api.v1.MDXView',
                    Name: name,
                    MDX: mdx,
                })
            } else throw e
        }
    }

    async _defaultMember(dim) {
        const d = await this.get(`Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(dim)}')/DefaultMember`, { '$select': 'Name' })
        return d?.Name
    }

    async saveNativeView(cube, name, { rows, columns, titles, suppressEmptyRows, suppressEmptyColumns, formatString }) {
        const esc = s => String(s).replace(/'/g, "''")
        const hierBind = dim => `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(dim)}')`

        // Ensure all cube dimensions are placed on an axis
        const cubeInfo = await this.getCube(cube)
        const allDims = (cubeInfo?.Dimensions ?? []).map(d => d.Name)
        const placedDims = new Set([...rows, ...columns, ...titles].map(a => a.dimension ?? a))
        const missingDims = allDims.filter(d => !placedDims.has(d))
        if (missingDims.length) {
            const defaultMembers = await Promise.all(missingDims.map(d =>
                this._defaultMember(d).then(name => ({ dimension: d, member: name ?? '' }))
            ))
            titles = [...titles, ...defaultMembers]
        }

        const buildSubsetRef = a => {
            const dim = a.dimension ?? a
            if (a.subset) {
                return { 'Subset@odata.bind': `${hierBind(dim)}/Subsets('${odataKey(a.subset)}')` }
            }
            const hier = `[${dim}].[${dim}]`
            let expression
            if (a.customExpr) {
                expression = a.customExpr
            } else if (a.memberSet === 'leaf') {
                expression = `TM1FILTERBYLEVEL({${hier}.Members}, 0)`
            } else if (a.memberSet === 'root') {
                expression = `{${hier}.DefaultMember}`
            } else if (a.members?.length) {
                expression = `{${a.members.map(m => `${hier}.[${esc(m)}]`).join(', ')}}`
            } else if (a.member) {
                expression = `{${hier}.[${esc(a.member)}]}`
            } else {
                expression = `TM1SubsetAll(${hier})`
            }
            return {
                Subset: {
                    Expression: expression,
                    'Hierarchy@odata.bind': hierBind(dim),
                },
            }
        }

        const buildAxis = dims => dims.map(buildSubsetRef)
        // A title MUST carry a resolved Selected member — a member-less title exports
        // "Selected": null and breaks TM1's Git round-trip (pull rejects the view).
        // When no member was given, resolve the hierarchy's default member for the
        // Selected ONLY — the title's subset stays exactly as the user set it (e.g.
        // TM1SubsetAll for "all members"), so the title dropdown keeps every member.
        // Block the save if it can't be resolved rather than create a view that
        // breaks the pull.
        const buildTitle = async a => {
            const dim = a.dimension ?? a
            let member = a.member
            if (!member) {
                member = await this._defaultMember(dim)
                if (!member) {
                    throw new Error(
                        `Cannot save view: title on dimension "${dim}" has no selected member and its default member could not be resolved. ` +
                        `Give the title an explicit member, or fix the dimension's default member.`
                    )
                }
            }
            return {
                ...buildSubsetRef(a),
                'Selected@odata.bind': `${hierBind(dim)}/Elements('${odataKey(member)}')`,
            }
        }

        // PATCH — only axis payload, no odata.type or Name
        const patchBody = {
            Columns: buildAxis(columns),
            Rows:    buildAxis(rows),
            Titles:  await Promise.all(titles.map(buildTitle)),
        }
        // POST — full NativeView payload with odata.type and Name
        const postBody = {
            '@odata.type': '#ibm.tm1.api.v1.NativeView',
            Name: name,
            SuppressEmptyRows:    !!suppressEmptyRows,
            SuppressEmptyColumns: !!suppressEmptyColumns,
            ...(typeof formatString === 'string' ? { FormatString: formatString } : {}),
            ...patchBody,
        }
        // Delete existing view (regardless of type) then create fresh native view
        try { await this.deleteView(cube, name) } catch { /* no previous view */ }
        await this.post(`Cubes('${odataKey(cube)}')/Views`, postBody)
    }

    async executeMDX(mdx, maxCells = 50_000) {
        const { ID } = await this.post('ExecuteMDX', { MDX: mdx })
        return this._readCellset(ID, maxCells, 'Ordinal,Value,FormattedValue,Updateable,RuleDerived,Consolidated')
    }

    async executeView(cube, view, maxCells = 50_000) {
        const viewDef = await this.get(`Cubes('${odataKey(cube)}')/Views('${odataKey(view)}')`)
        const { ID }  = await this.post(`Cubes('${odataKey(cube)}')/Views('${odataKey(view)}')/tm1.Execute`, {})
        const res = await this._readCellset(ID, maxCells, 'Ordinal,Value,FormattedValue,Updateable')
        return { ...res, ViewType: viewDef?.['@odata.type'] ?? null }
    }

    // Reads a cellset's first maxCells cells and the axis labels those cells need, then deletes it.
    // The axis sizes come first, so a capped read of a huge query does not download every row label
    // (millions on a production cube) just to use the first few hundred. See axisTupleTop.
    async _readCellset(ID, maxCells, cellSelect) {
        try {
            const [sizes, cellData] = await Promise.all([
                this.get(`Cellsets('${ID}')/Axes`, { '$select': 'Ordinal,Cardinality' }).catch(() => null),
                this.get(`Cellsets('${ID}')/Cells`, { '$select': cellSelect, '$top': maxCells }),
            ])
            const top = axisTupleTop(sizes?.value, maxCells)
            const members = 'Members($select=Name,UniqueName,Type)'
            const axisData = await this.get(`Cellsets('${ID}')/Axes`, {
                '$expand': top == null ? `Tuples($expand=${members})` : `Tuples($top=${top};$expand=${members})`,
            })
            const cells = cellData.value
            const totalCells = cellsetSize(sizes?.value ?? axisData.value)
            return { Axes: axisData.value, Cells: cells, totalCells, truncated: isTruncated(cells.length, totalCells, maxCells) }
        } finally {
            try { await this.delete(`Cellsets('${ID}')`) } catch { /* best-effort cleanup */ }
        }
    }

    // The first records a TI process gets from a cube-view datasource: one per non-empty cell, its
    // coordinates (row, column and title members) plus the value. Reads only the first cells and tuples,
    // so a huge source view doesn't have to come back whole.
    async previewViewRecords(cube, view, limit = 20) {
        const { ID } = await this.post(`Cubes('${odataKey(cube)}')/Views('${odataKey(view)}')/tm1.Execute`, {})
        try {
            const [axisData, cellData] = await Promise.all([
                this.get(`Cellsets('${ID}')/Axes`, { '$select': 'Ordinal,Cardinality', '$expand': 'Hierarchies($select=Name),Tuples($top=2000;$expand=Members($select=Name))' }),
                this.get(`Cellsets('${ID}')/Cells`, { '$select': 'Ordinal,Value', '$top': 2000 }),
            ])
            const axes = [...axisData.value].sort((a, b) => a.Ordinal - b.Ordinal)
            const [cols, rows, titles] = [axes[0], axes[1], axes[2]]
            const names = ax => (ax?.Hierarchies ?? []).map(h => h.Name)
            const mems  = (ax, i) => (ax?.Tuples?.[i]?.Members ?? []).map(m => m.Name)
            const colCard = cols?.Cardinality || 1
            const records = []
            for (const c of cellData.value) {
                if (c.Value == null || c.Value === '' || c.Value === 0) continue
                const ri = Math.floor(c.Ordinal / colCard), ci = c.Ordinal % colCard
                if (rows && !rows.Tuples?.[ri]) break
                records.push([...mems(rows, ri), ...mems(cols, ci), ...mems(titles, 0), c.Value])
                if (records.length >= limit) break
            }
            return {
                columns: [...names(rows), ...names(cols), ...names(titles), 'Value'],
                rows: records,
                viewRows: rows?.Cardinality ?? 1,
            }
        } finally {
            try { await this.delete(`Cellsets('${ID}')`) } catch { /* best-effort cleanup */ }
        }
    }

    // ── Cell write ────────────────────────────────────────────────────────────

    // dimElemPairs: [{ dim, element }, ...] — one entry per cube dimension, in order
    async writeCellValue(cube, dimElemPairs, value) {
        const body = {
            Cells: [{
                'Tuple@odata.bind': dimElemPairs.map(({ dim, element }) =>
                    `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(dim)}')/Elements('${odataKey(element)}')`
                ),
            }],
            Value: value,
        }
        return this.post(`Cubes('${odataKey(cube)}')/tm1.Update`, body)
    }

    // ── Cell annotations ──────────────────────────────────────────────────────

    // Cell notes (TM1 annotations). A note belongs to its cell through
    // DimensionalContext (one member per cube dimension) and to its cube through
    // ApplicationContext — the TM1 v11 / v12 REST shape (Tuple is not a property).
    // Returned in a stable shape: { ID, Text, Author, TimeStamp, Tuple: [member] }.
    async getAnnotations(cube) {
        const d = await this.get(`Cubes('${odataKey(cube)}')/Annotations`, {
            '$select':  'ID,Text,Creator,Created,LastUpdated',
            '$expand':  'DimensionalContext($select=Name;$expand=Hierarchy($select=Name;$expand=Dimension($select=Name)))',
            '$top':     500,
        })
        return (d.value ?? [])
            .map(a => ({ ID: a.ID, Text: a.Text, Author: a.Creator, TimeStamp: a.LastUpdated ?? a.Created, Tuple: a.DimensionalContext ?? [] }))
            .sort((a, b) => String(b.TimeStamp).localeCompare(String(a.TimeStamp)))
    }

    async addAnnotation(cube, dimElemPairs, text) {
        return this.post('Annotations', {
            Text: text,
            ApplicationContext: [{ 'Facet@odata.bind': "ApplicationContextFacets('}Cubes')", Value: cube }],
            'DimensionalContext@odata.bind': dimElemPairs.map(({ dim, element }) =>
                `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(dim)}')/Members('${odataKey(element)}')`
            ),
            objectName: cube,
            commentValue: text,
            commentType: 'ANNOTATION',
            commentLocation: dimElemPairs.map(p => p.element).join(','),
        })
    }

    async createCube(name, dims) {
        return this.post('Cubes', {
            Name: name,
            'Dimensions@odata.bind': dims.map(d => `Dimensions('${odataKey(d)}')`),
        })
    }

    // ── Jobs ──────────────────────────────────────────────────────────────────

    async getJobs() {
        const d = await this.get('Jobs', { '$expand': '*' })
        return d.value ?? []
    }

    async cancelJob(id) {
        return this.post(`Jobs('${odataKey(id)}')/tm1.Cancel`, {})
    }

    // ── Bulk cell write ───────────────────────────────────────────────────────

    // updates: [{ dimElemPairs: [{dim, element}, ...], value }, ...]
    async updateCells(cube, updates) {
        const body = {
            Updates: updates.map(u => ({
                'Tuple@odata.bind': u.dimElemPairs.map(({ dim, element }) =>
                    `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(dim)}')/Elements('${odataKey(element)}')`
                ),
                Value: u.value,
            })),
        }
        return this.post(`Cubes('${odataKey(cube)}')/tm1.UpdateCells`, body)
    }

    // ── Cell calculation trace ────────────────────────────────────────────────

    // dimElemPairs: [{ dim, element }, ...] — one per cube dimension in order
    async traceCellCalculation(cube, dimElemPairs) {
        const select = 'Type,Value,Statements,Components/Type,Components/Value,Components/Statements,Components/Components/Value'
        const expand = [
            'Components/Cube($select=Name)',
            'Components/Tuple($select=Name,Type,UniqueName;$expand=Hierarchy($expand=Dimension))',
            'Tuple($select=Name,Type,UniqueName;$expand=Hierarchy($expand=Dimension))',
        ].join(',')
        return this.post(
            `Cubes('${odataKey(cube)}')/tm1.TraceCellCalculation?$select=${select}&$expand=${expand}`,
            {
                'Tuple@odata.bind': dimElemPairs.map(({ dim, element }) =>
                    `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(dim)}')/Elements('${odataKey(element)}')`
                ),
            }
        )
    }

    // Scans TI sections for dead cube, dimension, and process references — runs after save
    async checkTIReferences(sections) {
        const warnings = []
        const allCode = Object.values(sections).join('\n')
        // Strip comment lines
        const stripped = allCode.split('\n').map(l => l.replace(/#.*$/, '')).join('\n')

        // Cell functions — the cube is the first arg of CellGet/CellIsUpdateable, but the SECOND of
        // CellPut/CellIncrement (the first is the value: CellPutS('closed', 'Cube', ...))
        const cubeFnRx = /\b(?:CellGet[NS]|CellIsUpdateable)\s*\(\s*['"]([^'"]+)['"]|\b(?:CellPut[NS]|CellIncrementN)\s*\(\s*(?:'(?:[^']|'')*'|"[^"]*"|[^,'"()]+(?:\([^()]*\))?)\s*,\s*['"]([^'"]+)['"]/gi
        // Dimension/element functions — first arg is dimension name
        const dimFnRx  = /\b(?:DimensionElement(?:Count|Index|Insert|ComponentAdd|PrincipalName|Type)?|DimensionSize|ElementAscend|ElementComponent(?:Count|Weight)?|ElementParent(?:Count|Name)?|ElementIndex|ElementIsAncestor|ElementIsParent|ElementIsLeaf|ElementFirstChild|ElementLastChild|ElementRoot|ElementLevel|ElementType|SubsetCreate|SubsetAll|SubsetGetSize|SubsetElementIndex|SubsetToMDX|ElementAttributeValue|AttributeElementSet|Dnlookup)\s*\(\s*['"]([^'"]+)['"]/gi
        // ProcessExecute — first arg is process name
        const procFnRx = /\bProcessExecute\s*\(\s*['"]([^'"]+)['"]/gi

        const foundCubes = new Set()
        const foundDims  = new Set()
        const foundProcs = new Set()
        let m
        while ((m = cubeFnRx.exec(stripped)) !== null) foundCubes.add(m[1] ?? m[2])
        while ((m = dimFnRx.exec(stripped))  !== null) foundDims.add(m[1])
        while ((m = procFnRx.exec(stripped)) !== null) foundProcs.add(m[1])

        if (!foundCubes.size && !foundDims.size && !foundProcs.size) return { warnings }

        const [allCubesRaw, allDims, allProcs] = await Promise.all([
            foundCubes.size ? this.get('Cubes',      { '$select': 'Name' }).then(d => (d.value ?? []).map(r => r.Name)) : Promise.resolve([]),
            foundDims.size  ? this.getDimensions()                                                                        : Promise.resolve([]),
            foundProcs.size ? this.getProcesses()                                                                         : Promise.resolve([]),
        ])

        const validCubes = new Set(allCubesRaw.map(n => n.toLowerCase()))
        const validDims  = new Set(allDims.map(n => n.toLowerCase()))
        const validProcs = new Set(allProcs.map(n => n.toLowerCase()))

        for (const name of foundCubes)
            if (!validCubes.has(name.toLowerCase()))
                warnings.push({ type: 'dead_cube',    name, message: `Cube "${name}" does not exist` })
        for (const name of foundDims)
            if (!validDims.has(name.toLowerCase()))
                warnings.push({ type: 'dead_dimension', name, message: `Dimension "${name}" does not exist` })
        for (const name of foundProcs)
            if (!validProcs.has(name.toLowerCase()))
                warnings.push({ type: 'dead_process',  name, message: `Process "${name}" does not exist` })

        return { warnings }
    }

    // Scans rules text for dead cube/dimension references — runs after save
    async checkRulesReferences(cube, rulesText) {
        const warnings = []
        // Strip comment lines so quoted strings in comments don't produce false positives
        const stripped = rulesText.split('\n').map(l => l.replace(/#.*$/, '')).join('\n')

        // DB-family (Rules-only cube-read functions): first arg is a cube name
        const cubeFnRx = /\b(?:DB|CELLVALUEN|CELLVALUES)\s*\(\s*['"]([^'"]+)['"]/gi
        // ATTR/DIM-family: first arg is a dimension name
        const dimFnRx  = /\b(?:ATTRS|ATTRN|ATTRL|DIMIX|DIMNM|DNLOOKUP)\s*\(\s*['"]([^'"]+)['"]/gi

        const foundCubes = new Set()
        const foundDims  = new Set()
        let m
        while ((m = cubeFnRx.exec(stripped)) !== null) foundCubes.add(m[1])
        while ((m = dimFnRx.exec(stripped))  !== null) foundDims.add(m[1])
        foundCubes.delete(cube) // self-reference is always valid

        if (!foundCubes.size && !foundDims.size) return { warnings }

        const [allCubesRaw, allDims] = await Promise.all([
            foundCubes.size ? this.get('Cubes', { '$select': 'Name' }).then(d => (d.value ?? []).map(r => r.Name)) : Promise.resolve([]),
            foundDims.size  ? this.getDimensions()                                                                  : Promise.resolve([]),
        ])

        const validCubes = new Set(allCubesRaw.map(n => n.toLowerCase()))
        const validDims  = new Set(allDims.map(n => n.toLowerCase()))

        for (const name of foundCubes) {
            if (!validCubes.has(name.toLowerCase()))
                warnings.push({ type: 'dead_cube', name, message: `Cube "${name}" does not exist` })
        }
        for (const name of foundDims) {
            if (!validDims.has(name.toLowerCase()))
                warnings.push({ type: 'dead_dimension', name, message: `Dimension "${name}" does not exist` })
        }
        return { warnings }
    }

    // dimElemPairs: [{ dim, element }, ...] — returns list of cells feeding this intersection
    async checkFeedersOfCell(cube, dimElemPairs) {
        const expand = [
            'Cube($select=Name)',
            'Tuple($select=Name;$expand=Hierarchy($select=Name;$expand=Dimension($select=Name)))',
        ].join(',')
        const d = await this.post(
            `Cubes('${odataKey(cube)}')/tm1.CheckFeedersOfCell?$expand=${expand}`,
            {
                'Tuple@odata.bind': dimElemPairs.map(({ dim, element }) =>
                    `Dimensions('${odataKey(dim)}')/Hierarchies('${odataKey(dim)}')/Elements('${odataKey(element)}')`
                ),
            }
        )
        return d.value ?? []
    }

    // ── Transaction log ───────────────────────────────────────────────────────

    // elements: array of element names in cube dimension order (nulls = unfiltered)
    //
    // TM1 filters by cube itself ($filter=Cube eq '…' — this used to fail only because
    // spaces were sent as '+'; core/odata-params sends %20). The tuple is matched here.
    // If a server still refuses the filter, fall back to reading the log and matching
    // cube + tuple here ($top returns from the OLDEST entry, so take the newest window).
    // Is this cube's transaction logging switched off? (}CubeProperties LOGGING = NO). Blank means
    // the server default (on). null when it can't be read — callers then just search.
    async getCubeLoggingOff(cube) {
        try {
            const mdx = `SELECT {[}CubeProperties].[LOGGING]} ON 0, {[}Cubes].[${String(cube).replace(/]/g, ']]')}]} ON 1 FROM [}CubeProperties]`
            const r = await this.post('ExecuteMDX?$expand=Cells($select=Value)', { MDX: mdx })
            return String(r?.Cells?.[0]?.Value ?? '').trim().toUpperCase() === 'NO'
        } catch { return null }
    }

    // Recent changes to a cube (optionally one cell), newest first.
    //
    // TM1 answers a TransactionLogEntries query by reading its log files on disk, and a query
    // cannot be cancelled once it starts. An open-ended "Cube eq X" read scanned the whole log
    // history and took minutes; the old fallback then started a second, unfiltered read of the
    // whole log on top, so a few clicks left half a dozen searches running (Nov 2026). Now:
    //   * only the last `days` days are read (TimeStamp filter), newest `top` rows;
    //   * no fallback search — if TM1 refuses or fails, the caller gets TM1's message;
    //   * server.js joins a repeat of the same search for the same user instead of starting another.
    async getTransactionLog(cube, { top = 200, elements = null, days = 7 } = {}) {
        const wantEls = Array.isArray(elements) ? elements : null
        const since   = new Date(Date.now() - Math.max(1, Number(days) || 7) * 86_400_000)
        since.setUTCHours(0, 0, 0, 0)   // whole days, so repeated clicks ask TM1 the same thing
        const rows = (await this.get('TransactionLogEntries', {
            '$filter':  `Cube eq '${odataLit(cube)}' and TimeStamp ge ${since.toISOString().replace('.000Z', 'Z')}`,
            '$orderby': 'TimeStamp desc',
            '$top':     5000,
        })).value ?? []
        const cubeLc = String(cube).toLowerCase()
        return rows
            .filter(e => (e.Cube ?? '').toLowerCase() === cubeLc)
            .filter(e => !wantEls || wantEls.every((el, i) => !el || (e.Tuple?.[i] ?? '') === el))
            .sort((a, b) => String(b.TimeStamp).localeCompare(String(a.TimeStamp)))
            .slice(0, top)
    }

    // ── Process error logs ────────────────────────────────────────────────────

    async getErrorLogFiles() {
        // TM1 v11: `LastUpdated` is not a property of ErrorLogFile — only `Filename`.
        const d = await this.get('ErrorLogFiles', { '$select': 'Filename' })
        return d.value ?? []
    }

    async getErrorLogContent(filename) {
        const d = await this.get(`ErrorLogFiles('${odataKey(filename)}')/Content`)
        return typeof d === 'string' ? d : (d?.value ?? '')
    }

    // ── File management ───────────────────────────────────────────────────────

    // pathParts: ['Files'] for root, ['Files','data'] for a subfolder (v12), or
    // ['Applications','Governance','Tests'] under the v11 Applications container.
    // v11 addresses documents by their '<name>.blob' id and reads/writes content
    // via /Document/Content; v12 addresses by name with /Content (see
    // docs/deploy/MODEL_OWNED_HISTORY_PLAN.md §7 for the live-verified v11 facts).
    _contentsPath(pathParts) {
        return pathParts.map(p => `Contents('${odataKey(p)}')`).join('/')
    }

    // Cached per client. Unknown/empty versions default to the v12 shape so
    // nothing changes for servers we can't identify.
    async _isV11() {
        if (this._v11 === undefined) {
            const v = await this.getProductVersion()
            const major = parseInt((String(v).trim().match(/^(\d+)/) ?? [])[1] ?? '', 10)
            this._v11 = major >= 11 && major < 12
        }
        return this._v11
    }

    // Address of a document entity: v11 = '<name>.blob' (the id is the name plus
    // a .blob suffix — it must sit inside the OData quotes), v12 = '<name>'.
    async _fileAddress(pathParts, name) {
        if (await this._isV11()) {
            return `${this._contentsPath(pathParts)}/Contents('${odataKey(name)}.blob')`
        }
        return `${this._contentsPath(pathParts)}/Contents('${odataKey(name)}')`
    }

    // Content endpoint of a document: v11 /Document/Content, v12 /Content.
    async _fileContentUrl(pathParts, name) {
        const addr = await this._fileAddress(pathParts, name)
        return (await this._isV11()) ? `${addr}/Document/Content` : `${addr}/Content`
    }

    async listFiles(pathParts = ['Files']) {
        const d = await this.get(`${this._contentsPath(pathParts)}/Contents`)
        return (d.value ?? []).map(item => ({
            name:     item.Name,
            isFolder: item['@odata.type']?.includes('Folder') ?? false,
            size:     item.Size ?? null,
        }))
    }

    async getFileContent(pathParts, name) {
        return this.get(await this._fileContentUrl(pathParts, name))
    }

    // Raw document content (a Buffer). The route streams it to the browser.
    async downloadFile(pathParts, name) {
        return this.get(await this._fileContentUrl(pathParts, name), {}, { binary: true })
    }

    async createFileDocument(pathParts, name) {
        return this.post(`${this._contentsPath(pathParts)}/Contents`, {
            '@odata.type': '#ibm.tm1.api.v1.Document',
            Name: name,
        })
    }

    async putFileContent(pathParts, name, buffer) {
        return this.put(
            await this._fileContentUrl(pathParts, name),
            buffer,
            'application/octet-stream'
        )
    }

    async deleteFile(pathParts, name) {
        return this.delete(await this._fileAddress(pathParts, name))
    }

    // Ensure a nested folder path exists, creating missing folders top-down.
    // pathParts e.g. ['Applications','Governance','Tests'] — the first element is
    // the existing container root ('Applications' on v11, 'Files' on v12) and is
    // never created. Folder names must not start with '}' (400 on v11).
    async ensureFolderPath(pathParts) {
        if (!pathParts?.length) return
        const walk = []
        for (const part of pathParts.slice(1)) {
            walk.push(part)
            const parent = [pathParts[0], ...walk.slice(0, -1)]
            const d = await this.get(`${this._contentsPath(parent)}/Contents`)
            const exists = (d.value ?? []).some(i =>
                i['@odata.type']?.includes('Folder') && i.Name === part)
            if (!exists) {
                await this.post(`${this._contentsPath(parent)}/Contents`, {
                    '@odata.type': '#ibm.tm1.api.v1.Folder',
                    Name: part,
                })
            }
        }
    }

    // ── Sessions ──────────────────────────────────────────────────────────────

    async getSessions() {
        // TM1 v12 has Session.CurrentThread; TM1 v11 does NOT — asking for it makes
        // TM1 reject the whole request ("CurrentThread is not a property of Session"),
        // which is why the Sessions monitor showed 0 sessions and a 400. v11 exposes
        // Session.Threads instead. Try the expansion that worked last time first, then
        // the v11 and v12 shapes, then no thread expand at all, so both versions work.
        const tries = []
        if (this._sessionsExpand) tries.push(this._sessionsExpand)
        for (const e of ['User,Threads', 'User,CurrentThread', 'User']) {
            if (!tries.includes(e)) tries.push(e)
        }
        let lastErr
        for (const expand of tries) {
            try {
                const d = await this.get('Sessions', { '$expand': expand })
                this._sessionsExpand = expand
                return d.value ?? []
            } catch (e) {
                lastErr = e
            }
        }
        throw lastErr
    }

    async disconnectSession(id) {
        return this.delete(`Sessions('${odataKey(id)}')`)
    }

    async getThreads() {
        // TM1 v11: `Thread` has no `User` navigation property — only `Session`.
        const d = await this.get('Threads', { '$expand': 'Session' })
        return d.value ?? []
    }

    async cancelThread(id) {
        // Threads use tm1.CancelOperation (tm1.Cancel is the Jobs action — 404 on a Thread).
        return this.post(`Threads('${odataKey(id)}')/tm1.CancelOperation`, {})
    }

    // ── Server admin ──────────────────────────────────────────────────────────

    async getMetrics(cube = null) {
        const params = cube ? { '$filter': `CubeName eq '${odataLit(cube)}'` } : { '$filter': '(CubeName eq null)' }
        return this.get('Metrics()', params)
    }

    async getActiveConfiguration() {
        return this.get('ActiveConfiguration')
    }

    async getProductVersion() {
        const r = await this.get('Configuration/ProductVersion')
        if (typeof r === 'object' && r !== null) return r.value ?? r.ProductVersion ?? r.Version ?? ''
        return String(r ?? '')
    }

    async patchStaticConfiguration(section, values) {
        return this.patch(`StaticConfiguration/${section}`, values)
    }

    async setDefaultView(cube, viewName) {
        const esc = s => String(s).replace(/'/g, "''")
        const procName = `__SetDefaultView_${Date.now()}`
        try {
            await this.createOrReplaceProcess({
                name: procName,
                prolog: `CubeSetDefaultView('${esc(cube)}', '${esc(viewName)}');`,
                parameters: [],
            })
            await this.executeProcess(procName)
        } finally {
            try { await this.delete(`Processes('${odataKey(procName)}')`) } catch { /* best-effort cleanup */ }
        }
    }

    async enableMaintenanceMode() {
        return this.post('tm1s.EnableMaintenanceMode', {})
    }

    async disableMaintenanceMode() {
        return this.post('tm1s.DisableMaintenanceMode', {})
    }

    // ── TI helper ─────────────────────────────────────────────────────────────
    async _runTI(code) {
        const name = `}TempIDE_${Date.now()}`
        await this.createOrReplaceProcess({ name, prolog: code })
        try {
            const result = await this.executeProcess(name)
            const status = result?.ProcessExecuteStatusCode ?? result?.['odata.ProcessExecuteStatusCode']
            const ok = status === undefined || status === 0 || status === 'CompletedSuccessfully' || status === 'HasMinorErrors'
            if (!ok) {
                const errFile = result?.ErrorLogFile?.Filename ?? ''
                let detail = `TI process failed (status ${status})`
                if (errFile) {
                    try {
                        const log = await this.getErrorLogContent(errFile)
                        detail += '\n' + (log?.Content ?? log ?? errFile)
                    } catch { detail += ': ' + errFile }
                }
                throw new Error(detail)
            }
        } finally {
            await this.deleteProcess(name).catch(() => {})
        }
    }

    // ── Users ─────────────────────────────────────────────────────────────────
    async getClients() {
        const data = await this.get('Users?$select=Name,FriendlyName,Enabled')
        return (data.value ?? []).filter(c => !c.Name.startsWith('}'))
    }

    async createClient(name, password, friendlyName = '') {
        const body = { Name: name, Password: password, Type: 'User' }
        if (friendlyName) body.FriendlyName = friendlyName
        return this.post('Users', body)
    }

    async updateClient(name, patch) {
        return this.patch(`Users('${odataKey(name)}')`, patch)
    }

    async deleteClient(name) {
        return this.delete(`Users('${odataKey(name)}')`)
    }

    async getGroups() {
        const data = await this.get('Groups?$select=Name')
        return (data.value ?? []).map(g => g.Name).filter(n => !n.startsWith('}'))
    }

    async getClientGroups(clientName) {
        const data = await this.get(`Users('${odataKey(clientName)}')/Groups?$select=Name`)
        return (data.value ?? []).map(g => g.Name)
    }

    async provisionUser(clientName, password, groups = [], friendlyName = '') {
        const s = v => `'${v.replace(/'/g, "''")}'`
        // Two separate runs: TM1 only commits a new client at the end of the
        // procedure that added it, so AssignClientPassword in the same Prolog has
        // nothing to apply to — the user was created with NO password (silently).
        await this._runTI(`AddClient(${s(clientName)});`)
        await this._runTI(`AssignClientPassword(${s(clientName)}, ${s(password)});`)
        for (const g of groups) {
            try { await this.addClientToGroup(clientName, g) } catch { /* group may already exist */ }
        }
        if (friendlyName) {
            try { await this.updateClient(clientName, { FriendlyName: friendlyName }) } catch { /* friendly name is optional */ }
        }
    }

    async resetClientPassword(clientName, password) {
        const s = v => `'${v.replace(/'/g, "''")}'`
        return this._runTI(`AssignClientPassword(${s(clientName)}, ${s(password)});`)
    }

    async addClientToGroup(clientName, groupName) {
        const current = await this.getClientGroups(clientName)
        if (current.includes(groupName)) return
        const groups = [...current, groupName].map(g => ({ '@odata.id': `Groups('${odataKey(g)}')` }))
        return this.patch(`Users('${odataKey(clientName)}')`, { Groups: groups })
    }

    async removeClientFromGroup(clientName, groupName) {
        const current = await this.getClientGroups(clientName)
        const groups = current.filter(g => g !== groupName).map(g => ({ '@odata.id': `Groups('${odataKey(g)}')` }))
        return this.patch(`Users('${odataKey(clientName)}')`, { Groups: groups })
    }
}

module.exports = { TM1Client, axisTupleTop }
