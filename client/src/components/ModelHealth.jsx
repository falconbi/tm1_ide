import { request } from '@/lib/api'
import { useState } from 'react'
import { X, Activity, RefreshCw, CheckCircle2, XCircle, ChevronDown, ChevronRight, Copy, FileCode2, Table2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useStore } from '@/store'
import { rulesTabId, viewTabId } from '@/lib/tab-ids'

// Plain-English summary of what an assertion's MDX checks: the cube and its
// [Dim].[Member] filters.
function summarizeMdx(mdx) {
  if (!mdx) return { cube: '', filters: [] }
  const cube = mdx.match(/FROM\s+\[([^\]]+)\]/i)?.[1] ?? ''
  const refs = []
  const re = /\[([^\][]+)\]\.\[([^\][]+)\]\.\[([^\][]+)\]/g
  let m
  while ((m = re.exec(mdx))) refs.push({ dim: m[1], member: m[3] })
  const seen = new Set()
  const filters = refs.filter(r => { const k = `${r.dim}.${r.member}`; if (seen.has(k)) return false; seen.add(k); return true })
  return { cube, filters }
}

// What to investigate, based on the assertion's tags.
function suggestHints(tags = []) {
  const t = tags.join(' ').toLowerCase()
  if (/consolidat|ownership|nci|goodwill|control/.test(t))
    return 'Consolidation / ownership logic — check the consolidation processes, holdings and the control chain that feed this result.'
  if (/tax/.test(t))
    return 'Tax — check the tax rates / bands and the payroll inputs that drive this figure.'
  if (/company|balance/.test(t))
    return 'Company adjustments / balances — check the adjustment entries and that every entity balances at this stage.'
  if (/headcount|forecast/.test(t))
    return 'Headcount / forecast — check the headcount plan, leavers / joiners and the forecast version this compares against.'
  return 'Something this MDX depends on changed since the value was recorded — a rule, source data, a feeder, or a version/element. Check what feeds this cube and re-run.'
}

// Model health (v1): does the model compute right (assertions), would TM1 Git
// accept it (readiness), and does it meet house standards (Default view/subset).
// Runs on the button only — nothing happens on open. Monochrome; colour only for
// pass/fail.
// Status pill used by the health panes — top level so it isn't recreated each render.
function Status({ ok }) {
  return ok
    ? <span className="inline-flex items-center gap-1 text-xs text-emerald-600"><CheckCircle2 size={13} /> OK</span>
    : <span className="inline-flex items-center gap-1 text-xs text-red-600"><XCircle size={13} /> Issues</span>
}

export default function ModelHealth({ server, onClose, onOpenAssertions, embedded = false }) {
  const { openTab } = useStore()
  const [result,  setResult]  = useState(null)
  const [running, setRunning] = useState(false)
  const [error,   setError]   = useState(null)
  const [expanded, setExpanded] = useState(null)
  const [copied,  setCopied]  = useState(null)
  const [assertScope, setAssertScope] = useState('all')
  const [histories, setHistories] = useState({})
  const [historyErrors, setHistoryErrors] = useState({})
  const [openHist,  setOpenHist]  = useState(null)

  const loadHistory = async f => {
    if (histories[f.id]) return
    try {
      const r = await request(`/api/assertions/history?server=${encodeURIComponent(server)}&id=${encodeURIComponent(f.id)}`, { headers: { 'x-ide-token': localStorage.getItem('tm1-token') ?? '' } })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || r.statusText)
      setHistories(h => ({ ...h, [f.id]: d }))
      setHistoryErrors(h => ({ ...h, [f.id]: null }))
    } catch (e) {
      setHistoryErrors(h => ({ ...h, [f.id]: e.message || 'History unavailable' }))
    }
  }

  const run = async () => {
    setRunning(true); setError(null)
    try {
      const r = await request(`/api/model-health?server=${encodeURIComponent(server)}`, {
        method: 'POST',
        headers: { 'x-ide-token': localStorage.getItem('tm1-token') ?? '' },
      })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || r.statusText)
      setResult(d)
    } catch (e) { setError(e.message) }
    finally { setRunning(false) }
  }

  const copy = async (text, id) => {
    try { await navigator.clipboard.writeText(text); setCopied(id); setTimeout(() => setCopied(null), 1500) } catch { /* ignore */ }
  }

  const empty = <p className="text-xs text-muted-foreground italic">Clean — nothing to report.</p>

  const a = result?.sections?.assertions
  const g = result?.sections?.git_readiness
  const h = result?.sections?.house_standards

  return (
    <div
      className={embedded ? 'flex-1 min-h-0 overflow-y-auto p-6' : 'fixed inset-0 bg-black/50 flex items-center justify-center z-50'}
      onClick={embedded ? undefined : onClose}
    >
      <div
        className={embedded ? 'w-full max-w-4xl mx-auto flex flex-col bg-background' : 'w-[640px] max-h-[85vh] flex flex-col bg-background border border-border rounded-lg shadow-xl'}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border">
          <Activity size={14} className="text-muted-foreground" />
          <span className="text-sm font-semibold">Model health — {server}</span>
          <div className="flex-1" />
          <button onClick={run} disabled={running}
            className="flex items-center gap-1.5 px-3 py-1 text-xs rounded border border-border text-foreground hover:bg-muted disabled:opacity-40 transition-colors">
            {running ? <RefreshCw size={12} className="animate-spin" /> : <RefreshCw size={12} />} Run health check
          </button>
          {!embedded && <button onClick={onClose} className="p-1 text-muted-foreground hover:text-foreground transition-colors" title="Close"><X size={14} /></button>}
        </div>

        <div className={embedded ? 'p-4 space-y-4' : 'flex-1 overflow-y-auto p-4 space-y-4'}>
          {error && <p className="text-xs text-red-600 border border-red-600/40 rounded px-3 py-2">{error}</p>}
          {!result && !running && <p className="text-xs text-muted-foreground italic">Nothing has run yet. Click "Run health check" — it executes the model's assertions and scans for readiness and house standards (this can take a few seconds).</p>}

          <details className="border border-border rounded-md bg-muted/20">
            <summary className="px-3 py-2 text-xs font-semibold cursor-pointer select-none">Full steps — how this works</summary>
            <div className="px-3 pb-3 pt-1 space-y-2 text-[11px] text-muted-foreground leading-relaxed">
              <p><span className="text-foreground">What it is.</span> One button that asks three questions of {server}, at any time, outside a deploy: does the model calculate the right numbers, would it survive TM1 Git, and does it meet the house standards? Nothing runs when the screen opens — only when you press <span className="text-foreground">Run health check</span>.</p>
              <p><span className="text-foreground">Who uses it.</span> A developer, while working, to see whether a change broke a number before closing the change set. An admin, to answer "is this model sound?" without starting a deploy.</p>
              <p className="text-foreground">What runs, in order:</p>
              <p>1. <span className="text-foreground">Assertions</span> — the model's own checks, stored inside the model they test (so on {server} you see {server}'s checks). Each one is an MDX query, the number it should return, and a tolerance. A check with a fixture runs its setup process first, which writes known data into the reserved Test version; that is the only thing a health check writes. Every failure shows what was expected, what came back, and what to look at.</p>
              <p>2. <span className="text-foreground">Git readiness</span> — views, subsets and names that would not survive being written into Git and read back: a view title with no member selected, a view or subset pointing at an element that no longer exists, a name Git cannot store. Each comes with what to fix. It is the same scan as <span className="text-foreground">Check readiness</span> in GitHub setup.</p>
              <p>3. <span className="text-foreground">House standards</span> — cubes with no <span className="font-mono">Default</span> view, dimensions with no <span className="font-mono">Default</span> subset. Small, but it is what makes a model usable when someone opens it.</p>
              <p><span className="text-foreground">Logic and quality.</span> Logic checks prove the model calculates: a total against its children, a balance that ties, an exact number. Quality checks test the data against a limit, for the people who own the data. On DEV only logic runs, and the screen says so, because DEV's data is a copy; quality means something on TEST or PROD, where the data is real. Only a failing logic check turns this screen red. A failing quality check is an amber data warning. <span className="text-foreground">All</span>, <span className="text-foreground">logic</span> and <span className="text-foreground">quality</span> filter the list.</p>
              <p><span className="text-foreground">Where the same checks are used.</span> Closing a change set runs the logic checks on {server}: a failing check marked <span className="text-foreground">block</span> stops the close, one marked <span className="text-foreground">warn</span> is only recorded. After a deploy, the logic checks that need no fixture data run again on the target itself.</p>
              <p><span className="text-foreground">Changing the checks.</span> <span className="text-foreground">Manage assertions</span> opens the list: add, edit or remove a check — its description, MDX, expected value, tolerance, severity (block or warn), scope (logic or quality), tags, and a fixture with its setup process. Because the fixture is kept with the check, a failure always tells you whether the model changed or the data did.</p>
            </div>
          </details>

          {/* Assertions */}
          <section className="border border-border rounded-md">
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted/30">
              <span className="text-xs font-semibold">Assertions</span>
              <span className="text-[10px] text-muted-foreground">does the model compute the right numbers?</span>
              <div className="flex-1" />
              {onOpenAssertions && (
                <button onClick={onOpenAssertions} className="text-[10px] text-muted-foreground underline underline-offset-2 hover:text-foreground">
                  Manage assertions
                </button>
              )}
              {a && (a.error ? <Status ok={false} /> : <Status ok={a.ok} />)}
            </div>
            <div className="p-3 space-y-2">
              {!a && <p className="text-xs text-muted-foreground italic">Not run yet.</p>}
              {a?.error && <p className="text-xs text-red-600">{a.error}</p>}
              {a && !a.error && (
                <>
                  <p className="text-[10px] text-muted-foreground/80">
                    Logic checks prove the model computes: they gate a deploy. Quality checks read the data against thresholds:
                    they inform the data owner, and they only run on a target server.
                  </p>
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs text-muted-foreground">
                      {a.by_scope?.logic && <>Logic {a.by_scope.logic.passed}/{a.by_scope.logic.total}{a.by_scope.logic.failed > 0 && <span className="text-red-600"> · {a.by_scope.logic.failed} failing</span>}</>}
                      {a.by_scope?.quality && a.by_scope.quality.total > 0 && <> · Quality {a.by_scope.quality.passed}/{a.by_scope.quality.total}{a.by_scope.quality.failed > 0 && <span className="text-amber-600"> · {a.by_scope.quality.failed} data warning{a.by_scope.quality.failed === 1 ? '' : 's'}</span>}</>}
                      {(!a.by_scope?.quality || a.by_scope.quality.total === 0) && <> · quality not run here</>}
                    </p>
                    <div className="flex items-center gap-1 ml-auto">
                      {['all', 'logic', 'quality'].map(k => (
                        <button key={k} onClick={() => setAssertScope(k)}
                          className={cn('px-2 py-0.5 text-[10px] rounded border transition-colors', assertScope === k ? 'bg-muted text-foreground border-border' : 'border-border/50 text-muted-foreground hover:text-foreground')}>
                          {k}
                        </button>
                      ))}
                    </div>
                  </div>
                  {a.scope_run === 'logic' && (
                    <p className="text-[10px] text-muted-foreground/70">
                      Quality checks are not run on DEV: its data is a copy. Run them against TEST or PROD, where the data matters.
                    </p>
                  )}
                  {a.total === 0 && (
                    <p className="text-[10px] text-muted-foreground/70">
                      No checks are stored on {server}. Checks live in the model that owns them; a deploy runs that model's logic checks against the target.
                    </p>
                  )}
                  {(a.failures ?? []).filter(f => assertScope === 'all' || (f.scope ?? 'logic') === assertScope).length === 0 && empty}
                  {(a.failures ?? []).filter(f => assertScope === 'all' || (f.scope ?? 'logic') === assertScope).map(f => {
                    const s = summarizeMdx(f.mdx)
                    const isQuality = f.scope === 'quality'
                    const controlsOk = a.by_kind?.control ? a.by_kind.control.passed === a.by_kind.control.total : true
                    const label = isQuality ? 'data warning' : 'failing'
                    const tone = isQuality ? 'text-amber-600' : 'text-red-600'
                    return (
                      <div key={f.id} className={cn('border rounded px-2 py-1.5', isControl ? 'border-red-600/30' : 'border-amber-600/30')}>
                        <button className="w-full flex items-start gap-2 text-left" onClick={() => setExpanded(expanded === f.id ? null : f.id)}>
                          <span className={cn('mt-0.5 shrink-0', tone)}>{expanded === f.id ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</span>
                          <span className="flex-1">
                            <span className="block text-xs"><span className={cn('font-medium mr-1.5', tone)}>{label}</span>{f.description}</span>
                            {f.tags?.length > 0 && (
                              <span className="block text-[10px] text-muted-foreground mt-0.5">{f.tags.map(t => `# ${t}`).join('  ')}</span>
                            )}
                            <span className="block text-[10px] text-muted-foreground mt-0.5">
                              {f.error ? `error: ${f.error}` : `expected ${f.expected}, got ${f.actual}`}
                            </span>
                          </span>
                        </button>
                        <div className="mt-1.5 ml-5 space-y-1.5">
                          {s.cube && (
                            <p className="text-[10px] text-muted-foreground">
                              <span className="font-mono text-foreground/80">{s.cube}</span>
                              {s.filters.length > 0 && <> — {s.filters.map(r => `${r.dim}: ${r.member}`).join(' · ')}</>}
                            </p>
                          )}
                          <p className="text-[10px] text-muted-foreground/80">
                            {isControl
                              ? <><span className="text-red-600/80">What to do:</span> the model is broken — a rule no longer holds. Fix the logic; do not change the expected.</>
                              : controlsOk
                                ? <><span className="text-amber-600/80">What to do:</span> the model still holds together, so this is most likely the data moving. Confirm the new number is right, then update the expected (the test was out of date).</>
                                : <><span className="text-amber-600/80">What to do:</span> control checks are failing too — look at the logic, not just the data.</>}
                          </p>
                          <p className="text-[10px] text-muted-foreground/80"><span className="text-amber-600/80">Check:</span> {suggestHints(f.tags)}</p>
                          <div className="flex items-center gap-2 flex-wrap">
                            <button onClick={() => { setOpenHist(openHist === f.id ? null : f.id); loadHistory(f) }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded border border-border text-foreground hover:bg-muted transition-colors" title="Show run history">
                              <ChevronDown size={10} className={cn('transition-transform', openHist === f.id && 'rotate-180')} /> History
                            </button>
                            {s.cube && (
                              <>
                                <button onClick={() => openTab({ id: rulesTabId(server, s.cube), type: 'rules', label: s.cube, server, cube: s.cube, content: null })}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded border border-border text-foreground hover:bg-muted transition-colors" title="Open this cube's rules">
                                  <FileCode2 size={10} /> Open rules
                                </button>
                                <button onClick={() => openTab({ id: viewTabId(server, s.cube, 'Default'), type: 'cubeview', label: s.cube, server, cube: s.cube, viewName: 'Default' })}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded border border-border text-foreground hover:bg-muted transition-colors" title="Open the cube's Default view">
                                  <Table2 size={10} /> Open Default view
                                </button>
                              </>
                            )}
                          </div>
                          {openHist === f.id && historyErrors[f.id] && (
                            <p className="text-[10px] text-red-600">History unavailable: {historyErrors[f.id]}</p>
                          )}
                          {openHist === f.id && !historyErrors[f.id] && histories[f.id] && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] text-muted-foreground">Last runs:</span>
                              {histories[f.id].length === 0 && <span className="text-[10px] text-muted-foreground italic">no history recorded yet</span>}
                              {histories[f.id].map((h, _i) => (
                                <span key={h.run} className={cn('text-[10px] px-1.5 py-0.5 rounded border', h.pass === 1 ? 'border-emerald-600/30 text-emerald-600' : 'border-red-600/30 text-red-600')}
                                  title={`${h.run} — expected ${h.expected}, actual ${h.actual}`}>
                                  {h.run.slice(4, 12)} {h.pass === 1 ? 'P' : 'F'}
                                </span>
                              ))}
                            </div>
                          )}
                          {expanded === f.id && f.mdx && (
                            <div className="flex items-start gap-2">
                              <pre className="flex-1 text-[10px] font-mono text-muted-foreground bg-muted/40 rounded px-2 py-1.5 whitespace-pre-wrap break-all">{f.mdx}</pre>
                              <button onClick={() => copy(f.mdx, f.id)} className="p-1 text-muted-foreground hover:text-foreground transition-colors" title="Copy MDX">
                                <Copy size={12} />
                              </button>
                            </div>
                          )}
                          {copied === f.id && <p className="text-[10px] text-emerald-600">Copied</p>}
                        </div>
                      </div>
                    )
                  })}
                </>
              )}
            </div>
          </section>

          {/* Git readiness */}
          <section className="border border-border rounded-md">
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted/30">
              <span className="text-xs font-semibold">Git readiness</span>
              <span className="text-[10px] text-muted-foreground">would TM1 Git accept it?</span>
              <div className="flex-1" />
              {g && (g.error ? <Status ok={false} /> : <Status ok={g.ok} />)}
            </div>
            <div className="p-3 space-y-2">
              {!g && <p className="text-xs text-muted-foreground italic">Not run yet.</p>}
              {g?.error && <p className="text-xs text-red-600">{g.error}</p>}
              {g && !g.error && (
                <>
                  <p className="text-xs text-muted-foreground">
                    {g.memberLessTitles.length} member-less titles · {g.staleViewMembers.length} stale member refs · {g.staleSubsetElements.length} stale subset elements · {g.roundTripNames.length} round-trip problem names
                  </p>
                  {g.memberLessTitles.length + g.staleViewMembers.length + g.staleSubsetElements.length + g.roundTripNames.length === 0 && empty}
                  {g.memberLessTitles.map((x, i) => <p key={`m${i}`} className="text-xs text-red-600">title without a selected member: {x.cube}/{x.view} (dim {x.dim})</p>)}
                  {g.staleViewMembers.map((x, i) => <p key={`s${i}`} className="text-xs text-red-600">stale member {x.dim}.{x.member} ({x.where})</p>)}
                  {g.staleSubsetElements.map((x, i) => <p key={`e${i}`} className="text-xs text-red-600">static subset {x.dim}/{x.subset} references missing element {x.element}</p>)}
                  {g.roundTripNames.map((x, i) => <p key={`r${i}`} className="text-xs text-red-600">{x.kind} "{x.name}" — {x.problem}</p>)}
                  {g.tm1projectIgnore?.length > 0 && <p className="text-[10px] text-muted-foreground">tm1project Ignore ({g.tm1projectIgnore.length}): {g.tm1projectIgnore.join(', ')}</p>}
                </>
              )}
            </div>
          </section>

          {/* House standards */}
          <section className="border border-border rounded-md">
            <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted/30">
              <span className="text-xs font-semibold">House standards</span>
              <span className="text-[10px] text-muted-foreground">Default view per cube, Default subset per dimension</span>
              <div className="flex-1" />
              {h && (h.error ? <Status ok={false} /> : <Status ok={h.ok} />)}
            </div>
            <div className="p-3 space-y-2">
              {!h && <p className="text-xs text-muted-foreground italic">Not run yet.</p>}
              {h?.error && <p className="text-xs text-red-600">{h.error}</p>}
              {h && !h.error && (
                <>
                  {h.cubesWithoutDefaultView.length === 0 && h.dimsWithoutDefaultSubset.length === 0 && empty}
                  {h.cubesWithoutDefaultView.length > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground">Cubes without a Default view:</p>
                      <p className="text-xs text-red-600">{h.cubesWithoutDefaultView.join(', ')}</p>
                    </div>
                  )}
                  {h.dimsWithoutDefaultSubset.length > 0 && (
                    <div>
                      <p className="text-xs text-muted-foreground">Dimensions without a Default subset:</p>
                      <p className="text-xs text-red-600">{h.dimsWithoutDefaultSubset.join(', ')}</p>
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
