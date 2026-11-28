import { request } from '@/lib/api'
import { useState, useEffect } from 'react'
import { X, GitCompare, RefreshCw, ChevronDown, ChevronRight, AlertTriangle, CheckCircle2, HelpCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import HelpPanel from '@/components/HelpPanel'
import { humanizeFile } from '@/lib/tm1-terms'

// Drift view: TM1 Git on the target writes its live state to live-<target>; the
// diff against the commit it last received shows what changed there. Sorted by
// Check PROD's rule (core/pre-deploy.js classifyDrift): rules, processes and cube
// structure stop the next deploy; everything else is kept by the release.
const authHeader = () => ({ 'x-ide-token': localStorage.getItem('tm1-token') ?? '' })

export default function GitDrift({ server, onClose, embedded = false }) {
  const [servers, setServers] = useState([])
  const [target,  setTarget]  = useState('')
  const [drift,   setDrift]   = useState(null)
  const [busy,    setBusy]    = useState('')
  const [error,   setError]   = useState(null)
  const [openDiff, setOpenDiff] = useState(null)
  // Sorted by the server with Check PROD's own rule (classifyDrift): code changed
  // on the target stops the next deploy; everything else is kept by the release.
  // Each classified row is matched back to its entry for the expandable diff.
  const entryFor = (file) => (drift?.entries ?? []).find(e => e.file === file) ?? {}
  const withDiff = (rows) => (rows ?? []).map(r => ({ ...entryFor(r.file), ...r }))
  const stops = drift?.classified ? withDiff(drift.classified.stops) : (drift?.entries ?? []).filter(e => e.blocking !== false)
  const kept  = drift?.classified ? withDiff(drift.classified.kept)  : (drift?.entries ?? []).filter(e => e.blocking === false)
  const anyChange = stops.length + kept.length > 0
  const [showHelp, setShowHelp] = useState(false)

  useEffect(() => {
    request('/api/servers', { headers: authHeader() }).then(r => r.json()).then(d => {
      const others = (d ?? []).map(s => s?.name).filter(n => n && n !== server)
      setServers(others)
      setTarget(t => t || (others[0] ?? ''))
    }).catch(() => {})
  }, [server])

  const check = async () => {
    setBusy('check'); setError(null)
    try {
      const r = await request('/api/git/drift', { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeader() }, body: JSON.stringify({ server: target }) })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error || r.statusText)
      setDrift(d)
    } catch (e) { setError(e.message) }
    finally { setBusy('') }
  }

  const btn = 'flex items-center gap-1.5 px-3 py-1 text-xs rounded border border-border text-foreground hover:bg-muted disabled:opacity-40 transition-colors'

  return (
    <div
      className={embedded ? 'flex-1 min-h-0 overflow-y-auto p-6' : 'fixed inset-0 bg-black/50 flex items-center justify-center z-50'}
      onClick={embedded ? undefined : onClose}
    >
      <div
        className={embedded ? 'w-full max-w-3xl mx-auto flex flex-col bg-background' : 'w-[680px] max-h-[85vh] flex flex-col bg-background border border-border rounded-lg shadow-xl'}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border">
          <GitCompare size={14} className="text-muted-foreground" />
          <span className="text-sm font-semibold">Drift — the target now vs its last deploy</span>
          <div className="flex-1" />
          <button onClick={() => setShowHelp(true)} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors" title="Help — Git drift"><HelpCircle size={14} /></button>
          {!embedded && <button onClick={onClose} className="p-1 text-muted-foreground hover:text-foreground transition-colors" title="Close"><X size={14} /></button>}
        </div>
        <HelpPanel open={showHelp} onClose={() => setShowHelp(false)} area="gitdrift" />

        <div className={embedded ? 'p-4 space-y-4' : 'flex-1 overflow-y-auto p-4 space-y-4'}>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Has {target || 'the target'} changed since its last deploy? It saves a copy of itself into Git, and that copy is
            compared with what it last received. Same = clean. Different = drift. This check only reads.
          </p>

          <details className="border border-border rounded-md bg-muted/20">
            <summary className="px-3 py-2 text-xs font-semibold cursor-pointer select-none">Full steps — how this works</summary>
            <div className="px-3 pb-3 pt-1 space-y-2 text-[11px] text-muted-foreground leading-relaxed">
              <p><span className="text-foreground">What it is.</span> A check of one question: has {target || 'the target'} changed since its last deploy? It writes nothing to {target || 'the target'} or to {server}. Every deploy runs the same check at Check PROD; this screen lets you run it on its own.</p>
              <p className="text-foreground">How it checks, in order:</p>
              <p>1. <span className="text-foreground">TM1 Git on {target || 'the target'}</span> writes the target's objects to the <span className="font-mono">live-{target || '<target>'}</span> branch.</p>
              <p>2. <span className="text-foreground">The IDE</span> writes the target's attributes to the <span className="font-mono">attrs-{target || '<target>'}</span> branch, because TM1 Git does not carry attributes.</p>
              <p>3. <span className="text-foreground">Git's compare tool</span>, in a temporary copy on the IDE machine, compares both with the commit the target last received at its last deploy.</p>
              <p><span className="text-foreground">What the result means.</span> <span className="text-foreground">Clean</span>: nothing changed. Otherwise every change is listed with the object and what changed — an element added by a load, a rule edited by hand, a subset changed, a chore's schedule moved. Click a line to see the difference.</p>
              <p><span className="text-foreground">What stops the next deploy.</span> A rule, a process or a cube's structure changed on the target. That is code, and code goes through {server}: copy the target's version back onto {server} in its own change set (a rule or process), or make the change on {server} in a new change set (a cube).</p>
              <p><span className="text-foreground">What is kept.</span> Elements, attributes, subsets, views and chores changed on the target. The release is built from the target's own copy, so these survive the deploy instead of being overwritten. {server} is behind on them; Sync DEV copies them across when you need them.</p>
              <p><span className="text-foreground">When to run it.</span> Before a deploy, to know whether it will stop. Weekly, to see what the target has done on its own before deciding whether to sync {server}. Before building a release, to see what it will carry.</p>
              <p><span className="text-foreground">Recovery after a bad deploy.</span> That is in <span className="text-foreground">Admin → Record a restore from backup</span>, for administrators. After it, run this check again: the target should be clean.</p>
            </div>
          </details>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-muted-foreground">Target</span>
            <select value={target} onChange={e => setTarget(e.target.value)} className="bg-muted border border-border rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-ring">
              {servers.map(s => <option key={s} value={s} className="bg-background">{s}</option>)}
              {servers.length === 0 && <option value="">(no other servers)</option>}
            </select>
            <button onClick={check} disabled={busy || !target || target === server} className={btn}>
              {busy === 'check' ? <RefreshCw size={12} className="animate-spin" /> : <GitCompare size={12} />} Check drift
            </button>
          </div>

          {error && <p className="text-xs text-red-600 border border-red-600/40 rounded px-3 py-2">{error}</p>}

          {drift && (
            <div className="border border-border rounded-md">
              <div className="flex items-center gap-2 px-3 py-2 border-b border-border bg-muted/30">
                <span className="text-xs font-semibold">{drift.server}</span>
                <span className="text-[10px] text-muted-foreground">deployed {drift.deployed}</span>
                <div className="flex-1" />
                {drift.error
                  ? <span className="inline-flex items-center gap-1 text-xs text-red-600"><AlertTriangle size={12} /> Check failed</span>
                  : !anyChange
                    ? <span className="inline-flex items-center gap-1 text-xs text-emerald-600"><CheckCircle2 size={12} /> Clean</span>
                    : stops.length > 0
                      ? <span className="inline-flex items-center gap-1 text-xs text-red-600"><AlertTriangle size={12} /> {stops.length} stop{stops.length === 1 ? 's' : ''} the next deploy{kept.length ? ` · ${kept.length} kept` : ''}</span>
                      : <span className="inline-flex items-center gap-1 text-xs text-amber-600"><CheckCircle2 size={12} /> {kept.length} changed · all kept</span>}
              </div>
              <div className="p-3 space-y-2">
                {drift.note && <p className="text-xs text-muted-foreground">{drift.note}</p>}
                {drift.error && <p className="text-xs text-red-600">{drift.error}</p>}
                {stops.length > 0 && (
                  <p className="text-[10px] uppercase tracking-wide text-red-600">Stops the next deploy ({stops.length})</p>
                )}
                {stops.map((e, i) => (
                  <div key={i} className="border border-border/60 rounded px-2 py-1.5">
                    <button className="w-full flex items-center gap-2 text-left" onClick={() => setOpenDiff(openDiff === `${e.status}:${e.file}` ? null : `${e.status}:${e.file}`)}>
                      <span className={cn('text-[10px] font-mono w-5 shrink-0', e.status === 'A' ? 'text-emerald-600' : e.status === 'D' ? 'text-red-600' : 'text-amber-600')}>{e.status}</span>
                      <span className="flex-1 text-xs text-foreground truncate">{humanizeFile(e.file)}</span>
                      {e.diff && <span className="text-muted-foreground">{openDiff === `${e.status}:${e.file}` ? <ChevronDown size={11} /> : <ChevronRight size={11} />}</span>}
                    </button>
                    {e.reason && <p className="mt-0.5 pl-7 text-[10px] text-muted-foreground">{e.reason}</p>}
                    {openDiff === `${e.status}:${e.file}` && e.diff && (
                      <pre className="mt-1 text-[10px] font-mono text-muted-foreground bg-muted/40 rounded px-2 py-1.5 whitespace-pre-wrap break-all max-h-32 overflow-y-auto">{e.diff}</pre>
                    )}
                  </div>
                ))}
                {stops.length > 0 && (
                  <p className="text-[11px] text-muted-foreground">
                    The next deploy to {drift.server} stops on these. Bring a changed rule or process back onto {server} in
                    its own change set; make a cube change on {server} in a new change set and deploy it first.
                  </p>
                )}
                {/* Kept: the release is built from the target's own copy, so these
                    survive a deploy. Listed so nothing the target did is silent. */}
                {kept.length > 0 && (
                  <div className={cn('space-y-1', stops.length > 0 && 'pt-2 border-t border-border/40')}>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Changed on {drift.server} — kept by the next deploy ({kept.length})</p>
                    {kept.map((e, i) => (
                      <div key={i}>
                        <button className="w-full flex items-baseline gap-2 text-left" onClick={() => setOpenDiff(openDiff === `k:${e.status}:${e.file}` ? null : `k:${e.status}:${e.file}`)}>
                          <span className="text-[10px] font-mono w-5 shrink-0 text-muted-foreground">{e.status}</span>
                          <span className="flex-1 text-[11px] text-foreground truncate">{humanizeFile(e.file)}</span>
                          <span className="text-[10px] text-muted-foreground/70 shrink-0">{e.kind}</span>
                          {e.diff && <span className="text-muted-foreground">{openDiff === `k:${e.status}:${e.file}` ? <ChevronDown size={11} /> : <ChevronRight size={11} />}</span>}
                        </button>
                        {e.summary && typeof e.summary === 'string' && <p className="pl-7 text-[10px] text-muted-foreground">{e.summary}</p>}
                        {openDiff === `k:${e.status}:${e.file}` && e.diff && (
                          <pre className="mt-1 text-[10px] font-mono text-muted-foreground bg-muted/40 rounded px-2 py-1.5 whitespace-pre-wrap break-all max-h-32 overflow-y-auto">{e.diff}</pre>
                        )}
                      </div>
                    ))}
                    <p className="text-[11px] text-muted-foreground">
                      The release is built from {drift.server}'s own copy, so these survive the deploy. {server} is behind on
                      them; Sync DEV copies them across when you need them.
                    </p>
                  </div>
                )}

              </div>
            </div>
          )}
        </div>
      </div>

    </div>
  )
}
