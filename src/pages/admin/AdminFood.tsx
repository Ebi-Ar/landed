import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Phone, Plus } from 'lucide-react'
import { Alert, ErrorNote, Loading } from '@/components/ui'
import { DOCS_BUCKET, LicencePhotoThumb } from '@/components/LicencePhoto'
import { kgText } from '@/lib/buyers'
import { kindInfo, type Leftover } from '@/lib/leftovers'
import { PLACES } from '@/lib/places'
import { useCatalog } from '@/lib/queries'
import { errorMessage, supabase } from '@/lib/supabase'
import { useToast } from '@/lib/toast'
import { money, qtyText, shortDate, telHref, whenText } from '@/lib/format'
import type { BuyerLicenceStatus, OrderStatus, SellerKind } from '@/lib/types'
import { cn } from '@/lib/cn'

/**
 * Admin panels for the December 2026 ideas: seafood buyer's licences, the
 * Nothing Wasted deliveries, and sellers Local Root lists for.
 */

async function rpc<T = unknown>(name: string, args?: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  return data as T
}

function useAction(key: string[]) {
  const qc = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: ({ name, args }: { name: string; args?: Record<string, unknown>; done?: string }) => rpc(name, args),
    onSuccess: (_d, v) => v.done && toast(v.done),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
}

// ---------------------------------------------------------------- seafood buyer's licences

interface AdminLicence {
  profile_id: string
  business_name: string
  licence_number: string | null
  photo_path: string | null
  status: BuyerLicenceStatus
  team_note: string | null
  submitted_at: string
  checked_at: string | null
  full_name: string
  phone: string | null
  email: string | null
  is_sample: boolean
}

export function BuyerLicences() {
  const q = useQuery({ queryKey: ['admin', 'buyer-licences'], queryFn: () => rpc<AdminLicence[]>('admin_buyer_licences') })
  const qc = useQueryClient()
  const toast = useToast()
  const [notes, setNotes] = useState<Record<string, string>>({})
  // The photo goes from storage first, then the decision forgets it.
  const decide = useMutation({
    mutationFn: async ({ l, status }: { l: AdminLicence; status: 'approved' | 'rejected' }) => {
      if (l.photo_path) {
        const { error } = await supabase.storage.from(DOCS_BUCKET).remove([l.photo_path])
        if (error) throw error
      }
      await rpc('admin_set_buyer_licence', { p_profile: l.profile_id, p_status: status, p_note: notes[l.profile_id] ?? null })
    },
    onSuccess: (_d, v) => toast(v.status === 'approved' ? `${v.l.business_name} approved. No daily seafood limit for them now.` : 'Turned down. We emailed them.'),
    onSettled: () => qc.invalidateQueries({ queryKey: ['admin', 'buyer-licences'] }),
  })
  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorNote error={q.error} />
  const list = q.data ?? []
  return (
    <div className="flex flex-col gap-2.5">
      <p className="small m-0">
        Without a checked seafood buyer’s licence, a buyer can order up to 50 kg of fish and seafood a day (the setting <code>buyer.seafood_kg_per_day</code>). Restaurants,
        stores and fish plants send their licence from Account. Check the number or photo, then approve it: the photo is deleted and they’re emailed.
      </p>
      {decide.error && <Alert tone="bad">{errorMessage(decide.error)}</Alert>}
      {!list.length && <p className="sub">No licences sent yet.</p>}
      {list.map((l) => (
        <div key={l.profile_id} className="card">
          <div className="flex items-start justify-between gap-2">
            <div>
              <b>{l.business_name}</b>
              <div className="small">
                {[l.full_name, l.email, l.phone].filter(Boolean).join(' · ')}
                {l.is_sample ? ' · example account' : ''}
              </div>
            </div>
            <span className={cn('badge flex-none', l.status === 'approved' ? '' : l.status === 'pending' ? 'warn' : 'bad')}>
              {l.status === 'approved' ? 'Approved' : l.status === 'pending' ? 'To check' : 'Turned down'}
            </span>
          </div>
          <dl className="kv">
            <dt>Licence</dt>
            <dd>{l.licence_number ?? <span className="text-muted">photo only</span>}</dd>
            <dt>Sent</dt>
            <dd>{whenText(l.submitted_at)}</dd>
            {l.team_note && (
              <>
                <dt>Note</dt>
                <dd>{l.team_note}</dd>
              </>
            )}
          </dl>
          {l.photo_path && <LicencePhotoThumb path={l.photo_path} what="seafood buyer’s licence" />}
          {l.status === 'pending' && (
            <div className="flex flex-col gap-2">
              <input
                aria-label="Note if you turn it down"
                placeholder="If you turn it down, why (they see this)"
                className="rounded-lg border border-line bg-surface px-2.5 py-2 text-[14px]"
                value={notes[l.profile_id] ?? ''}
                onChange={(e) => setNotes((x) => ({ ...x, [l.profile_id]: e.target.value }))}
              />
              <div className="flex flex-wrap gap-2">
                <button className="btn sm kelp w-auto!" disabled={decide.isPending} onClick={() => decide.mutate({ l, status: 'approved' })}>
                  {l.photo_path ? 'Approve (checked) and delete photo' : 'Approve (checked)'}
                </button>
                <button className="btn sm alt w-auto!" disabled={decide.isPending} onClick={() => decide.mutate({ l, status: 'rejected' })}>
                  Turn down
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- Nothing Wasted

function DeliveryForm({ requestId, fee, when }: { requestId: number; fee: number | null; when: string | null }) {
  const act = useAction(['leftovers'])
  const [f, setF] = useState(fee != null ? String(fee) : '')
  const [w, setW] = useState(when ?? '')
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        act.mutate({ name: 'admin_set_delivery', args: { p_request: requestId, p_fee: Number(f), p_when: w }, done: 'Delivery booked. We emailed the farm.' })
      }}
    >
      <label className="field w-28!">
        Price ($)
        <input inputMode="decimal" value={f} onChange={(e) => setF(e.target.value)} placeholder="35" required />
      </label>
      <label className="field min-w-40 flex-1">
        Day
        <input value={w} onChange={(e) => setW(e.target.value)} placeholder="Thursday morning" required />
      </label>
      <button className="btn sm w-auto!" disabled={act.isPending}>
        {fee != null ? 'Change' : 'Book it'}
      </button>
      {act.error && <span className="need w-full">{errorMessage(act.error)}</span>}
    </form>
  )
}

export function LeftoversAdmin() {
  const q = useQuery({ queryKey: ['leftovers', 'admin'], queryFn: () => rpc<Leftover[]>('admin_leftovers') })
  const act = useAction(['leftovers'])
  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorNote error={q.error} />
  const list = q.data ?? []
  const toBook = list.filter((l) => l.requests?.some((r) => r.status === 'accepted' && r.delivery))
  const rest = list.filter((l) => !toBook.includes(l))
  const moved = list.flatMap((l) => l.requests ?? []).filter((r) => r.status === 'done')
  return (
    <div className="flex flex-col gap-2.5">
      <p className="small m-0">
        Sellers post shells, fish waste and spoiled produce; farms ask for them (Seller → Today → Nothing wasted). When a farm asks for delivery and the seller says yes,
        call both, book the day and price here, and mark it delivered. Food and waste never ride in the same van.
      </p>
      <div className="grid grid-cols-3 gap-2">
        <div className="card gap-0.5! p-2.5!">
          <span className="small">Deliveries to book</span>
          <span className="stat text-[22px]!">{toBook.filter((l) => l.requests!.some((r) => r.status === 'accepted' && r.delivery && r.delivery_fee == null)).length}</span>
        </div>
        <div className="card gap-0.5! p-2.5!">
          <span className="small">On offer</span>
          <span className="stat text-[22px]!">{list.filter((l) => l.status === 'open').length}</span>
        </div>
        <div className="card gap-0.5! p-2.5!">
          <span className="small">Kg to farms, 60 days</span>
          <span className="stat text-[22px]!">{Math.round(moved.reduce((t, r) => t + Number(r.kg_moved ?? 0), 0))}</span>
        </div>
      </div>
      {act.error && <Alert tone="bad">{errorMessage(act.error)}</Alert>}
      {[...toBook, ...rest].map((l) => (
        <div key={l.id} className="card">
          <div className="flex items-start justify-between gap-2">
            <div>
              <b>{kindInfo(l.kind).name}</b>
              <div className="small">
                About {kgText(Number(l.kg))} · {l.seller.display_name}
                {l.seller.area_label ? `, ${l.seller.area_label}` : ''} · posted {shortDate(l.created_at)}
                {l.is_sample ? ' · example' : ''}
              </div>
            </div>
            <span className={cn('badge flex-none', l.status === 'claimed' ? 'tide' : l.status === 'withdrawn' ? 'soon' : '')}>{l.status}</span>
          </div>
          {l.seller.phone && (
            <a className="link text-[14px]!" href={telHref(l.seller.phone)}>
              <Phone className="inline size-3.5" /> {l.seller.display_name}: {l.seller.phone}
            </a>
          )}
          {(l.requests ?? []).map((r) => (
            <div key={r.id} className="flex flex-col gap-1.5 border-t border-line pt-2">
              <div className="small">
                <b className="text-ink">{r.farm.display_name}</b>
                {r.farm.area_label ? `, ${r.farm.area_label}` : ''} · {r.delivery ? 'delivery' : 'pickup'} · {r.status}
                {r.kg_moved != null ? ` · ${kgText(Number(r.kg_moved))} moved` : ''}
                {r.delivery_fee != null ? ` · ${money(r.delivery_fee)}, ${r.delivery_when}` : ''}
              </div>
              {r.farm.phone && (
                <a className="link text-[14px]!" href={telHref(r.farm.phone)}>
                  <Phone className="inline size-3.5" /> {r.farm.display_name}: {r.farm.phone}
                </a>
              )}
              {r.status === 'accepted' && r.delivery && <DeliveryForm requestId={r.id} fee={r.delivery_fee} when={r.delivery_when} />}
              {r.status === 'accepted' && (
                <button
                  className="btn sm alt w-fit!"
                  disabled={act.isPending}
                  onClick={() => act.mutate({ name: 'complete_leftover', args: { p_request: r.id }, done: 'Marked done' })}
                >
                  Mark {r.delivery ? 'delivered' : 'picked up'} ({kgText(Number(l.kg))})
                </button>
              )}
            </div>
          ))}
        </div>
      ))}
      {!list.length && <p className="sub">Nothing posted yet.</p>}
    </div>
  )
}

// ---------------------------------------------------------------- we list it for you

interface ManagedMonth {
  month: string
  orders: number
  sales: number
  fee: number
  seller_keeps: number
}

interface ManagedSeller {
  seller_id: string
  display_name: string
  business_name: string
  kind: SellerKind
  status: string
  phone: string | null
  place_name: string | null
  area_label: string | null
  hours_text: string | null
  contact_note: string
  commission_pct: number
  added_at: string
  products: string[]
  batches: Array<{ id: string; product_id: string; qty_left: number; qty_total: number; price: number; status: string; seconds: boolean; created_at: string }>
  orders: Array<{ id: number; status: OrderStatus; buyer_name: string; qty: number; total: number; pickup_place: string; pickup_when: string; created_at: string; product_id: string }>
  months: ManagedMonth[]
}

const TOWNS = PLACES.slice(0, 24)
const NEXT: Partial<Record<OrderStatus, Array<[OrderStatus, string]>>> = {
  ordered: [
    ['confirmed', 'Confirm (called them)'],
    ['declined', 'They can’t do it'],
  ],
  confirmed: [['ready', 'Ready for pickup']],
  ready: [['picked_up', 'Picked up']],
}

function AddManaged({ onDone }: { onDone: () => void }) {
  const cat = useCatalog()
  const act = useAction(['admin', 'managed'])
  const [f, setF] = useState({
    name: '',
    business_name: '',
    kind: 'farmer' as SellerKind,
    phone: '',
    town: 'Moncton',
    place_name: '',
    site_kind: 'farm',
    coords: '',
    hours_text: '',
    story: '',
    contact_note: '',
    small_producer: true,
  })
  const [products, setProducts] = useState<string[]>([])
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }))
  const town = TOWNS.find((t) => t.name === f.town) ?? TOWNS[0]
  const m = f.coords.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/)
  const fits = cat.products.filter((p) => (p.category === 'land' ? f.kind !== 'fisher' : f.kind !== 'farmer'))
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault()
        act.mutate(
          {
            name: 'admin_add_managed_seller',
            args: {
              p: {
                ...f,
                area_label: f.town,
                site_kind: f.site_kind || null,
                lat: m ? Number(m[1]) : town.lat,
                lng: m ? Number(m[2]) : town.lng,
                products,
              },
            },
            done: `${f.name} added. List their food below.`,
          },
          { onSuccess: onDone },
        )
      }}
    >
      <h2>Add a seller we list for</h2>
      <p className="small m-0">For farmers and fishers who don’t use a phone or computer. They never sign in and never get email; new orders come to the team by email.</p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <label className="field">
          Name
          <input value={f.name} onChange={set('name')} placeholder="Gérald Roy" required />
        </label>
        <label className="field">
          Farm or boat name
          <input value={f.business_name} onChange={set('business_name')} placeholder="Roy farm" />
        </label>
        <label className="field">
          Phone (the team calls them)
          <input type="tel" value={f.phone} onChange={set('phone')} placeholder="(506) 555-0100" required />
        </label>
        <label className="field">
          They are a
          <select value={f.kind} onChange={(e) => setF((x) => ({ ...x, kind: e.target.value as SellerKind, site_kind: e.target.value === 'fisher' ? 'wharf' : 'farm' }))}>
            <option value="farmer">Farmer</option>
            <option value="fisher">Fisher</option>
            <option value="both">Both</option>
          </select>
        </label>
        <label className="field">
          Town
          <select value={f.town} onChange={set('town')}>
            {TOWNS.map((t) => (
              <option key={t.name}>{t.name}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Buyers pick up at
          <select value={f.site_kind} onChange={set('site_kind')}>
            <option value="farm">Their farm</option>
            <option value="wharf">The wharf</option>
            <option value="">A meeting spot</option>
          </select>
        </label>
        <label className="field">
          Pickup place
          <input value={f.place_name} onChange={set('place_name')} placeholder="Roy farm stand, Route 134" required />
        </label>
        <label className="field">
          Map spot (optional)
          <input value={f.coords} onChange={set('coords')} placeholder="46.33, -64.62 (from Google Maps)" />
          <span className="help">{m ? 'Using this spot.' : `Without it, the pin goes in the middle of ${town.name}.`}</span>
        </label>
        <label className="field">
          Pickup hours
          <input value={f.hours_text} onChange={set('hours_text')} placeholder="Saturdays 9 to 2, or call first" />
        </label>
        <label className="field">
          About them (buyers see it)
          <input maxLength={200} value={f.story} onChange={set('story')} placeholder="Family farm since 1962" />
        </label>
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1 text-[14px] font-semibold">What they sell</legend>
        <div className="chips" role="group" aria-label="What they sell">
          {fits.map((p) => (
            <button
              key={p.slug}
              type="button"
              className="chip"
              aria-pressed={products.includes(p.slug)}
              onClick={() => setProducts((x) => (x.includes(p.slug) ? x.filter((y) => y !== p.slug) : [...x, p.slug]))}
            >
              {p.short_name}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="field">
        How to reach them (team only)
        <textarea rows={2} maxLength={500} value={f.contact_note} onChange={set('contact_note')} placeholder="Calls back in the evening. Daughter Anne helps on weekends." />
      </label>
      {f.kind !== 'fisher' && (
        <label className="flex items-center gap-2 text-[14px]">
          <input type="checkbox" checked={f.small_producer} onChange={(e) => setF((x) => ({ ...x, small_producer: e.target.checked }))} />
          Small producer (no farm registration)
        </label>
      )}
      {act.error && <Alert tone="bad">{errorMessage(act.error)}</Alert>}
      <button className="btn" disabled={act.isPending}>
        {act.isPending ? 'Adding…' : 'Add them'}
      </button>
    </form>
  )
}

function ListFood({ s }: { s: ManagedSeller }) {
  const cat = useCatalog()
  const act = useAction(['admin', 'managed'])
  const [product, setProduct] = useState(s.products[0] ?? '')
  const [qty, setQty] = useState('')
  const [price, setPrice] = useState('')
  const [when, setWhen] = useState('')
  const [seconds, setSeconds] = useState(false)
  const [note, setNote] = useState('')
  const p = cat.productBySlug[product]
  return (
    <form
      className="flex flex-col gap-2 border-t border-line pt-2.5"
      onSubmit={(e) => {
        e.preventDefault()
        act.mutate(
          {
            name: 'admin_create_batch',
            args: { p_seller: s.seller_id, p_product: product, p_qty: Number(qty), p_price: Number(price), p_when: when, p_seconds: seconds, p_seconds_note: note },
            done: `Listed. Buyers can order ${p?.short_name.toLowerCase() ?? 'it'} now.`,
          },
          {
            onSuccess: () => {
              setQty('')
              setWhen('')
              setNote('')
              setSeconds(false)
            },
          },
        )
      }}
    >
      <b className="text-[15px]">List their food (after a call)</b>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="field">
          Food
          <select value={product} onChange={(e) => setProduct(e.target.value)}>
            {s.products.map((slug) => (
              <option key={slug} value={slug}>
                {cat.productBySlug[slug]?.short_name ?? slug}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          How many {p ? `(${p.unit})` : ''}
          <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} required />
        </label>
        <label className="field">
          Price per {p?.unit ?? 'unit'}
          <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required />
        </label>
        <label className="field">
          {p?.category === 'sea' ? 'Landed' : 'Picked'} (optional)
          <input maxLength={60} value={when} onChange={(e) => setWhen(e.target.value)} placeholder="Thursday" />
        </label>
      </div>
      <label className="flex items-center gap-2 text-[14px]">
        <input type="checkbox" checked={seconds} onChange={(e) => setSeconds(e.target.checked)} />
        Seconds (just as good, not as pretty, sold for less)
      </label>
      {seconds && (
        <input
          aria-label="What's different about them"
          maxLength={140}
          className="rounded-lg border border-line bg-surface px-2.5 py-2 text-[14px]"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What’s different: bruises, odd shapes…"
        />
      )}
      {act.error && <Alert tone="bad">{errorMessage(act.error)}</Alert>}
      <button className="btn sm w-fit!" disabled={act.isPending || !product}>
        <Plus /> List it
      </button>
    </form>
  )
}

function monthName(iso: string) {
  return new Date(iso + 'T12:00:00').toLocaleDateString('en-CA', { month: 'long', year: 'numeric' })
}

export function Managed() {
  const q = useQuery({ queryKey: ['admin', 'managed'], queryFn: () => rpc<ManagedSeller[]>('admin_managed') })
  const cat = useCatalog()
  const act = useAction(['admin', 'managed'])
  const [adding, setAdding] = useState(false)
  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorNote error={q.error} />
  const list = q.data ?? []
  return (
    <div className="flex flex-col gap-2.5">
      <p className="small m-0">
        Local Root lists for sellers who don’t use technology. Call them, list what they have, and handle their orders here: call them when an order comes in, then confirm it.
        Buyers pay them at pickup; each month, bill them Local Root’s share of what was picked up.
      </p>
      {adding ? (
        <AddManaged onDone={() => setAdding(false)} />
      ) : (
        <button className="btn alt w-fit!" onClick={() => setAdding(true)}>
          <Plus /> Add a seller we list for
        </button>
      )}
      {act.error && <Alert tone="bad">{errorMessage(act.error)}</Alert>}
      {!list.length && !adding && <p className="sub">No sellers yet.</p>}
      {list.map((s) => (
        <div key={s.seller_id} className="card">
          <div className="flex items-start justify-between gap-2">
            <div>
              <b>{s.display_name}</b>
              <div className="small">
                {[s.business_name !== s.display_name ? s.business_name : null, s.place_name, s.area_label, s.hours_text].filter(Boolean).join(' · ')}
              </div>
            </div>
            <Link to={`/s/${s.seller_id}`} className="link flex-none text-[13px]!">
              Their page →
            </Link>
          </div>
          {s.phone && (
            <a className="btn sm kelp w-fit!" href={telHref(s.phone)}>
              <Phone /> Call {s.phone}
            </a>
          )}
          {s.contact_note && <div className="small">{s.contact_note}</div>}

          {s.orders.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-line pt-2.5">
              <b className="text-[15px]">Orders</b>
              {s.orders.map((o) => {
                const p = cat.productBySlug[o.product_id]
                return (
                  <div key={o.id} className="flex flex-col gap-1.5">
                    <div className="small">
                      <b className="text-ink">#{o.id}</b> · {o.buyer_name} · {p ? qtyText(o.qty, p.unit) + ' ' + p.short_name.toLowerCase() : o.product_id} · {money(o.total)} ·{' '}
                      {o.status.replace('_', ' ')} · {whenText(o.created_at)}
                    </div>
                    {NEXT[o.status] && (
                      <div className="flex flex-wrap gap-2">
                        {NEXT[o.status]!.map(([to, label]) => (
                          <button
                            key={to}
                            className={cn('btn sm w-auto!', to === 'declined' ? 'alt' : '')}
                            disabled={act.isPending}
                            onClick={() => act.mutate({ name: 'set_order_status', args: { p_order: o.id, p_status: to }, done: `Order #${o.id}: ${label.toLowerCase()}` })}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {s.batches.length > 0 && (
            <div className="flex flex-col gap-1 border-t border-line pt-2.5">
              <b className="text-[15px]">Listed</b>
              {s.batches.map((b) => {
                const p = cat.productBySlug[b.product_id]
                return (
                  <Link key={b.id} to={`/b/${b.id}`} className="small text-inherit">
                    {p?.short_name ?? b.product_id}
                    {b.seconds ? ' (seconds)' : ''} · {p ? qtyText(b.qty_left, p.unit) : b.qty_left} left of {b.qty_total} · {money(b.price)}
                    {p ? `/${p.unit}` : ''} · {b.status.replace('_', ' ')} · {shortDate(b.created_at)}
                  </Link>
                )
              })}
            </div>
          )}

          {s.status === 'approved' && s.products.length > 0 && <ListFood s={s} />}

          <div className="border-t border-line pt-2.5">
            <b className="text-[15px]">Statement ({s.commission_pct}% to Local Root)</b>
            <dl className="kv">
              {s.months.map((mo) => (
                <div key={mo.month} className="contents">
                  <dt>{monthName(mo.month)}</dt>
                  <dd>
                    {mo.orders} picked up · {money(mo.sales)} sold · bill them <b>{money(mo.fee)}</b> · they keep {money(mo.seller_keeps)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      ))}
    </div>
  )
}
