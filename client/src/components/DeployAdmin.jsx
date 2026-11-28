import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw, RotateCcw, ServerCog, Loader2, CheckCircle2, AlertTriangle, Undo2, ArrowLeft } from 'lucide-react'
import { request, authHeader } from '@/lib/api'
import { useServers, useDeployRecords } from '@/hooks/useApi'
import { cn } from '@/lib/utils'

// Deploy administration. Admin opens on one question — "What happened?" — with a
// tile per situation. Choosing one shows only that action, as a guided set of
// steps: each step unlocks when the one before it is done, so the order is the
// screen, not a paragraph to read first.
//
//   TEST rebuilt from PROD · a deploy went wrong · new Git repository · DEV restore
//
// The two that are hard to undo (record a restore, start again) need the
// server's name typed. The server refuses on its own terms; this screen shows
// that refusal as it is, it never tries to pre-empt it.

const headers = () => ({ 'Content-Type': 'application/json', ...authHeader() })

async function post(route, body) {
  const r = await request(route, { method: 'POST', headers: headers(), body: JSON.stringify(body) })
  const d = await r.json().catch(() => ({}))
  if (!r.ok || d.error) {
    const err = new Error(d.error || r.statusText)
    err.body = d
    throw err
  }
  return d
}

const otherServers = (data, current) =>
  (data?.value ?? data ?? []).map(s => s?.name ?? s).filter(n => n && n !== current)

const inputCls = 'w-full max-w-md bg-muted border border-border rounded px-2 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-ring'
const btnPlain = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border border-border text-foreground hover:bg-muted disabled:opacity-40'
const btnGo = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-amber-600 text-white hover:bg-amber-500 disabled:opacity-40'
const btnDanger = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-red-700 text-white hover:bg-red-600 disabled:opacity-40'

function Note({ tone = 'muted', children }) {
  return (
    <div className={cn('rounded px-2.5 py-2 text-[11px] space-y-1',
      tone === 'ok' ? 'border border-emerald-600/30 bg-emerald-600/5 text-emerald-700'
        : tone === 'warn' ? 'border border-amber-600/40 bg-amber-500/5 text-amber-700'
          : 'border border-border bg-muted/30 text-muted-foreground')}>
      {children}
    </div>
  )
}

function Working({ text = 'Working…' }) {
  return <p className="text-[11px] text-muted-foreground flex items-center gap-1.5"><Loader2 size={11} className="animate-spin" /> {text}</p>
}

function ServerPick({ value, options, onChange, placeholder = null }) {
  return (
    <select value={value} onChange={e => onChange(e.target.value)}
      className="bg-muted border border-border rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-ring">
      {placeholder && !value && <option value="">{placeholder}</option>}
      {options.map(n => <option key={n} value={n} className="bg-background">{n}</option>)}
      {options.length === 0 && <option value="">(no other servers)</option>}
    </select>
  )
}

// One numbered step. `state`: 'done' | 'current' | 'locked'. A locked step shows
// its title only, so you can see what is coming without being able to do it yet.
function Step({ n, title, state, children }) {
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <div className={cn('w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0',
          state === 'done' ? 'bg-emerald-600 text-white'
            : state === 'current' ? 'bg-foreground text-background'
              : 'border border-border text-muted-foreground')}>
          {state === 'done' ? <CheckCircle2 size={13} /> : n}
        </div>
        <div className="w-px flex-1 bg-border mt-1" />
      </div>
      <div className={cn('flex-1 pb-5 space-y-2 min-w-0', state === 'locked' && 'opacity-50')}>
        <p className={cn('text-xs font-semibold pt-1', state === 'locked' && 'text-muted-foreground')}>{title}</p>
        {state !== 'locked' && children}
      </div>
    </div>
  )
}

const stateOf = (done, unlocked) => done ? 'done' : unlocked ? 'current' : 'locked'

function Tick({ checked, onChange, children }) {
  return (
    <label className="flex items-start gap-2 text-[11px] cursor-pointer">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="mt-0.5" />
      <span>{children}</span>
    </label>
  )
}

function Intro({ icon: Icon, title, why }) {
  return (
    <div className="space-y-1 pb-3">
      <h3 className="text-sm font-semibold flex items-center gap-1.5"><Icon size={15} className="text-muted-foreground" /> {title}</h3>
      <p className="text-xs text-muted-foreground leading-relaxed">{why}</p>
    </div>
  )
}

// ── TEST has been rebuilt from PROD ───────────────────────────────────────────
function RecloneTest({ currentServer }) {
  const qc = useQueryClient()
  const { data: serversData } = useServers()
  const servers = otherServers(serversData, currentServer)
  // Only a server that is clearly TEST is preselected: a name like TM1_Test_PROD
  // contains "Test" and must never be offered as the re-cloned TEST by default.
  const fallback = servers.find(n => /TEST/i.test(n) && !/PROD/i.test(n)) || ''
  const [picked, setPicked] = useState('')
  const testServer = picked || fallback
  const [cloned, setCloned] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  const cycle = useQuery({
    queryKey: ['test-cycle', testServer],
    enabled: !!testServer,
    staleTime: 10_000,
    queryFn: async () => {
      const r = await request(`/api/deploy/test-cycle?server=${encodeURIComponent(testServer)}`, { headers: authHeader() })
      const d = await r.json()
      if (!r.ok || d.error) throw new Error(d.error || r.statusText)
      return d
    },
  })
  const sets = cycle.data?.sets ?? []

  const run = async () => {
    setBusy(true); setError(null); setResult(null)
    try {
      const d = await post('/api/deploy/reclone-test', { server: testServer })
      setResult(d)
      qc.invalidateQueries({ queryKey: ['test-cycle', testServer] })
      qc.invalidateQueries({ queryKey: ['work-sessions'] })
      qc.invalidateQueries({ queryKey: ['deploy-baseline'] })
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  const done = !!result?.ok
  return (
    <div>
      <Intro icon={RefreshCw} title="TEST has been rebuilt from PROD"
        why="After every PROD deploy, TEST is cloned from PROD again so the next change is tested against the latest PROD. This records TEST's new starting point and starts a new test cycle." />
      <Step n={1} title="TEST was cloned from PROD, outside the IDE" state={stateOf(cloned, true)}>
        <Tick checked={cloned} onChange={setCloned}>Done — TEST is now a fresh copy of PROD.</Tick>
      </Step>
      <Step n={2} title="Pick the TEST server" state={stateOf(cloned && !!testServer, cloned)}>
        <ServerPick value={testServer} options={servers} placeholder="Select the TEST server…"
          onChange={v => { setPicked(v); setResult(null); setError(null) }} />
        {testServer && (
          <Note tone={sets.length ? 'warn' : 'muted'}>
            <p className="font-medium">{sets.length ? 'These change sets were deployed to TEST in this cycle and will have to be deployed to TEST again:' : 'No change set was deployed to TEST in this cycle — nothing to redo.'}</p>
            {sets.length > 0 && <p>{sets.map(s => s.name).join(' · ')}</p>}
            {cycle.data?.open === false && <p>One of them already reached PROD, so this cycle is closed.</p>}
          </Note>
        )}
      </Step>
      <Step n={3} title="Record it" state={stateOf(done, cloned && !!testServer)}>
        <p className="text-[11px] text-muted-foreground">
          TM1 Git on <span className="text-foreground font-medium">{testServer}</span> writes its objects into Git as its new
          starting point; the IDE writes its attributes to <span className="font-mono">attrs-{testServer}</span> and starts a new cycle.
        </p>
        {!done && (
          <button onClick={run} disabled={busy} className={btnGo}>
            <RefreshCw size={12} /> {busy ? 'Working…' : `Record: ${testServer} was re-cloned`}
          </button>
        )}
        {busy && <Working text="TEST may take a moment to write its objects." />}
        {error && <Note tone="warn"><p className="flex items-center gap-1"><AlertTriangle size={11} /> {error}</p></Note>}
        {done && (
          <Note tone="ok">
            <p className="flex items-center gap-1"><CheckCircle2 size={11} /> {result.note}</p>
            <p>Commit <span className="font-mono">{String(result.commit ?? '').slice(0, 10)}</span>{result.attrsError ? ` · attributes branch not written: ${result.attrsError}` : ''}</p>
            {result.superseded?.length ? <p>{result.superseded.length} change set{result.superseded.length === 1 ? '' : 's'} now wait for TEST again.</p> : null}
          </Note>
        )}
      </Step>
    </div>
  )
}

// ── A deploy went wrong and the target was restored ───────────────────────────
function RecordRestore({ currentServer }) {
  const qc = useQueryClient()
  const { data: serversData } = useServers()
  const servers = otherServers(serversData, currentServer)
  const fallback = servers.find(n => /PROD/i.test(n)) || servers[0] || ''
  const [picked, setPicked] = useState('')
  const target = picked || fallback
  const records = useDeployRecords(target)
  // Deploys that took a backup, newest first. Older deploys without one are not offered.
  const withBackup = (records.data?.records ?? []).filter(r => r?.backup?.fileName).slice(0, 8)
  const [restored, setRestored] = useState(false)
  const [chosen, setChosen] = useState('')
  const [typed, setTyped] = useState('')
  const backupName = (chosen === '__typed' ? typed : chosen).trim()
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  const run = async () => {
    setBusy(true); setError(null); setResult(null)
    try {
      const d = await post('/api/deploy/git/restore-from-backup', { target, backupName, confirm: confirm.trim() })
      setResult(d)
      qc.invalidateQueries({ queryKey: ['work-sessions'] })
      qc.invalidateQueries({ queryKey: ['deploy-baseline'] })
      qc.invalidateQueries({ queryKey: ['deploy-records', target] })
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  const when = (at) => { try { return new Date(at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) } catch { return at } }
  const done = !!result
  return (
    <div>
      <Intro icon={Undo2} title="A deploy went wrong and the target was restored"
        why="Use this only when you have decided to go back rather than fix forward with a new change set from DEV. The restore itself happens on the server; this makes Git and the IDE match it." />
      <Step n={1} title="Restore the target's data folder on the server" state={stateOf(restored, true)}>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground">Target</span>
          <ServerPick value={target} options={servers} onChange={v => { setPicked(v); setChosen(''); setTyped(''); setConfirm(''); setResult(null); setError(null) }} />
        </div>
        <p className="text-[11px] text-muted-foreground">Outside the IDE, restore the data folder from the backup the bad deploy took. The IDE cannot do this part.</p>
        <Tick checked={restored} onChange={setRestored}>Done — {target || 'the target'}'s data folder has been restored.</Tick>
      </Step>
      <Step n={2} title="Which deploy's backup did you restore?" state={stateOf(restored && !!backupName, restored)}>
        {records.isLoading && <Working text="Reading the deploy history…" />}
        {records.error && <p className="text-[11px] text-amber-700">Could not read {target}'s deploys: {records.error.message}</p>}
        {!records.isLoading && !records.error && withBackup.length === 0 && (
          <p className="text-[11px] text-muted-foreground italic">No deploy to {target} has a recorded backup.</p>
        )}
        <div className="space-y-0.5 max-w-2xl">
          {withBackup.map(r => (
            <label key={`${r.commit}-${r.at}`} className={cn('flex items-baseline gap-2 px-2 py-1 rounded cursor-pointer text-[11px]', chosen === r.backup.fileName ? 'bg-muted' : 'hover:bg-muted/50')}>
              <input type="radio" name="restore-backup" checked={chosen === r.backup.fileName} onChange={() => { setChosen(r.backup.fileName); setResult(null); setError(null) }} />
              <span className="w-28 shrink-0 text-muted-foreground">{when(r.at)}</span>
              <span className="flex-1 truncate">{r.changeSet?.name ?? 'no change set'}</span>
              <span className="font-mono text-muted-foreground truncate">{r.backup.fileName}</span>
            </label>
          ))}
          <label className={cn('flex items-center gap-2 px-2 py-1 rounded cursor-pointer text-[11px]', chosen === '__typed' ? 'bg-muted' : 'hover:bg-muted/50')}>
            <input type="radio" name="restore-backup" checked={chosen === '__typed'} onChange={() => setChosen('__typed')} />
            <span className="w-28 shrink-0 text-muted-foreground">Not listed</span>
            <input value={typed} onChange={e => { setTyped(e.target.value); setChosen('__typed') }}
              placeholder="the backup name from the deploy report" className={inputCls} />
          </label>
        </div>
      </Step>
      <Step n={3} title={`Record the restore of ${target || 'the target'}`} state={stateOf(done, restored && !!backupName)}>
        <p className="text-[11px] text-muted-foreground">
          The release branch, the record of what {target} last received, and the attributes move back to the tag of
          <span className="font-mono text-foreground"> {backupName}</span>. The deploy is marked reverted and its change set waits for {target} again. Nothing is deleted from Git.
        </p>
        {!done && (
          <>
            <div className="space-y-1">
              <p className="text-[11px] text-muted-foreground">Type <span className="font-mono text-foreground">{target}</span> to confirm</p>
              <input value={confirm} onChange={e => setConfirm(e.target.value)} placeholder={target} className={inputCls} />
            </div>
            <button onClick={run} disabled={busy || confirm.trim() !== target} className={btnDanger}>
              <Undo2 size={12} /> {busy ? 'Recording…' : `Record the restore of ${target}`}
            </button>
          </>
        )}
        {error && <Note tone="warn"><p className="flex items-center gap-1"><AlertTriangle size={11} /> {error}</p></Note>}
        {done && (
          <Note tone="ok">
            <p className="flex items-center gap-1"><CheckCircle2 size={11} /> Restored to {result.tag}</p>
            {result.note && <p>{result.note}</p>}
            {(result.warnings ?? []).map((w, i) => <p key={i} className="text-amber-700">{w}</p>)}
          </Note>
        )}
      </Step>
      <Step n={4} title={`Run Drift on ${target || 'the target'}`} state={stateOf(false, done)}>
        <p className="text-[11px] text-muted-foreground">Deploy → Drift → {target} → Check drift. It should be clean: the target and Git now agree.</p>
      </Step>
    </div>
  )
}

// ── Moving this server to a new Git repository ────────────────────────────────
function StartAgain({ server }) {
  const qc = useQueryClient()
  const [understood, setUnderstood] = useState(false)
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [blocked, setBlocked] = useState(null)

  const run = async () => {
    setBusy(true); setError(null); setResult(null); setBlocked(null)
    try {
      const d = await post('/api/deploy/start-again', { server })
      setResult(d)
      qc.invalidateQueries({ queryKey: ['work-sessions'] })
      qc.invalidateQueries({ queryKey: ['deploy-baseline'] })
    } catch (e) {
      setError(e.message)
      setBlocked(Array.isArray(e.body?.blocked) ? e.body.blocked : null)
    } finally { setBusy(false) }
  }

  const done = !!result?.ok
  return (
    <div>
      <Intro icon={RotateCcw} title="Moving this server to a new Git repository"
        why="For when the repository is broken or you are starting a new one. The server's model is not touched, and the old repository stays as the archive." />
      <Step n={1} title="What this clears" state={stateOf(understood, true)}>
        <p className="text-[11px] text-muted-foreground">
          The IDE forgets which commit <span className="text-foreground font-medium">{server}</span> last received, here and in the
          model. It is refused while a closed change set is still waiting to deploy, because that would strand its work — deploy or retire it first.
        </p>
        <Tick checked={understood} onChange={setUnderstood}>I understand: {server}'s deploy record is cleared and it starts again from its own model.</Tick>
      </Step>
      <Step n={2} title={`Clear ${server}'s deploy record`} state={stateOf(done, understood)}>
        {!done && (
          <>
            <div className="space-y-1">
              <p className="text-[11px] text-muted-foreground">Type <span className="font-mono text-foreground">{server}</span> to confirm</p>
              <input value={confirm} onChange={e => setConfirm(e.target.value)} placeholder={server} className={inputCls} />
            </div>
            <button onClick={run} disabled={busy || confirm.trim() !== server} className={btnDanger}>
              <RotateCcw size={12} /> {busy ? 'Working…' : `Clear ${server}'s deploy record`}
            </button>
          </>
        )}
        {error && (
          <Note tone="warn">
            <p className="flex items-center gap-1"><AlertTriangle size={11} /> {error}</p>
            {blocked?.length ? <p>Deploy or retire first: {blocked.map(s => `"${s.name}"`).join(', ')}.</p> : null}
          </Note>
        )}
        {done && <Note tone="ok"><p className="flex items-center gap-1"><CheckCircle2 size={11} /> {result.note}</p></Note>}
      </Step>
      <Step n={3} title="Link the new repository" state={stateOf(false, done)}>
        <p className="text-[11px] text-muted-foreground">Deploy → GitHub setup → link {server} to the new repository. Its starting point is its own model.</p>
      </Step>
    </div>
  )
}

// ── About to restore or re-clone DEV ──────────────────────────────────────────
function PrepareDevRestore({ server }) {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [open, setOpen] = useState(null)
  const [ticks, setTicks] = useState({ ctx: false, restore: false, reconnect: false })

  const run = async () => {
    setBusy(true); setError(null); setResult(null); setOpen(null)
    try { setResult(await post('/api/deploy/prepare-dev-restore', { server })) }
    catch (e) {
      setError(e.message)
      setOpen(Array.isArray(e.body?.open) ? e.body.open : null)
    } finally { setBusy(false) }
  }

  const clear = !!result?.ok
  const tick = (k) => (v) => setTicks(t => ({ ...t, [k]: v }))
  return (
    <div>
      <Intro icon={ServerCog} title="About to restore or re-clone DEV"
        why="An open change set would be lost when DEV is replaced. This checks there is none, then walks you through the restore. It writes nothing and restores nothing itself." />
      <Step n={1} title={`Check ${server} has no open change set`} state={stateOf(clear, true)}>
        {!clear && (
          <button onClick={run} disabled={busy} className={btnPlain}>
            <ServerCog size={12} /> {busy ? 'Checking…' : `Check ${server}`}
          </button>
        )}
        {error && (
          <Note tone="warn">
            <p className="flex items-center gap-1"><AlertTriangle size={11} /> {error}</p>
            {open?.length ? <p>Close or retire first: {open.map(s => `"${s.name}"`).join(', ')}.</p> : null}
          </Note>
        )}
        {clear && <Note tone="ok"><p className="flex items-center gap-1"><CheckCircle2 size={11} /> {result.note}</p></Note>}
      </Step>
      <Step n={2} title={`Keep ${server}'s }git.ctx`} state={stateOf(ticks.ctx, clear)}>
        <Tick checked={ticks.ctx} onChange={tick('ctx')}>Saved — it holds {server}'s Git label and goes back on the replaced server.</Tick>
      </Step>
      <Step n={3} title={`Restore or re-clone ${server}, outside the IDE`} state={stateOf(ticks.restore, clear && ticks.ctx)}>
        <Tick checked={ticks.restore} onChange={tick('restore')}>Done — {server} is restored and running.</Tick>
      </Step>
      <Step n={4} title="Reconnect the IDE" state={stateOf(ticks.reconnect, clear && ticks.ctx && ticks.restore)}>
        <p className="text-[11px] text-muted-foreground">Sign in to {server} again. The Git label is checked on reconnect.</p>
        <Tick checked={ticks.reconnect} onChange={tick('reconnect')}>Reconnected.</Tick>
      </Step>
    </div>
  )
}

const ACTIONS = [
  { id: 'reclone', icon: RefreshCw, title: 'TEST has been rebuilt from PROD', line: "After every PROD deploy. Records TEST's new starting point." },
  { id: 'restore', icon: Undo2, title: 'A deploy went wrong and the target was restored', line: 'After a bad deploy, once the data folder is restored from its backup.' },
  { id: 'start-again', icon: RotateCcw, title: 'Moving this server to a new Git repository', line: 'When the repository is broken or replaced.' },
  { id: 'dev-restore', icon: ServerCog, title: 'About to restore or re-clone DEV', line: 'Before DEV is replaced, so no open change set is lost.' },
]

export default function DeployAdmin({ server }) {
  const [action, setAction] = useState(null)
  const chosen = ACTIONS.find(a => a.id === action)

  return (
    <div className="flex-1 overflow-auto p-6">
      <div className="max-w-3xl mx-auto flex flex-col gap-4">
        {!chosen && (
          <>
            <div className="space-y-1">
              <h2 className="text-sm font-semibold">Deploy administration — what happened?</h2>
              <p className="text-xs text-muted-foreground">
                Come here when something has happened to a server outside the normal flow. Pick what happened, and
                Admin walks you through it one step at a time. Nothing here is part of a deploy.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ACTIONS.map(a => (
                <button key={a.id} onClick={() => setAction(a.id)}
                  className="text-left border border-border rounded-lg p-4 hover:bg-muted/50 hover:border-foreground/30 transition-colors space-y-1.5">
                  <p className="text-xs font-semibold flex items-center gap-1.5"><a.icon size={14} className="text-muted-foreground" /> {a.title}</p>
                  <p className="text-[11px] text-muted-foreground">{a.line}</p>
                </button>
              ))}
            </div>
          </>
        )}
        {chosen && (
          <>
            <button onClick={() => setAction(null)} className="self-start inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground">
              <ArrowLeft size={12} /> Back to Admin
            </button>
            <div className="border border-border rounded-lg p-5">
              {action === 'reclone' && <RecloneTest currentServer={server} />}
              {action === 'restore' && <RecordRestore currentServer={server} />}
              {action === 'start-again' && <StartAgain server={server} />}
              {action === 'dev-restore' && <PrepareDevRestore server={server} />}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
