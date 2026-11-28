import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Rocket, Inbox, RefreshCw } from 'lucide-react'
import { useChangeSetSummary, useServers, useWorkSessionLog } from '@/hooks/useApi'
import { useStore } from '@/store'
import { readyForTarget, whereDeployed } from '@/lib/deploy/change-sets'
import { request, authHeader } from '@/lib/api'
import DiffViewerModal from '@/components/DiffViewerModal'

// The deploy itself belongs in the Deploy tab. Before this, the only way in was
// the header's Change Sets panel, and the Deploy tab listed eight things about
// deploying and not the one that deploys.
//
// Ready to deploy = closed, committed, not already deployed, not retired, and it
// actually touched something. Anything else is noise in a release queue.


export default function DeployRelease({ server }) {
  const openShip = useStore(s => s.openShip)
  const openDeployReport = useStore(s => s.openDeployReport)
  const { sessions, inProgress: open } = useChangeSetSummary(server)
  const { data: serversData } = useServers()
  const targets = (serversData?.value ?? serversData ?? []).map(s => s?.name ?? s).filter(n => n && n !== server)
  const [target, setTarget] = useState('')
  const [openId, setOpenId] = useState(null)   // whose changes are expanded
  const [diffEntry, setDiffEntry] = useState(null)
  // No default target. Defaulting to the first other server opened a sign-in
  // prompt for an unrelated server just by visiting Deploy; the choice is explicit.
  const chosen = target
  // Part L — the TEST cycle is derived from the server, not an admin list. Shown
  // only when the chosen target is linked as TEST.
  const cycleQuery = useQuery({
    queryKey: ['test-cycle', chosen],
    enabled: !!chosen,
    staleTime: 10_000,
    queryFn: async () => {
      const r = await request(`/api/deploy/test-cycle?server=${encodeURIComponent(chosen)}`, { headers: authHeader() })
      const d = await r.json()
      if (!r.ok || d.error) throw new Error(d.error || r.statusText)
      return d
    },
  })
  const cycle = cycleQuery.data && cycleQuery.data.label === 'TEST' ? cycleQuery.data : null
  // "Ready for PROD" is per target (Part A.3): a set already on TEST is still
  // ready for PROD. Selecting the target changes the list.
  const ready = chosen ? readyForTarget(sessions, chosen) : []

  return (
    <div className="flex-1 overflow-auto p-6">
      <div className="max-w-3xl mx-auto flex flex-col gap-4">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold">Ready to deploy</h2>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              One change set to one target. Pre-deploy checks and builds it; nothing is sent until you approve.
            </p>
          </div>
          {/* The target decides the list, so it sits with the title — not below
              two paragraphs of explanation where it reads as an afterthought. */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-muted-foreground">Ready for</span>
            <select
              value={chosen}
              onChange={e => setTarget(e.target.value)}
              className="bg-muted border border-border rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
            >
              <option value="">Select the target…</option>
              {targets.map(t => <option key={t} value={t} className="bg-background">{t}</option>)}
              {targets.length === 0 && <option value="">(no other servers)</option>}
            </select>
          </div>
        </div>

        {cycle && (
          <div className={cycle.open ? 'border border-emerald-600/30 bg-emerald-600/5 rounded-lg p-3 space-y-1' : 'border border-amber-600/40 bg-amber-500/5 rounded-lg p-3 space-y-1'}>
            <p className="text-xs font-semibold flex items-center gap-1.5">
              <RefreshCw size={12} /> {chosen} {cycle.open ? 'cycle is open' : 'cycle is closed'}
            </p>
            {cycle.startedAt && <p className="text-[11px] text-muted-foreground">Started {new Date(cycle.startedAt).toLocaleString()}{cycle.recloneAt ? ' (from a re-clone)' : ' (first TEST deploy)'}.</p>}
            {cycle.sets?.length
              ? <p className="text-[11px] text-muted-foreground">{cycle.sets.map(s => s.name).join(' · ')}</p>
              : <p className="text-[11px] text-muted-foreground">No change set has been deployed to {chosen} in this cycle yet.</p>}
            {!cycle.open && (
              <p className="text-[11px] text-amber-700">
                A change set in this cycle reached {cycle.closedBy?.target ?? 'PROD'}. Re-clone TEST from PROD before deploying a new change set here.
              </p>
            )}
          </div>
        )}

        {open.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wide">In progress</p>
            {open.map(s => (
              <div key={s.id} className="border border-border rounded-lg p-3 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium truncate">{s.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {s.entry_count} change{s.entry_count !== 1 ? 's' : ''}
                    {s.user ? ` · ${s.user}` : ''} · still open — test, close, then release
                  </p>
                </div>
                <button
                  onClick={() => openShip(s, chosen || null)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border border-border text-foreground hover:bg-muted transition-colors shrink-0"
                >
                  Continue…
                </button>
              </div>
            ))}
          </div>
        )}

        {ready.length === 0 && (
          <div className="border border-border rounded-lg p-6 flex flex-col items-center gap-2 text-center">
            <Inbox size={18} className="text-muted-foreground/60" />
            {chosen ? (
              <>
                <p className="text-xs text-muted-foreground">Nothing ready to release to {chosen}.</p>
                <p className="text-[11px] text-muted-foreground/70 max-w-md">
                  A change set appears here once it is closed and has a commit. Open one in
                  Change Sets (header), make the change, then close it — tests run on close.
                </p>
              </>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">Choose the target above.</p>
                <p className="text-[11px] text-muted-foreground/70 max-w-md">
                  Change sets are listed per target: a set already on TEST can still be
                  waiting for PROD.
                </p>
              </>
            )}
          </div>
        )}

        {ready.map(s => {
          let tests = null
          try { tests = s.close_tests ? JSON.parse(s.close_tests) : null } catch { /* malformed → show as none */ }
          const lastDeploy = (s.deploys ?? []).find(d => d.status === 'complete' || d.status === 'incomplete') ?? null
          const showing = openId === s.id
          return (
            <div key={s.id} className="border border-border rounded-lg">
              <div className="p-3 flex items-start gap-3">
                {/* A div, not a button: the Report link sits inside it, and a
                    button inside a button is invalid and swallows the click. */}
                <div
                  onClick={() => setOpenId(id => id === s.id ? null : s.id)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                  title={showing ? 'Hide what changed' : 'Show what changed'}
                >
                  <p className="text-xs font-medium truncate">
                    {showing ? '▾' : '▸'} {s.name}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {s.entry_count} change{s.entry_count !== 1 ? 's' : ''}
                    {s.user ? ` · ${s.user}` : ''}
                    {s.closed_at ? ` · closed ${shortDay(s.closed_at)}` : ''}
                    {tests ? ` · tests ${tests.passed}/${tests.total}` : ' · no tests recorded'}
                    {s.commit_ref ? <span className="font-mono text-muted-foreground/70"> · {String(s.commit_ref).slice(0, 8)}</span> : null}
                  </p>
                  {(whereDeployed(s) || lastDeploy) && (
                    <p className="text-[11px] text-muted-foreground/80 flex items-center gap-2 flex-wrap">
                      {whereDeployed(s) && <span>{whereDeployed(s)} — waiting for {chosen || 'a target'}</span>}
                      {lastDeploy && (
                        <button
                          onClick={e => { e.stopPropagation(); openDeployReport({ target: lastDeploy.target, commit: lastDeploy.release_commit }) }}
                          className="underline underline-offset-2 decoration-border hover:decoration-foreground"
                          title={`Deploy report for ${lastDeploy.target}`}
                        >Report</button>
                      )}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => openShip(s, chosen || null)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-emerald-700 text-white hover:bg-emerald-600 transition-colors shrink-0"
                >
                  <Rocket size={12} /> Deploy…
                </button>
              </div>
              {showing && <SessionChanges sessionId={s.id} server={server} onDiff={setDiffEntry} />}
            </div>
          )
        })}
      </div>

      {diffEntry && <DiffViewerModal entry={diffEntry} onClose={() => setDiffEntry(null)} />}
    </div>
  )
}

// What the set actually did, read from its own log: one line per object, with
// the same diff the Change Sets panel offers. Lazy — only fetched when opened.
function SessionChanges({ sessionId, server, onDiff }) {
  const { data, isFetching, error } = useWorkSessionLog(sessionId)
  const entries = (data ?? []).filter(e => e.object_type !== 'process-run')
  return (
    <div className="border-t border-border/40 bg-muted/10">
      {isFetching && <p className="px-3 py-2 text-[11px] text-muted-foreground">Reading the set…</p>}
      {error && <p className="px-3 py-2 text-[11px] text-red-600">{error.message}</p>}
      {!isFetching && !error && entries.length === 0 && (
        <p className="px-3 py-2 text-[11px] text-muted-foreground italic">No recorded changes.</p>
      )}
      {entries.map(e => {
        const hasDiff = !!(e.before_state || e.after_state)
        return (
          <div key={e.id} className="flex items-baseline gap-2 px-3 py-1 text-[11px]">
            <span className="text-muted-foreground w-36 shrink-0 truncate">{String(e.action ?? '').replace(/_/g, ' ').toLowerCase()}</span>
            <span className="font-mono truncate">{e.object_name}{e.detail ? ` · ${e.detail}` : ''}</span>
            <span className="ml-auto shrink-0">
              {hasDiff ? (
                <button
                  onClick={() => onDiff(e)}
                  className="underline underline-offset-2 decoration-border hover:decoration-foreground text-muted-foreground hover:text-foreground"
                >View change</button>
              ) : <span className="text-muted-foreground/40">no diff</span>}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function shortDay(iso) {
  try { return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) } catch { return iso ?? '' }
}
