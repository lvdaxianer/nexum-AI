import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, onUnauthorized, session, type CurrentUser, type Organization, type Workspace } from './api'

type AppState = {
  user: CurrentUser | null
  organizations: Organization[]
  organization: Organization | null
  workspaces: Workspace[]
  loading: boolean
  error: string | null
  signIn: (token: string) => Promise<void>
  signOut: () => Promise<void>
  selectOrganization: (id: string) => void
  refresh: () => Promise<void>
  refreshUser: () => Promise<void>
  notify: (message: string, tone?: 'info' | 'error') => void
  toast: { message: string; tone: 'info' | 'error' } | null
}

const AppContext = createContext<AppState | null>(null)

export function useApp() {
  const state = useContext(AppContext)
  if (!state) throw new Error('useApp must be used inside AppProvider')
  return state
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null)
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [organization, setOrganization] = useState<Organization | null>(null)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'error' } | null>(null)

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone })
    window.setTimeout(() => setToast(null), 3200)
  }, [])

  const loadOrganizations = useCallback(async () => {
    const list = await api.get<Organization[]>('/organizations')
    setOrganizations(list)
    const stored = session.organizationId
    const active = list.find((org) => org.id === stored) ?? list[0] ?? null
    setOrganization(active)
    if (active) {
      session.organizationId = active.id
      setWorkspaces(await api.get<Workspace[]>(`/workspaces?organizationId=${active.id}`))
    } else {
      setWorkspaces([])
    }
  }, [])

  const refreshUser = useCallback(async () => {
    const me = await api.get<CurrentUser>('/auth/me')
    setUser(me)
  }, [])

  const refresh = useCallback(async () => {
    if (!session.token) {
      setUser(null)
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    try {
      await refreshUser()
      await loadOrganizations()
    } catch (cause) {
      setError((cause as Error).message)
    } finally {
      setLoading(false)
    }
  }, [loadOrganizations, refreshUser])

  useEffect(() => {
    onUnauthorized(() => {
      setUser(null)
      setOrganization(null)
      setOrganizations([])
    })
    void refresh()
  }, [refresh])

  const signIn = useCallback(
    async (token: string) => {
      session.token = token
      await refresh()
    },
    [refresh],
  )

  const signOut = useCallback(async () => {
    try {
      await api.post('/auth/logout')
    } catch {
      // 会话可能已失效，本地清理优先
    }
    session.token = null
    session.organizationId = null
    setUser(null)
    setOrganization(null)
    setOrganizations([])
    setWorkspaces([])
  }, [])

  const selectOrganization = useCallback(
    (id: string) => {
      const target = organizations.find((org) => org.id === id) ?? null
      setOrganization(target)
      session.organizationId = id
      if (target) {
        api.get<Workspace[]>(`/workspaces?organizationId=${id}`).then(setWorkspaces).catch(() => setWorkspaces([]))
      }
    },
    [organizations],
  )

  const value = useMemo<AppState>(
    () => ({
      user,
      organizations,
      organization,
      workspaces,
      loading,
      error,
      signIn,
      signOut,
      selectOrganization,
      refresh,
      refreshUser,
      notify,
      toast,
    }),
    [user, organizations, organization, workspaces, loading, error, signIn, signOut, selectOrganization, refresh, refreshUser, notify, toast],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
