import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Check, Share, Store } from 'lucide-react'
import { CallBox } from '@/components/CallBox'
import { FollowButton } from '@/components/FollowButton'
import { Alert, ErrorNote, Loading } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { kgText, useSeafoodToday } from '@/lib/buyers'
import { cn } from '@/lib/cn'
import { ageText, firstName, hereNowText, initials, kindWord, kmText, money, pinKind, pinWord, qtyText, unitWord, whenText } from '@/lib/format'
import { useBuyerLocation } from '@/lib/location'
import { fairness } from '@/lib/prices'
import { useBatch, useCatalog, usePriceIndex } from '@/lib/queries'
import { errorMessage, photoUrl, supabase } from '@/lib/supabase'
import { useTitle } from '@/lib/title'
import { useToast } from '@/lib/toast'
import { FoodTile } from '../ListingRow'
import { RangeBar } from '../RangeBar'

const SellerMap = lazy(() => import('@/components/SellerMap'))

const FAIR = {
  fair: ['Fair price', 'bg-kelp-soft text-kelp'],
  below: ['Below local range', 'bg-kelp-soft text-kelp'],
  above: ['Above local range', 'bg-warn-soft text-warn'],
} as const

/** One batch for sale, in the calm look: the seller's spot on the map, the price against the local range, and ordering for pickup. */
export default function BatchPage() {
  const { batchId } = useParams()
  const batch = useBatch(batchId)
  const cat = useCatalog()
  const { summary } = usePriceIndex()
  const loc = useBuyerLocation()
  const auth = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()
  const qc = useQueryClient()
  const [qty, setQty] = useState(1)
  const [pick, setPick] = useState('pin')

  const b = batch.data
  const p = b ? cat.productBySlug[b.product_id] : undefined
  useTitle(p ? p.name : 'Listing')
  const s = b ? cat.sellerById[b.seller_id] : undefined
  const mine = Boolean(b) && auth.seller?.id === b?.seller_id

  // Fish and seafood: up to the daily limit, unless the buyer has a checked licence.
  const seafood = useSeafoodToday(Boolean(auth.userId) && p?.category === 'sea' && b?.status === 'live' && !mine)
  const limited = Boolean(seafood.data && !seafood.data.licensed)
  const unitKg = p ? (p.kg_per_unit ?? (p.unit === 'lb' ? 0.454 : 1)) : 1
  const limitMax = limited ? Math.floor((seafood.data!.left_kg + 0.001) / unitKg) : Infinity
  const max = b ? Math.min(Number(b.qty_left), limitMax) : 1

  useEffect(() => {
    if (b && qty > max && max >= 1) setQty(Math.floor(max))
  }, [b, qty, max])

  const order = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('place_order', { p_batch: b!.id, p_qty: qty, p_pickup: pick })
      if (error) throw error
      return data
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['orders'] })
      qc.invalidateQueries({ queryKey: ['seafood-today'] })
      toast(`Order sent to ${s ? firstName(s.display_name) : 'the seller'}. You’ll see updates here.`)
      navigate('/orders')
    },
  })

  const back = () => (location.key !== 'default' ? navigate(-1) : navigate('/shop'))
  const share = async () => {
    const url = window.location.href
    try {
      if (navigator.share) await navigator.share({ title: p?.name ?? 'Local Root', url })
      else {
        await navigator.clipboard.writeText(url)
        toast('Link copied')
      }
    } catch {
      /* closed the share sheet */
    }
  }

  if (batch.isLoading || cat.isLoading) return <Loading />
  if (batch.error) return <ErrorNote error={batch.error} />
  if (!b || !p)
    return (
      <div className="flex flex-col gap-4 px-4 pt-6 lg:px-0">
        <button type="button" onClick={back} className="grid size-11 place-items-center rounded-full bg-surface" aria-label="Back">
          <ArrowLeft className="size-5" />
        </button>
        <Alert tone="info" title="This batch isn’t listed any more">
          It may have sold out.{' '}
          <Link to="/shop" className="link">
            See what’s for sale
          </Link>
        </Alert>
      </div>
    )

  const sea = p.category === 'sea'
  const sum = summary?.[p.slug]
  const kind = s ? pinKind(s) : 'pickup'
  const checksOk = b.check_results.length > 0 && b.check_results.every((c) => c.ok)
  const listedByUs = b.check_results.some((c) => c.key === 'listed_by')
  const fair = b.seconds ? null : fairness(Number(b.price), sum)
  const distance = s ? loc.distanceTo(s) : null
  const options = [
    { k: 'pin', t: s?.place_name ?? b.pickup_place, d: s ? `${pinWord(kind)} · ${s.hours_text}` : 'Seller’s pickup place' },
    ...(s?.market_ids ?? []).map((m) => ({ k: 'market:' + m, t: cat.marketById[m]?.name ?? m, d: `Market · ${cat.marketById[m]?.days_text ?? ''}` })),
  ]
  const total = Number(b.price) * qty
  const atLimit = limited && qty >= limitMax
  const canOrder = b.status === 'live' && !mine
  const who = s ? firstName(s.display_name) : 'the seller'
  const age = ageText(p.harvest_verb, b.caught_or_harvested_at, b.when_text)
  const tiles = [
    { k: sea ? 'Caught' : 'Grown', v: b.origin_text },
    b.source_text ? { k: sea ? 'Boat' : 'From', v: b.source_text } : { k: 'Pickup', v: b.pickup_place },
    distance != null ? { k: 'Distance', v: kmText(distance).replace(' away', '') } : null,
  ].filter(Boolean) as Array<{ k: string; v: string }>

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_440px] lg:grid-rows-[auto_auto_1fr] lg:gap-5 lg:[grid-template-areas:'map_main'_'trust_main'_'seller_main']">
      {/* The seller's spot on the real map */}
      <div className="relative h-[300px] overflow-hidden bg-[#eaefe6] lg:h-[440px] lg:rounded-[32px] lg:[grid-area:map]">
        {s ? (
          <Suspense fallback={null}>
            <SellerMap
              className="lr-map-quiet h-full"
              pins={[{ id: s.seller_id, kind, lat: s.lat, lng: s.lng, open: s.available_now, label: s.place_name, icon: p.icon }]}
              you={loc.point}
              selectedId={s.seller_id}
              focusId={s.seller_id}
              onSelect={() => undefined}
              callout={<span className="block rounded-full bg-surface px-4 py-2 text-[14.5px] font-semibold whitespace-nowrap shadow-pop">{s.place_name}</span>}
            />
          </Suspense>
        ) : null}
        <button type="button" onClick={back} aria-label="Back" className="absolute top-4 left-4 z-10 grid size-11 place-items-center rounded-full bg-surface text-ink shadow-pop">
          <ArrowLeft className="size-5" />
        </button>
        <button type="button" onClick={share} aria-label="Share this listing" className="absolute top-4 right-4 z-10 grid size-11 place-items-center rounded-full bg-surface text-ink shadow-pop">
          <Share className="size-5" />
        </button>
      </div>

      {/* The food, the price, and ordering */}
      <div className="relative z-10 -mt-12 lg:mt-0 lg:[grid-area:main]">
        <div className="flex flex-col gap-4 rounded-t-[32px] bg-surface px-5 pt-3 pb-6 lg:sticky lg:top-[96px] lg:rounded-[32px] lg:p-7">
          <span className="mx-auto h-1.5 w-10 rounded-full bg-line lg:hidden" aria-hidden />
          <div className="flex items-start gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[30px]! leading-tight lg:text-[34px]!">{p.name}</h1>
                {b.seconds && <span className="badge seconds">Seconds</span>}
              </div>
              <p className="m-0 text-[16px] text-muted">
                {age.charAt(0).toUpperCase() + age.slice(1)} · {qtyText(b.qty_left, p.unit)} left
              </p>
            </div>
            {b.photo_path && <FoodTile product={p} photo={photoUrl(b.photo_path)} size={72} />}
          </div>

          {s && (
            <div className="flex items-center gap-3">
              <Link to={`/s/${s.seller_id}`} className="flex min-w-0 flex-1 items-center gap-3 text-ink! no-underline">
                <span className={cn('grid size-12 flex-none place-items-center rounded-full text-[16px] font-semibold', sea ? 'bg-tide-soft text-tide' : 'bg-kelp-soft text-kelp')}>
                  {initials(s.display_name)}
                </span>
                <span className="flex min-w-0 flex-col">
                  <b className="truncate text-[17px] font-semibold">{s.display_name}</b>
                  <span className="truncate text-[14.5px] text-muted">
                    {s.small_producer ? 'Small producer' : `Licensed ${kindWord(s.kind)}`} · Verified
                  </span>
                </span>
              </Link>
              <FollowButton sellerId={s.seller_id} name={s.display_name} />
            </div>
          )}

          <div className="flex flex-col gap-3 rounded-[24px] bg-surface-2 p-5">
            <div className="flex items-start justify-between gap-3">
              <p className="m-0">
                <b className="text-[32px] font-semibold tracking-[-0.02em] tabular-nums">{money(b.price)}</b> <span className="text-[16px] text-muted">/ {p.unit}</span>
              </p>
              {b.seconds ? (
                <span className="rounded-full bg-kelp-soft px-3 py-1 text-[14px] font-semibold text-kelp">Seconds price</span>
              ) : fair ? (
                <span className={cn('rounded-full px-3 py-1 text-[14px] font-semibold', FAIR[fair][1])}>{FAIR[fair][0]}</span>
              ) : null}
            </div>
            {sum && (
              <>
                <RangeBar low={sum.low} high={sum.high} at={Number(b.price)} />
                <div className="flex items-center justify-between gap-3 text-[14px] text-muted">
                  <span>
                    {b.seconds ? 'Usual local range' : 'Local range today'} {money(sum.low)}–{money(sum.high)}
                  </span>
                  <Link to={`/prices/${p.slug}`} className="flex-none text-muted! underline underline-offset-2">
                    Price Index
                  </Link>
                </div>
              </>
            )}
          </div>

          <div className={cn('grid gap-2.5', tiles.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}>
            {tiles.map((t) => (
              <div key={t.k} className="flex min-w-0 flex-col gap-1 rounded-[20px] bg-surface-2 px-3.5 py-3">
                <span className="text-[13.5px] text-muted">{t.k}</span>
                <b className="text-[15.5px] leading-snug font-semibold [overflow-wrap:anywhere]">{t.v}</b>
              </div>
            ))}
          </div>

          <p className={cn('m-0 flex items-center gap-2 text-[15px] font-semibold', checksOk ? 'text-kelp' : 'text-muted')}>
            <Check className="size-[18px] flex-none" strokeWidth={2.6} />
            {!checksOk ? 'Waiting for the automatic checks' : listedByUs ? 'Listed by Local Root after talking with the seller' : 'Verified listing · passed the automatic checks'}
          </p>

          {b.status !== 'live' && (
            <Alert tone={b.status === 'held' ? 'warn' : 'info'} title={b.status === 'sold_out' ? 'Sold out' : b.status === 'held' ? 'Waiting for a review' : 'No longer listed'}>
              {b.status === 'held'
                ? 'This batch didn’t pass every automatic check, so it isn’t on the map until the Local Root team reviews it.'
                : 'You can’t order from this batch any more.'}
            </Alert>
          )}
          {b.seconds && (
            <p className="m-0 rounded-[20px] bg-kelp-soft p-4 text-[15px] leading-relaxed">
              <b>Seconds.</b> {b.seconds_note ? `${b.seconds_note.replace(/[.!\s]+$/, '')}. ` : ''}
              Just as good to eat, but {sea ? 'not pretty enough' : 'not the look stores want'}, so it’s sold for less.
            </p>
          )}
          {mine && <Alert tone="info">This is your batch. Buyers see this page when they tap it on the map.</Alert>}

          {canOrder && (
            <>
              <div className="flex flex-col gap-2 border-t border-line pt-4" role="radiogroup" aria-label="Pickup place">
                <b className="text-[16px] font-semibold">Pick up at</b>
                {options.map((o) => (
                  <button key={o.k} type="button" role="radio" aria-checked={pick === o.k} className="opt" onClick={() => setPick(o.k)}>
                    <span className="r" />
                    <span>
                      {o.k.startsWith('market:') ? <Store className="mr-1 inline size-3.5 align-[-2px]" /> : null}
                      {o.t}
                      <small>{o.d}</small>
                    </span>
                  </button>
                ))}
                {s && !s.available_now && <span className="text-[14px] text-muted">{who} will confirm a pickup time with you.</span>}
              </div>
              {limited && (limitMax < 1 || atLimit) && (
                <p className="m-0 rounded-[20px] bg-surface-2 p-4 text-[14.5px] leading-relaxed">
                  {limitMax < 1
                    ? `You’ve reached today’s limit: without a seafood buyer’s licence, you can order up to ${kgText(seafood.data!.limit_kg)} of fish and seafood a day.`
                    : `That’s the most you can order today. Without a seafood buyer’s licence, you can order up to ${kgText(seafood.data!.limit_kg)} of fish and seafood a day.`}{' '}
                  <Link to="/account#licence" className="link">
                    Have a licence? Add it →
                  </Link>
                </p>
              )}
              {order.error && <Alert tone="bad">{errorMessage(order.error)}</Alert>}

              {/* Phones: pinned to the bottom of the screen. Laptops: at the end of the card. */}
              <div className="fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2 bg-surface px-4 pt-3 pb-[calc(10px+env(safe-area-inset-bottom))] shadow-[0_-10px_30px_-18px_rgba(19,33,28,0.45)] lg:static lg:z-auto lg:p-0 lg:shadow-none">
                <div className="mx-auto flex w-full max-w-[520px] items-center gap-3 lg:max-w-none">
                  <div className="flex flex-none items-center gap-1 rounded-full bg-surface-2 p-1.5">
                    <button
                      type="button"
                      aria-label="Less"
                      disabled={qty <= 1}
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      className="grid size-10 place-items-center rounded-full bg-surface text-[20px] disabled:opacity-40"
                    >
                      −
                    </button>
                    <output aria-live="polite" className="min-w-[46px] text-center text-[16px] font-semibold">
                      {qty} {unitWord(p.unit, qty)}
                    </output>
                    <button
                      type="button"
                      aria-label="More"
                      disabled={qty + 1 > max}
                      onClick={() => setQty((q) => Math.min(max, q + 1))}
                      className="grid size-10 place-items-center rounded-full bg-surface text-[20px] disabled:opacity-40"
                    >
                      +
                    </button>
                  </div>
                  {auth.userId ? (
                    <button
                      type="button"
                      disabled={order.isPending || max < 1}
                      onClick={() => order.mutate()}
                      className="min-h-[54px] flex-1 rounded-full bg-kelp px-4 text-[16px] leading-tight font-semibold text-on-accent hover:brightness-95 disabled:opacity-50"
                    >
                      {order.isPending ? 'Sending…' : `Order for pickup · ${money(total)}`}
                    </button>
                  ) : (
                    <Link
                      to={`/signin?next=${encodeURIComponent(`/b/${b.id}`)}`}
                      className="grid min-h-[54px] flex-1 place-items-center rounded-full bg-kelp px-4 text-center text-[16px] leading-tight font-semibold text-on-accent! no-underline"
                    >
                      Sign in to order · {money(total)}
                    </Link>
                  )}
                </div>
                <p className="m-0 text-center text-[13.5px] text-muted">Pay {who} when you pick it up. No card needed.</p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Why you can trust it, and where it came from */}
      <section className="flex flex-col gap-4 rounded-[28px] bg-surface p-5 max-lg:mx-4 sm:p-6 lg:[grid-area:trust]" aria-labelledby="trust">
        <h2 id="trust" className="text-[20px]!">
          Why you can trust this
        </h2>
        <ul className="checks">
          <li className="ok">
            <i>
              <Check strokeWidth={3} />
            </i>
            <div>
              <b>{s?.small_producer ? 'Small producer, checked' : 'Verified seller'}</b>
              <div className="small">
                {s?.small_producer
                  ? 'Local Root checked them when they joined. They don’t have a farm registration, which is voluntary in New Brunswick.'
                  : `${s?.verified_note ?? 'Checked by Local Root'} when they joined`}
                {s?.managed ? ' They don’t use a phone or computer, so Local Root lists their food for them.' : ''}
              </div>
            </div>
          </li>
          <li className={checksOk ? 'ok' : 'wait'}>
            <i>{checksOk && <Check strokeWidth={3} />}</i>
            <div>
              <b>Verified listing</b>
              <div className="small">
                {!checksOk
                  ? 'Waiting for the automatic checks'
                  : listedByUs
                    ? 'Listed by Local Root after talking with the seller. Season and amount checked.'
                    : 'Passed the automatic checks: season, place, time and photo'}
              </div>
            </div>
          </li>
          <li className="wait">
            <i />
            <div>
              <b>Verified {sea ? 'catch' : 'harvest'}</b>
              <div className="small">Coming: matched to official {sea ? 'landing' : 'farm'} records</div>
            </div>
          </li>
        </ul>
        <ol className="timeline border-t border-line pt-4">
          <li>
            <div>
              <b>{sea ? 'Caught' : 'Grown'}</b>
              <span>
                {b.origin_text}
                {sea && b.source_text ? ` · ${b.source_text}` : ''}
              </span>
            </div>
          </li>
          <li>
            <div>
              <b>{sea ? 'Landed' : p.harvest_verb}</b>
              <span>{b.when_text ?? whenText(b.caught_or_harvested_at)}</span>
            </div>
          </li>
          <li>
            <div>
              <b>Labelled and listed on Local Root</b>
              <span>
                {listedByUs ? `By Local Root, for ${s?.display_name ?? 'the seller'}` : `By ${s?.display_name ?? 'the seller'}`} · {qtyText(b.qty_total, p.unit)} in this batch
              </span>
            </div>
          </li>
        </ol>
      </section>

      {/* The seller */}
      {s && (
        <section className="flex flex-col gap-4 rounded-[28px] bg-surface p-5 max-lg:mx-4 sm:p-6 lg:[grid-area:seller]" aria-label={`About ${s.display_name}`}>
          <div className="flex flex-col gap-1">
            <h2 className="text-[20px]!">About {who}</h2>
            {(s.story || s.business_name) && <p className="m-0 text-[15.5px] leading-relaxed text-muted">{s.story || s.business_name}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[14.5px]">
            <span className={cn('rounded-full px-3 py-1.5 font-semibold', s.available_now ? 'bg-kelp-soft text-kelp' : 'bg-surface-2 text-muted')}>
              {s.available_now ? hereNowText(kind) : 'Not there right now · call first'}
            </span>
            <span className="text-muted">
              {pinWord(kind)}: {s.place_name} · {s.area_label}
            </span>
          </div>
          <CallBox phone={s.phone} />
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <Link to={`/s/${s.seller_id}`} className="link text-[15px]!">
              See {who}’s page →
            </Link>
            <Link to={`/shop?pin=${s.seller_id}&focus=${s.seller_id}`} className="link text-[15px]!">
              See on the map →
            </Link>
          </div>
        </section>
      )}
    </div>
  )
}
