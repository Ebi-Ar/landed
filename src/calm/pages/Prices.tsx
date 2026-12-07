import { lazy, Suspense, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { ProductIcon } from '@/components/ProductIcon'
import { ReportPrice } from '@/components/ReportPrice'
import { ErrorNote } from '@/components/ui'
import { buildBoard, dayLabel, pctText, RANGE_WORDS, type BoardRange } from '@/lib/board'
import { cn } from '@/lib/cn'
import { byFoodGroup, FOOD_GROUPS, foodGroupName, money } from '@/lib/format'
import { FAIR_NOTE, type PriceSummary } from '@/lib/prices'
import { useLiveBatches, usePriceIndex } from '@/lib/queries'
import { useTitle } from '@/lib/title'
import type { FoodGroup } from '@/lib/types'
import { RangeBar } from '../RangeBar'

const MarketBoard = lazy(() => import('@/components/MarketBoard'))

type Filter = 'all' | FoodGroup
const isFilter = (v: string | null): v is Filter => v === 'all' || FOOD_GROUPS.some(([g]) => g === v)

const SEA = new Set<FoodGroup>(['fish', 'seafood'])
const tileTone = (g: FoodGroup) => (SEA.has(g) ? 'bg-tide-soft text-tide' : 'bg-kelp-soft text-kelp')

/** "+1.9%" in green, "−5.2%" in red. */
function Pct({ v, className }: { v: number; className?: string }) {
  return <span className={cn('font-semibold tabular-nums', v > 0 ? 'text-kelp' : v < 0 ? 'text-bad' : 'text-muted', className)}>{pctText(v)}</span>
}

/** Today's local prices, in the calm look: index chart, biggest moves, every food by group, then the fair ranges. */
export default function Prices() {
  useTitle('Market prices')
  const { summary, isLoading, error } = usePriceIndex()
  const batches = useLiveBatches()
  const [params, setParams] = useSearchParams()
  const g = params.get('group')
  const filter: Filter = isFilter(g) ? g : 'all'
  const setFilter = (f: Filter) => {
    const next = new URLSearchParams(params)
    if (f === 'all') next.delete('group')
    else next.set('group', f)
    setParams(next, { replace: true })
  }
  const [range, setRange] = useState<BoardRange>('2w')
  const all = useMemo(() => Object.values(summary ?? {}).sort((a, b) => a.product.sort - b.product.sort), [summary])
  const items = useMemo(() => all.filter((s) => filter === 'all' || s.product.food_group === filter), [all, filter])
  const board = useMemo(() => buildBoard(items, range), [items, range])
  const sections = useMemo(() => byFoodGroup(items, (s) => s.product.food_group), [items])
  const moves = useMemo(
    () => [...items].filter((s) => board.change[s.product.slug]).sort((a, b) => Math.abs(board.change[b.product.slug]) - Math.abs(board.change[a.product.slug])).slice(0, 7),
    [items, board],
  )
  const forSale = useMemo(() => {
    const m: Record<string, number> = {}
    for (const b of batches.data ?? []) m[b.product_id] = (m[b.product_id] ?? 0) + 1
    return m
  }, [batches.data])
  const latest = all.map((s) => s.date).sort().at(-1)

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 lg:gap-5">
      <div className="flex flex-col gap-4 px-1 pt-2 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex max-w-[640px] flex-col gap-2">
          <span className="eyebrow">Market prices</span>
          <h1 className="text-[34px]! leading-[1.05] lg:text-[48px]!">Today’s local prices</h1>
          <p className="m-0 text-[16px] leading-relaxed text-muted lg:text-[17px]">
            What a fair price looks like in southeast New Brunswick right now, so you know what to expect before you buy.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 lg:justify-end">
          {latest && <span className="text-[14.5px] text-muted">Updated nightly · latest {dayLabel(latest).replace('Today', 'today')}</span>}
          <ReportPrice className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-kelp px-5 text-[15.5px] font-semibold text-on-accent hover:brightness-95 [&_svg]:size-[18px]" />
        </div>
      </div>

      {error ? <ErrorNote error={error} /> : null}

      {isLoading ? (
        <div className="h-[520px] animate-pulse rounded-[32px] bg-surface" aria-busy="true" />
      ) : (
        <>
          <div className="no-scrollbar flex gap-7 overflow-x-auto rounded-full bg-surface px-6 py-3.5 text-[15px] whitespace-nowrap" aria-label="Average prices today">
            {all.map((s) => (
              <span key={s.product.slug} className="flex-none">
                <b className="font-semibold">{s.product.short_name}</b> {money(s.avg)}{' '}
                <span className={s.change > 0 ? 'text-kelp' : s.change < 0 ? 'text-bad' : 'text-muted'}>{s.change > 0 ? '▲' : s.change < 0 ? '▼' : '–'}</span>
              </span>
            ))}
          </div>

          <div className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <div className="inline-flex gap-1 rounded-full bg-surface p-1.5" role="group" aria-label="Food group">
              {([['all', 'All'], ...FOOD_GROUPS] as Array<[Filter, string]>).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={filter === k}
                  onClick={() => setFilter(k)}
                  className="min-h-[44px] rounded-full px-5 text-[15px] font-medium whitespace-nowrap hover:bg-surface-2 aria-pressed:bg-kelp aria-pressed:text-on-accent"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {items.length > 0 && (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-5">
              <Suspense fallback={<div className="h-[520px] animate-pulse rounded-[32px] bg-surface" />}>
                <MarketBoard key={filter} items={items} scope={filter === 'all' ? 'All foods' : foodGroupName(filter)} range={range} onRange={setRange} compact />
              </Suspense>
              <section className="flex flex-col rounded-[32px] bg-surface p-6 sm:p-7" aria-labelledby="moves">
                <h2 id="moves" className="text-[21px]!">
                  Biggest moves
                </h2>
                <p className="m-0 text-[14.5px] text-muted">Change {RANGE_WORDS[range]}</p>
                <ul className="m-0 mt-3 flex list-none flex-col p-0">
                  {moves.map((s) => {
                    const v = board.change[s.product.slug]
                    return (
                      <li key={s.product.slug} className="border-b border-line last:border-0">
                        <Link to={`/prices/${s.product.slug}`} className="flex items-center justify-between gap-3 py-3 text-ink! no-underline hover:opacity-80">
                          <span className="text-[15.5px] font-semibold">{s.product.short_name}</span>
                          <span className={cn('rounded-full px-2.5 py-1 text-[13px] font-semibold tabular-nums', v > 0 ? 'bg-kelp-soft text-kelp' : 'bg-bad-soft text-bad')}>
                            {v > 0 ? '▲' : '▼'} {Math.abs(v).toFixed(1)}%
                          </span>
                        </Link>
                      </li>
                    )
                  })}
                  {moves.length === 0 && <li className="py-3 text-[15px] text-muted">No price changes {RANGE_WORDS[range]}.</li>}
                </ul>
                <a
                  href="#every-food"
                  className="mt-auto inline-flex min-h-[50px] items-center justify-center rounded-full text-[15.5px] font-semibold text-ink! no-underline shadow-[inset_0_0_0_1.5px_var(--color-ink)] hover:bg-surface-2 max-lg:mt-4"
                >
                  See every food
                </a>
              </section>
            </div>
          )}

          <section id="every-food" className="mt-6 flex scroll-mt-28 flex-col gap-4" aria-labelledby="every-food-title">
            <div className="flex flex-col gap-1 px-1">
              <h2 id="every-food-title" className="text-[26px]! lg:text-[32px]!">
                Every food, today
              </h2>
              <p className="m-0 text-[16px] text-muted">The middle of the local range, with the change {RANGE_WORDS[range]}.</p>
            </div>
            <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-5">
              {sections.map((sec) => (
                <div key={sec.group} className="flex flex-col rounded-[28px] bg-surface p-5 sm:p-6">
                  <div className="mb-2 flex items-center gap-3">
                    <span className={cn('grid size-11 place-items-center rounded-[14px]', tileTone(sec.group))}>
                      <ProductIcon icon={sec.items[0].product.icon} className="size-6" />
                    </span>
                    <h3 className="text-[19px]! font-semibold">{sec.name}</h3>
                  </div>
                  {sec.items.map((s) => (
                    <Link
                      key={s.product.slug}
                      to={`/prices/${s.product.slug}`}
                      className="grid grid-cols-[minmax(0,1fr)_auto_64px] items-center gap-3 border-b border-line py-3 text-ink! no-underline last:border-0 hover:opacity-80"
                    >
                      <span className="truncate text-[15.5px]">{s.product.short_name}</span>
                      <span className="text-[15.5px] font-semibold tabular-nums">
                        {money(s.avg)}
                        <span className="text-[13px] font-normal text-muted">/{s.product.unit}</span>
                      </span>
                      <Pct v={board.change[s.product.slug] ?? 0} className="text-right text-[13.5px]" />
                    </Link>
                  ))}
                </div>
              ))}
              <div className="flex flex-col gap-4 rounded-[28px] bg-kelp p-6 text-on-accent sm:p-7">
                <h3 className="text-[22px]! font-semibold text-on-accent!">Where these prices come from</h3>
                <p className="m-0 text-[15.5px] leading-relaxed text-on-accent/90">
                  Real sales on Local Root, plus price reports from local sellers and buyers. Each fair range is the middle 80% of prices from the last two weeks,
                  worked out every night. {FAIR_NOTE}
                </p>
                <ReportPrice className="inline-flex min-h-[48px] w-fit items-center gap-2 rounded-full bg-surface px-5 text-[15.5px] font-semibold text-ink hover:brightness-97 [&_svg]:size-[18px]" />
              </div>
            </div>
          </section>

          <section className="mt-6 flex flex-col gap-4" aria-labelledby="ranges">
            <div className="flex flex-col gap-1 px-1">
              <h2 id="ranges" className="text-[26px]! lg:text-[32px]!">
                Fair price ranges
              </h2>
              <p className="m-0 text-[16px] text-muted">What most people paid in the last two weeks. A listing inside its range gets a Fair price badge.</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 lg:gap-5">
              {items.map((s) => (
                <RangeCard key={s.product.slug} s={s} n={forSale[s.product.slug] ?? 0} />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

const STRENGTH = { 'Solid data': 'bg-kelp-soft text-kelp', 'Some data': 'bg-warn-soft text-warn', 'Limited data': 'bg-surface-2 text-muted' } as const

function RangeCard({ s, n }: { s: PriceSummary; n: number }) {
  const limited = s.strength.label === 'Limited data'
  return (
    <div className="flex flex-col gap-4 rounded-[28px] bg-surface p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Link to={`/prices/${s.product.slug}`} className="text-[18px] leading-snug font-semibold text-ink! no-underline hover:underline">
            {s.product.name}
          </Link>
          <span className="text-[14.5px] text-muted">
            {s.sales} {s.sales === 1 ? 'sale' : 'sales'} and {s.reports} {s.reports === 1 ? 'report' : 'reports'} this week
          </span>
        </div>
        <span className={cn('flex-none rounded-full px-2.5 py-1 text-[12.5px] font-semibold', STRENGTH[s.strength.label])}>{s.strength.label}</span>
      </div>
      <p className="m-0">
        <b className="text-[28px] font-semibold tracking-[-0.02em] tabular-nums">
          {money(s.low)}–{money(s.high)}
        </b>{' '}
        <span className="text-[14.5px] text-muted">per {s.product.unit}</span>
      </p>
      <RangeBar low={s.low} high={s.high} at={s.avg} dashed={limited} />
      <div className="flex items-center justify-between gap-3 text-[14.5px]">
        {limited ? (
          <span className="text-muted">Few sales, so the range is wide</span>
        ) : n ? (
          <Link to={`/shop?q=${encodeURIComponent(s.product.short_name)}`} className="inline-flex items-center gap-1 font-semibold text-kelp! no-underline hover:underline">
            {n} for sale near you <ArrowRight className="size-4" />
          </Link>
        ) : (
          <span className="text-muted">None for sale right now</span>
        )}
        <span className={cn('tabular-nums', s.change > 0 ? 'text-kelp' : s.change < 0 ? 'text-bad' : 'text-muted')} title="Change in the average over the last week">
          {s.change > 0 ? '▲' : s.change < 0 ? '▼' : ''} {s.change ? money(Math.abs(s.change)) : 'no change'}
        </span>
      </div>
    </div>
  )
}
