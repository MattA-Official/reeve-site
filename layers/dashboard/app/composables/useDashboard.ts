// The dashboard's shared state (hosted build plan D1): who is signed in, the servers they manage, and the
// one picked in the switcher, kept in the address as ?server=<guild ID> so each tab can be linked to.
// The pages are client-only: everything here comes from the /api routes, which check the session.

export interface ManagedServer {
  id: string
  name: string
  state: string
  approximateMemberCount: number | null
  plan: string | null
}

export type DashboardState = 'loading' | 'off' | 'signedOut' | 'noServers' | 'ready' | 'error'

function statusOf(error: unknown): number | undefined {
  return (error as { statusCode?: number, status?: number } | null)?.statusCode ?? (error as { status?: number } | null)?.status
}

export function useDashboard() {
  const route = useRoute()
  const router = useRouter()
  const state = useState<DashboardState>('dashboard-state', () => 'loading')
  const user = useState<{ id: string, name: string } | null>('dashboard-user', () => null)
  const servers = useState<ManagedServer[]>('dashboard-servers', () => [])
  // Read out by the shell's one live region: what a tab is loading, then what it shows.
  const announcement = useState('dashboard-announcement', () => '')

  const selectedId = computed(() => {
    const wanted = typeof route.query.server === 'string' ? route.query.server : ''
    return servers.value.find(server => server.id === wanted)?.id ?? servers.value[0]?.id ?? null
  })
  const selected = computed(() => servers.value.find(server => server.id === selectedId.value) ?? null)

  async function load() {
    state.value = 'loading'
    try {
      // Both at once: a signed-out visitor's server list just answers 401, which the session answer explains.
      const serversCall = $fetch<{ servers: ManagedServer[] }>('/api/servers')
      serversCall.catch(() => null)
      const session = await $fetch<{ signedIn: boolean, user?: { id: string, name: string } }>('/api/auth/session')
      if (!session.signedIn || !session.user) {
        state.value = 'signedOut'
        return
      }
      user.value = session.user
      const answer = await serversCall
      servers.value = answer.servers
      state.value = answer.servers.length ? 'ready' : 'noServers'
    }
    catch (error) {
      const status = statusOf(error)
      state.value = status === 404 ? 'off' : status === 401 ? 'signedOut' : 'error'
    }
  }

  function choose(id: string) {
    return router.replace({ query: { ...route.query, server: id } })
  }

  // Keeps the chosen server when moving between tabs.
  const tabLink = (path: string) => ({ path, query: selectedId.value ? { server: selectedId.value } : {} })

  return { state, user, servers, selectedId, selected, load, choose, tabLink, statusOf, announcement }
}
