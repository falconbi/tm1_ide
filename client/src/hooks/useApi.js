import { useQuery, useQueries, useMutation, useQueryClient } from '@tanstack/react-query'
import { useMemo, useCallback, useState } from 'react'
import { useStore } from '@/store'
import { toast } from 'sonner'
import { conflictEntry } from '@/lib/conflict'
import { get, post, patch, del, request } from '@/lib/api'
import { readyToRelease, inProgress, SESSIONS_LIMIT } from '@/lib/deploy/change-sets'

// ── Global /api fetch wrapper ─────────────────────────────────────────────────
// 1. Attaches the IDE token to every same-origin /api call that lacks one (some
//    components call request() directly).
// 2. Spots the server's "sign in to this TM1 server" answer (401 + needsServerLogin)
//    from ANY fetch and raises 'tm1-server-login' — ServerLoginDialog handles it.
if (typeof window !== 'undefined' && !window.__tm1FetchWrapped) {
  const nativeFetch = window.fetch.bind(window)
  const enc = encodeURIComponent
  const WRITE = new Set(['POST', 'PATCH', 'DELETE'])
  const EXCLUDED = ['/api/auth/', '/api/sessions/', '/api/assertions', '/api/deploy', '/api/git', '/api/servers', '/api/config', '/api/catalog', '/api/explorer', '/api/log', '/api/model-health', '/api/git-readiness', '/api/readiness', '/api/admin', '/api/files', '/api/sql', '/api/jobs', '/api/maintenance', '/api/users', '/api/notebooks', '/api/period', '/api/search', '/api/mcp', '/api/function-catalog', '/api/subset/preview', '/api/mdx', '/api/lens', '/api/lenses']
  const tok = () => localStorage.getItem('tm1-token') ?? ''
  // Read-only (PROD-posture) and Simple-mode servers, from /api/servers
  // (listServersWithFlags), cached once per page load. Both skip the change-set
  // prompt; read-only also names the write-refused toast.
  const readOnlyServers = new Set()
  const simpleServers = new Set()
  let readOnlyLoaded = false
  let readOnlyLoadPromise = null
  // Loaded only by a 2xx response carrying an array — a 401/500/non-array (e.g.
  // before a token exists) leaves readOnlyLoaded false so a later save retries.
  const loadReadOnlyServers = () => {
    readOnlyLoadPromise = nativeFetch('/api/servers', { headers: { 'x-ide-token': tok() } })
      .then(r => (r.ok ? r.json().catch(() => null) : null))
      .then(list => {
        if (!Array.isArray(list)) return
        readOnlyLoaded = true
        readOnlyServers.clear()
        simpleServers.clear()
        for (const s of list) {
          const key = String(s?.name ?? '').toLowerCase()
          if (s?.readOnly) readOnlyServers.add(key)
          if (s?.simple) simpleServers.add(key)
        }
      })
      .catch(() => { /* auth/network hiccup — not loaded; the next save attempts again */ })
      .finally(() => { if (!readOnlyLoaded) readOnlyLoadPromise = null })   // never reuse a failed attempt
    return readOnlyLoadPromise
  }
  loadReadOnlyServers() // page-load warmth only, not relied upon — a backend restart
                        // or a first visit has no token, and sign-in doesn't reload.
  // Simple mode switched in Server Admin — reload the flags so the next save follows it
  window.addEventListener('tm1-servers-changed', () => { loadReadOnlyServers() })
  // First save with no open change set → prompt for a name and start one.
  const ensureChangeSet = async (server) => {
    // Lazy: if the read-only flags aren't loaded yet, await one load attempt
    // before deciding whether to prompt.
    if (!readOnlyLoaded) {
      if (!readOnlyLoadPromise) loadReadOnlyServers()
      try { await readOnlyLoadPromise } catch { /* fall through to the prompt */ }
      if (!readOnlyLoaded) readOnlyLoadPromise = null   // allow a fresh attempt next save
    }
    const key = String(server ?? '').toLowerCase()
    if (readOnlyServers.has(key) || simpleServers.has(key)) return
    try {
      const r = await nativeFetch(`/api/sessions/active?server=${enc(server)}`, { headers: { 'x-ide-token': tok() } })
      const s = await r.json().catch(() => null)
      if (s?.id) return
      const name = window.prompt(`No change set is open on ${server}. Name a change set to record this change:`, '')
      if (!name || !name.trim()) return
      await nativeFetch('/api/sessions/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ide-token': tok() },
        body: JSON.stringify({ name: name.trim(), server, user: localStorage.getItem('tm1-username') || 'unknown' }),
      })
      window.dispatchEvent(new CustomEvent('tm1-sessions-changed'))
    } catch { /* prompts are best-effort — never block a save */ }
  }
  // Sign-in calls answer 401 for a rejected password — that must not end the session.
  const SIGN_IN_ROUTES = ['/api/auth/login', '/api/auth/server-login', '/api/auth/setup-login', '/api/auth/local-session']
  window.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input?.url ?? ''
    const method = (init?.method ?? (typeof input !== 'string' ? input?.method : undefined) ?? 'GET').toUpperCase()
    if (url.startsWith('/api/') && WRITE.has(method)) {
      const headers = new Headers(init.headers ?? (typeof input !== 'string' ? input.headers : undefined))
      if (!headers.has('x-ide-token')) headers.set('x-ide-token', tok())
      init = { ...init, headers }
      const q = (url.split('?')[1] ?? '')
      const server = new URLSearchParams(q).get('server')
      if (server && !EXCLUDED.some(p => url.startsWith(p))) {
        await ensureChangeSet(server)
      }
    } else if (url.startsWith('/api/')) {
      const headers = new Headers(init.headers ?? (typeof input !== 'string' ? input.headers : undefined))
      if (!headers.has('x-ide-token')) headers.set('x-ide-token', tok())
      init = { ...init, headers }
    }
    const r = await nativeFetch(input, init)
    // A write that landed in a change set changes that set's size, and the header
    // count is only refreshed by this event. Save routes answer { noSession } —
    // noSession === false means a change was recorded. (Before this, the count
    // stayed at its old value until a reload.)
    if (r.ok && WRITE.has(method) && url.startsWith('/api/')) {
      r.clone().json().then(d => {
        if (d && d.noSession === false) window.dispatchEvent(new CustomEvent('tm1-sessions-changed'))
      }).catch(() => {})
    }
    // A write refused on a read-only (PROD-posture) server — one toast, fixed id
    // so it never duplicates while the user keeps trying.
    if (r.status === 409 && url.startsWith('/api/')) {
      r.clone().json().then(d => {
        if (d?.readOnly && d?.server) {
          toast.warning(`${d.server} is read-only — changes are only allowed through an approved deploy.`, { id: 'tm1-readonly-toast', duration: 8000 })
        }
      }).catch(() => {})
    }
    if (r.status === 401 && url.startsWith('/api/')) {
      r.clone().json().then(d => {
        if (d?.needsServerLogin) {
          window.dispatchEvent(new CustomEvent('tm1-server-login', { detail: { server: d.needsServerLogin, rejected: !!d.rejected } }))
        } else if (!SIGN_IN_ROUTES.some(p => url.startsWith(p)) && tok()) {
          // The IDE session itself has ended (e.g. the backend restarted). Every
          // screen goes back to the sign-in page at once, instead of half-working
          // until a page refresh. Once only: clearAuth removes the token.
          window.dispatchEvent(new CustomEvent('tm1-unauthorized', { detail: { reason: d?.error ?? 'session ended' } }))
        }
      }).catch(() => {})
    }
    return r
  }
  window.__tm1FetchWrapped = true
}

export const useLogin  = () => useMutation({ mutationFn: ({ username, password, server }) => post('/api/auth/login', { username, password, server }) })

const enc = encodeURIComponent

export const useConfig    = ()                    => useQuery({ queryKey: ['config'],                     queryFn: () => get('/api/config'), staleTime: Infinity })
export const useServers   = ()                    => useQuery({ queryKey: ['servers'],                    queryFn: () => get('/api/servers') })
// Simple mode (config/servers.json): the deploy process is hidden on this server
export function useIsSimple(server) {
  const { data: servers = [] } = useServers()
  const key = String(server ?? '').toLowerCase()
  return Array.isArray(servers) && servers.some(s => s?.simple && String(s.name).toLowerCase() === key)
}
export const elementsQuery = (server, dim, hierarchy) => ({
  queryKey: ['elements', server, dim, hierarchy],
  queryFn:  () => get(`/api/elements?server=${enc(server)}&dimension=${enc(dim)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`),
  enabled:  !!server && !!dim,
})
export const useElements           = (server, dim, hierarchy) => useQuery(elementsQuery(server, dim, hierarchy))
export const useElementsWithIndex  = (server, dim, hierarchy) => useQuery({ queryKey: ['elements-index', server, dim, hierarchy],     queryFn: () => get(`/api/elements?server=${enc(server)}&dimension=${enc(dim)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}&index=1`), enabled: !!server && !!dim })
export const useElementsTree  = (server, dim, hierarchy) => useQuery({ queryKey: ['elements-tree', server, dim, hierarchy], queryFn: () => get(`/api/elements/tree?server=${enc(server)}&dimension=${enc(dim)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`), enabled: !!server && !!dim, staleTime: 60_000 })
// Element trees for any number of dimensions at once (shares the cache with useElementsTree)
// each entry a dimension name, or { dim, hierarchy } for an ALT H
export const useElementsTrees = (server, dims) => useQueries({
  queries: (dims ?? []).map(d => {
    const dim = typeof d === 'string' ? d : d?.dim
    const hierarchy = typeof d === 'string' ? undefined : (d?.hierarchy && d.hierarchy !== dim ? d.hierarchy : undefined)
    return { queryKey: ['elements-tree', server, dim, hierarchy], queryFn: () => get(`/api/elements/tree?server=${enc(server)}&dimension=${enc(dim)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`), enabled: !!server && !!dim, staleTime: 60_000 }
  }),
})
export const useEdges     = (server, dim, hierarchy) => useQuery({ queryKey: ['edges', server, dim, hierarchy],    queryFn: () => get(`/api/edges?server=${enc(server)}&dimension=${enc(dim)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`),    enabled: !!server && !!dim })
// { process: [Lens title, ...] } — the processes behind Lens buttons, from each Lens's declared runs.
export const useLensProcessUsage = (server) => useQuery({ queryKey: ['lens-process-usage', server], queryFn: () => get(`/api/lens/process-usage?server=${enc(server)}`), enabled: !!server, staleTime: 60_000 })
export const cubemapModelQuery = (server) => ({
  queryKey: ['cubemap-model', server],
  queryFn:  () => get(`/api/cubemap/model?server=${enc(server)}`),
  enabled:  !!server,
  staleTime: 0,
})
export const cubeDataSourcesQuery = (server, cube, refresh = false) => ({
  queryKey: ['cube-data-sources', server, cube],
  queryFn:  () => get(`/api/cube/data-sources?server=${enc(server)}&cube=${enc(cube)}${refresh ? '&refresh=1' : ''}`),
  enabled:  !!server && !!cube,
  staleTime: 0,
})
export function useCubeDataSources(server, cube) {
  const queryClient = useQueryClient()
  const query = useQuery(cubeDataSourcesQuery(server, cube))
  const refresh = useCallback(async () => {
    const data = await queryClient.fetchQuery(cubeDataSourcesQuery(server, cube, true))
    queryClient.setQueryData(cubeDataSourcesQuery(server, cube).queryKey, data)
    return data
  }, [queryClient, server, cube])
  return { ...query, loading: query.isFetching, refresh }
}
export const processSummariesQuery = (server) => ({
  queryKey: ['process-summaries', server],
  queryFn:  () => get(`/api/process/summaries?server=${enc(server)}`),
  enabled:  !!server,
  staleTime: 0,
})
export const useCubes    = (server)     => useQuery({ queryKey: ['cubes', server],     queryFn: () => get(`/api/cubes?server=${enc(server)}`),      enabled: !!server })
export const useDims     = (server)     => useQuery({ queryKey: ['dims', server],      queryFn: () => get(`/api/dimensions?server=${enc(server)}`),  enabled: !!server })
export const useDeleteDimension = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ server, name }) => del(`/api/dimension?server=${enc(server)}&name=${enc(name)}`),
    onSuccess: (_, { server }) => queryClient.invalidateQueries({ queryKey: ['dims', server] }),
  })
}
export const useDeleteCube = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ server, name }) => del(`/api/cube?server=${enc(server)}&name=${enc(name)}`),
    onSuccess: (_, { server }) => queryClient.invalidateQueries({ queryKey: ['cubes', server] }),
  })
}
export const useCreateCube = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ server, name, dims }) => post('/api/cube', { server, name, dims }),
    onSuccess: (_, { server }) => queryClient.invalidateQueries({ queryKey: ['cubes', server] }),
  })
}
export const useDeleteProcess = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ server, name }) => del(`/api/process?server=${enc(server)}&name=${enc(name)}`),
    onSuccess: (_, { server }) => queryClient.invalidateQueries({ queryKey: ['procs', server] }),
  })
}
export const useDeleteChore = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ server, name }) => del(`/api/chore?server=${enc(server)}&name=${enc(name)}`),
    onSuccess: (_, { server }) => queryClient.invalidateQueries({ queryKey: ['chores', server] }),
  })
}
export const useDeleteSubset = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ server, dimension, name, hierarchy }) =>
      del(`/api/subset?server=${enc(server)}&dimension=${enc(dimension)}&name=${enc(name)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`),
    onSuccess: (_, { server, dimension }) =>
      queryClient.invalidateQueries({ queryKey: ['subsets', server, dimension] }),
  })
}
export const useProcs        = (server) => useQuery({ queryKey: ['procs', server],      queryFn: () => get(`/api/processes?server=${enc(server)}`),                enabled: !!server })
export const useODBCProcs    = (server) => useQuery({ queryKey: ['procs-odbc', server], queryFn: () => get(`/api/processes?server=${enc(server)}&datasource=odbc`), enabled: !!server, staleTime: 30_000 })
export const useChores          = (server) => useQuery({ queryKey: ['chores', server],          queryFn: () => get(`/api/chores?server=${enc(server)}`),          enabled: !!server })
export const useChore           = (server, name) => useQuery({ queryKey: ['chore', server, name], queryFn: () => get(`/api/chore?server=${enc(server)}&name=${enc(name)}`), enabled: !!server && !!name })
export const useControlObjects  = (server) => useQuery({ queryKey: ['control-objects', server], queryFn: () => get(`/api/control/objects?server=${enc(server)}`), enabled: !!server, staleTime: 60_000 })
export const useRules    = (server, cube) => useQuery({ queryKey: ['rules', server, cube], queryFn: () => get(`/api/rules?server=${enc(server)}&cube=${enc(cube)}`), enabled: !!server && !!cube })
export const useProcess  = (server, name) => useQuery({ queryKey: ['process', server, name], queryFn: () => get(`/api/process?server=${enc(server)}&name=${enc(name)}`), enabled: !!server && !!name })

export const errorLogContentQuery = (server, filename) => ({
  queryKey: ['process-errorlog-content', server, filename],
  queryFn:  () => get(`/api/process/errorlog/content?server=${enc(server)}&filename=${enc(filename)}`),
  enabled:  !!(server && filename),
})

// The raw text of a document in the server's Files folder. `request()` throws
// the server's own message on a non-2xx answer, which is what the caller wants.
export const fileContentQuery = (server, name) => ({
  queryKey: ['file-content', server, name],
  queryFn:  () => request(`/api/files/content?server=${enc(server)}&name=${enc(name)}`).then(r => r.text()),
  enabled:  !!(server && name),
})

export const useCheckReferences = () => useMutation({
  mutationFn: ({ server, sections }) => post('/api/process/check-references', { server, sections }),
})

export const useSaveRules = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ server, cube, rules }) =>
      post(`/api/rules?server=${enc(server)}&cube=${enc(cube)}`, { rules }),
    onSuccess: (_, { server, cube }) => {
      queryClient.invalidateQueries({ queryKey: ['rules', server, cube] })
      queryClient.invalidateQueries({ queryKey: ['object-history', server, 'rules', cube] })
    },
  })
}

export const useCheckRules = () => useMutation({
  mutationFn: ({ server, cube, rules }) => post('/api/rules/check', { server, cube, rules }),
})

export const useCheckRuleReferences = () => useMutation({
  mutationFn: ({ server, cube, rules }) => post('/api/cube/rules/check-references', { server, cube, rules }),
})

export const useSaveProcess = () => useMutation({
  mutationFn: ({ server, name, body }) =>
    post(`/api/process?server=${enc(server)}&name=${enc(name)}`, body),
})

export const useDebugProcess = () => useMutation({
  mutationFn: ({ server, name, params, sections, watches, breakpoints, captureWhen }) => {
    const bpArrays = Object.fromEntries(
      Object.entries(breakpoints ?? {}).map(([k, v]) => [k, [...(v instanceof Set ? v : [])]])
    )
    return post('/api/process/debug', { server, name, params, sections, watches, breakpoints: bpArrays, captureWhen })
  },
})

export const useSearchProcesses = () => useMutation({
  mutationFn: ({ server, q }) =>
    get(`/api/processes/search?server=${enc(server)}&q=${enc(q)}`),
})

export const useCreateProcess = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ server, name }) =>
      post(`/api/process/create?server=${enc(server)}&name=${enc(name)}`, {}),
    onSuccess: (_, { server }) =>
      queryClient.invalidateQueries({ queryKey: ['procs', server] }),
  })
}

export const useCreateChore = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ server, name, body }) =>
      post(`/api/chore?server=${enc(server)}`, { Name: name, ...body }),
    onSuccess: (_, { server }) => {
      queryClient.invalidateQueries({ queryKey: ['chores', server] })
    },
  })
}

export const useSaveChore = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ server, name, body }) =>
      patch(`/api/chore?server=${enc(server)}&name=${enc(name)}`, body),
    onSuccess: (_, { server, name }) => {
      queryClient.invalidateQueries({ queryKey: ['chore', server, name] })
      queryClient.invalidateQueries({ queryKey: ['chores', server] })
    },
  })
}

export const useRunProcess = () => useMutation({
  mutationFn: ({ server, name, params }) =>
    post(`/api/process/run?server=${enc(server)}&name=${enc(name)}`, { params }),
})

export const useViews = (server, cube) => useQuery({
  queryKey: ['views', server, cube],
  queryFn:  () => get(`/api/views?server=${enc(server)}&cube=${enc(cube)}`),
  enabled:  !!server && !!cube,
})

export const useLineage = (server, cube, enabled) => useQuery({
  queryKey: ['lineage', server, cube],
  queryFn:  () => get(`/api/lineage?server=${enc(server)}&cube=${enc(cube)}`),
  enabled:  !!server && !!cube && !!enabled,
  staleTime: 30_000,
})

export const useLineageConsumers = (server, cube, enabled) => useQuery({
  queryKey: ['lineage-consumers', server, cube],
  queryFn:  () => get(`/api/lineage/consumers?server=${enc(server)}&cube=${enc(cube)}`),
  enabled:  !!server && !!cube && !!enabled,
  staleTime: 30_000,
})

export const useSubsets = (server, dimension, hierarchy) => {
  const v = useStore(s => s.subsetVersions[`${server}::${dimension}`] ?? 0)
  return useQuery({
    queryKey: ['subsets', server, dimension, hierarchy, v],
    queryFn:  () => get(`/api/subsets?server=${enc(server)}&dimension=${enc(dimension)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`),
    enabled:  !!server && !!dimension,
    staleTime: 0,
  })
}

export const useSubset = (server, dimension, name, hierarchy) => useQuery({
  queryKey: ['subset', server, dimension, name, hierarchy],
  queryFn:  () => get(`/api/subset?server=${enc(server)}&dimension=${enc(dimension)}&name=${enc(name)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`),
  enabled:  !!server && !!dimension && !!name,
})

export const useSaveSubset = () => useMutation({
  mutationFn: ({ server, dimension, name, mdx, hierarchy }) =>
    post(`/api/subset?server=${enc(server)}&dimension=${enc(dimension)}&name=${enc(name)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`, { mdx }),
})

export const usePreviewMDX = () => useMutation({
  mutationFn: ({ server, dimension, mdx, hierarchy }) =>
    post(`/api/subset/preview?server=${enc(server)}&dimension=${enc(dimension)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`, { mdx }),
})

export const useGenerateMDX = () => useMutation({
  mutationFn: ({ server, dimension, prompt }) =>
    post(`/api/subset/generate`, { server, dimension, prompt }),
})

export const useGenerateViewMDX = () => useMutation({
  mutationFn: ({ server, cube, prompt }) =>
    post(`/api/mdx/generate`, { server, cube, prompt }),
})

export const useDimAttributes = (server, dimension) => useQuery({
  queryKey: ['dim-attributes', server, dimension],
  queryFn:  () => get(`/api/dimension/attributes?server=${enc(server)}&dimension=${enc(dimension)}`),
  enabled:  !!server && !!dimension,
  staleTime: 60_000,
})

export const useAttributeValues = (server, dimension, attribute) => useQuery({
  queryKey: ['attribute-values', server, dimension, attribute],
  queryFn:  () => get(`/api/dimension/attribute-values?server=${enc(server)}&dimension=${enc(dimension)}&attribute=${enc(attribute)}`),
  enabled:  !!server && !!dimension && !!attribute,
  staleTime: 60_000,
})

export const subsetElementsQuery = (server, dimension, name, hierarchy) => ({
  queryKey: ['subset-elements', server, dimension, name, hierarchy],
  queryFn:  () => get(`/api/subset/elements?server=${enc(server)}&dimension=${enc(dimension)}&name=${enc(name)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`),
  enabled:  !!server && !!dimension && !!name,
  staleTime: 0,
})

export const useSubsetElements = (server, dimension, name, hierarchy) => useQuery(subsetElementsQuery(server, dimension, name, hierarchy))

export const useSaveStaticSubset = () => useMutation({
  mutationFn: ({ server, dimension, name, elements, hierarchy }) =>
    post(`/api/subset/static?server=${enc(server)}&dimension=${enc(dimension)}&name=${enc(name)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`, { elements }),
})

export const cubeDimensionsQuery = (server, cube) => ({
  queryKey: ['cube-dims', server, cube],
  queryFn:  () => get(`/api/cube/dimensions?server=${enc(server)}&cube=${enc(cube)}`),
  enabled:  !!server && !!cube,
  staleTime: 60_000,
})
export const useCubeDimensions = (server, cube) => useQuery(cubeDimensionsQuery(server, cube))

export const viewPreviewRecordsQuery = (server, cube, view) => ({
  queryKey: ['view-preview-records', server, cube, view],
  queryFn: () => post(`/api/view/preview-records?server=${enc(server)}&cube=${enc(cube)}&view=${enc(view)}`, {}),
  enabled: !!(server && cube && view),
  staleTime: 60_000,
})

export const useViewPreviewRecords = (server, cube, view) => useQuery(viewPreviewRecordsQuery(server, cube, view))

export const useViewAxes = () => useMutation({
  mutationFn: ({ server, cube, view }) =>
    get(`/api/view/axes?server=${enc(server)}&cube=${enc(cube)}&view=${enc(view)}`),
})

export const useExecuteMDX = () => useMutation({
  mutationFn: ({ server, mdx }) =>
    post(`/api/mdx/execute?server=${enc(server)}`, { mdx }),
})

export const useSaveView = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ server, cube, name, mdx, nativeAxes }) =>
      post(`/api/view/save?server=${enc(server)}&cube=${enc(cube)}&name=${enc(name)}`,
           nativeAxes ? { nativeAxes } : { mdx }),
    onSuccess: (_data, { server, cube }) => {
      qc.invalidateQueries({ queryKey: ['views', server, cube] })
    },
  })
}

export const useSetDefaultView = () => {
    const qc = useQueryClient()
    return useMutation({
        mutationFn: ({ server, cube, name }) =>
            post(`/api/view/set-default?server=${enc(server)}&cube=${enc(cube)}&name=${enc(name)}`),
        onSuccess: (_, { server, cube }) =>
            qc.invalidateQueries({ queryKey: ['default-view', server, cube] }),
    })
}

export const useDeleteView = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ server, cube, name }) => del(`/api/view?server=${enc(server)}&cube=${enc(cube)}&name=${enc(name)}`),
    onSuccess: (_data, { server, cube }) => {
      qc.invalidateQueries({ queryKey: ['views', server, cube] })
    },
  })
}

export const useMultiFormatAttrs = (server, dims) => {
  const formatVersions = useStore(s => s.formatVersions)
  const versionKey = (dims ?? []).map(d => formatVersions[`${server}::${d}`] ?? 0).join(',')
  return useQuery({
    queryKey: ['format-attrs', server, ...(dims ?? []).slice().sort(), versionKey],
    queryFn:  () => get(`/api/dimensions/format-attrs?server=${enc(server)}&dims=${(dims ?? []).map(enc).join(',')}`),
    enabled:  !!server && !!(dims?.length),
    staleTime: 60_000,
  })
}

export const elementAttrsQuery = (server, dim, element, hierarchy) => ({
  queryKey: ['element-attrs', server, dim, element, hierarchy],
  queryFn:  () => get(`/api/element/attributes?server=${enc(server)}&dimension=${enc(dim)}&element=${enc(element)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`),
  enabled:  !!server && !!dim && !!element,
  staleTime: 30_000,
})
export const useElementAttrValues = (server, dim, element, hierarchy) => useQuery(elementAttrsQuery(server, dim, element, hierarchy))

// the hierarchies of several dimensions at once (e.g. every dimension of a cube, to offer each ALT H)
export const useHierarchiesFor = (server, dims) => useQueries({
  queries: (dims ?? []).map(dim => ({ queryKey: ['hierarchies', server, dim], queryFn: () => get(`/api/hierarchies?server=${enc(server)}&dimension=${enc(dim)}`), enabled: !!server && !!dim, staleTime: 60_000 })),
})

export const useHierarchies = (server, dim) => useQuery({
  queryKey: ['hierarchies', server, dim],
  queryFn:  () => get(`/api/hierarchies?server=${enc(server)}&dimension=${enc(dim)}`),
  enabled:  !!server && !!dim,
  staleTime: 60_000,
})

export const useAddElement = () => useMutation({
  mutationFn: ({ server, dimension, name, type, hierarchy, parent, before }) =>
    post(`/api/dimension/element?server=${enc(server)}&dimension=${enc(dimension)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`, { name, type, parent, before }),
})

export const useDeleteElement = () => useMutation({
  mutationFn: ({ server, dimension, name, hierarchy }) =>
    del(`/api/dimension/element?server=${enc(server)}&dimension=${enc(dimension)}&name=${enc(name)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`),
})

export const useAddEdge = () => useMutation({
  mutationFn: ({ server, dimension, parent, child, weight, hierarchy }) =>
    post(`/api/dimension/edge?server=${enc(server)}&dimension=${enc(dimension)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`, { parent, child, weight: weight ?? 1 }),
})

export const useSetComponent = () => useMutation({
  mutationFn: ({ server, dimension, parent, child, before, weight, hierarchy }) =>
    post(`/api/dimension/component?server=${enc(server)}&dimension=${enc(dimension)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`, { parent, child, before: before ?? null, weight: weight ?? 1 }),
})

export const useDeleteEdge = () => useMutation({
  mutationFn: ({ server, dimension, parent, child, hierarchy }) =>
    del(`/api/dimension/edge?server=${enc(server)}&dimension=${enc(dimension)}&parent=${enc(parent)}&child=${enc(child)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`),
})

export const useCreateAttrDef = () => useMutation({
  mutationFn: ({ server, dimension, name, type, hierarchy }) =>
    post('/api/dimension/attribute-def', { server, dimension, name, type, hierarchy }),
})

export const useDeleteAttrDef = () => useMutation({
  mutationFn: ({ server, dimension, name, hierarchy }) =>
    del(`/api/dimension/attribute-def?server=${enc(server)}&dimension=${enc(dimension)}&name=${enc(name)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`),
})

export const useConvertToAlias = () => useMutation({
  mutationFn: ({ server, dimension, attribute, hierarchy }) =>
    post('/api/dimension/attribute/convert-to-alias', { server, dimension, attribute, hierarchy }),
})

export const useAttrGrid = (server, dimension, hierarchy) => useQuery({
  queryKey: ['attr-grid', server, dimension, hierarchy],
  queryFn:  () => get(`/api/dimension/attr-grid?server=${enc(server)}&dimension=${enc(dimension)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`),
  enabled:  !!server && !!dimension,
  staleTime: 30_000,
})

export const aliasValuesQuery = (server, dim, aliasAttr) => ({
  queryKey: ['alias-values', server, dim, aliasAttr],
  queryFn:  () => get(`/api/dimension/alias-values?server=${enc(server)}&dimension=${enc(dim)}&alias=${enc(aliasAttr)}`),
  enabled:  !!server && !!dim && !!aliasAttr,
  staleTime: 60_000,
})
export const useAliasValues = (server, dim, aliasAttr) => useQuery(aliasValuesQuery(server, dim, aliasAttr))
export const useWriteCell = () => useMutation({ mutationFn: (body) => post('/api/cells/write', body) })

export const useWriteElementAttribute = () => useMutation({
  mutationFn: (body) => post('/api/element/attribute', body),
})

export const useUpdateEdgeWeight = () => useMutation({
  mutationFn: ({ server, dimension, parent, child, weight, hierarchy }) =>
    patch(`/api/dimension/edge?server=${enc(server)}&dimension=${enc(dimension)}&parent=${enc(parent)}&child=${enc(child)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`, { weight }),
})

export const useSubsetUsage = (server, dimension, subset, hierarchy) => useQuery({
  queryKey: ['subset-usage', server, dimension, hierarchy, subset],
  queryFn:  () => get(`/api/subset/usage?server=${enc(server)}&dimension=${enc(dimension)}&subset=${enc(subset)}${hierarchy ? `&hierarchy=${enc(hierarchy)}` : ''}`),
  enabled:  !!server && !!dimension && !!subset,
  staleTime: 0,
})

export const useViewUsage = (server, cube, view) => useQuery({
  queryKey: ['view-usage', server, cube, view],
  queryFn:  () => get(`/api/view/usage?server=${enc(server)}&cube=${enc(cube)}&view=${enc(view)}`),
  enabled:  false,
  staleTime: 0,
})

// Cheap check from the cached process scan: is this view wired as a TI datasource?
export const useViewSourceUsage = (server, cube, view) => useQuery({
  queryKey: ['view-source-usage', server, cube, view],
  queryFn:  () => get(`/api/view/source-usage?server=${enc(server)}&cube=${enc(cube)}&view=${enc(view)}`),
  enabled:  !!(server && cube && view),
  staleTime: 30_000,
})

export const useDimensionUsage = (server, dimension) => useQuery({
  queryKey: ['dimension-usage', server, dimension],
  queryFn:  () => get(`/api/dimension/usage?server=${enc(server)}&dimension=${enc(dimension)}`),
  enabled:  !!server && !!dimension,
  staleTime: 0,
})

export const useCubeUsage = (server, cube) => useQuery({
  queryKey: ['cube-usage', server, cube],
  queryFn:  () => get(`/api/cube/usage?server=${enc(server)}&cube=${enc(cube)}`),
  enabled:  !!server && !!cube,
  staleTime: 0,
})

export const useProcessUsage = (server, process) => useQuery({
  queryKey: ['process-usage', server, process],
  queryFn:  () => get(`/api/process/usage?server=${enc(server)}&process=${enc(process)}`),
  enabled:  !!server && !!process,
  staleTime: 0,
})

// Alternate Hierarchies: what one is and who builds it; an element's parents per hierarchy; build from an attribute
export const useHierarchyInfo = (server, dim, hier) => useQuery({
  queryKey: ['hierarchy-info', server, dim, hier],
  queryFn:  () => get(`/api/hierarchy/info?server=${enc(server)}&dimension=${enc(dim)}&hierarchy=${enc(hier)}`),
  enabled:  !!server && !!dim && !!hier && hier !== dim,
  staleTime: 60_000,
})

export const useElementHierarchyParents = (server, dim, element, enabled = true) => useQuery({
  queryKey: ['element-hierarchy-parents', server, dim, element],
  queryFn:  () => get(`/api/element/hierarchy-parents?server=${enc(server)}&dimension=${enc(dim)}&element=${enc(element)}`),
  enabled:  enabled && !!server && !!dim && !!element,
  staleTime: 30_000,
})

export const useHierarchyFromAttribute = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body) => post('/api/hierarchy/from-attribute', body),
    onSuccess: (_, { server, dimension }) => {
      queryClient.invalidateQueries({ queryKey: ['hierarchies', server, dimension] })
      queryClient.invalidateQueries({ queryKey: ['procs', server] })
    },
  })
}

export const useCreateHierarchy = () => useMutation({
  mutationFn: ({ server, dimension, name }) =>
    post('/api/dimension/hierarchy', { server, dimension, name }),
})

export const usePawBookUsage = (server, cube, view) => useQuery({
  queryKey: ['paw-book-usage', server, cube, view],
  queryFn:  () => get(`/api/paw/book-usage?server=${enc(server)}&cube=${enc(cube)}${view ? `&view=${enc(view)}` : ''}`),
  enabled:  !!server && !!cube,
  staleTime: 0,
})

// ── SQL Editor ────────────────────────────────────────────────────────────────
export const useSQLConnections  = () => useQuery({ queryKey: ['sql-connections'], queryFn: () => get('/api/sql/connections'), staleTime: 0 })
export const useSaveSQLConn     = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (conn) => post('/api/sql/connections', conn), onSuccess: () => qc.invalidateQueries({ queryKey: ['sql-connections'] }) }) }
export const useDeleteSQLConn   = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (id)   => del(`/api/sql/connections/${enc(id)}`),  onSuccess: () => qc.invalidateQueries({ queryKey: ['sql-connections'] }) }) }
export const useTestSQLConn     = () => useMutation({ mutationFn: (conn) => post('/api/sql/test', conn) })
export const useExecuteSQL      = () => useMutation({ mutationFn: ({ connectionId, sql, params }) => post('/api/sql/execute', { connectionId, sql, params }) })
export const useSQLSchema       = (id) => useQuery({ queryKey: ['sql-schema', id], queryFn: () => get(`/api/sql/schema/${enc(id)}`), enabled: !!id, staleTime: 60_000 })
export const usePostToTI            = () => useMutation({ mutationFn: (body) => post('/api/sql/post-to-ti', body) })
export const usePreviewDatasource   = () => useMutation({ mutationFn: (body) => post('/api/sql/preview-datasource', body) })
export const useSQLQueries     = (connectionId) => useQuery({ queryKey: ['sql-queries', connectionId], queryFn: () => get(`/api/sql/queries${connectionId ? `?connectionId=${enc(connectionId)}` : ''}`), staleTime: 0 })
export const useSaveSQLQuery   = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (q) => post('/api/sql/queries', q), onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ['sql-queries', v.connectionId] }) }) }
export const useDeleteSQLQuery = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id }) => del(`/api/sql/queries/${enc(id)}`), onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ['sql-queries', v.connectionId] }) }) }

export const useCreateDimension  = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body) => post('/api/dimension/create', body),
    onSuccess: (_, { server }) => queryClient.invalidateQueries({ queryKey: ['dims', server] }),
  })
}
export const useBulkDimImport    = () => useMutation({ mutationFn: (body) => post('/api/dimension/bulk-import', body) })
export const useBulkAttrImport   = () => useMutation({ mutationFn: (body) => post('/api/dimension/bulk-attr-import', body) })
export const useTraceCellCalc    = () => useMutation({ mutationFn: (body) => post('/api/cube/trace', body) })
export const useTransactionLog   = () => useMutation({
  mutationFn: ({ server, cube, top = 200, elements = null, days = 7 }) => {
    const p = new URLSearchParams({ server, cube, top, days })
    if (elements) p.set('elements', JSON.stringify(elements))
    return get(`/api/transactions?${p}`)
  },
})
// Put one cell back to its value before a logged change (admins only; 409 when it has changed since).
export const useRestoreCell      = () => useMutation({ mutationFn: (body) => post('/api/transactions/restore', body) })
export const useJobs             = (server, opts = {}) => useQuery({ queryKey: ['jobs', server], queryFn: () => get(`/api/jobs?server=${enc(server)}`), enabled: !!server, staleTime: 0, ...opts })
export const useCancelJob        = () => useMutation({ mutationFn: ({ server, id }) => post(`/api/job/cancel?server=${enc(server)}&id=${enc(id)}`, {}) })

// ── Server admin ──────────────────────────────────────────────────────────────
export const useServerMetrics        = (server, opts = {}) => useQuery({ queryKey: ['metrics', server], queryFn: () => get(`/api/admin/metrics?server=${enc(server)}`), enabled: !!server, staleTime: 15_000, ...opts })
export const useActiveConfiguration  = (server, opts = {}) => useQuery({ queryKey: ['config', server],  queryFn: () => get(`/api/admin/configuration?server=${enc(server)}`), enabled: !!server, staleTime: 30_000, ...opts })
export const useMaintenanceMode      = () => useMutation({ mutationFn: ({ server, enable }) => post(`/api/admin/maintenance/${enable ? 'enable' : 'disable'}`, { server }) })
// Simple mode switch — TM1 admins only; refreshes the server flags everywhere
export function useSetSimpleMode() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ server, simple }) => post('/api/server/simple-mode', { server, simple }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['servers'] })
      window.dispatchEvent(new CustomEvent('tm1-servers-changed'))
    },
  })
}

// ── TM1 Sessions (who is connected) ──────────────────────────────────────────
export const useSessions          = (server, opts = {}) => useQuery({ queryKey: ['sessions', server], queryFn: () => get(`/api/tm1-sessions?server=${enc(server)}`), enabled: !!server, staleTime: 0, ...opts })
export const useDisconnectSession = () => useMutation({ mutationFn: ({ server, id }) => del(`/api/session?server=${enc(server)}&id=${enc(id)}`) })
export const useThreads           = (server, opts = {}) => useQuery({ queryKey: ['threads', server], queryFn: () => get(`/api/threads?server=${enc(server)}`), enabled: !!server, staleTime: 0, ...opts })
export const useCancelThread      = () => useMutation({ mutationFn: ({ server, id }) => post(`/api/thread/cancel?server=${enc(server)}&id=${enc(id)}`, {}) })

// ── Change log / Work sessions ────────────────────────────────────────────────
// The TM1 user signed in to a server — the identity that owns change sets on it
// (names are matched case-insensitively). Change-set queries carry it in their
// key so one browser switching users never shows the previous user's set.
function useServerUser(server) {
  const { data: logins = [] } = useServerLogins()
  const name = String(server ?? '').toLowerCase()
  return logins.find(l => String(l?.name ?? '').toLowerCase() === name)?.username ?? null
}
export const useActiveWorkSession  = (server) => { const user = useServerUser(server); return useQuery({ queryKey: ['work-session-active', server, user], queryFn: () => get(`/api/sessions/active?server=${enc(server)}`), enabled: !!server, staleTime: 0, refetchInterval: 0 }) }
export const useWorkSessions       = (server) => { const user = useServerUser(server); return useQuery({ queryKey: ['work-sessions', server, user], queryFn: () => get(`/api/sessions?server=${enc(server)}&limit=${SESSIONS_LIMIT}`), enabled: !!server, staleTime: 0 }) }

// Saves this person made with no change set open (deploy switched off, or none
// started), and the mutation that puts them into a change set.
export const useUnownedSaves = (server) => { const user = useServerUser(server); return useQuery({ queryKey: ['unowned-saves', server, user], queryFn: () => get(`/api/sessions/unowned?server=${enc(server)}`), enabled: !!server, staleTime: 0 }) }
export const useAdoptSaves = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ server, ids, name }) => post('/api/sessions/adopt', { server, ids, name }),
    onSuccess: (_, { server }) => {
      queryClient.invalidateQueries({ queryKey: ['unowned-saves', server] })
      queryClient.invalidateQueries({ queryKey: ['work-sessions', server] })
      queryClient.invalidateQueries({ queryKey: ['work-session-active', server] })
    },
  })
}

// The one place screens ask "what is ready to ship?" — derived from the same
// query, so a count shown in the header, the panel and the Release list agrees.
export const useChangeSetSummary = (server) => {
  const query = useWorkSessions(server)
  const sessions = query.data ?? []
  return { ...query, sessions, ready: readyToRelease(sessions), inProgress: inProgress(sessions) }
}
// History's object search: every deploy record for a target that shipped an
// object whose name or type matches. Read-only; two characters minimum.
export const useDeployObjectSearch = (target, q) => useQuery({
  queryKey: ['deploy-object-search', target, q],
  queryFn: () => get(`/api/deploy/history/search?target=${enc(target)}&q=${enc(q)}`),
  enabled: !!(target && String(q ?? '').trim().length >= 2),
  staleTime: 0,
})

// A target's deploy records, newest first (GET /api/deploy/records). Admin's
// restore card lists them so the backup is picked from a real deploy, not typed.
export const useDeployRecords = (target) => useQuery({
  queryKey: ['deploy-records', target],
  queryFn: () => get(`/api/deploy/records?target=${enc(target)}`),
  enabled: !!target,
  staleTime: 10_000,
})

export const useWorkSessionLog     = (sessionId) => useQuery({ queryKey: ['work-session-log', sessionId], queryFn: () => get(`/api/sessions/${enc(sessionId)}/log`), enabled: !!sessionId, staleTime: 0 })
export const useWorkSessionLogVerbose = (sessionId) => useQuery({ queryKey: ['work-session-log-verbose', sessionId], queryFn: () => get(`/api/sessions/${enc(sessionId)}/log/verbose`), enabled: !!sessionId, staleTime: 0 })
export const useStartWorkSession   = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (body) => post('/api/sessions/start', body), onSuccess: (_, v) => { qc.invalidateQueries({ queryKey: ['work-session-active', v.server] }); qc.invalidateQueries({ queryKey: ['work-sessions', v.server] }) } }) }
export const useCloseWorkSession   = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (body) => post('/api/sessions/close', body), onSuccess: (_, _v) => { qc.invalidateQueries({ queryKey: ['work-session-active'] }); qc.invalidateQueries({ queryKey: ['work-sessions'] }) } }) }
export const useResumeWorkSession  = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (body) => post('/api/sessions/resume', body), onSuccess: (_, _v) => { qc.invalidateQueries({ queryKey: ['work-session-active'] }); qc.invalidateQueries({ queryKey: ['work-sessions'] }) } }) }
export const useObjectHistory      = (server, type, name) => useQuery({ queryKey: ['object-history', server, type, name], queryFn: () => get(`/api/log/object?server=${enc(server)}&type=${enc(type)}&name=${enc(name)}`), enabled: !!(server && type && name), staleTime: 0 })

export function useConflictCheck(server, type, name) {
  const username = useStore(s => s.username)
  const { data: history = [], refetch } = useObjectHistory(server, type, name)
  const [baseline, setBaseline] = useState(null)
  const [initialized, setInitialized] = useState(false)
  // Adjusting state when the query first delivers data: React's documented
  // pattern is to do it during render, not in an effect (an effect would render
  // twice and can cascade). It is a one-shot, guarded by `initialized`.
  if (!initialized && history.length > 0) {
    setBaseline(history[0].id ?? null)
    setInitialized(true)
  }
  const openConflict = useMemo(
    () => initialized ? conflictEntry(history, username, baseline) : null,
    [history, username, baseline, initialized],
  )
  const checkBeforeSave = useCallback(async () => {
    const result = await refetch()
    const fresh = result.data ?? []
    const latest = fresh[0]
    if (!latest) return null
    if (latest.id === baseline) return null
    if (!latest.user || latest.user === username) { setBaseline(latest.id); return null }
    return latest
  }, [refetch, username, baseline])
  return { openConflict, checkBeforeSave }
}
export const useRollbackEntry            = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (body) => post('/api/log/rollback', body), onSuccess: () => { qc.invalidateQueries({ queryKey: ['object-history'] }); qc.invalidateQueries({ queryKey: ['work-session-log'] }); qc.invalidateQueries({ queryKey: ['work-sessions'] }) } }) }
export const useUpdateSessionDescription = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ id, description }) => patch(`/api/sessions/${enc(id)}/description`, { description }), onSuccess: (_, { server }) => qc.invalidateQueries({ queryKey: ['work-sessions', server] }) }) }

// ── Deploy pipeline ───────────────────────────────────────────────────────────
export const usePreDeleteElementCheck = () => useMutation({ mutationFn: (body) => post('/api/deploy/pre-delete-check', body) })

export const useFirstPullAnalysis = (server, branch = 'dev', { enabled = true } = {}) => useQuery({
  queryKey: ['git-first-pull-analysis', server, branch],
  queryFn: () => get(`/api/git/setup/first-pull-analysis?server=${enc(server)}&branch=${enc(branch)}`),
  staleTime: 0,
  retry: false,
  enabled: !!server && enabled,
})

export const useDeployBaseline = (server) => useQuery({ queryKey: ['deploy-baseline', server], queryFn: () => get(`/api/deploy/baseline?server=${encodeURIComponent(server ?? '')}`), staleTime: 60_000, enabled: !!server })
export const useDeploySeed     = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (body) => post('/api/deploy/seed', body), onSuccess: () => qc.invalidateQueries({ queryKey: ['deploy-baseline'] }) }) }
export const useDeployArchives = () => useQuery({ queryKey: ['deploy-archives'], queryFn: () => get('/api/deploy/archives'), staleTime: 0 })

// Deploy → Lenses: a separate, governed ship with no Git. The plan is compared
// on demand, the approval is bound to the plan hash, and history lives in the target.
export const useLensDeployPlan = (source, target, enabled = false) => useQuery({
  queryKey: ['lens-deploy-plan', source, target],
  queryFn: () => get(`/api/deploy/lenses/plan?source=${enc(source)}&target=${enc(target)}`),
  enabled: !!(source && target && enabled),
  staleTime: 0,
  retry: false,
})
export const useLensDeployHistory = (target) => useQuery({
  queryKey: ['lens-deploy-history', target],
  queryFn: () => get(`/api/deploy/lenses/history?target=${enc(target)}`),
  enabled: !!target,
  staleTime: 0,
})
export const useApproveLensDeploy = () => {
  const qc = useQueryClient()
  return useMutation({ mutationFn: (body) => post('/api/deploy/lenses/approve', body), onSuccess: () => qc.invalidateQueries({ queryKey: ['lens-deploy-history'] }) })
}
export const useExecuteLensDeploy = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body) => post('/api/deploy/lenses/execute', body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['lens-deploy-history'] })
      qc.invalidateQueries({ queryKey: ['lens-deploy-plan'] })
    },
  })
}

// ── User management ───────────────────────────────────────────────────────────
export const useClients      = (server) => useQuery({ queryKey: ['clients', server], queryFn: () => get(`/api/users?server=${enc(server)}`), enabled: !!server, staleTime: 0 })
export const useGroups       = (server) => useQuery({ queryKey: ['groups',  server], queryFn: () => get(`/api/groups?server=${enc(server)}`),  enabled: !!server, staleTime: 60_000 })
export const useClientGroups = (server, name) => useQuery({ queryKey: ['client-groups', server, name], queryFn: () => get(`/api/users/${enc(name)}/groups?server=${enc(server)}`), enabled: !!(server && name), staleTime: 0 })
export const useCreateClient = () => { const qc = useQueryClient(); return useMutation({ mutationFn: (body) => post('/api/users/provision', body), onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ['clients', v.server] }) }) }
export const useResetClientPassword = () => useMutation({ mutationFn: ({ server, name, password }) => post(`/api/users/${enc(name)}/password`, { server, password }) })
export const useUpdateClient = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ server, name, ...p }) => patch(`/api/users/${enc(name)}`, { server, ...p }), onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ['clients', v.server] }) }) }
export const useDeleteClient = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ server, name }) => del(`/api/users/${enc(name)}?server=${enc(server)}`), onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ['clients', v.server] }) }) }
export const useAddClientToGroup    = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ server, name, group }) => post(`/api/users/${enc(name)}/groups`, { server, group }), onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ['client-groups', v.server, v.name] }) }) }
export const useRemoveClientFromGroup = () => { const qc = useQueryClient(); return useMutation({ mutationFn: ({ server, name, group }) => del(`/api/users/${enc(name)}/groups/${enc(group)}?server=${enc(server)}`), onSuccess: (_, v) => qc.invalidateQueries({ queryKey: ['client-groups', v.server, v.name] }) }) }

// ── Files availability probe ──────────────────────────────────────────────────
export const useUploadFile = () => useMutation({
  mutationFn: ({ server, name, data }) => request(
    `/api/files/upload?server=${enc(server)}&name=${enc(name)}`,
    { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: data },
  ),
})

export const useFilesAvailable = (server) => useQuery({
  queryKey: ['files-available', server],
  queryFn:  async () => {
    const r = await request(`/api/files/list?server=${enc(server)}&path=${enc(JSON.stringify(['Files']))}`, { headers: { 'x-ide-token': localStorage.getItem('tm1-token') ?? '' } })
    if (r.status === 404) return false
    return true
  },
  enabled:   !!server,
  staleTime: Infinity,
  retry:     false,
})

// ── Per-server login ──────────────────────────────────────────────────────────
// Refetched after a server sign-in (the login dialog invalidates every query), so
// a server opened before signing in still gets its version.
export const useServerVersion = (server) => useQuery({ queryKey: ['server-version', server], queryFn: () => get(`/api/server/version?server=${enc(server)}`), enabled: !!server, staleTime: Infinity, retry: false })
export const useServerLogins = () => useQuery({ queryKey: ['server-logins'], queryFn: () => get('/api/auth/servers'), staleTime: 10_000 })
export const serverLogin  = (body) => post('/api/auth/server-login', body)
export const serverLogout = (server) => post('/api/auth/server-logout', { server })
export const setupServer  = (body) => post('/api/servers/setup', body)
