import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Clock, List, Map as MapIcon, Search, Store, X } from 'lucide-react'
import { BatchCard } from '@/components/BatchCard'
import { LocationPicker } from '@/components/LocationPicker'
import { PinSheet } from '@/components/PinSheet'
import { Sheet } from '@/components/Sheet'
import { ErrorNote } from '@/components/ui'
import type { MapPin } from '@/components/SellerMap'
import { useAuth } from '@/lib/auth'
import { useFollows } from '@/lib/follows'
import { useBuyerLocation } from '@/lib/location'
import { useCatalog, useLiveBatches, usePriceIndex } from '@/lib/queries'
import { FOOD_GROUPS, kmText, pinColor, pinKind, pinWord } from '@/lib/format'
import { useTitle } from '@/lib/title'
import { cn } from '@/lib/cn'
import { isCalm } from '@/lib/design'
import type { FoodGroup, PinKind } from '@/lib/types'

const SellerMap = lazy(() => import('@/components/SellerMap'))

type Filter = 'all' | 'following' | 'open' | 'seconds' | FoodGroup | 'markets'
type View = 'list' | 'map'
const FILTERS: Array<[Filter, string]> = [['all', 'All'], ['following', 'Following'], ['open', 'Open now'], ['seconds', 'Seconds'], ...FOOD_GROUPS, ['markets', 'Markets']]
const IS_GROUP = new Set<string>(FOOD_GROUPS.map(([g]) => g))
const isFilter = (v: string | null): v is Filter => FILTERS.some(([k]) => k === v)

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

const LEGEND: PinKind[] = ['farm', 'wharf', 'pickup', 'market']

/** Shop: everything for sale as a list and on a map, side by side on laptops. */
export default function Shop() {
  useTitle('Shop local food')
  const cat = useCatalog()
  const batches = useLiveBatches()
  const { summary } = usePriceIndex()
  const loc = useBuyerLocation()
  const wide = useWide()
  const [params, setParams] = useSearchParams()
  const [hover, setHover] = useState<string | null>(null)
  const auth = useAuth()
  const follows = useFollows(auth.userId)
  // Sellers I follow, for the Following filter (shown once I follow someone).
  const followed = useMemo(() => new Set((follows.data?.sellers ?? []).map((s) => s.seller_id)), [follows.data])

  const view: View = params.get('view') === 'map' ? 'map' : 'list'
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

  const secondsSellers = useMemo(() => new Set((batches.data ?? []).filter((b) => b.seconds).map((b) => b.seller_id)), [batches.data])

  const pins = useMemo<MapPin[]>(() => {
    const list: MapPin[] = []
    if (filter !== 'markets')
      for (const s of cat.sellers) {
        if (filter === 'following' && !followed.has(s.seller_id)) continue
        if (filter === 'open' && !s.available_now) continue
        if (filter === 'seconds' && !secondsSellers.has(s.seller_id)) continue
        if (IS_GROUP.has(filter) && !s.product_ids.some((id) => cat.productBySlug[id]?.food_group === filter)) continue
        if (needle && !`${s.display_name} ${s.business_name} ${s.place_name} ${s.area_label} ${productNames(s.product_ids)}`.toLowerCase().includes(needle)) continue
        const k = pinKind(s)
        list.push({
          id: s.seller_id,
          kind: k,
          lat: s.lat,
          lng: s.lng,
          open: s.available_now,
          label: `${s.display_name}, ${pinWord(k)}, ${s.area_label}, ${s.available_now ? 'there now' : 'not there now'}`,
        })
      }
    if (filter === 'all' || filter === 'markets')
      for (const { m } of markets) list.push({ id: 'm:' + m.id, kind: 'market', lat: m.lat, lng: m.lng, open: false, label: `${m.name}, ${m.days_text}` })
    return list
  }, [cat.sellers, cat.productBySlug, markets, filter, needle, productNames, secondsSellers, followed])

  const loading = batches.isLoading || cat.isLoading
  const showList = wide || view === 'list'
  const showMap = wide || view === 'map'
  const count = filter === 'markets' ? `${markets.length} market${markets.length === 1 ? '' : 's'}` : `${items.length} listing${items.length === 1 ? '' : 's'}`
  const clear = () => update({ q: null, f: null })

  return (
    <div className="lr-shop flex flex-1 flex-col lg:grid lg:grid-cols-[minmax(400px,560px)_minmax(0,1fr)]">
      <div className="lr-shop-list flex min-w-0 flex-col lg:border-r lg:border-line">
        <div className="lr-shop-head flex flex-col gap-3 border-b border-line bg-surface px-4 pt-4 pb-3 lg:px-6 lg:pt-7">
          <div className={cn('flex items-end justify-between gap-3', view === 'map' && 'hidden lg:flex')}>
            <div>
              <h1>Local food near you</h1>
              <p className="sub">Straight from fishers and farms in southeast New Brunswick.</p>
            </div>
          </div>
          <label className="search">
            <Search />
            <input
              type="search"
              placeholder="Search food, sellers or towns"
              value={q}
              aria-label="Search food, sellers and places"
              onChange={(e) => update({ q: e.target.value || null })}
            />
            {q && (
              <button type="button" aria-label="Clear search" className="grid size-6 place-items-center rounded-full text-muted hover:bg-surface-2" onClick={() => update({ q: null })}>
                <X className="size-4" />
              </button>
            )}
          </label>
          <div className="chips" role="group" aria-label="Filter">
            {FILTERS.filter(([k]) => k !== 'following' || followed.size > 0 || filter === 'following').map(([k, l]) => (
              <button key={k} type="button" className="chip" aria-pressed={filter === k} onClick={() => update({ f: k === 'all' ? null : k })}>
                {l}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="small font-semibold text-ink!">{loading ? 'Loading…' : count}</span>
            <LocationPicker />
          </div>
        </div>

        {cat.error || batches.error ? (
          <div className="px-4 pt-3 lg:px-6">
            <ErrorNote error={cat.error ?? batches.error} />
          </div>
        ) : null}

        {showList && (
          <div className="flex flex-col gap-2.5 px-4 pt-3 pb-20 lg:px-6 lg:pb-10">
            {loading ? (
              Array.from({ length: 5 }, (_, i) => <div key={i} className="h-[90px] animate-pulse rounded-[14px] bg-surface" />)
            ) : filter === 'markets' ? (
              markets.map(({ m, d }) => (
                <button
                  key={m.id}
                  type="button"
                  className="item items-center"
                  onClick={() => update({ pin: 'm:' + m.id })}
                  onMouseEnter={() => setHover('m:' + m.id)}
                  onMouseLeave={() => setHover(null)}
                >
                  <div className="tile bg-market-soft text-market">
                    <Store />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="name">{m.name}</span>
                    <span className="small">
                      {m.place} · {kmText(d)}
                    </span>
                    <span className="small flex items-center gap-1">
                      <Clock className="size-3.5" /> {m.days_text}
                    </span>
                  </div>
                </button>
              ))
            ) : (
              items.map(({ b, s, p, d }) => (
                <div key={b.id} onMouseEnter={() => setHover(b.seller_id)} onMouseLeave={() => setHover(null)}>
                  <BatchCard batch={b} product={p!} seller={s} distance={d} price={summary?.[b.product_id]} />
                </div>
              ))
            )}
            {!loading && (filter === 'markets' ? !markets.length : !items.length) && (
              <div className="card items-start">
                {filter === 'following' && !q ? (
                  <>
                    <b>{followed.size ? 'Nothing for sale from sellers you follow right now' : 'You don’t follow any sellers yet'}</b>
                    <p className="small m-0">
                      {followed.size
                        ? 'Tap the bell next to Following on a seller’s page to get notified when they list.'
                        : 'Tap Follow on a seller’s page to see what they list here.'}
                    </p>
                  </>
                ) : (
                  <>
                    <b>Nothing matches{q ? ` “${q}”` : ' that'} yet</b>
                    <p className="small m-0">Try another search or filter. New listings show up here as soon as a seller adds them.</p>
                  </>
                )}
                <button type="button" className="btn sm alt" onClick={clear}>
                  Clear search and filters
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {showMap && (
        <div className="lr-shop-map relative flex min-h-[max(360px,calc(100dvh-300px))] flex-1 flex-col lg:sticky lg:top-16 lg:h-[calc(100dvh-64px)] lg:min-h-0">
          <Suspense fallback={<div className="flex-1 animate-pulse bg-surface-2" />}>
            <SellerMap
              pins={pins}
              you={loc.point}
              selectedId={selected ?? hover}
              focusId={params.get('focus')}
              onSelect={(id) => update({ pin: id })}
              className="flex-1"
            />
          </Suspense>
          <ul className="lr-shop-key pointer-events-none absolute top-3 right-3 m-0 flex max-w-[calc(100%-72px)] justify-end list-none flex-wrap gap-x-3 gap-y-1 rounded-lg border border-line bg-surface/95 px-3 py-1.5 text-[12.5px] text-muted shadow-card" aria-label="Map key">
            {isCalm ? (
              <>
                <li className="flex items-center gap-1.5 text-ink">
                  <i className="inline-block size-3 rounded-full border-[3px] border-kelp bg-surface" />
                  Seller is there now
                </li>
                <li className="flex items-center gap-1.5 text-ink">
                  <i className="inline-block size-3 rounded-full border border-line-strong bg-surface" />
                  Not there now · order ahead
                </li>
              </>
            ) : (
              <>
            {LEGEND.map((k) => (
              <li key={k} className="flex items-center gap-1.5">
                <i className="inline-block size-2.5 rounded-full" style={{ background: pinColor(k) }} />
                {pinWord(k)}
              </li>
            ))}
            <li className="flex items-center gap-1.5">
              <i className="inline-block size-2.5 rounded-full border-2 border-muted" />
              Outline = not there now
            </li>
              </>
            )}
          </ul>
        </div>
      )}

      {/* Phones: switch between the list and the map */}
      <button
        type="button"
        className="lr-shop-toggle fixed bottom-[calc(80px+env(safe-area-inset-bottom))] left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink px-5 py-3 text-[15px] font-semibold text-surface shadow-pop lg:hidden"
        onClick={() => update({ view: view === 'map' ? null : 'map' })}
      >
        {view === 'map' ? <List className="size-[18px]" /> : <MapIcon className="size-[18px]" />}
        {view === 'map' ? 'Show list' : 'Show map'}
      </button>

      <Sheet open={Boolean(selected)} onClose={() => update({ pin: null, focus: null })} label="Seller details">
        {selected && <PinSheet id={selected} onPick={(id) => update({ pin: id })} />}
      </Sheet>
    </div>
  )
}
