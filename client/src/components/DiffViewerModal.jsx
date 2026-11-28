import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { DiffEditor } from '@monaco-editor/react'
import { useStore } from '@/store'
import { registerTM1Theme } from '@/lib/tm1-functions'

function stateToText(state, objectType) {
  if (!state) return ''
  switch (objectType) {
    case 'rules':
      return state.text ?? ''
    case 'process':
      return [
        `#-- Prolog --\n${state.prolog ?? ''}`,
        `#-- Metadata --\n${state.metadata ?? ''}`,
        `#-- Data --\n${state.data ?? ''}`,
        `#-- Epilog --\n${state.epilog ?? ''}`,
      ].join('\n\n')
    case 'subset':
      return state.expression ?? (state.elements ?? []).join('\n')
    case 'view':
      return state.type === 'mdx'
        ? (state.mdx ?? '')
        : JSON.stringify(state.definition ?? state, null, 2)
    // Dimension structure logs one element or one link at a time, not a whole
    // file — read as a sentence, not as JSON.
    case 'dimension':
      if (state.element && state.parent) {
        return `link: ${state.element} under ${state.parent}, weight ${state.weight ?? 1}${state.hierarchy ? `\nhierarchy: ${state.hierarchy}` : ''}`
      }
      if (state.element) {
        return `element: ${state.element} (${state.type ?? 'Numeric'})${state.parent ? ` under ${state.parent}` : ''}${state.hierarchy ? `\nhierarchy: ${state.hierarchy}` : ''}`
      }
      return state.dimension ? `dimension: ${state.dimension}\n(the object itself, no structure recorded)` : JSON.stringify(state, null, 2)
    case 'cube':
      return state.cube
        ? `cube: ${state.cube}${(state.dimensions ?? []).length ? `\ndimensions: ${state.dimensions.join(', ')}` : ''}`
        : JSON.stringify(state, null, 2)
    case 'attribute':
      return state.attribute
        ? `attribute: ${state.attribute}${state.type ? ` (${state.type})` : ''}${state.dimension ? ` on ${state.dimension}` : ''}`
        : JSON.stringify(state, null, 2)
    default:
      return JSON.stringify(state, null, 2)
  }
}

function langFor(objectType, state) {
  if (objectType === 'rules')   return 'tm1rules'
  if (objectType === 'process') return 'tm1ti'
  if (objectType === 'subset')  return 'mdx'
  if (objectType === 'view')    return state?.type === 'native' ? 'json' : 'mdx'
  return 'plaintext'
}

function fmtDateTime(ts) {
  if (!ts) return ''
  try { return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) } catch { return ts }
}

// Two shapes: `entry` (a change-log row, before/after state) and `view` (Review's
// View change: two file versions, plus a plain summary for a dimension).
export default function DiffViewerModal({ entry, view, onClose }) {
  const { dark } = useStore()
  const [showFiles, setShowFiles] = useState(!(view?.summary ?? []).length)

  const original = view ? (view.beforeText ?? '') : stateToText(entry.before_state, entry.object_type)
  const modified = view ? (view.afterText  ?? '') : stateToText(entry.after_state,  entry.object_type)
  const language = view ? (view.language ?? 'plaintext') : langFor(entry.object_type, entry.before_state ?? entry.after_state)

  // Monaco's DiffEditor disposes its two text models during unmount, and if the
  // whole modal is unmounted at the same moment (closing the wizard that owns it
  // takes this with it) the widget still holds a reference: "TextModel got
  // disposed before DiffEditorWidget model got reset". Keeping the models means
  // the widget never disposes them out from under itself; we dispose them a tick
  // later, after the widget is gone.
  const models = useRef(null)
  useEffect(() => {
    const held = models
    return () => {
      const m = held.current
      if (!m) return
      held.current = null
      setTimeout(() => {
        try { m.original?.dispose() } catch { /* already gone */ }
        try { m.modified?.dispose() } catch { /* already gone */ }
      }, 0)
    }
  }, [])

  // Esc closes the diff rather than the thing behind it.
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose?.() } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 bg-black/60 z-[200] flex items-center justify-center" onClick={onClose}>
      <div
        className="w-[960px] h-[620px] bg-background border border-border rounded-lg shadow-2xl flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-border bg-muted/30 shrink-0">
          <div>
            <div className="text-sm font-semibold">{view?.title ?? entry.object_name}</div>
            <div className="text-[10px] text-muted-foreground">
              {view
                ? view.subtitle
                : <>{fmtDateTime(entry.timestamp)} · {entry.action.replace(/_/g, ' ')}{entry.session_name && ` · ${entry.session_name}`}</>}
            </div>
          </div>
          <div className="flex items-center gap-6 text-[10px] text-muted-foreground mr-4">
            <span>← Before</span>
            <span>After →</span>
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
            <X size={14} />
          </button>
        </div>

        {/* A dimension reads as a list of changes first; the files are one click away. */}
        {view && (view.summary ?? []).length > 0 && (
          <div className="shrink-0 border-b border-border bg-muted/10 max-h-[45%] overflow-auto">
            <div className="flex items-center gap-2 px-4 py-1.5 border-b border-border/60">
              <span className="text-[11px] font-medium text-foreground">What changes</span>
              <div className="flex-1" />
              <button onClick={() => setShowFiles(v => !v)} className="text-[10px] text-muted-foreground underline underline-offset-2 hover:text-foreground">
                {showFiles ? 'Hide the files' : 'Show the files'}
              </button>
            </div>
            <ul className="px-4 py-2 space-y-0.5">
              {(view.summary ?? []).map((line, i) => (
                <li key={i} className="text-[11px] text-muted-foreground">
                  <span className="text-foreground">•</span> {line}
                </li>
              ))}
            </ul>
          </div>
        )}
        {(!view || showFiles) && (
        <div className="flex-1 min-h-0">
          <DiffEditor
            original={original}
            modified={modified}
            language={language}
            theme={dark ? 'tm1-dark' : 'tm1-light'}
            keepCurrentOriginalModel
            keepCurrentModifiedModel
            options={{
              readOnly:             true,
              fixedOverflowWidgets: true,
              minimap:              { enabled: false },
              fontSize:             12,
              renderSideBySide:     true,
              scrollBeyondLastLine: false,
            }}
            onMount={(editor, monaco) => {
              models.current = {
                original: editor.getOriginalEditor().getModel(),
                modified: editor.getModifiedEditor().getModel(),
              }
              registerTM1Theme(monaco, dark)
            }}
          />
        </div>
        )}
      </div>
    </div>
  )
}
