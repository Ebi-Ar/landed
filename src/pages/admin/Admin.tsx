import { lazy, Suspense, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Printer, Reply, RotateCcw, Send } from 'lucide-react'
import { Alert, CheckList, ErrorNote, Loading, PageTitle } from '@/components/ui'
import { DOCS_BUCKET, LicencePhotoThumb } from '@/components/LicencePhoto'
import { useCatalog } from '@/lib/queries'
import { errorMessage, supabase } from '@/lib/supabase'
import { useToast } from '@/lib/toast'
import { money, qtyText, shortDate, whenText } from '@/lib/format'
import type { Batch, Credential, Flag, LabelRoll, Seller } from '@/lib/types'
import { useTitle } from '@/lib/title'
import { cn } from '@/lib/cn'
import { EmailSettings, ErrorReports, PriceReports, RealSellerReminder } from './AdminExtras'
import { BuyerLicences, LeftoversAdmin, Managed } from './AdminFood'

const Traction = lazy(() => import('./Traction'))

type Tab = 'traction' | 'sellers' | 'listed' | 'buyers' | 'leftovers' | 'messages' | 'errors' | 'held' | 'flags' | 'rolls' | 'reports' | 'email' | 'demo'
const TABS: Tab[] = ['traction', 'sellers', 'listed', 'buyers', 'leftovers', 'messages', 'errors', 'held', 'flags', 'rolls', 'reports', 'email', 'demo']

/** The sections in a few groups, so the menu reads as four short lists instead of one long row. */
const GROUPS: Array<{ title: string; items: Array<[Tab, string]> }> = [
  { title: 'Overview', items: [['traction', 'Traction']] },
  {
    title: 'People',
    items: [
      ['sellers', 'Sellers'],
      ['listed', 'We list for you'],
      ['buyers', 'Buyer licences'],
      ['messages', 'Messages'],
    ],
  },
  {
    title: 'Food and labels',
    items: [
      ['held', 'Held batches'],
      ['flags', 'Flags'],
      ['rolls', 'Labels'],
      ['reports', 'Price reports'],
      ['leftovers', 'Nothing wasted'],
    ],
  },
  {
    title: 'Site',
    items: [
      ['errors', 'Errors'],
      ['email', 'Email'],
      ['demo', 'Demo'],
    ],
  },
]

/** Admin opens on ?tab=… when a link (say, in a note to the team) names one; choosing a section updates it, so a reload stays put. */
function useAdminTab(): [Tab, (t: Tab) => void] {
  const [params, setParams] = useSearchParams()
  const t = params.get('tab') as Tab | null
  const tab = t && TABS.includes(t) ? t : 'traction'
  return [tab, (next) => setParams({ tab: next }, { replace: true })]
}

/** Laptops: a white card of grouped sections beside the page. Phones: one dropdown with the same groups. */
function AdminMenu({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  return (
    <>
      <label className="flex flex-col gap-1.5 lg:hidden">
        <span className="text-[14px] font-medium text-muted">Section</span>
        <select value={tab} onChange={(e) => onChange(e.target.value as Tab)} className="min-h-[48px] rounded-full border border-line bg-surface px-4 text-[16px] font-semibold">
          {GROUPS.map((g) => (
            <optgroup key={g.title} label={g.title}>
              {g.items.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <nav aria-label="Admin sections" className="sticky top-24 hidden flex-col gap-4 rounded-[28px] bg-surface p-3 lg:flex">
        {GROUPS.map((g) => (
          <div key={g.title} className="flex flex-col gap-0.5">
            <span className="px-3 pt-1 pb-1 text-[12.5px] font-semibold tracking-[0.06em] text-muted uppercase">{g.title}</span>
            {g.items.map(([k, l]) => (
              <button
                key={k}
                type="button"
                aria-current={tab === k ? 'page' : undefined}
                onClick={() => onChange(k)}
                className={cn(
                  'rounded-full px-3 py-2 text-left text-[15px] font-medium transition-colors',
                  tab === k ? 'bg-ink text-surface' : 'text-ink hover:bg-surface-2',
                )}
              >
                {l}
              </button>
            ))}
          </div>
        ))}
      </nav>
    </>
  )
}

interface ContactMessage {
  id: number
  name: string
  email: string
  topic: string
  message: string
  source: 'form' | 'email'
  subject: string | null
  created_at: string
  handled_at: string | null
  contact_replies: Array<{ id: number; body: string; status: 'sent' | 'not_sent' | 'failed'; created_at: string }>
}

const TOPIC_TEXT: Record<string, string> = {
  selling: 'Selling',
  order: 'Order or account',
  partnership: 'Partnership or press',
  privacy: 'Privacy request',
  other: 'Other',
}

const FLAG_TEXT: Record<string, string> = {
  fake_code: 'Fake code scanned',
  blank_scanned: 'Blank label scanned (may be lost or stolen)',
  too_many_scans: 'Too many scans for the batch size',
  far_scans: 'Scanned far from where it was sold',
  late_scan: 'Scanned long after it should be sold out',
  failed_check: 'Batch failed an automatic check',
  buyer_report: 'Buyer report',
}

async function rpc(name: string, args?: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  return data
}

export default function Admin() {
  useTitle('Admin')
  const [tab, setTab] = useAdminTab()
  return (
    <>
      <PageTitle title="Admin" sub="Run Local Root behind the scenes. Every action is logged." />
      <RealSellerReminder />
      <div className="grid gap-4 lg:grid-cols-[232px_minmax(0,1fr)] lg:items-start lg:gap-6">
        <AdminMenu tab={tab} onChange={setTab} />
        <div className="flex min-w-0 flex-col gap-4">
          {tab === 'traction' && (
            <Suspense fallback={<Loading />}>
              <Traction />
            </Suspense>
          )}
          {tab === 'sellers' && <Sellers />}
          {tab === 'listed' && <Managed />}
          {tab === 'buyers' && <BuyerLicences />}
          {tab === 'leftovers' && <LeftoversAdmin />}
          {tab === 'messages' && <Messages />}
          {tab === 'errors' && <ErrorReports />}
          {tab === 'held' && <Held />}
          {tab === 'flags' && <Flags />}
          {tab === 'rolls' && <Rolls />}
          {tab === 'reports' && <PriceReports />}
          {tab === 'email' && <EmailSettings />}
          {tab === 'demo' && <Demo />}
        </div>
      </div>
    </>
  )
}

function useAdminAction(keys: string[][]) {
  const qc = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: ({ name, args }: { name: string; args?: Record<string, unknown>; done?: string }) => rpc(name, args),
    onSuccess: (_d, v) => v.done && toast(v.done),
    onSettled: () => keys.forEach((k) => qc.invalidateQueries({ queryKey: k })),
  })
}

function Sellers() {
  const cat = useCatalog()
  const sellers = useQuery({
    queryKey: ['admin', 'sellers'],
    queryFn: async () => {
      const [s, c, p] = await Promise.all([
        supabase.from('sellers').select('*').order('created_at', { ascending: false }),
        supabase.from('seller_credentials').select('*'),
        supabase.from('seller_products').select('*'),
      ])
      if (s.error) throw s.error
      if (c.error) throw c.error
      if (p.error) throw p.error
      return {
        sellers: s.data as Seller[],
        creds: c.data as Credential[],
        products: p.data as Array<{ seller_id: string; product_id: string; approved: boolean; area: string | null }>,
      }
    },
  })
  const act = useAdminAction([['admin'], ['directory']])
  const qc = useQueryClient()
  const toast = useToast()
  // Licence photos are deleted once checked: the files through Storage, then the record of them.
  const deletePhotos = useMutation({
    mutationFn: async ({ seller, paths }: { seller: string; paths: string[] }) => {
      const { error } = await supabase.storage.from(DOCS_BUCKET).remove(paths)
      if (error) throw error
      await rpc('admin_forget_licence_photos', { p_seller: seller })
    },
    onSuccess: () => toast('Licence photos deleted'),
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  })
  const [size, setSize] = useState<Record<string, string>>({})
  if (sellers.isLoading) return <Loading />
  if (sellers.error) return <ErrorNote error={sellers.error} />
  const order = { pending: 0, approved: 1, suspended: 2 }
  const list = [...sellers.data!.sellers].sort((a, b) => order[a.status] - order[b.status] || Number(Boolean(b.roll_requested_at)) - Number(Boolean(a.roll_requested_at)))
  return (
    <div className="flex flex-col gap-2.5">
      {act.error && <Alert tone="bad">{errorMessage(act.error)}</Alert>}
      {deletePhotos.error && <Alert tone="bad">The photos weren’t deleted: {errorMessage(deletePhotos.error)}</Alert>}
      {list.map((s) => {
        const creds = sellers.data!.creds.filter((c) => c.seller_id === s.id)
        const prods = sellers.data!.products.filter((p) => p.seller_id === s.id)
        const photoPaths = creds.map((c) => c.photo_path).filter((x): x is string => Boolean(x))
        return (
          <div key={s.id} className="card">
            <div className="flex items-start justify-between gap-2">
              <div>
                <b>{s.display_name}</b>
                <div className="small">
                  {s.business_name} · {s.kind}
                  {s.is_sample ? ' · sample' : ''}
                </div>
                {s.managed && <span className="badge mt-1">We list for them</span>}{' '}
                {s.small_producer && (
                  <span className="badge tide mt-1">Small producer: no farm registration{s.status === 'pending' ? '. Call or visit to check.' : ''}</span>
                )}
              </div>
              <span className={`badge ${s.status === 'approved' ? '' : s.status === 'pending' ? 'warn' : 'bad'}`}>{s.status}</span>
            </div>
            <dl className="kv">
              {creds.map((c) => (
                <div key={c.id} className="contents">
                  <dt>{c.type.replace('_', ' ')}</dt>
                  <dd className="flex flex-col gap-1">
                    <span>
                      {c.number || <span className="text-muted">photo only</span>} {c.checked_at ? <span className="text-kelp">✓</span> : <span className="text-warn">to check</span>}
                    </span>
                    {c.photo_path && <LicencePhotoThumb path={c.photo_path} what={c.type.replace('_', ' ')} />}
                  </dd>
                </div>
              ))}
              <dt>Products</dt>
              <dd>{prods.map((p) => (cat.productBySlug[p.product_id]?.short_name ?? p.product_id) + (p.area ? ` (${p.area})` : '')).join(', ') || '–'}</dd>
            </dl>
            {s.roll_requested_at && <span className="badge fresh">Roll requested {shortDate(s.roll_requested_at)}</span>}
            <div className="flex flex-wrap items-center gap-2">
              {s.status !== 'approved' && (
                <button
                  className="btn sm kelp"
                  disabled={act.isPending}
                  onClick={() =>
                    act.mutate(
                      { name: 'admin_set_seller_status', args: { p_seller: s.id, p_status: 'approved' }, done: `${s.display_name} approved` },
                      { onSuccess: () => photoPaths.length && deletePhotos.mutate({ seller: s.id, paths: photoPaths }) },
                    )
                  }
                >
                  {s.status === 'pending' ? (photoPaths.length ? 'Approve (checked) and delete photos' : 'Approve (credentials checked)') : 'Reinstate'}
                </button>
              )}
              {s.status !== 'suspended' && (
                <button className="btn sm alt" disabled={act.isPending} onClick={() => act.mutate({ name: 'admin_set_seller_status', args: { p_seller: s.id, p_status: 'suspended' }, done: `${s.display_name} suspended` })}>
                  Suspend
                </button>
              )}
              {photoPaths.length > 0 && s.status !== 'pending' && (
                <button className="btn sm alt" disabled={deletePhotos.isPending} onClick={() => deletePhotos.mutate({ seller: s.id, paths: photoPaths })}>
                  Delete licence photos
                </button>
              )}
              {s.status === 'approved' && (
                <form
                  className="flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault()
                    act.mutate({ name: 'admin_issue_roll', args: { p_seller: s.id, p_size: Number(size[s.id] || 200) }, done: 'Roll issued. Print it under Labels.' })
                  }}
                >
                  <input
                    aria-label="Labels in the roll"
                    inputMode="numeric"
                    className="w-16 rounded-lg border border-line bg-surface px-2 py-1.5 text-[13px]"
                    value={size[s.id] ?? '200'}
                    onChange={(e) => setSize((x) => ({ ...x, [s.id]: e.target.value }))}
                  />
                  <button className="btn sm">Issue roll</button>
                </form>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Held() {
  const cat = useCatalog()
  const held = useQuery({
    queryKey: ['admin', 'held'],
    queryFn: async () => {
      const [b, s] = await Promise.all([
        supabase.from('batches').select('*').eq('status', 'held').order('created_at', { ascending: false }),
        supabase.from('sellers').select('id, display_name'),
      ])
      if (b.error) throw b.error
      if (s.error) throw s.error
      return { batches: b.data as Batch[], names: Object.fromEntries((s.data as Array<{ id: string; display_name: string }>).map((x) => [x.id, x.display_name])) }
    },
  })
  const act = useAdminAction([['admin'], ['batches']])
  if (held.isLoading) return <Loading />
  if (held.error) return <ErrorNote error={held.error} />
  const list = held.data!.batches
  return (
    <div className="flex flex-col gap-2.5">
      {act.error && <Alert tone="bad">{errorMessage(act.error)}</Alert>}
      {list.map((b) => {
        const p = cat.productBySlug[b.product_id]
        return (
          <div key={b.id} className="card">
            <div className="flex items-center justify-between gap-2">
              <b>
                {p ? `${qtyText(b.qty_total, p.unit)} ${p.short_name.toLowerCase()}` : b.product_id} at {money(b.price)}
              </b>
              <span className="small">{whenText(b.created_at)}</span>
            </div>
            <div className="small">{held.data!.names[b.seller_id] ?? 'Seller'} · pickup at {b.pickup_place}</div>
            <CheckList items={b.check_results} />
            <div className="flex gap-2">
              <button className="btn sm kelp" disabled={act.isPending} onClick={() => act.mutate({ name: 'admin_review_batch', args: { p_batch: b.id, p_approve: true }, done: 'Approved: live on the map' })}>
                Approve and put live
              </button>
              <button className="btn sm alt" disabled={act.isPending} onClick={() => act.mutate({ name: 'admin_review_batch', args: { p_batch: b.id, p_approve: false }, done: 'Removed. Its label is cancelled.' })}>
                Remove
              </button>
            </div>
          </div>
        )
      })}
      {!list.length && <p className="sub">No batches waiting for review.</p>}
    </div>
  )
}

function Flags() {
  const flags = useQuery({
    queryKey: ['admin', 'flags'],
    queryFn: async () => {
      const { data, error } = await supabase.from('flags').select('*').eq('status', 'open').order('created_at', { ascending: false }).limit(100)
      if (error) throw error
      return data as Flag[]
    },
  })
  const act = useAdminAction([['admin', 'flags']])
  if (flags.isLoading) return <Loading />
  if (flags.error) return <ErrorNote error={flags.error} />
  return (
    <div className="flex flex-col gap-2.5">
      {act.error && <Alert tone="bad">{errorMessage(act.error)}</Alert>}
      {flags.data!.map((f) => (
        <div key={f.id} className="card">
          <div className="flex items-center justify-between gap-2">
            <b>{FLAG_TEXT[f.kind] ?? f.kind}</b>
            <span className="small">{whenText(f.created_at)}</span>
          </div>
          {f.label_code && (
            <Link to={`/l/${f.label_code}`} className="mono link text-[13px]!">
              {f.label_code}
            </Link>
          )}
          {Object.keys(f.details).length > 0 && (
            <div className="small">
              {Object.entries(f.details)
                .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
                .join(' · ')}
            </div>
          )}
          <button className="btn sm alt w-fit!" disabled={act.isPending} onClick={() => act.mutate({ name: 'admin_clear_flag', args: { p_flag: f.id }, done: 'Flag cleared' })}>
            Clear
          </button>
        </div>
      ))}
      {!flags.data!.length && <p className="sub">No open flags.</p>}
    </div>
  )
}

function Rolls() {
  const rolls = useQuery({
    queryKey: ['admin', 'rolls'],
    queryFn: async () => {
      const [r, s] = await Promise.all([
        supabase.from('label_rolls').select('*').order('issued_at', { ascending: false }).limit(50),
        supabase.from('sellers').select('id, display_name'),
      ])
      if (r.error) throw r.error
      if (s.error) throw s.error
      return { rolls: r.data as LabelRoll[], names: Object.fromEntries((s.data as Array<{ id: string; display_name: string }>).map((x) => [x.id, x.display_name])) }
    },
  })
  if (rolls.isLoading) return <Loading />
  if (rolls.error) return <ErrorNote error={rolls.error} />
  return (
    <div className="flex flex-col gap-2.5">
      <p className="small m-0">Sellers can print their own labels from Profile → Labels (sets marked “Printed by the seller”), or order a roll. Issue a roll from the Sellers tab, then print it here and send it to a print shop on waterproof stock.</p>
      {rolls.data!.rolls.map((r) => (
        <div key={r.id} className="card flex-row! items-center justify-between">
          <div>
            <b>{rolls.data!.names[r.seller_id] ?? 'Seller'}</b>
            <div className="small">
              {r.size} labels · {shortDate(r.issued_at)}
              {r.note ? ` · ${r.note}` : ''}
            </div>
          </div>
          <Link to={`/admin/rolls/${r.id}/print`} className="btn sm alt">
            <Printer /> Print
          </Link>
        </div>
      ))}
    </div>
  )
}

function Messages() {
  const act = useAdminAction([['admin', 'messages']])
  const q = useQuery({
    queryKey: ['admin', 'messages'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('contact_messages')
        .select('*, contact_replies(id, body, status, created_at)')
        .order('created_at', { ascending: false })
        .limit(200)
      if (error) throw error
      return data as ContactMessage[]
    },
    refetchInterval: 60_000,
  })
  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorNote error={q.error} />
  const list = [...(q.data ?? [])].sort((a, b) => Number(Boolean(a.handled_at)) - Number(Boolean(b.handled_at)))
  if (!list.length) return <p className="sub">No messages yet. They arrive here from the Contact page and from emails to Local Root.</p>
  return (
    <div className="flex flex-col gap-2.5">
      {list.map((m) => (
        <div key={m.id} className={m.handled_at ? 'card opacity-70' : 'card'}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b>{m.name}</b>
            <span className={m.handled_at ? 'badge soon' : 'badge tide'}>{m.source === 'email' ? 'Email' : (TOPIC_TEXT[m.topic] ?? m.topic)}</span>
          </div>
          <div className="small break-all">
            {m.email} · {whenText(m.created_at)}
          </div>
          {m.subject && <div className="text-[15px] font-semibold">{m.subject}</div>}
          <p className="m-0 text-[15px] whitespace-pre-wrap">{m.message}</p>
          {[...m.contact_replies]
            .sort((a, b) => a.created_at.localeCompare(b.created_at))
            .map((r) => (
              <div key={r.id} className="border-l-2 border-line pl-3">
                <div className="small">
                  Your answer · {whenText(r.created_at)}
                  {r.status !== 'sent' && <span className="badge warn ml-1.5">Not sent</span>}
                </div>
                <p className="m-0 text-[15px] whitespace-pre-wrap">{r.body}</p>
              </div>
            ))}
          <ReplyBox message={m} />
          {m.handled_at ? (
            <span className="small">Handled {shortDate(m.handled_at)}</span>
          ) : (
            <button className="btn sm alt w-fit!" disabled={act.isPending} onClick={() => act.mutate({ name: 'admin_mark_contact_handled', args: { p_id: m.id }, done: 'Marked as handled' })}>
              Mark as handled
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

/** Answer a message by email, from the Local Root address. */
function ReplyBox({ message }: { message: ContactMessage }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [body, setBody] = useState('')
  const send = useMutation({
    mutationFn: () => rpc('admin_reply_contact', { p_id: message.id, p_body: body }) as Promise<{ status: string; to: string }>,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['admin', 'messages'] })
      if (r.status === 'sent') {
        setBody('')
        setOpen(false)
        toast(`Answer sent to ${r.to}`)
      }
    },
  })
  if (!open)
    return (
      <button className="btn sm w-fit!" onClick={() => setOpen(true)}>
        <Reply /> Answer
      </button>
    )
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        send.mutate()
      }}
    >
      <label className="field">
        Your answer to {message.name}
        <textarea rows={5} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} autoFocus />
      </label>
      <span className="small">
        It goes to {message.email} from the Local Root address, signed with your first name. Their reply comes back here.
      </span>
      {send.error && <Alert tone="bad">{errorMessage(send.error)}</Alert>}
      {send.data && send.data.status !== 'sent' && (
        <Alert tone="warn">Not sent: email isn’t working right now. Check Admin → Email, then try again.</Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="btn sm w-fit!" disabled={send.isPending || !body.trim()}>
          <Send /> {send.isPending ? 'Sending…' : 'Send answer'}
        </button>
        <button type="button" className="btn sm alt w-fit!" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  )
}

function Demo() {
  const toast = useToast()
  const qc = useQueryClient()
  const reset = useMutation({
    mutationFn: () => rpc('reset_demo'),
    onSuccess: () => {
      qc.invalidateQueries()
      toast('Demo data restored')
    },
  })
  const index = useMutation({
    mutationFn: () => rpc('admin_run_price_index'),
    onSuccess: (n) => {
      qc.invalidateQueries({ queryKey: ['index'] })
      toast(`Price Index rebuilt for ${n} products`)
    },
  })
  const signups = useQuery({
    queryKey: ['admin', 'pilot'],
    queryFn: async () => {
      const { data, error } = await supabase.from('pilot_signups').select('module')
      if (error) throw error
      const m: Record<string, number> = {}
      for (const r of data as Array<{ module: string }>) m[r.module] = (m[r.module] ?? 0) + 1
      return m
    },
  })
  return (
    <div className="flex flex-col gap-2.5">
      <div className="card">
        <h2>Reset demo</h2>
        <p className="small m-0">
          Restores the sample world before a pitch: Marc, Lise and the other sample sellers, live batches, orders, the copied label, 50 blank labels each for Marc
          and Lise (same codes as the printed sheet) and 30 days of prices. Only example data is replaced: real sellers and buyers keep their accounts,
          labels, batches and orders.
        </p>
        <p className="small m-0">
          The server also does this by itself every morning at 6 (Moncton time), so the example times stay true. Turn it off with{' '}
          <code>demo.nightly_reset</code> in <code>supabase/thresholds.sql</code> once the examples are no longer needed.
        </p>
        {reset.error && <Alert tone="bad">{errorMessage(reset.error)}</Alert>}
        <button
          className="btn bad"
          disabled={reset.isPending}
          onClick={() => window.confirm('Reset the example data? Changes to example sellers since the last reset will be undone. Real accounts are not touched.') && reset.mutate()}
        >
          <RotateCcw /> {reset.isPending ? 'Resetting…' : 'Reset demo'}
        </button>
      </div>
      <div className="card">
        <h2>Price Index</h2>
        <p className="small m-0">Runs every night on the server. Run it now after adding sales or price reports.</p>
        {index.error && <Alert tone="bad">{errorMessage(index.error)}</Alert>}
        <button className="btn alt" disabled={index.isPending} onClick={() => index.mutate()}>
          Rebuild today’s index
        </button>
      </div>
      <div className="card">
        <h2>Pilot sign-ups</h2>
        <dl className="kv">
          {Object.entries(signups.data ?? {}).map(([k, n]) => (
            <div key={k} className="contents">
              <dt>{k}</dt>
              <dd>{n}</dd>
            </div>
          ))}
        </dl>
        {!Object.keys(signups.data ?? {}).length && <p className="sub m-0!">None yet.</p>}
      </div>
    </div>
  )
}
