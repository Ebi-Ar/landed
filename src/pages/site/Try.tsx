import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowRight, CircleX, ShieldCheck, ShoppingBag, Sprout, Anchor } from 'lucide-react'
import { PublicLayout } from '@/components/PublicLayout'
import { Alert } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { DEMO_ACCOUNTS, DEMO_PASSWORD, SAMPLE_LABELS, showDemo } from '@/lib/demo'
import { errorMessage } from '@/lib/supabase'
import { useTitle } from '@/lib/title'

const ICON = { buyer: ShoppingBag, marc: Anchor, lise: Sprout }
const LABEL_ICON = { kelp: ShieldCheck, warn: AlertTriangle, bad: CircleX }

/** One place to try Local Root with the shared example accounts. */
export default function Try() {
  useTitle('Try Local Root')
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function go(email: string, next: string) {
    setBusy(email)
    setError(null)
    try {
      await signIn(email, DEMO_PASSWORD)
      navigate(next, { replace: true })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <PublicLayout>
      <div className="mx-auto flex max-w-[1080px] flex-col gap-10 px-4 pt-10 pb-16 lg:px-6 lg:pt-16">
        <header className="flex max-w-[680px] flex-col gap-3">
          <span className="eyebrow">Try Local Root</span>
          <h1 className="text-[36px]! lg:text-[44px]!">See Local Root from both sides</h1>
          <p className="m-0 text-[18px] text-muted">
            Sign in as one of our example people. Try two phones side by side: a buyer on one and Marc the fisher on the other, and watch an order go through.
          </p>
        </header>

        {showDemo ? (
          <section aria-label="Example accounts" className="grid gap-4 md:grid-cols-3">
            {DEMO_ACCOUNTS.map((d) => {
              const Icon = ICON[d.key]
              return (
                <div key={d.key} className="card gap-4! p-6!">
                  <div className="flex items-center gap-3">
                    <span className="grid size-11 place-items-center rounded-xl bg-kelp-soft text-kelp">
                      <Icon className="size-5" />
                    </span>
                    <div className="flex flex-col">
                      <span className="eyebrow text-muted!">{d.role}</span>
                      <b className="font-display text-[21px] leading-tight">{d.name}</b>
                    </div>
                  </div>
                  <p className="m-0 flex-1 text-[15.5px] text-muted">{d.text}</p>
                  <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => go(d.email, d.next)}>
                    {busy === d.email ? 'Signing in…' : `Continue as ${d.name.split(' ')[0]}`}
                  </button>
                </div>
              )
            })}
          </section>
        ) : (
          <Alert tone="info">Example accounts are switched off on this site.</Alert>
        )}
        {error && <Alert tone="bad">{error}</Alert>}

        <section className="grid gap-6 lg:grid-cols-[1fr_1.4fr] lg:items-start">
          <div className="flex flex-col gap-2">
            <h2>Scan a sample label</h2>
            <p className="m-0 text-[16px] text-muted">No account needed. Open each one to see what a buyer sees for a real, a copied and a made-up label.</p>
          </div>
          <div className="flex flex-col gap-2.5">
            {SAMPLE_LABELS.map(({ code, text, tone }) => {
              const Icon = LABEL_ICON[tone]
              return (
                <Link key={code} to={`/l/${code}`} className="item items-center">
                  <span className="grid size-10 flex-none place-items-center rounded-xl" style={{ background: `var(--${tone}-soft)`, color: `var(--${tone})` }}>
                    <Icon className="size-5" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="mono">{code}</span>
                    <span className="small">{text}</span>
                  </span>
                  <ArrowRight className="size-4 text-muted" />
                </Link>
              )
            })}
          </div>
        </section>

        <p className="small m-0 border-t border-line pt-6">
          The example accounts are shared and everything resets to the same starting point every morning at 6 a.m. Atlantic time. Example orders are never
          fulfilled and no payment is ever taken.
        </p>
      </div>
    </PublicLayout>
  )
}
