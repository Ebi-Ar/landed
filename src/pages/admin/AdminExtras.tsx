import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Mail, Send } from 'lucide-react'
import { Alert, Chips, ErrorNote, Loading } from '@/components/ui'
import { useCatalog } from '@/lib/queries'
import { money, whenText } from '@/lib/format'
import { errorMessage, supabase } from '@/lib/supabase'
import { useToast } from '@/lib/toast'

async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  return data as T
}

interface Report {
  id: number
  product_id: string
  price: number
  report_kind: 'bought' | 'sold' | 'saw' | null
  place: string | null
  recorded_at: string
  reporter: string
  is_sample: boolean
  is_seller: boolean
}

const KIND_TEXT = { bought: 'Bought', sold: 'Sold', saw: 'Saw the price' }

/** Admin → Price reports: what people reported, with a way to take out a bad one. */
export function PriceReports() {
  const cat = useCatalog()
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['admin', 'reports'], queryFn: () => rpc<Report[]>('admin_price_reports', { p_limit: 200 }) })
  const remove = useMutation({
    mutationFn: (id: number) => rpc('admin_remove_price_report', { p_id: id }),
    onSuccess: () => {
      toast('Report removed')
      qc.invalidateQueries({ queryKey: ['admin', 'reports'] })
    },
  })
  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorNote error={q.error} />
  const list = q.data ?? []
  return (
    <div className="flex flex-col gap-2.5">
      <p className="small m-0">
        People report prices from the Prices pages. Reports join tonight’s Price Index. Prices far from the current range are refused, and each person sends at
        most one report per food per day. Remove anything that looks wrong.
      </p>
      {remove.error && <Alert tone="bad">{errorMessage(remove.error)}</Alert>}
      {!list.length && <p className="sub">No price reports yet.</p>}
      {list.map((r) => {
        const p = cat.productBySlug[r.product_id]
        return (
          <div key={r.id} className="card flex-row! items-center justify-between gap-3">
            <div className="min-w-0">
              <b>
                {p?.short_name ?? r.product_id} · {money(r.price)}
                {p ? `/${p.unit}` : ''}
              </b>
              <div className="small">
                {r.report_kind ? KIND_TEXT[r.report_kind] : 'Reported'}
                {r.place ? ` at ${r.place}` : ''} · {r.reporter}
                {r.is_seller ? ' (seller)' : ''}
                {r.is_sample ? ' · example account' : ''} · {whenText(r.recorded_at)}
              </div>
            </div>
            <button className="btn sm alt w-fit! flex-none" disabled={remove.isPending} onClick={() => remove.mutate(r.id)}>
              Remove
            </button>
          </div>
        )
      })}
    </div>
  )
}

interface EmailStatus {
  pg_net: boolean
  key_set: boolean
  key_hint: string | null
  from: string | null
  site_url: string
  inbound_last: string | null
  inbound_problem: { at: string; detail: string } | null
  emails_received: number
  recent: Array<{
    id: number
    kind: string
    recipient: string
    subject: string
    status: 'sent' | 'not_sent' | 'failed'
    detail: string | null
    created_at: string
    status_code: number | null
    reply: string | null
  }>
}

const KIND_NAME: Record<string, string> = {
  recovery: 'Password reset',
  signup: 'Confirm email',
  email_change: 'Email change',
  magiclink: 'Sign-in link',
  order_new: 'New order (seller)',
  order_ordered: 'Order sent (buyer)',
  order_confirmed: 'Order confirmed',
  order_ready: 'Order ready',
  order_picked_up: 'Order picked up',
  order_declined: 'Order declined',
  seller_approved: 'Seller approved',
  team_application: 'New application (team)',
  team_message: 'New message (team)',
  team_reply: 'Answer from Admin',
  error_note: 'New error (team)',
  test: 'Test email',
}

/** Admin → Email: connect the sender (Resend), send a test, see what went out. */
export function EmailSettings() {
  const qc = useQueryClient()
  const toast = useToast()
  const q = useQuery({ queryKey: ['admin', 'email'], queryFn: () => rpc<EmailStatus>('admin_email_status'), refetchInterval: 15_000 })
  const [key, setKey] = useState('')
  const [from, setFrom] = useState('')
  const save = useMutation({
    mutationFn: () => rpc('admin_set_email_sender', { p_key: key || null, p_from: from || null }),
    onSuccess: () => {
      setKey('')
      setFrom('')
      toast('Email settings saved')
      qc.invalidateQueries({ queryKey: ['admin', 'email'] })
    },
  })
  const test = useMutation({
    mutationFn: () => rpc<{ status: string; to: string }>('admin_send_test_email'),
    onSuccess: (r) => {
      toast(r.status === 'sent' ? `Test sent to ${r.to}. The result shows below in a few seconds.` : 'Not sent. See the list below.')
      qc.invalidateQueries({ queryKey: ['admin', 'email'] })
    },
  })
  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorNote error={q.error} />
  const s = q.data!
  const on = s.pg_net && s.key_set
  const ownDomain = Boolean(s.from && !/resend\.dev/.test(s.from))
  const replyTo = s.from?.match(/<([^>]+)>/)?.[1] ?? s.from ?? 'your Local Root address'

  return (
    <div className="flex flex-col gap-2.5">
      <div className="card">
        <div className="flex items-start justify-between gap-2">
          <h2>Email sender</h2>
          <span className={`badge ${on && ownDomain ? '' : 'warn'}`}>{on ? (ownDomain ? 'On' : 'Test mode') : 'Off'}</span>
        </div>
        <p className="small m-0">
          Password resets, order updates for buyers and sellers, seller approvals and notes to the team (new applications and messages) all go out through{' '}
          <a href="https://resend.com" target="_blank" rel="noreferrer">
            Resend
          </a>
          . Free for up to 3,000 emails a month.
        </p>
        <dl className="kv">
          <dt>API key</dt>
          <dd>{s.key_set ? `Saved (${s.key_hint})` : 'Not set'}</dd>
          <dt>Sends from</dt>
          <dd>{s.from ?? 'Local Root <onboarding@resend.dev> (Resend’s test address)'}</dd>
          <dt>Links go to</dt>
          <dd>{s.site_url}</dd>
        </dl>
        {!s.pg_net && <Alert tone="warn">The database can’t send web requests (pg_net is off). Turn it on in Supabase → Database → Extensions.</Alert>}
        {s.key_set && !ownDomain && (
          <Alert tone="info">
            Resend’s test address only delivers to the email you signed up to Resend with. To reach everyone, verify your own domain in Resend and save a sender on
            it below.
          </Alert>
        )}
        <ol className="small m-0 flex list-decimal flex-col gap-1 pl-5">
          <li>Create a free account at resend.com.</li>
          <li>Under Domains, add your domain and add the DNS records Resend shows at your domain provider.</li>
          <li>Under API Keys, create a key with “Sending access” and paste it below with a sender on that domain.</li>
          <li>Send yourself a test.</li>
        </ol>
        <form
          className="flex flex-col gap-2.5"
          onSubmit={(e) => {
            e.preventDefault()
            save.mutate()
          }}
        >
          <label className="field">
            <span>
              Resend API key <span className="font-normal text-muted">(kept in Supabase Vault, never shown again)</span>
            </span>
            <input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder={s.key_set ? 'Leave blank to keep the saved key' : 're_…'} />
          </label>
          <label className="field">
            Sender
            <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder={s.from ?? 'Local Root <hello@your-domain.ca>'} />
          </label>
          {save.error && <Alert tone="bad">{errorMessage(save.error)}</Alert>}
          <div className="flex flex-wrap gap-2">
            <button className="btn w-fit!" disabled={save.isPending || (!key && !from)}>
              {save.isPending ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className="btn alt w-fit!" disabled={test.isPending || !on} onClick={() => test.mutate()}>
              <Send /> Send me a test
            </button>
          </div>
          {test.error && <Alert tone="bad">{errorMessage(test.error)}</Alert>}
        </form>
      </div>

      <div className="card">
        <div className="flex items-start justify-between gap-2">
          <h2>Replies</h2>
          <span className={`badge ${s.inbound_problem ? 'bad' : s.inbound_last ? '' : 'warn'}`}>
            {s.inbound_problem ? 'Problem' : s.inbound_last ? 'Working' : 'Not yet'}
          </span>
        </div>
        <p className="small m-0">
          When someone replies to a Local Root email, or writes to {replyTo}, it shows in <b>Messages</b> and the team gets a note. Answer it there: your answer
          goes out from the Local Root address.
        </p>
        <dl className="kv">
          <dt>Emails received</dt>
          <dd>{s.emails_received}</dd>
          <dt>Last one</dt>
          <dd>{s.inbound_last ? whenText(s.inbound_last) : 'None yet'}</dd>
        </dl>
        {s.inbound_problem && (
          <Alert tone="bad">
            An email arrived but couldn’t be read ({whenText(s.inbound_problem.at)}): {s.inbound_problem.detail}
          </Alert>
        )}
        {!s.inbound_last && (
          <ol className="m-0 flex list-decimal flex-col gap-1 pl-5 text-[14.5px] leading-snug">
            <li>In Resend, open Domains → your domain and switch on Receiving. Add the MX record it shows at your domain provider.</li>
            <li>
              In Resend, open Webhooks → Add Webhook. Address: <span className="mono break-all">{s.site_url}/api/inbound-email</span>. Event: email.received.
            </li>
            <li>The API key saved above needs “Full access”, so replies can be read. A “Sending access” key can only send.</li>
            <li>Send an email to {replyTo} from your own email. It should show in Messages within a minute.</li>
          </ol>
        )}
      </div>
      <div className="card">
        <h2>Recent emails</h2>
        {!s.recent.length && <p className="sub m-0!">Nothing yet.</p>}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {s.recent.map((e) => {
            const delivered = e.status === 'sent' && (e.status_code == null || e.status_code < 300)
            const tone = e.status === 'failed' || (e.status_code ?? 0) >= 300 ? 'bad' : e.status === 'not_sent' ? 'warn' : ''
            return (
              <li key={e.id} className="flex items-start gap-2.5 border-t border-line pt-2 first:border-t-0 first:pt-0">
                <Mail className="mt-0.5 size-4 flex-none text-muted" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <b className="text-[14.5px]">{KIND_NAME[e.kind] ?? e.kind}</b>
                    <span className={`badge ${tone}`}>
                      {e.status === 'not_sent' ? 'Not sent' : e.status === 'failed' ? 'Failed' : e.status_code == null ? 'Sending' : delivered ? 'Accepted by Resend' : `Refused (${e.status_code})`}
                    </span>
                  </div>
                  <div className="small truncate">
                    {e.recipient} · {whenText(e.created_at)}
                  </div>
                  {(e.detail || (!delivered && e.reply)) && <div className="small">{e.detail ?? e.reply}</div>}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

interface ErrorReport {
  id: number
  kind: 'crash' | 'error' | 'promise' | 'server'
  message: string
  stack: string | null
  path: string | null
  release: string | null
  browser: string | null
  mobile: boolean
  hits: number
  first_seen: string
  last_seen: string
  resolved_at: string | null
  who: string | null
}

const ERROR_KIND: Record<ErrorReport['kind'], string> = {
  crash: 'Screen crashed',
  error: 'Script error',
  promise: 'Script error',
  server: 'Server error',
}

/** Admin → Errors: problems people hit on the live site, one card per problem. */
export function ErrorReports() {
  const qc = useQueryClient()
  const toast = useToast()
  const [show, setShow] = useState<'open' | 'fixed'>('open')
  const q = useQuery({
    queryKey: ['admin', 'errors', show],
    queryFn: () => rpc<{ open: number; fixed: number; list: ErrorReport[] }>('admin_errors', { p_fixed: show === 'fixed' }),
    refetchInterval: 30_000,
  })
  const mark = useMutation({
    mutationFn: ({ id, fixed }: { id: number; fixed: boolean }) => rpc('admin_set_error_fixed', { p_id: id, p_fixed: fixed }),
    onSuccess: (_d, v) => {
      toast(v.fixed ? 'Marked fixed. If it happens again, it comes back here.' : 'Moved back to open')
      qc.invalidateQueries({ queryKey: ['admin', 'errors'] })
    },
  })
  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorNote error={q.error} />
  const { open, fixed, list } = q.data!
  return (
    <div className="flex flex-col gap-2.5">
      <p className="small m-0">
        The live site reports here when a screen crashes, a script fails, or a server function gives an error nobody expected. The same problem on the same page
        is counted on one card. The team gets an email the first time a new problem shows up (at most 5 a day). Mark it fixed once the fix is live; if it happens
        again, it comes back.
      </p>
      <Chips<'open' | 'fixed'>
        label="Which errors"
        value={show}
        onChange={setShow}
        options={[
          ['open', `Open (${open})`],
          ['fixed', `Fixed (${fixed})`],
        ]}
      />
      {mark.error && <Alert tone="bad">{errorMessage(mark.error)}</Alert>}
      {!list.length && <p className="sub">{show === 'open' ? 'No open errors. Nothing has gone wrong that the site could see.' : 'Nothing marked fixed yet.'}</p>}
      {list.map((e) => (
        <div key={e.id} className="card">
          <div className="flex items-start justify-between gap-2">
            <b className="min-w-0 break-words">{e.message}</b>
            <span className={`badge flex-none ${e.kind === 'crash' || e.kind === 'server' ? 'bad' : 'warn'}`}>{ERROR_KIND[e.kind]}</span>
          </div>
          <dl className="kv">
            <dt>How often</dt>
            <dd>
              {e.hits === 1 ? 'Once' : `${e.hits} times`} · last {whenText(e.last_seen)}
              {e.hits > 1 ? ` · first ${whenText(e.first_seen)}` : ''}
            </dd>
            <dt>Page</dt>
            <dd className="mono">{e.path ?? '–'}</dd>
            <dt>Browser</dt>
            <dd>{[e.browser ?? 'Unknown', e.mobile ? 'phone' : null].filter(Boolean).join(' · ')}</dd>
            {e.who && (
              <>
                <dt>Signed in as</dt>
                <dd>{e.who}</dd>
              </>
            )}
            {e.release && (
              <>
                <dt>Version</dt>
                <dd className="mono">{e.release}</dd>
              </>
            )}
          </dl>
          {e.stack && (
            <details>
              <summary className="small cursor-pointer">Technical details</summary>
              <pre className="mono mt-2 max-h-64 overflow-auto rounded-lg bg-bg p-2 text-[12px] whitespace-pre-wrap">{e.stack}</pre>
            </details>
          )}
          <button className="btn sm alt w-fit!" disabled={mark.isPending} onClick={() => mark.mutate({ id: e.id, fixed: !e.resolved_at })}>
            {e.resolved_at ? 'Not fixed after all' : 'Mark fixed'}
          </button>
        </div>
      ))}
    </div>
  )
}

const BACKUP_LATER = 'lr-backup-reminder-until'

/**
 * Shown at the top of Admin once a real (not example) seller is approved: the
 * free Supabase plan keeps no backups, so real sellers' data needs one. "Remind
 * me in a week" hides it on this device for 7 days; it comes back after that.
 */
export function RealSellerReminder() {
  const q = useQuery({
    queryKey: ['admin', 'real-sellers'],
    queryFn: async () => {
      const { count, error } = await supabase.from('sellers').select('id', { count: 'exact', head: true }).eq('status', 'approved').eq('is_sample', false)
      if (error) throw error
      return count ?? 0
    },
  })
  const [hidden, setHidden] = useState(() => {
    try {
      return Number(localStorage.getItem(BACKUP_LATER) || 0) > Date.now()
    } catch {
      return false
    }
  })
  if (!q.data || hidden) return null
  return (
    <Alert tone="warn" title={q.data === 1 ? 'Your first real seller is approved: set up backups' : `${q.data} real sellers are approved: set up backups`}>
      Supabase’s free plan keeps no backups, so if the database is lost, real sellers’ accounts, labels and orders go with it. Before their first orders, move the
      project to Supabase Pro (about US$25 a month, with a daily backup kept for 7 days) or start a regular copy of the database. Also decide when to turn off
      the demo: the example sign-ins on /try, the 6 a.m. reset and the Preview banner (see “Before the pilot” in the README).
      <br />
      <button
        type="button"
        className="link mt-1 text-[length:inherit]!"
        onClick={() => {
          try {
            localStorage.setItem(BACKUP_LATER, String(Date.now() + 7 * 24 * 3600 * 1000))
          } catch {
            // private browsing: it just shows again next time
          }
          setHidden(true)
        }}
      >
        Remind me in a week
      </button>
    </Alert>
  )
}
