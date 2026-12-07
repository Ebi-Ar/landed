import { Link, useParams } from 'react-router-dom'
import { Anchor, BadgeCheck, Clock, MapPin, Navigation, Sprout, Store, Warehouse } from 'lucide-react'
import { BatchCard } from '@/components/BatchCard'
import { CallBox } from '@/components/CallBox'
import { FollowButton } from '@/components/FollowButton'
import { useSellerFoods } from '@/components/NotifyPicker'
import { directionsHref } from '@/components/PinSheet'
import { ProductIcon } from '@/components/ProductIcon'
import { Alert, BackLink, ErrorNote, Loading } from '@/components/ui'
import { useSellerStats } from '@/lib/follows'
import { useBuyerLocation } from '@/lib/location'
import { useCatalog, useLiveBatches, usePriceIndex } from '@/lib/queries'
import { FAR_KM } from '@/lib/geo'
import { hereNowText, initials, kmText, pinColor, pinKind, pinSoft, pinWord, visitNote } from '@/lib/format'
import { useTitle } from '@/lib/title'
import { cn } from '@/lib/cn'
import type { PinKind } from '@/lib/types'

const KIND_ICON: Record<PinKind, typeof Anchor> = { wharf: Anchor, farm: Warehouse, pickup: MapPin, market: Store, hub: Store }

/** One number in the row under a seller's name, like the counts on a social profile. */
function Stat({ n, label }: { n: number | undefined; label: string }) {
  return (
    <div className="flex flex-1 flex-col items-center gap-0.5 text-center">
      <span className="stat text-[22px]!">{n ?? '–'}</span>
      <span className="small">{label}</span>
    </div>
  )
}

const since = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { month: 'long', year: 'numeric' })

/**
 * A seller's page: who they are, how many follow them (never who), the foods
 * they sell, what's for sale now, and where to find them. Anyone can open it.
 */
export default function SellerPage() {
  const { sellerId = '' } = useParams()
  const cat = useCatalog()
  const loc = useBuyerLocation()
  const batches = useLiveBatches()
  const stats = useSellerStats(sellerId)
  const { summary } = usePriceIndex()
  const foods = useSellerFoods(sellerId)
  const s = cat.sellerById[sellerId]
  useTitle(s?.display_name ?? 'Seller')

  if (cat.isLoading) return <Loading label="Loading this seller…" />
  if (cat.error && !cat.sellers.length) return <ErrorNote error={cat.error} />
  if (!s)
    return (
      <>
        <BackLink />
        <Alert tone="info" title="This seller isn’t on Local Root right now">
          <Link to="/shop" className="link">
            See who is selling
          </Link>
        </Alert>
      </>
    )

  const kind = pinKind(s)
  const Icon = KIND_ICON[kind]
  const d = loc.distanceTo(s)
  const items = (batches.data ?? []).filter((b) => b.seller_id === s.seller_id)
  const liveFoods = new Set(items.map((b) => b.product_id))
  const markets = s.market_ids.map((m) => cat.marketById[m]).filter(Boolean)

  return (
    <>
      <BackLink />
      <section className="card gap-3!" aria-label={`About ${s.display_name}`}>
        <div className="flex items-center gap-3.5">
          <div className={cn('avatar size-16! flex-none text-[22px]!', s.kind === 'farmer' && 'land')}>{initials(s.display_name)}</div>
          <div className="min-w-0">
            <h1 className="m-0">{s.display_name}</h1>
            <p className="sub m-0">{s.business_name}</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <span className="badge" style={{ background: pinSoft(kind), color: pinColor(kind) }}>
                <Icon /> {s.kind === 'farmer' ? 'Farmer' : 'Fisher'}
              </span>
              {s.small_producer ? (
                <span className="badge tide" title="No farm registration (it’s voluntary in New Brunswick). Checked by Local Root.">
                  <Sprout /> Small producer
                </span>
              ) : s.licensed ? (
                <span className="badge" title="Local Root checked their licence or registration">
                  <BadgeCheck /> Licensed
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex divide-x divide-line rounded-xl border border-line py-2.5" aria-label="Counts">
          <Stat n={batches.data ? items.length : undefined} label="for sale now" />
          <Stat n={foods.length} label={foods.length === 1 ? 'food' : 'foods'} />
          <Stat n={stats.data?.followers} label={stats.data?.followers === 1 ? 'follower' : 'followers'} />
        </div>

        <FollowButton sellerId={s.seller_id} name={s.display_name} wide />

        {s.story && <p className="m-0">{s.story}</p>}
        {(s.verified_note || stats.data) && (
          <p className="small m-0">
            {[
              s.verified_note,
              stats.data && stats.data.listed > 0 ? `${stats.data.listed} ${stats.data.listed === 1 ? 'batch' : 'batches'} listed` : null,
              stats.data?.since ? `On Local Root since ${since(stats.data.since)}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </section>

      <section className="flex flex-col gap-2.5" aria-labelledby="foods-title">
        <h2 id="foods-title">What {s.display_name.split(' ')[0]} sells</h2>
        {foods.length ? (
          <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-3">
            {foods.map((p) => (
              <li key={p.slug}>
                <Link to={`/prices/${p.slug}`} className="flex items-center gap-2.5 rounded-xl border border-line bg-surface p-2.5 text-ink no-underline hover:bg-surface-2">
                  <ProductIcon icon={p.icon} className="size-7 flex-none text-muted" />
                  <span className="flex min-w-0 flex-col">
                    <b className="truncate text-[14.5px]">{p.short_name}</b>
                    <span className={cn('small', liveFoods.has(p.slug) && 'font-semibold text-tide!')}>{liveFoods.has(p.slug) ? 'For sale now' : 'Not right now'}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="sub m-0">They haven’t listed their foods yet.</p>
        )}
      </section>

      <section className="flex flex-col gap-2.5" aria-labelledby="sale-title">
        <h2 id="sale-title">For sale now</h2>
        {batches.error && !batches.data ? (
          <ErrorNote error={batches.error} />
        ) : batches.isPending ? (
          <div className="h-[76px] animate-pulse rounded-2xl bg-surface-2" aria-busy="true" aria-label="Loading what’s for sale" />
        ) : items.length ? (
          items.map((b) => {
            const p = cat.productBySlug[b.product_id]
            return p ? <BatchCard key={b.id} batch={b} product={p} seller={s} distance={d} price={summary?.[p.slug]} /> : null
          })
        ) : (
          <p className="sub m-0">Nothing listed right now. Follow them and tap the bell to get notified when they list.</p>
        )}
      </section>

      <section className="card gap-2!" aria-labelledby="where-title">
        <h2 id="where-title">Where to find them</h2>
        <div className="flex items-start gap-2.5">
          <MapPin className="mt-0.5 size-[18px] flex-none text-muted" />
          <div>
            <b>
              {pinWord(kind)}: {s.place_name}
            </b>
            <div className="small">
              {s.area_label} · {kmText(d)}
            </div>
          </div>
        </div>
        <div className="small">{visitNote(kind)}</div>
        {s.hours_text && (
          <div className="small flex items-center gap-1.5">
            <Clock className="size-4 flex-none" /> {s.hours_text}
          </div>
        )}
        <div>{s.available_now ? <span className="badge">{hereNowText(kind)}</span> : <span className="badge soon">Not there right now · call first</span>}</div>
        {markets.length > 0 && (
          <div className="small flex items-start gap-1.5">
            <Store className="mt-0.5 size-4 flex-none" />
            <span>Also at {markets.map((m) => `${m.name} (${m.days_text})`).join(', ')}</span>
          </div>
        )}
        {d > FAR_KM && (
          <Alert tone="warn">
            This seller is {Math.round(d)} km from {loc.label}, which may be too far for a pickup trip.
          </Alert>
        )}
        <CallBox phone={s.phone} />
        <div className="flex flex-wrap gap-2">
          <a className="btn alt sm w-auto!" href={directionsHref(s.lat, s.lng)} target="_blank" rel="noreferrer">
            <Navigation /> Directions
          </a>
          <Link to={`/shop?view=map&pin=${s.seller_id}&focus=${s.seller_id}`} className="btn alt sm w-auto!">
            <MapPin /> See on the map
          </Link>
        </div>
      </section>
    </>
  )
}
