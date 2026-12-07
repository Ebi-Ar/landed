import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Clock, MapPin } from 'lucide-react'
import { CallBox } from '@/components/CallBox'
import { ProductIcon } from '@/components/ProductIcon'
import { STATUS_TEXT } from '@/components/OrderProgress'
import { ErrorNote, Loading } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { cn } from '@/lib/cn'
import { money, qtyText, shortDate, whenText } from '@/lib/format'
import { useBuyerOrders, useCatalog, type OrderWithProduct } from '@/lib/queries'
import { useTitle } from '@/lib/title'
import type { OrderStatus } from '@/lib/types'

const OPEN: OrderStatus[] = ['ordered', 'confirmed', 'ready']

const SHORT: Record<OrderStatus, string> = {
  ordered: 'Waiting for the seller',
  confirmed: 'Confirmed',
  ready: 'Ready',
  picked_up: 'Picked up',
  declined: 'Seller couldn’t do it',
}

const BADGE: Record<OrderStatus, string> = {
  ordered: 'warn',
  confirmed: 'tide',
  ready: 'fresh',
  picked_up: '',
  declined: 'bad',
}

type Catalog = ReturnType<typeof useCatalog>

/** Buyer's pickup orders with live status from the seller: a list, and the one you picked in full. */
export default function Orders() {
  useTitle('Your orders')
  const { userId } = useAuth()
  const orders = useBuyerOrders(userId)
  const cat = useCatalog()
  const [picked, setPicked] = useState<number | null>(null)
  const [tab, setTab] = useState<'open' | 'past'>('open')

  if (orders.isLoading) return <Loading />
  if (orders.error) return <ErrorNote error={orders.error} />
  const list = orders.data ?? []

  if (!list.length)
    return (
      <div className="flex flex-col gap-4">
        <Head />
        <div className="flex flex-col items-start gap-4 rounded-[28px] bg-surface p-7">
          <b className="text-[19px] font-semibold">Nothing ordered yet</b>
          <p className="m-0 text-[16px] text-muted">Find something in Shop. Your pickup orders show up here, with live updates from the seller.</p>
          <Link className="btn w-auto! px-7!" to="/shop">
            Start shopping
          </Link>
        </div>
      </div>
    )

  const open = list.filter((o) => OPEN.includes(o.status))
  const past = list.filter((o) => !OPEN.includes(o.status))
  const shown = tab === 'open' && open.length ? open : tab === 'past' && past.length ? past : open.length ? open : past
  const showing = shown === open ? 'open' : 'past'
  const selected = shown.find((o) => o.id === picked) ?? shown[0]

  return (
    <div className="flex flex-col gap-5">
      <Head />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="flex flex-col gap-3">
          {open.length > 0 && past.length > 0 && (
            <div className="seg" role="group" aria-label="Which orders">
              <button type="button" aria-pressed={showing === 'open'} onClick={() => setTab('open')}>
                Coming up · {open.length}
              </button>
              <button type="button" aria-pressed={showing === 'past'} onClick={() => setTab('past')}>
                Past · {past.length}
              </button>
            </div>
          )}
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {shown.map((o) => {
              const on = o.id === selected?.id
              return (
                <li key={o.id} className="flex flex-col gap-2">
                  <OrderRow order={o} cat={cat} on={on} onPick={() => setPicked(o.id)} />
                  {on && (
                    <div className="lg:hidden">
                      <OrderDetail order={o} cat={cat} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
        {selected && (
          <div className="sticky top-[96px] hidden lg:block">
            <OrderDetail order={selected} cat={cat} />
          </div>
        )}
      </div>
    </div>
  )
}

function Head() {
  return (
    <div className="flex flex-col gap-1.5 px-1">
      <h1 className="text-[32px]! lg:text-[40px]!">Your orders</h1>
      <p className="m-0 text-[16px] text-muted">Show the order number when you pick up. You pay the seller at pickup.</p>
    </div>
  )
}

function what(o: OrderWithProduct, cat: Catalog) {
  const p = o.batches ? cat.productBySlug[o.batches.product_id] : undefined
  return { p, text: p ? `${qtyText(o.qty, p.unit)} ${p.short_name.toLowerCase()}` : `${o.qty} items` }
}

function OrderRow({ order: o, cat, on, onPick }: { order: OrderWithProduct; cat: Catalog; on: boolean; onPick: () => void }) {
  const { p, text } = what(o, cat)
  const s = cat.sellerById[o.seller_id]
  return (
    <button
      type="button"
      onClick={onPick}
      aria-pressed={on}
      className={cn(
        'flex w-full items-center gap-4 rounded-[24px] bg-surface p-4 text-left transition-shadow',
        on ? 'shadow-[inset_0_0_0_2px_var(--color-kelp)]' : 'hover:shadow-[inset_0_0_0_1px_var(--color-line-strong)]',
      )}
    >
      <span className={cn('grid size-14 flex-none place-items-center rounded-[18px]', p?.category === 'sea' ? 'bg-tide-soft text-tide' : 'bg-kelp-soft text-kelp')}>
        <ProductIcon icon={p?.icon ?? 'sprout'} className="size-7" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline justify-between gap-2">
          <b className="truncate text-[17px] font-semibold first-letter:uppercase">{text}</b>
          <span className="flex-none text-[16px] font-semibold">{money(o.total)}</span>
        </span>
        <span className="small truncate">
          Order #{o.id} · {s?.display_name ?? 'Seller'}
        </span>
        <span className="mt-1 flex items-center justify-between gap-2">
          <span className="small truncate">{OPEN.includes(o.status) ? [o.pickup_place, o.pickup_when].filter(Boolean).join(' · ') : shortDate(o.updated_at)}</span>
          <span className={cn('badge flex-none', BADGE[o.status])}>{SHORT[o.status]}</span>
        </span>
      </span>
    </button>
  )
}

function OrderDetail({ order: o, cat }: { order: OrderWithProduct; cat: Catalog }) {
  const { p, text } = what(o, cat)
  const s = cat.sellerById[o.seller_id]
  const name = s?.display_name ?? 'the seller'
  const steps: Array<[string, string | null]> = [
    ['Ordered', o.created_at],
    ['Confirmed', o.confirmed_at],
    ['Ready', o.ready_at],
    ['Picked up', o.picked_up_at],
  ]
  const reached = o.status === 'declined' ? -1 : ['ordered', 'confirmed', 'ready', 'picked_up'].indexOf(o.status)

  return (
    <article className="flex flex-col gap-5 rounded-[30px] bg-surface p-5 sm:p-7" aria-label={`Order ${o.id}`}>
      <div className="flex items-start gap-4">
        <span className={cn('grid size-16 flex-none place-items-center rounded-[20px]', p?.category === 'sea' ? 'bg-tide-soft text-tide' : 'bg-kelp-soft text-kelp')}>
          <ProductIcon icon={p?.icon ?? 'sprout'} className="size-8" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className={cn('badge w-fit', BADGE[o.status])}>{STATUS_TEXT[o.status]}</span>
          <b className="text-[22px] leading-tight font-semibold first-letter:uppercase">{text}</b>
          <span className="small">From {name}</span>
        </div>
        <div className="flex flex-col items-end">
          <b className="text-[22px] font-semibold">{money(o.total)}</b>
          <span className="small">{o.status === 'picked_up' ? 'Paid at pickup' : 'Pay at pickup'}</span>
        </div>
      </div>

      {o.status !== 'declined' && o.status !== 'picked_up' && (
        <div className="flex items-center justify-between gap-4 rounded-[24px] bg-[#13211c] px-6 py-5 text-white">
          <div className="flex flex-col">
            <span className="text-[14px] text-white/70">Show this when you pick up</span>
            <span className="text-[13px] text-white/50">Order number</span>
          </div>
          <b className="mono text-[40px] leading-none font-semibold tracking-[-0.02em]">#{o.id}</b>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex gap-3 rounded-[20px] bg-surface-2 p-4">
          <MapPin className="mt-0.5 size-5 flex-none text-kelp" />
          <div>
            <span className="small">Pickup at</span>
            <b className="block text-[16px] font-semibold">{o.pickup_place}</b>
          </div>
        </div>
        <div className="flex gap-3 rounded-[20px] bg-surface-2 p-4">
          <Clock className="mt-0.5 size-5 flex-none text-kelp" />
          <div>
            <span className="small">When</span>
            <b className="block text-[16px] font-semibold">{o.pickup_when || 'Agree a time with the seller'}</b>
          </div>
        </div>
      </div>

      {o.status === 'declined' ? (
        <p className="m-0 rounded-[20px] bg-[var(--bad-soft)] p-4 text-[15.5px]">
          {name} can’t do this order. Nothing was charged. <Link to="/shop">Find something else in Shop</Link>.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <b className="text-[16px] font-semibold">Where your order is</b>
          <ol className="m-0 grid list-none grid-cols-4 gap-2 p-0" aria-label={`Order progress: ${STATUS_TEXT[o.status]}`}>
            {steps.map(([label, at], i) => {
              const done = i <= reached
              return (
                <li key={label} className="flex flex-col gap-2">
                  <span className={cn('h-1.5 rounded-full', done ? 'bg-kelp' : 'bg-line')} />
                  <span className="flex items-center gap-1 text-[14px] font-semibold">
                    {done && <Check className="size-3.5 text-kelp" strokeWidth={3} />}
                    {label}
                  </span>
                  <span className="small">{at ? whenText(at) : i === 3 ? o.pickup_place : 'Not yet'}</span>
                </li>
              )
            })}
          </ol>
        </div>
      )}

      {o.status !== 'picked_up' && o.status !== 'declined' && <CallBox phone={s?.phone} />}
    </article>
  )
}
