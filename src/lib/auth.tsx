import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { isConfigured, supabase } from './supabase'
import { setErrorReportToken } from './errors'
import type { Profile, Seller, SellerLocation } from './types'

interface Me {
  profile: Profile | null
  seller: Seller | null
  location: SellerLocation | null
}

interface AuthState {
  ready: boolean
  session: Session | null
  userId: string | null
  email: string | null
  profile: Profile | null
  seller: Seller | null
  location: SellerLocation | null
  isAdmin: boolean
  isSeller: boolean
  isApprovedSeller: boolean
  meLoading: boolean
  refreshMe: () => Promise<unknown>
  signIn: (email: string, password: string) => Promise<void>
  /** `next` is where the confirmation link lands, if email confirmation is switched on. */
  signUp: (email: string, password: string, fullName: string, phone: string, next?: string) => Promise<{ needsConfirm: boolean }>
  /** Sends the confirm-your-email link again. */
  resendConfirmation: (email: string, next?: string) => Promise<void>
  signOut: () => Promise<void>
  /** Emails a link that opens /reset-password signed in. */
  requestPasswordReset: (email: string) => Promise<void>
  updatePassword: (password: string) => Promise<void>
  /** True after someone opens a password reset link, until they set a new password. */
  recovering: boolean
}

const Ctx = createContext<AuthState | null>(null)

/** Where the confirm-your-email link lands: sign-in, which sends the person on to `next`. */
const confirmLanding = (next?: string) => window.location.origin + '/signin?confirmed=1' + (next ? `&next=${encodeURIComponent(next)}` : '')

/** Supabase's limits on account emails, in plain words. */
function emailLimitText(message: string) {
  if (/email rate limit/i.test(message)) return 'Local Root has sent a lot of account emails in the last hour. Try again in a few minutes.'
  if (/security purposes|only request this after/i.test(message)) return 'We just sent you an email. Wait a minute before asking for another.'
  return null
}

async function loadMe(userId: string): Promise<Me> {
  const [p, s] = await Promise.all([
    supabase.from('profiles').select('id, full_name, phone, is_seller, is_admin, is_sample').eq('id', userId).maybeSingle(),
    supabase.from('sellers').select('*').eq('profile_id', userId).maybeSingle(),
  ])
  if (p.error) throw p.error
  if (s.error) throw s.error
  let location: SellerLocation | null = null
  if (s.data) {
    const l = await supabase.from('seller_locations').select('*').eq('seller_id', s.data.id).maybeSingle()
    if (l.error) throw l.error
    location = l.data as SellerLocation | null
  }
  return { profile: p.data as Profile | null, seller: s.data as Seller | null, location }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(!isConfigured)
  const [recovering, setRecovering] = useState(false)

  useEffect(() => {
    if (!isConfigured) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      setReady(true)
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  // Error reports say whose account hit a problem.
  useEffect(() => setErrorReportToken(session?.access_token ?? null), [session])

  const userId = session?.user.id ?? null
  const me = useQuery({
    queryKey: ['me', userId],
    queryFn: () => loadMe(userId!),
    enabled: Boolean(userId),
    staleTime: 15_000,
  })

  const value = useMemo<AuthState>(() => {
    const profile = me.data?.profile ?? null
    const seller = me.data?.seller ?? null
    return {
      ready,
      session,
      userId,
      email: session?.user.email ?? null,
      profile,
      seller,
      location: me.data?.location ?? null,
      isAdmin: Boolean(profile?.is_admin),
      isSeller: Boolean(seller),
      isApprovedSeller: seller?.status === 'approved',
      meLoading: Boolean(userId) && me.isLoading,
      refreshMe: () => me.refetch(),
      async signIn(email, password) {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) {
          if (error.message === 'Invalid login credentials') throw new Error('That email and password don’t match.')
          if (/email not confirmed/i.test(error.message))
            throw new Error('Confirm your email first: open the link Local Root sent to your inbox (check spam too), then sign in again.')
          throw new Error(error.message)
        }
      },
      async signUp(email, password, fullName, phone, next) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim(), phone: phone.trim() },
            emailRedirectTo: confirmLanding(next),
          },
        })
        if (error) {
          const limit = emailLimitText(error.message)
          if (limit) throw new Error(limit)
          if (/already registered|already been registered|already exists/i.test(error.message))
            throw new Error('There’s already a Local Root account with this email. Sign in instead, or reset your password.')
          if (/password/i.test(error.message) && /(short|least|weak)/i.test(error.message)) throw new Error('Choose a longer password: at least 8 characters.')
          if (/rate limit|too many/i.test(error.message)) throw new Error('Too many sign-ups from this network just now. Wait a few minutes and try again.')
          throw error
        }
        // Supabase returns a user with no identities when the email is already taken.
        if (data.user && !data.user.identities?.length) throw new Error('There’s already a Local Root account with this email. Sign in instead, or reset your password.')
        return { needsConfirm: !data.session }
      },
      async resendConfirmation(email, next) {
        const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: confirmLanding(next) } })
        if (error) throw new Error(emailLimitText(error.message) ?? error.message)
      },
      async requestPasswordReset(email) {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/reset-password' })
        if (error) throw new Error(emailLimitText(error.message) ?? error.message)
      },
      async updatePassword(password) {
        const { error } = await supabase.auth.updateUser({ password })
        if (error) throw error
        setRecovering(false)
      },
      recovering,
      async signOut() {
        await supabase.auth.signOut()
        qc.removeQueries({ queryKey: ['me'] })
        qc.removeQueries({ queryKey: ['orders'] })
        qc.removeQueries({ queryKey: ['seller'] })
        qc.removeQueries({ queryKey: ['admin'] })
      },
    }
  }, [ready, session, userId, me, qc, recovering])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}
