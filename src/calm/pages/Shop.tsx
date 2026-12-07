import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, Clock, LocateFixed, Search, Store, X } from 'lucide-react'
import { LocationPicker } from '@/components/LocationPicker'
import { PinSheet } from '@/components/PinSheet'
import { Sheet } from '@/components/Sheet'
import { ErrorNote } from '@/components/ui'
import type { MapPin } from '@/components/SellerMap'
import { useAuth } from '@/lib/auth'
import { cn } from '@/lib/cn'
import { useFollows } from '@/lib/follows'
import { FOOD_GROUPS, hereNowText, kmText, money, pinKind, pinWord } from '@/lib/format'
import { useBuyerLocation } from '@/lib/location'
import { HUB } from '@/lib/places'
import { useCatalog, useLiveBatches, usePriceIndex } from '@/lib/queries'
import { useTitle } from '@/lib/title'
import type { Batch, FoodGroup, Product } from '@/lib/types'
import { ListingRow } from '../ListingRow'

const SellerMap = lazy(() => import('@/components/SellerMap'))

type Filter = 'all' | 'following' | 'open' | 'seconds' | FoodGroup | 'markets'
const FILTERS: Array<[Filter, string]> = [['all', 'All'], ['following', 'Following'], ['open', 'Open now'], ['seconds', 'Seconds'], ...FOOD_GROUPS, ['markets', 'Markets']]
const IS_GROUP = new Set<string>(FOOD_GROUPS.map(([g]) => g))
const isFilter = (v: string | null): v is Filter => FILTERS.some(([k]) => k === v)

/** On a phone the pins sit between the search bar and the list panel, which takes 46% of the map (at most 330px). */
const PHONE_ROOM = ({ height }: { height: number }) => ({ top: 136, bottom: Math.min(height * 0.46, 330) + 44, left: 40, right: 40 })

function useWide() {
  const q = '(min-width: 1024px)'
  const [wide, setWide] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const mq = matchMedia(q)
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return wide
}

/**
 * Shop in the calm look. Laptops: the list on the left, the map in a big rounded
 * card on the right. Phones: the map fills the screen, with search on top and the
 * list in a panel you pull up from the bottom.
 */
export default function Shop() {
  useTitle('Shop local food')
  const cat = useCatalog()
  const batches = useLiveBatches()
  const { summary } = usePriceIndex()
  const loc = useBuyerLocation()
  const wide = useWide()
  const [params, setParams] = useSearchParams()
  const [hover, setHover] = useState<string | null>(null)
  // A shared link to a pin (from a listing's "See on the map") opens its details straight away.
  const [details, setDetails] = useState(() => Boolean(params.get('pin') && params.get('focus')))
  const [panel, setPanel] = useState<'peek' | 'full'>(() => (params.get('view') === 'list' ? 'full' : 'peek'))
  const auth = useAuth()
  const follows = useFollows(auth.userId)
  const followed = useMemo(() => new Set((follows.data?.sellers ?? []).map((s) => s.seller_id)), [follows.data])

  const f = params.get('f')
  const filter: Filter = isFilter(f) ? f : 'all'
  const q = params.get('q') ?? ''
  const selected = params.get('pin')

  const update = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params)
      for (const [k, v] of Object.entries(changes)) {
        if (v) next.set(k, v)
        else next.delete(k)
      }
      setParams(next, { replace: true })
    },
    [params, setParams],
  )

  const needle = q.trim().toLowerCase()
  const productNames = useCallback((ids: string[]) => ids.map((id) => `${cat.productBySlug[id]?.name ?? ''} ${cat.productBySlug[id]?.short_name ?? ''}`).join(' '), [cat.productBySlug])

  const items = useMemo(() => {
    if (filter === 'markets') return []
    return (batches.data ?? [])
      .map((b) => {
        const s = cat.sellerById[b.seller_id]
        const p = cat.productBySlug[b.product_id]
        return { b, s, p, d: s ? loc.distanceTo(s) : null }
      })
      .filter(({ b, s, p }) => {
        if (!p) return false
        if (filter === 'following' && !followed.has(b.seller_id)) return false
        if (filter === 'open' && !s?.available_now) return false
        if (filter === 'seconds' && !b.seconds) return false
        if (IS_GROUP.has(filter) && p.food_group !== filter) return false
        if (!needle) return true
        return [p.name, p.short_name, s?.display_name, s?.business_name, s?.place_name, s?.area_label, b.seconds ? 'seconds' : ''].join(' ').toLowerCase().includes(needle)
      })
      .sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9))
  }, [batches.data, cat.sellerById, cat.productBySlug, filter, needle, loc, followed])

  const markets = useMemo(
    () =>
      cat.markets
        .filter((m) => !needle || `${m.name} ${m.place} ${m.days_text}`.toLowerCase().includes(needle))
        .map((m) => ({ m, d: loc.distanceTo(m) }))
        .sort((a, b) => a.d - b.d),
    [cat.markets, needle, loc],
  )

  // Each seller's live batches, so a pin can show the food and its card can list it.
  const bySeller = useMemo(() => {
    const out: Record<string, Array<{ b: Batch; p: Product }>> = {}
    for (const b of batches.data ?? []) {
      const p = cat.productBySlug[b.product_id]
      if (p) (out[b.seller_id] ??= []).push({ b, p })
    }
    return out
  }, [batches.data, cat.productBySlug])

  const pins = useMemo<MapPin[]>(() => {
    const list: MapPin[] = []
    // Wait for sellers and markets together: whichever came first would be framed alone (one
    // market pin means zooming right in on it), and then the map would glide back out.
    if (cat.isLoading) return list
    if (filter !== 'markets')
      for (const s of cat.sellers) {
        const live = bySeller[s.seller_id] ?? []
        if (filter === 'following' && !followed.has(s.seller_id)) continue
        if (filter === 'open' && !s.available_now) continue
        if (filter === 'seconds' && !live.some((x) => x.b.seconds)) continue
        if (IS_GROUP.has(filter) && !s.product_ids.some((id) => cat.productBySlug[id]?.food_group === filter)) continue
        if (needle && !`${s.display_name} ${s.business_name} ${s.place_name} ${s.area_label} ${productNames(s.product_ids)}`.toLowerCase().includes(needle)) continue
        const k = pinKind(s)
        const first = live.find((x) => !IS_GROUP.has(filter) || x.p.food_group === filter)?.p ?? cat.productBySlug[s.product_ids[0]]
        list.push({
          id: s.seller_id,
          kind: k,
          lat: s.lat,
          lng: s.lng,
          open: s.available_now,
          icon: first?.icon,
          label: `${s.display_name}, ${pinWord(k)}, ${s.area_label}, ${s.available_now ? 'there now' : 'not there now'}`,
        })
      }
    if (filter === 'all' || filter === 'markets')
      for (const { m } of markets) list.push({ id: 'm:' + m.id, kind: 'market', lat: m.lat, lng: m.lng, open: false, label: `${m.name}, ${m.days_text}` })
    if (filter === 'all' && (!needle || `${HUB.name} hub ${HUB.place}`.toLowerCase().includes(needle)))
      list.push({ id: HUB.id, kind: 'hub', lat: HUB.lat, lng: HUB.lng, open: false, label: `${HUB.name}, coming later` })
    return list
  }, [cat.isLoading, cat.sellers, cat.productBySlug, markets, filter, needle, productNames, followed, bySeller])

  const loading = batches.isLoading || cat.isLoading
  const count = filter === 'markets' ? `${markets.length} market${markets.length === 1 ? '' : 's'}` : `${items.length} listing${items.length === 1 ? '' : 's'}`
  const clear = () => update({ q: null, f: null })
  const pick = (id: string | null) => update({ pin: id, focus: null })
  const picked = selected ?? hover

  const list = (soft: boolean) => (
    <div className="flex flex-col gap-2">
      {loading ? (
        Array.from({ length: 4 }, (_, i) => <div key={i} className={cn('h-[92px] animate-pulse rounded-[24px]', soft ? 'bg-surface-2' : 'bg-surface')} />)
      ) : filter === 'markets' ? (
        markets.map(({ m, d }) => (
          <button
            key={m.id}
            type="button"
            className={cn(
              'flex w-full items-center gap-4 rounded-[24px] p-4 text-left',
              soft ? 'bg-surface-2' : 'bg-surface',
              selected === 'm:' + m.id && 'shadow-[inset_0_0_0_2px_var(--color-kelp)]',
            )}
            onClick={() => {
              pick('m:' + m.id)
              setDetails(true)
            }}
            onMouseEnter={() => setHover('m:' + m.id)}
            onMouseLeave={() => setHover(null)}
          >
            <span className="grid size-14 flex-none place-items-center rounded-[18px] bg-tide-soft text-tide">
              <Store className="size-6" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <b className="text-[17px] font-semibold">{m.name}</b>
              <span className="text-[14px] text-muted">
                {m.place} · {kmText(d)}
              </span>
              <span className="flex items-center gap-1 text-[13.5px] font-semibold text-kelp">
                <Clock className="size-3.5" /> {m.days_text}
              </span>
            </span>
          </button>
        ))
      ) : (
        items.map(({ b, s, p, d }) => (
          <div key={b.id} onMouseEnter={() => setHover(b.seller_id)} onMouseLeave={() => setHover(null)}>
            <ListingRow batch={b} product={p!} seller={s} distance={d} price={summary?.[b.product_id]} soft={soft} active={selected === b.seller_id} />
          </div>
        ))
      )}
      {!loading && (filter === 'markets' ? !markets.length : !items.length) && (
        <div className={cn('flex flex-col items-start gap-2 rounded-[24px] p-5', soft ? 'bg-surface-2' : 'bg-surface')}>
          {filter === 'following' && !q ? (
            <>
              <b>{followed.size ? 'Nothing for sale from sellers you follow right now' : 'You don’t follow any sellers yet'}</b>
              <p className="small m-0">
                {followed.size ? 'Tap the bell next to Following on a seller’s page to get notified when they list.' : 'Tap Follow on a seller’s page to see what they list here.'}
              </p>
            </>
          ) : (
            <>
              <b>Nothing matches{q ? ` “${q}”` : ' that'} yet</b>
              <p className="small m-0">Try another search or filter. New listings show up here as soon as a seller adds them.</p>
            </>
          )}
          <button type="button" className="btn sm alt mt-1" onClick={clear}>
            Clear search and filters
          </button>
        </div>
      )}
    </div>
  )

  const searchBox = (
    <label className="search">
      <Search />
      <input type="search" placeholder="Search food, sellers or towns" value={q} aria-label="Search food, sellers and places" onChange={(e) => update({ q: e.target.value || null })} />
      {q && (
        <button type="button" aria-label="Clear search" className="grid size-7 place-items-center rounded-full text-muted hover:bg-surface-2" onClick={() => update({ q: null })}>
          <X className="size-4" />
        </button>
      )}
    </label>
  )

  const chips = (scroll: boolean) => (
    <div className={cn('flex gap-2', scroll ? 'no-scrollbar -mx-4 overflow-x-auto px-4' : 'flex-wrap')} role="group" aria-label="Filter">
      {FILTERS.filter(([k]) => k !== 'following' || followed.size > 0 || filter === 'following').map(([k, l]) => (
        <button key={k} type="button" className="chip flex-none" aria-pressed={filter === k} onClick={() => update({ f: k === 'all' ? null : k })}>
          {l}
        </button>
      ))}
    </div>
  )

  // The round "my location" button: asks once, then brings "You" back into view.
  const [locateKey, setLocateKey] = useState(0)
  const locate = () => {
    if (!loc.you) loc.useMyLocation()
    setLocateKey((k) => k + 1)
  }
  const locateButton = (className: string) => (
    <button
      type="button"
      onClick={locate}
      aria-label={loc.locating ? 'Finding your location' : 'Show my location'}
      title={loc.error ?? 'Show my location'}
      className={cn('z-10 grid size-11 place-items-center rounded-full bg-surface shadow-pop', loc.you ? 'text-kelp' : 'text-ink', className)}
    >
      <LocateFixed className={cn('size-5', loc.locating && 'animate-pulse')} />
    </button>
  )

  const map = (
    <div className="absolute inset-0">
    <Suspense fallback={<div className="h-full animate-pulse bg-[#dfe8da]" />}>
      <SellerMap
        pins={pins}
        you={loc.you}
        selectedId={picked}
        focusId={params.get('focus')}
        onSelect={(id) => pick(id === selected ? null : id)}
        callout={selected ? <PinCard id={selected} onMore={() => setDetails(true)} onClose={() => pick(null)} /> : null}
        locateKey={locateKey}
        // Phones: keep pins out from under the search bar and the list panel.
        padding={wide ? { top: 100, bottom: 90, left: 60, right: 80 } : PHONE_ROOM}
        className="h-full"
      />
    </Suspense>
    </div>
  )

  const detailsSheet = (
    <Sheet open={details && Boolean(selected) && selected !== HUB.id} onClose={() => setDetails(false)} label="Seller details">
      {selected && <PinSheet id={selected} onPick={(id) => update({ pin: id })} />}
    </Sheet>
  )

  const error = cat.error || batches.error ? <ErrorNote error={cat.error ?? batches.error} /> : null

  if (wide)
    return (
      <div className="mx-auto grid w-full max-w-[1440px] grid-cols-[minmax(380px,460px)_minmax(0,1fr)] gap-5 px-6 pt-4 pb-6">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-1.5 px-1 pt-2">
            <h1 className="text-[34px]!">Local food near you</h1>
            <p className="m-0 text-[16px] text-muted">Straight from fishers and farms in southeast New Brunswick.</p>
          </div>
          {searchBox}
          {chips(false)}
          <div className="flex items-center justify-between gap-3 px-1">
            <span className="text-[14px] font-medium text-muted">{loading ? 'Loading…' : count}</span>
            <LocationPicker />
          </div>
          {error}
          {list(false)}
        </div>
        <div className="sticky top-[96px] h-[calc(100dvh-112px)] min-h-[520px] overflow-hidden rounded-[32px] bg-[#dfe8da]">
          {map}
          {locateButton('absolute top-[100px] right-[10px] size-10!')}
          {/* Top left: the bottom of the card can sit below the fold while the Preview banner shows. */}
          <MapKey className="absolute top-4 left-4" />
        </div>
        {detailsSheet}
      </div>
    )

  return (
    <div className="lr-shop-phone relative min-h-0 flex-1 overflow-hidden bg-[#dfe8da]">
      {map}
      {panel !== 'full' && locateButton('absolute right-3 bottom-[calc(min(46%,330px)+14px)]')}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-2.5 p-3 pb-6">
        <div className="pointer-events-auto shadow-pop rounded-full">{searchBox}</div>
        <div className="pointer-events-auto">{chips(true)}</div>
      </div>

      <section
        aria-label="Listings"
        className={cn(
          'absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-[28px] bg-surface shadow-[0_-12px_32px_-18px_rgba(19,33,28,0.45)] transition-[height] duration-300',
          panel === 'full' ? 'h-[calc(100%-118px)]' : 'h-[min(46%,330px)]',
        )}
      >
        <PanelHandle open={panel === 'full'} onToggle={() => setPanel((v) => (v === 'full' ? 'peek' : 'full'))} />
        <div className="flex items-center justify-between gap-3 px-5 pb-3">
          <button type="button" className="text-left" onClick={() => setPanel((v) => (v === 'full' ? 'peek' : 'full'))}>
            <h1 className="text-[22px]!">Near {loc.label === 'your location' ? 'you' : loc.label}</h1>
          </button>
          <span className="text-[14px] text-muted">{loading ? 'Loading…' : count}</span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[120px]">
          {error}
          {list(true)}
          {panel === 'full' && (
            <div className="px-1 pt-4">
              <LocationPicker />
            </div>
          )}
        </div>
      </section>
      {detailsSheet}
    </div>
  )
}

/** The bar at the top of the phone panel: tap it, or swipe up or down, to open or close the list. */
function PanelHandle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const start = useRef<number | null>(null)
  return (
    <button
      type="button"
      aria-label={open ? 'Show more of the map' : 'Show the whole list'}
      aria-expanded={open}
      className="flex h-7 w-full flex-none touch-none items-center justify-center"
      onClick={onToggle}
      onPointerDown={(e) => (start.current = e.clientY)}
      onPointerUp={(e) => {
        if (start.current == null) return
        const dy = e.clientY - start.current
        start.current = null
        if ((dy < -30 && !open) || (dy > 30 && open)) {
          e.preventDefault()
          onToggle()
        }
      }}
    >
      <i className="h-1.5 w-11 rounded-full bg-line-strong" />
    </button>
  )
}

function MapKey({ className }: { className?: string }) {
  return (
    <ul className={cn('m-0 flex list-none items-center gap-4 rounded-full bg-surface px-4 py-2.5 text-[13.5px] font-medium shadow-pop', className)} aria-label="Map key">
      <li className="flex items-center gap-2">
        <i className="inline-block size-3.5 rounded-full border-[3.5px] border-kelp bg-surface" />
        Seller is there now
      </li>
      <li className="flex items-center gap-2 text-muted">
        <i className="inline-block size-3.5 rounded-full border border-line-strong bg-surface" />
        Not there now · order ahead
      </li>
      <li className="flex items-center gap-2 text-muted">
        <i className="inline-block size-3.5 rounded-full border-[2.5px] border-dashed border-kelp bg-surface" />
        Our hub · coming later
      </li>
    </ul>
  )
}

/** The card above a picked pin: what they have, where, and whether they're there now. */
function PinCard({ id, onMore, onClose }: { id: string; onMore: () => void; onClose: () => void }) {
  const cat = useCatalog()
  const loc = useBuyerLocation()
  const batches = useLiveBatches()
  const close = (
    <button type="button" aria-label="Close" onClick={onClose} className="absolute top-2.5 right-2.5 grid size-7 place-items-center rounded-full text-muted hover:bg-surface-2">
      <X className="size-4" />
    </button>
  )
  const shell = 'relative flex w-[264px] flex-col gap-1.5 rounded-[22px] bg-surface p-4 pr-9 text-left text-ink shadow-pop'

  if (id === HUB.id) {
    return (
      <div className={shell}>
        {close}
        <b className="text-[17px] leading-tight font-semibold">{HUB.name}</b>
        <span className="text-[14px] text-muted">
          {HUB.place} · {kmText(loc.distanceTo(HUB)).replace(' away', '')}
        </span>
        <span className="w-fit rounded-full bg-kelp-soft px-2.5 py-0.5 text-[12.5px] font-semibold text-kelp">Coming later</span>
        <span className="text-[13.5px] leading-snug text-muted">
          Our own spot for gathering food from farms and wharves, for bulk orders to restaurants and stores. It isn’t open yet, and the exact place isn’t chosen.
        </span>
      </div>
    )
  }

  if (id.startsWith('m:')) {
    const m = cat.marketById[id.slice(2)]
    if (!m) return null
    return (
      <div className={shell}>
        {close}
        <b className="text-[17px] leading-tight font-semibold">{m.name}</b>
        <span className="text-[14px] text-muted">
          Market · {kmText(loc.distanceTo(m)).replace(' away', '')}
        </span>
        <span className="flex items-center gap-1.5 text-[13.5px] font-semibold text-kelp">
          <Clock className="size-3.5" /> {m.days_text}
        </span>
        <button type="button" onClick={onMore} className="mt-1 flex w-fit items-center gap-1 text-[14px] font-semibold text-ink underline underline-offset-2">
          Who sells there <ArrowRight className="size-4" />
        </button>
      </div>
    )
  }

  const s = cat.sellerById[id]
  if (!s) return null
  const k = pinKind(s)
  const live = (batches.data ?? []).filter((b) => b.seller_id === id)
  const top = live[0]
  const p = top ? cat.productBySlug[top.product_id] : undefined
  return (
    <div className={shell}>
      {close}
      {p && top ? (
        <span className="flex items-baseline justify-between gap-3">
          <b className="text-[18px] leading-tight font-semibold">{p.short_name}</b>
          <b className="text-[17px] font-semibold whitespace-nowrap">
            {money(top.price)}
            <span className="text-[13px] font-normal text-muted">/{p.unit}</span>
          </b>
        </span>
      ) : (
        <b className="text-[17px] leading-tight font-semibold">{s.display_name}</b>
      )}
      <span className="text-[14px] text-muted">
        {p ? `${s.display_name} · ` : ''}
        {pinWord(k)} · {kmText(loc.distanceTo(s)).replace(' away', '')}
      </span>
      {live.length > 1 && <span className="text-[13.5px] text-muted">and {live.length - 1} more for sale</span>}
      <span className={cn('flex items-center gap-1.5 text-[13.5px] font-semibold', s.available_now ? 'text-kelp' : 'text-muted')}>
        <i className={cn('size-2 rounded-full', s.available_now ? 'bg-kelp' : 'bg-line-strong')} />
        {s.available_now ? hereNowText(k) : 'Not there now · order ahead'}
      </span>
      <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
        {top && live.length === 1 ? (
          <Link to={`/b/${top.id}`} className="flex items-center gap-1 text-[14px] font-semibold text-ink! underline underline-offset-2">
            Open listing <ArrowRight className="size-4" />
          </Link>
        ) : null}
        <button type="button" onClick={onMore} className="flex items-center gap-1 text-[14px] font-semibold text-ink underline underline-offset-2">
          {live.length === 1 ? 'Seller details' : live.length ? 'See everything' : 'Seller details'} <ArrowRight className="size-4" />
        </button>
      </span>
    </div>
  )
}
