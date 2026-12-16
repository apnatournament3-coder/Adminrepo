import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { getMyNotifications, getSettings, getWallet, subscribeToNotifications } from '../lib/api'
import { supabase, isConfigured } from '../lib/supabase'
import { signOut as doSignOut } from '../lib/auth'
import type { AppSettings, Profile, Wallet } from '../lib/types'
import { errorMessage } from '../lib/utils'
import { ensureNotificationPermission, showLocalNotification } from '../lib/notify'
import { useToast } from './ToastContext'

interface AuthContextValue {
  session: Session | null
  profile: Profile | null
  wallet: Wallet
  settings: AppSettings | null
  loading: boolean
  configured: boolean
  unread: number
  refresh: () => Promise<void>
  refreshProfile: () => Promise<void>
  refreshWallet: () => Promise<void>
  refreshSettings: () => Promise<void>
  setUnread: (n: number | ((prev: number) => number)) => void
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const emptyWallet: Wallet = { user_id: '', balance: 0, locked: 0 }

export function AuthProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast()
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [wallet, setWallet] = useState<Wallet>(emptyWallet)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(true)
  const mounted = useRef(true)
  const profileRef = useRef<Profile | null>(null)

  profileRef.current = profile

  const loadProfile = useCallback(async (userId: string) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
      if (error) throw error
      if (data) {
        try {
          const authEmail = (await supabase.auth.getUser()).data.user?.email?.trim().toLowerCase()
          const profileEmail = String(data.email || '').trim().toLowerCase()
          if (authEmail && profileEmail && authEmail !== profileEmail) {
            await supabase.from('profiles').update({ email: authEmail }).eq('id', userId)
            data.email = authEmail
          }
        } catch { /* ignore sync */ }
        if (mounted.current) {
          setProfile({
            ...data,
            points: Number(data.points ?? 0),
            strikes: Number(data.strikes ?? 0),
          } as Profile)
        }
        return
      }
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)))
    }
    throw new Error('Your account profile could not be loaded. Please contact support.')
  }, [])

  const loadExtras = useCallback(
    async (userId: string) => {
      const [w, s, notifs] = await Promise.allSettled([
        getWallet(userId),
        getSettings(),
        getMyNotifications(40),
      ])
      if (!mounted.current) return
      if (w.status === 'fulfilled') setWallet(w.value)
      if (s.status === 'fulfilled') setSettings(s.value)
      if (notifs.status === 'fulfilled') setUnread(notifs.value.filter((n) => !n.read).length)
    },
    [],
  )

  const refreshProfile = useCallback(async () => {
    const uid = session?.user?.id
    if (!uid) return
    try {
      await loadProfile(uid)
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }, [session?.user?.id, loadProfile, toast])

  const refreshWallet = useCallback(async () => {
    const uid = session?.user?.id
    if (!uid) return
    try {
      setWallet(await getWallet(uid))
    } catch {
      /* silent */
    }
  }, [session?.user?.id])

  const refreshSettings = useCallback(async () => {
    try {
      setSettings(await getSettings())
    } catch {
      /* silent */
    }
  }, [])

  const refresh = useCallback(async () => {
    const uid = session?.user?.id
    if (!uid) return
    try {
      await loadProfile(uid)
      await loadExtras(uid)
    } catch (err) {
      toast(errorMessage(err), 'error')
    }
  }, [session?.user?.id, loadProfile, loadExtras, toast])

  useEffect(() => {
    mounted.current = true
    if (!isConfigured) {
      setLoading(false)
      return () => {
        mounted.current = false
      }
    }
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (mounted.current) setSession(data.session)
      })
      .catch(() => {
        if (mounted.current) setLoading(false)
      })
    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted.current) return
      setSession(nextSession)
      if (event === 'SIGNED_OUT' || !nextSession) {
        setProfile(null)
        setWallet(emptyWallet)
        setUnread(0)
        setLoading(false)
      }
    })
    return () => {
      mounted.current = false
      sub.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    const uid = session?.user?.id
    if (!uid) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    ;(async () => {
      try {
        await loadProfile(uid)
        if (!cancelled) setLoading(false)
        void loadExtras(uid)
      } catch (err) {
        if (!cancelled) {
          toast(errorMessage(err), 'error')
          // Keep session; transient network/profile-read issues should not force logout.
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [session?.user?.id, loadProfile, loadExtras, toast])

  useEffect(() => {
    const uid = session?.user?.id
    if (!uid) return
    void ensureNotificationPermission()
    const unsub = subscribeToNotifications(uid, (n) => {
      setUnread((prev) => prev + 1)
      toast(n.title, 'info')
      void showLocalNotification(n.title, n.body || 'New notification')
    })
    return unsub
  }, [session?.user?.id, toast])

  useEffect(() => {
    const uid = session?.user?.id
    if (!uid) return
    const channel = supabase
      .channel(`wallet-${uid}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'wallets', filter: `user_id=eq.${uid}` },
        (payload) => {
          const row = payload.new as { user_id: string; balance: number | string; locked: number | string }
          setWallet({ user_id: row.user_id, balance: Number(row.balance), locked: Number(row.locked) })
        },
      )
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [session?.user?.id])

  useEffect(() => {
    const onFocus = () => {
      if (session?.user?.id) {
        refresh()
        refreshSettings()
      }
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh, refreshSettings, session?.user?.id])

  useEffect(() => {
    const channel = supabase
      .channel('app-settings-live')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'app_settings', filter: 'id=eq.1' }, () => {
        void refreshSettings()
      })
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [refreshSettings])

  const logout = useCallback(async () => {
    await doSignOut()
    setProfile(null)
    setSession(null)
    setWallet(emptyWallet)
    setUnread(0)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      wallet,
      settings,
      loading,
      configured: isConfigured,
      unread,
      refresh,
      refreshProfile,
      refreshWallet,
      refreshSettings,
      setUnread,
      logout,
    }),
    [
      session,
      profile,
      wallet,
      settings,
      loading,
      unread,
      refresh,
      refreshProfile,
      refreshWallet,
      refreshSettings,
      logout,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
