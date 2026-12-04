import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ShoppingBag, Store } from 'lucide-react'
import { AuthFrame } from './SignIn'
import { Alert } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import { useToast } from '@/lib/toast'

export default function SignUp() {
  const { signUp, resendConfirmation } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const [role, setRole] = useState<'buy' | 'sell'>(params.get('role') === 'seller' ? 'sell' : 'buy')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [resent, setResent] = useState(false)
  const to = role === 'sell' ? '/sell/join' : params.get('next') || '/shop'

  async function resend() {
    setBusy(true)
    setError(null)
    try {
      await resendConfirmation(email, to)
      setResent(true)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function submit() {
    setBusy(true)
    setError(null)
    try {
      const { needsConfirm } = await signUp(email, password, name, phone, to)
      if (needsConfirm) setSent(true)
      else {
        toast(role === 'sell' ? 'Account created. Now tell us about what you sell.' : 'Welcome to Local Root')
        navigate(to, { replace: true })
      }
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (sent)
    return (
      <AuthFrame title="Check your email">
        <div>
          <h1>Check your email</h1>
          <p className="sub">
            We sent a link to <b className="text-ink">{email}</b>. Open it to confirm your email and finish signing up{role === 'sell' ? ', then set up your seller account' : ''}.
            The link works for an hour.
          </p>
        </div>
        {error && <Alert tone="bad">{error}</Alert>}
        {resent ? (
          <Alert tone="info">Sent again. Check your spam folder too.</Alert>
        ) : (
          <p className="small m-0">
            Nothing after a few minutes? Check your spam folder, or{' '}
            <button type="button" className="link text-[length:inherit]!" disabled={busy} onClick={resend}>
              send it again
            </button>
            .
          </p>
        )}
        <Link className="btn alt" to="/signin">
          Back to sign in
        </Link>
      </AuthFrame>
    )

  return (
    <AuthFrame title="Create your account">
      <div>
        <h1>Create your account</h1>
        <p className="sub">{role === 'sell' ? 'Create your account, then tell us what you sell. We check every seller before their first listing goes live.' : 'One account for buying and selling. It takes a minute.'}</p>
      </div>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="I want to">
          {(
            [
              ['buy', 'Buy local food', ShoppingBag],
              ['sell', 'Sell my catch or harvest', Store],
            ] as const
          ).map(([k, l, Icon]) => (
            <button key={k} type="button" role="radio" aria-checked={role === k} onClick={() => setRole(k)} className={cn('pick')} aria-pressed={role === k}>
              <Icon className="text-kelp" />
              {l}
            </button>
          ))}
        </div>
        <label className="field">
          Your name
          <input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          Phone {role === 'buy' && <span className="font-normal text-muted">(optional)</span>}
          <input type="tel" autoComplete="tel" required={role === 'sell'} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(506) 555-0100" />
        </label>
        <label className="field">
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          Password
          <input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <Alert tone="bad">{error}</Alert>}
        <button className="btn" disabled={busy}>
          {busy ? 'Creating…' : role === 'sell' ? 'Continue to seller setup' : 'Create account'}
        </button>
        <p className="small m-0">
          By creating an account you agree to the <Link to="/terms">Terms of use</Link> and <Link to="/privacy">Privacy policy</Link>. We use your name, email and
          phone only to run your orders.
        </p>
      </form>
      <p className="m-0 text-center text-[15px] text-muted">
        Already have an account? <Link to="/signin">Sign in</Link>
      </p>
    </AuthFrame>
  )
}
