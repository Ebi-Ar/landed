import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AuthFrame } from './SignIn'
import { Alert, Loading } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { errorMessage } from '@/lib/supabase'
import { useToast } from '@/lib/toast'

/** Opened from the reset email: the link signs the person in, then they pick a new password. */
export default function ResetPassword() {
  const auth = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!auth.ready)
    return (
      <AuthFrame title="Choose a new password">
        <Loading />
      </AuthFrame>
    )

  if (!auth.userId)
    return (
      <AuthFrame title="Link expired">
        <div>
          <h1>This link has expired</h1>
          <p className="sub">Reset links work once, for one hour. Ask for a new one and use the latest email.</p>
        </div>
        <Link to="/forgot-password" className="btn">
          Send a new link
        </Link>
      </AuthFrame>
    )

  return (
    <AuthFrame title="Choose a new password">
      <div>
        <h1>Choose a new password</h1>
        <p className="sub">For {auth.email}. Use at least 8 characters.</p>
      </div>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault()
          if (password !== again) return setError('The two passwords don’t match.')
          setBusy(true)
          setError(null)
          try {
            await auth.updatePassword(password)
            toast('Password changed')
            navigate(auth.isSeller ? '/sell' : '/shop', { replace: true })
          } catch (err) {
            setError(errorMessage(err))
          } finally {
            setBusy(false)
          }
        }}
      >
        <label className="field">
          New password
          <input type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <label className="field">
          Type it again
          <input type="password" autoComplete="new-password" required minLength={8} value={again} onChange={(e) => setAgain(e.target.value)} />
        </label>
        {error && <Alert tone="bad">{error}</Alert>}
        <button className="btn" disabled={busy}>
          {busy ? 'Saving…' : 'Save new password'}
        </button>
      </form>
    </AuthFrame>
  )
}
