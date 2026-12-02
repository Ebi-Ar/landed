import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { BadgeCheck } from 'lucide-react'
import { Logo } from '@/components/Logo'
import { Alert } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/supabase'
import { useTitle } from '@/lib/title'

/** Sign-in and sign-up frame: the form on the left, a brand panel on the right on laptops. */
export function AuthFrame({ children, title }: { children: ReactNode; title?: string }) {
  useTitle(title)
  return (
    <div className="grid min-h-dvh bg-surface lg:grid-cols-[1fr_minmax(0,0.9fr)]">
      <div className="flex flex-col px-5 pt-[calc(20px+env(safe-area-inset-top))] pb-8 lg:px-12">
        <Link to="/" className="self-start" aria-label="Local Root home">
          <Logo />
        </Link>
        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center gap-6 py-10">{children}</div>
        <nav aria-label="Legal" className="flex justify-center gap-5 text-[13.5px] text-muted lg:justify-start">
          <Link to="/privacy" className="text-muted">
            Privacy
          </Link>
          <Link to="/terms" className="text-muted">
            Terms
          </Link>
          <Link to="/contact" className="text-muted">
            Help
          </Link>
        </nav>
      </div>
      <aside className="relative hidden overflow-hidden bg-ink p-12 text-surface lg:flex lg:flex-col lg:justify-end" aria-hidden>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(108,199,151,0.28),transparent_55%),radial-gradient(circle_at_90%_80%,rgba(95,183,208,0.25),transparent_50%)]" />
        <div className="relative flex max-w-[440px] flex-col gap-5">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[13px] font-semibold">
            <BadgeCheck className="size-4 text-[#6cc797]" /> Verified local
          </span>
          <p className="m-0 font-display text-[40px] leading-[1.05] font-bold">Local food, straight from the boat and the field.</p>
          <p className="m-0 text-[17px] opacity-75">New Brunswick fishers and farmers, one map away. Every batch labelled, every label checked.</p>
        </div>
      </aside>
    </div>
  )
}

export default function SignIn() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next') || '/shop'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      await signIn(email, password)
      navigate(next.startsWith('/') ? next : '/shop', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthFrame title="Sign in">
      <div>
        <h1>Welcome back</h1>
        <p className="sub">Sign in to order, track pickups or manage your listings.</p>
      </div>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label className="field">
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span className="flex items-center justify-between">
            Password
            <Link to={`/forgot-password${email ? `?email=${encodeURIComponent(email)}` : ''}`} className="text-[13.5px] font-semibold">
              Forgot password?
            </Link>
          </span>
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <Alert tone="bad">{error}</Alert>}
        <button className="btn" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="m-0 text-center text-[15px] text-muted">
        New to Local Root? <Link to={`/signup?next=${encodeURIComponent(next)}`}>Create an account</Link>
      </p>
      <div className="flex flex-col items-center gap-1 border-t border-line pt-5 text-center text-[14px] text-muted">
        <Link to="/shop">Just looking? Shop without an account</Link>
        <Link to="/try">Or try Local Root with an example account</Link>
      </div>
    </AuthFrame>
  )
}
