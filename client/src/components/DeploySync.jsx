import { useEffect, useState } from 'react'
import { RefreshCw, Loader2 } from 'lucide-react'
import { request, authHeader } from '@/lib/api'

// Part E — Sync DEV from PROD. Separate from a deploy and never a deploy. PROD's
// own changes are written onto DEV in a `sync` change set that owns nothing; the
// admin may untick an item to skip it this time.
const GET = async (url) => {
  const r = await request(url, { headers: authHeader() })
  const d = await r.json().catch(() => ({}))
  if (!r.ok || d.error) throw new Error(d.error || r.statusText)
  return d
}
const POST = async (route, body) => {
  const r = await request(route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...authHeader() }, body: JSON.stringify(body) })
  const d = await r.json().catch(() => ({}))
  if (!r.ok || d.error) throw new Error(d.error || r.statusText)
  return d
}

export default function DeploySync({ source }) {
  const [targets, setTargets] = useState([])
  const [target, setTarget] = useState('')
  const [plan, setPlan] = useState(null)
  const [untick, setUntick] = useState({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)

  useEffect(() => {
    request('/api/servers', { headers: authHeader() })
      .then(r => r.json())
      .then(list => setTargets((list ?? []).map(s => s?.name ?? s).filter(n => n && n !== source)))
      .catch(() => {})
  }, [source])

  const load = async () => {
    setBusy('plan'); setError(null); setResult(null)
    try {
      const d = await GET(`/api/deploy/sync/plan?source=${encodeURIComponent(source)}&target=${encodeURIComponent(target)}`)
      setPlan(d); setUntick({})
    } catch (e) { setError(e.message); setPlan(null) }
    finally { setBusy('') }
  }

  const run = async () => {
    setBusy('sync'); setError(null)
    try {
      const r = await POST('/api/deploy/sync', { source, target, untick: Object.keys(untick).filter(k => untick[k]) })
      setResult(r)
    } catch (e) { setError(e.message) }
    finally { setBusy('') }
  }

  const rows = [
    ...(plan?.dimensions ?? []).filter(d => d.offered !== false).map(d => ({ key: `dimension:${d.dimension}`, label: `Dimension ${d.dimension}`, detail: d.summary?.map(s => `${s.count} ${s.what}`).join(', ') || 'changed on PROD' })),
    ...(plan?.chores ?? []).map(c => ({ key: `chore:${c.name}`, label: `Chore ${c.name}`, detail: c.fields?.length ? `schedule: ${c.fields.join(', ')}` : 'only on PROD' })),
    ...(plan?.subsets ?? []).map(c => ({ key: `subset:${c.name}:${c.dimension}`, label: `Subset ${c.name}`, detail: c.dimension })),
    ...(plan?.views ?? []).map(c => ({ key: `view:${c.name}:${c.cube}`, label: `View ${c.name}`, detail: c.cube })),
    ...(plan?.hierarchies ?? []).map(h => ({ key: `hierarchy:${h.name}:${h.dimension}`, label: `Hierarchy ${h.name}`, detail: h.dimension })),
  ]

  return (
    <div className="flex-1 overflow-auto p-6">
      <div className="max-w-3xl mx-auto flex flex-col gap-3">
        <div>
          <h2 className="text-sm font-semibold mb-1 flex items-center gap-2"><RefreshCw size={13} /> Sync {source} from PROD</h2>
          <p className="text-xs text-muted-foreground">
            Separate from a deploy. PROD's own changes are written into {source} in a <span className="font-mono">sync</span> change set
            that owns nothing and is never deployed. Default is to take PROD's version; untick anything to skip it this time.
            DEV must have <span className="text-foreground">no open change set</span> — close or retire them first, because a sync
            writes into {source} and would move the data under in-flight work.
          </p>
        </div>

        <details className="border border-border rounded-md bg-muted/20">
          <summary className="px-3 py-2 text-xs font-semibold cursor-pointer select-none">Full steps — how this works</summary>
          <div className="px-3 pb-3 pt-1 space-y-2 text-[11px] text-muted-foreground leading-relaxed">
            <p><span className="text-foreground">What it is.</span> The one direction work flows back: PROD changes, copied onto {source}. Nothing is sent to PROD, and nothing here is a deploy.</p>
            <p><span className="text-foreground">When to run it.</span> When {source} has fallen behind — a load added accounts on PROD, a subset or a chore was fixed there — and you need {source} to match before building on it. It is not automatic and not scheduled; weekly is typical.</p>
            <p><span className="text-foreground">Before you start.</span> Every change set on {source} must be closed or retired. This screen refuses while one is open, because the sync writes into {source} and would move the ground under work in progress.</p>
            <p className="text-foreground">Then, in order:</p>
            <p>1. <span className="text-foreground">Pick PROD</span>, then <span className="text-foreground">Show what PROD changed</span>. The IDE reads both servers and compares them, using the last deploy as the baseline where there is one. It lists elements added on PROD, elements PROD removed, moved elements, weight and type changes, attribute definitions, hierarchies, subsets, views and chore schedules.</p>
            <p>2. <span className="text-foreground">Read the clashes first.</span> Where both sides changed the same thing, PROD wins by default: the clash line shows PROD value, {source} value, and the change set that made the {source} change. That change set owner is told, with their set named.</p>
            <p>3. <span className="text-foreground">Untick what should wait.</span> Everything is ticked. An untick skips that item for this run only — it comes back at the next sync. It is not a merge, and not a keep-forever.</p>
            <p>4. <span className="text-foreground">Sync into {source}.</span> The work is written as one change set of kind <span className="font-mono">sync</span>, then closed, so {source} commits and the result shows the <span className="font-mono">DEV After Close</span> commit. That set owns nothing: <span className="text-foreground">Ready to deploy</span> never lists it and it can never be released.</p>
            <p><span className="text-foreground">What is left alone.</span> What {source} added or changed itself is reported, not offered. Control objects and anything identical on both sides are skipped. A delete is always a named row, never silent.</p>
            <p><span className="text-foreground">Chores.</span> Only a PROD-side schedule change is offered. A copied chore lands <span className="text-foreground">switched off</span> on {source}, so a sync cannot start something running; you switch it on when you mean to.</p>
            <p><span className="text-foreground">Attributes.</span> Definitions (name and type) come across; a missing definition is reported but not preselected, because TM1 Git keeps no attribute baseline to say who removed it. Attribute values are data and are not copied here.</p>
            <p><span className="text-foreground">If it fails.</span> The run stops at the failed write and says what was written and what was not — it does not carry on quietly.</p>
          </div>
        </details>

        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">PROD</span>
          <select value={target} onChange={e => { setTarget(e.target.value); setPlan(null); setResult(null) }} className="bg-muted border border-border rounded px-2 py-1 text-xs">
            {!target && <option value="">Select PROD…</option>}
            {targets.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <button onClick={load} disabled={!target || !!busy} className="px-3 py-1.5 text-xs rounded border border-border hover:bg-muted disabled:opacity-40">
            {busy === 'plan' ? 'Reading…' : 'Show what PROD changed'}
          </button>
        </div>

        {plan && (
          <div className="border border-border rounded-md divide-y divide-border/40">
            {(plan.clashes ?? []).length > 0 && (
              <div className="p-2 space-y-1 bg-amber-500/5">
                <p className="text-[11px] font-medium text-amber-700">Clashes — PROD's value replaces the developer's change</p>
                {(plan.clashes ?? []).map(c => (
                  <p key={`clash-${c.key}-${c.kind}`} className="text-[10px] text-muted-foreground">
                    <span className="text-foreground">{c.item}</span>
                    {' '}· PROD: <span className="font-mono">{c.prodValue ?? '(none)'}</span>
                    {' '}· {source}: <span className="font-mono">{c.devValue ?? '(none)'}</span>
                    {' '}· change set {c.changeSet ? `${c.changeSet.name} (${c.changeSet.user ?? 'unknown'})` : 'not recorded'}
                  </p>
                ))}
              </div>
            )}
            {rows.length === 0 && <p className="p-3 text-[11px] text-emerald-700">Nothing to sync — {source} already has what PROD has.</p>}
            {rows.map(r => (
              <label key={r.key} className="flex items-start gap-2 p-2 text-[11px]">
                <input type="checkbox" checked={!untick[r.key]} onChange={e => setUntick(p => ({ ...p, [r.key]: !e.target.checked }))} className="mt-0.5" />
                <span><span className="text-foreground">{r.label}</span> <span className="text-muted-foreground">— {r.detail}</span></span>
              </label>
            ))}
            <div className="p-2 flex items-center gap-2">
              <button onClick={run} disabled={!!busy || rows.length === 0} className="px-3 py-1.5 text-xs rounded bg-emerald-700 text-white hover:bg-emerald-600 disabled:opacity-40">
                {busy === 'sync' ? <span className="flex items-center gap-1.5"><Loader2 size={11} className="animate-spin" /> Syncing…</span> : 'Sync into ' + source}
              </button>
              <span className="text-[10px] text-muted-foreground">Every chore copied is switched off on {source}.</span>
            </div>
          </div>
        )}

        {error && <p className="text-[11px] text-red-600">{error}</p>}
        {result && (
          <div className="border border-emerald-600/30 bg-emerald-600/5 rounded-md p-3 space-y-1">
            <p className="text-[11px] text-emerald-700">{result.ok ? 'Synced' : (result.error || 'Stopped')}{result.closed?.commit ? ` · DEV After Close ${String(result.closed.commit).slice(0, 10)}` : ''}</p>
            {(result.applied ?? []).map((a, i) => <p key={i} className="text-[10px] text-muted-foreground">{a.dimension}: {a.applied}</p>)}
            {(result.errors ?? []).map((e, i) => <p key={`e-${i}`} className="text-[10px] text-red-600">{e.dimension}: {e.why}</p>)}
            {(result.developerNotes ?? []).map((n, i) => <p key={`n-${i}`} className="text-[10px] text-muted-foreground">Told {n.name}: their change was replaced by PROD's.</p>)}
          </div>
        )}
      </div>
    </div>
  )
}
