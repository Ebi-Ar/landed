import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { MailCheck } from 'lucide-react'
import { AuthFrame } from './SignIn'
import { Alert } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/supabase'

export default function ForgotPassword() {
  const { requestPasswordReset } = useAuth()
  const [params] = useSearchParams()
  const [email, setEmail] = useState(params.get('email') ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  if (sent)
    return (
      <AuthFrame title="Check your email">
        <span className="grid size-12 place-items-center rounded-xl bg-kelp-soft text-kelp">
          <MailCheck className="size-6" />
        </span>
        <div>
          <h1>Check your email</h1>
          <p className="sub">
            If there’s a Local Root account for <b className="text-ink">{email}</b>, we’ve sent a link to choose a new password. It works for one hour. Check your spam
            folder if it doesn’t arrive in a few minutes.
          </p>
        </div>
        <Link to="/signin" className="btn alt">
          Back to sign in
        </Link>
      </AuthFrame>
    )

  return (
    <AuthFrame title="Reset your password">
      <div>
        <h1>Reset your password</h1>
        <p className="sub">Enter the email you signed up with and we’ll send you a link to choose a new password.</p>
      </div>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError(null)
          try {
            await requestPasswordReset(email)
            setSent(true)
          } catch (err) {
            setError(errorMessage(err))
          } finally {
            setBusy(false)
          }
        }}
      >
        <label className="field">
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {error && <Alert tone="bad">{error}</Alert>}
        <button className="btn" disabled={busy}>
          {busy ? 'Sending…' : 'Send reset link'}
        </button>
      </form>
      <p className="m-0 text-center text-[15px] text-muted">
        Remembered it? <Link to="/signin">Sign in</Link>
      </p>
    </AuthFrame>
  )
}
