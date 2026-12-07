import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ChevronRight, Plus, Recycle } from 'lucide-react'
import { ChangeText } from '@/components/FairBadge'
import { PendingNote } from '@/components/PendingNote'
import { Sparkline } from '@/components/Sparkline'
import { useAuth } from '@/lib/auth'
import { cn } from '@/lib/cn'
import { useMyFollowers } from '@/lib/follows'
import { firstName, hereNowText, initials, money, pinKind, qtyText } from '@/lib/format'
import { useBlankLabelCount, useCatalog, usePriceIndex, useSellerBatches, useSellerOrders, useSellerProducts } from '@/lib/queries'
import { useUpdatePin } from '@/lib/seller'
import { useTitle } from '@/lib/title'
import { useToast } from '@/lib/toast'
import type { OrderStatus } from '@/lib/types'
import { FoodTile, ListingRow } from '../ListingRow'

const OPEN: OrderStatus[] = ['ordered', 'confirmed', 'ready']
const STATUS: Partial<Record<OrderStatus, [string, string]>> = {
  ordered: ['New', 'bg-[#13211c] text-white'],
  confirmed: ['Confirmed', 'bg-kelp-soft text-kelp'],
  ready: ['Ready', 'bg-tide-soft text-tide'],
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString()

/** The seller's home, in the calm look: the "I'm here now" switch, today's orders and pickups, then prices and what's live. */
export default function Today() {
  useTitle('Today')
  const { seller, location, isApprovedSeller } = useAuth()
  const cat = useCatalog()
  const { summary } = usePriceIndex()
  const orders = useSellerOrders(seller?.id)
  const batches = useSellerBatches(seller?.id)
  const mine = useSellerProducts(seller?.id)
  const labels = useBlankLabelCount(seller?.id)
  const followers = useMyFollowers(isApprovedSeller ? seller?.id : undefined)
  const pin = useUpdatePin()
  const toast = useToast()
  const [prod, setProd] = useState<string | null>(null)

  const products = useMemo(
    () => (mine.data ?? []).map((x) => x.product_id).sort((a, b) => (cat.productBySlug[a]?.sort ?? 0) - (cat.productBySlug[b]?.sort ?? 0)),
    [mine.data, cat.productBySlug],
  )
  const current = prod && products.includes(prod) ? prod : products[0]
  const s = current ? summary?.[current] : undefined
  const all = batches.data ?? []
  const live = all.filter((b) => b.status === 'live')
  const held = all.filter((b) => b.status === 'held')
  const batchById = useMemo(() => Object.fromEntries((batches.data ?? []).map((b) => [b.id, b])), [batches.data])
  const list = orders.data ?? []
  const open = list.filter((o) => OPEN.includes(o.status)).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const today = list.filter((o) => isToday(o.created_at) && o.status !== 'declined').length
  const waiting = list.filter((o) => o.status === 'ordered').length
  const kind = location ? pinKind(location) : 'pickup'
  const avail = pin.isPending && pin.variables?.available_now !== undefined ? pin.variables.available_now : Boolean(location?.available_now)
  const place = kind === 'wharf' ? 'the wharf' : kind === 'farm' ? 'the farm' : kind === 'market' ? 'the market' : 'your pickup spot'

  if (!seller) return null
  const setAvail = (v: boolean) => pin.mutate({ available_now: v }, { onSuccess: () => toast(v ? 'You’re showing as open on the map' : 'You’re showing as not there') })

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <div className="flex items-center gap-3.5 px-1">
        <span className="grid size-14 flex-none place-items-center rounded-full bg-kelp-soft text-[18px] font-semibold text-kelp">{initials(seller.display_name)}</span>
        <div className="flex min-w-0 flex-col">
          <h1 className="truncate text-[24px]! leading-tight sm:text-[30px]!">
            {greeting()}, {firstName(seller.display_name)}
          </h1>
          <span className="truncate text-[15.5px] text-muted">{location?.place_name ?? seller.business_name}</span>
        </div>
      </div>

      {!isApprovedSeller && <PendingNote status={seller.status} />}

      {location && (
        <div className={cn('flex flex-col gap-3 rounded-[32px] p-6 transition-colors', avail ? 'bg-kelp text-on-accent' : 'bg-surface')}>
          <div className="flex items-center justify-between gap-4">
            <h2 className={cn('text-[24px]!', avail && 'text-on-accent!')}>{hereNowText(kind)}</h2>
            <button
              type="button"
              role="switch"
              aria-checked={avail}
              aria-label={hereNowText(kind)}
              disabled={pin.isPending}
              onClick={() => setAvail(!avail)}
              className={cn('relative h-[34px] w-[58px] flex-none rounded-full transition-colors', avail ? 'bg-[var(--mint)]' : 'bg-line-strong')}
            >
              <span className={cn('absolute top-[3px] size-7 rounded-full bg-white shadow transition-[left]', avail ? 'left-[27px]' : 'left-[3px]')} />
            </button>
          </div>
          <p className={cn('m-0 text-[15.5px] leading-relaxed', avail ? 'text-on-accent/90' : 'text-muted')}>
            {avail
              ? `Buyers nearby see your pin filled in on the map, so they know you’re at ${place}.`
              : `Switch this on when you’re at ${place}, so buyers nearby know they can come.`}
          </p>
          {live.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {live.slice(0, 3).map((b) => {
                const p = cat.productBySlug[b.product_id]
                return p ? (
                  <span key={b.id} className={cn('rounded-full px-3.5 py-1.5 text-[14px] font-semibold', avail ? 'bg-white/15' : 'bg-surface-2')}>
                    {p.short_name} · {qtyText(b.qty_left, p.unit)} left · {money(b.price)}/{p.unit}
                  </span>
                ) : null
              })}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Link to="/sell/orders" className="flex flex-col gap-1 rounded-[28px] bg-surface p-5 text-ink! no-underline hover:shadow-[inset_0_0_0_1px_var(--color-line-strong)]">
          <span className="text-[15px] text-muted">Orders today</span>
          <b className="text-[36px] leading-tight font-semibold tabular-nums">{today}</b>
          <span className={cn('text-[14px]', waiting ? 'font-semibold text-kelp' : 'text-muted')}>{waiting ? `${waiting} waiting for you` : 'Nothing waiting'}</span>
        </Link>
        <Link to={`/s/${seller.id}`} className="flex flex-col gap-1 rounded-[28px] bg-surface p-5 text-ink! no-underline hover:shadow-[inset_0_0_0_1px_var(--color-line-strong)]">
          <span className="text-[15px] text-muted">Followers</span>
          <b className="text-[36px] leading-tight font-semibold tabular-nums">{followers.data?.followers ?? '–'}</b>
          <span className="text-[14px] text-muted">See your public page</span>
        </Link>
      </div>

      <section className="flex flex-col rounded-[28px] bg-surface p-5 sm:p-6" aria-labelledby="pickups">
        <div className="flex items-center justify-between gap-3">
          <h2 id="pickups" className="text-[19px]!">
            Pickups to come
          </h2>
          <Link to="/sell/orders" className="text-[15px] font-semibold text-kelp! no-underline">
            See all
          </Link>
        </div>
        {open.length === 0 ? (
          <p className="m-0 mt-2 text-[15px] text-muted">No orders waiting. When someone orders, it shows up here and you get an email.</p>
        ) : (
          <ul className="m-0 mt-2 flex list-none flex-col p-0">
            {open.slice(0, 4).map((o) => {
              const b = batchById[o.batch_id]
              const p = b ? cat.productBySlug[b.product_id] : undefined
              const [label, tone] = STATUS[o.status] ?? ['', '']
              return (
                <li key={o.id} className="border-b border-line last:border-0">
                  <Link to="/sell/orders" className="flex items-center gap-3.5 py-3.5 text-ink! no-underline">
                    {p ? <FoodTile product={p} size={48} /> : <span className="size-12 flex-none rounded-[18px] bg-surface-2" />}
                    <span className="flex min-w-0 flex-1 flex-col">
                      <b className="truncate text-[16px] font-semibold">
                        {firstName(o.buyer_name)} · {p ? `${qtyText(o.qty, p.unit)} ${p.short_name.toLowerCase()}` : `${o.qty}`}
                      </b>
                      <span className="truncate text-[14px] text-muted">
                        {o.pickup_when || 'Time to agree'} · {money(o.total)} at pickup
                      </span>
                    </span>
                    <span className={cn('flex-none rounded-full px-3 py-1 text-[13px] font-semibold', tone)}>{label}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {held.length > 0 && (
        <p className="m-0 flex gap-3 rounded-[24px] bg-warn-soft p-4 text-[15px] leading-relaxed" role="status">
          <AlertTriangle className="mt-0.5 size-5 flex-none text-warn" />
          {held.length} batch{held.length > 1 ? 'es are' : ' is'} waiting for a review by the Local Root team and not on the map yet.
        </p>
      )}

      {isApprovedSeller && (
        <Link
          to="/sell/add"
          className="flex min-h-[64px] items-center justify-center gap-3 rounded-full bg-[#13211c] text-[18px] font-semibold text-white! no-underline hover:brightness-110"
        >
          <span className="grid size-8 place-items-center rounded-full bg-[var(--mint)] text-[#13211c]">
            <Plus className="size-5" strokeWidth={2.6} />
          </span>
          Add a batch
        </Link>
      )}
      {isApprovedSeller && labels.data != null && (
        <p className="-mt-1 m-0 text-center text-[14px] text-muted">
          {labels.data === 0 ? 'No blank labels left. Ask Local Root for a new roll.' : `${labels.data} blank label${labels.data === 1 ? '' : 's'} left`}
        </p>
      )}

      <section className="mt-2 flex flex-col gap-3" aria-labelledby="live-now">
        <h2 id="live-now" className="px-1 text-[21px]!">
          Live now
        </h2>
        {live.map((b) => {
          const p = cat.productBySlug[b.product_id]
          return p ? <ListingRow key={b.id} batch={b} product={p} seller={cat.sellerById[b.seller_id]} distance={null} price={summary?.[p.slug]} /> : null
        })}
        {!live.length && <p className="m-0 rounded-[24px] bg-surface p-5 text-[15px] text-muted">Nothing live yet. Add a batch to show up on the map.</p>}
      </section>

      {products.length > 0 && (
        <section className="flex flex-col gap-3 rounded-[28px] bg-surface p-5 sm:p-6" aria-labelledby="fair">
          <div className="flex items-center justify-between gap-3">
            <h2 id="fair" className="text-[19px]!">
              Fair prices today
            </h2>
            <Link className="text-[15px] font-semibold text-kelp! no-underline" to="/sell/prices">
              All prices
            </Link>
          </div>
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1" role="group" aria-label="Your products">
            {products.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={current === k}
                onClick={() => setProd(k)}
                className="min-h-[40px] flex-none rounded-full bg-surface-2 px-4 text-[14.5px] font-medium aria-pressed:bg-kelp aria-pressed:text-on-accent"
              >
                {cat.productBySlug[k]?.short_name ?? k}
              </button>
            ))}
          </div>
          {s ? (
            <Link to={`/sell/prices/${s.product.slug}`} className="flex flex-col gap-1.5 rounded-[20px] bg-surface-2 p-4 text-ink! no-underline">
              <div className="flex items-center justify-between gap-3 text-[14px]">
                <span className="text-muted">{s.product.name}, near you</span>
                <ChangeText change={s.change} />
              </div>
              <b className="text-[26px] font-semibold tracking-[-0.02em] tabular-nums">
                {money(s.low)}–{money(s.high)} <span className="text-[14px] font-normal text-muted">/{s.product.unit}</span>
              </b>
              <Sparkline values={s.history} />
              <span className="text-[13.5px] text-muted">
                {s.sales} sales and {s.reports} price reports this week · tap for the 30-day chart
              </span>
            </Link>
          ) : (
            <p className="m-0 text-[15px] text-muted">No price data for this product yet.</p>
          )}
        </section>
      )}

      {isApprovedSeller && (
        <Link to="/sell/leftovers" className="flex items-center gap-4 rounded-[28px] bg-surface p-5 text-ink! no-underline hover:shadow-[inset_0_0_0_1px_var(--color-line-strong)]">
          <span className="grid size-12 flex-none place-items-center rounded-[16px] bg-kelp-soft text-kelp">
            <Recycle className="size-6" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <b className="text-[16.5px] font-semibold">Nothing wasted</b>
            <span className="text-[14.5px] leading-snug text-muted">
              {seller.kind === 'fisher'
                ? 'Shells, fish heads or dead lobster? Post them for farms to compost.'
                : seller.kind === 'farmer'
                  ? 'Get shells and fish waste for compost, or post spoiled produce for animals.'
                  : 'Post shells, fish waste or spoiled produce for farms, or ask for theirs.'}
            </span>
          </span>
          <ChevronRight className="size-5 flex-none text-muted" />
        </Link>
      )}
    </div>
  )
}
