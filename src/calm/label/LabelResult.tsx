import { AlertTriangle, ArrowRight, Check, Info, Phone } from 'lucide-react'
import { ProductIcon } from '@/components/ProductIcon'
import { cn } from '@/lib/cn'
import { firstName, initials, kindWord, qtyText, telHref, whenText } from '@/lib/format'
import type { Category, SellerKind } from '@/lib/types'
import { CoastMap } from '../CoastMap'

/*
 * Everything here works without the router or the database client: the label page
 * a QR code opens loads on its own, so links are plain <a>.
 */

export interface LabelView {
  code: string
  product: { name: string; short_name: string; icon: string; category: Category; harvest_verb: string; unit: string }
  batch: { origin: string; source: string | null; when_text: string | null; caught_at: string; qty_total: number; pickup_place: string; checks_passed: boolean }
  seller: { display_name: string; kind: SellerKind; verified_note: string | null; phone: string | null; place_name: string; area_label: string }
  /** How often it was scanned; left out where showing it would record a scan. */
  scans?: { count: number; cities: string[] } | null
  sold?: { to: string; at: string | null } | null
  warnings?: { copied: boolean; late: boolean; far_cities: string[] } | null
}

/** A pill-shaped label drawn in the map's own frame. */
function MapPill({ x, y, text }: { x: number; y: number; text: string }) {
  const w = Math.round(text.length * 7.6 + 30)
  return (
    <g transform={`translate(${x - w / 2},${y - 16})`}>
      <rect width={w} height={32} rx={16} fill="#ffffff" />
      <text x={w / 2} y={21} textAnchor="middle" fontFamily="Geist, sans-serif" fontSize="14" fontWeight="600" fill="#13211c">
        {text}
      </text>
    </g>
  )
}

/** The drawn coast with the seller's spot, and for a catch, where it was caught. Decoration, not a real map. */
function JourneyMap({ v, className }: { v: LabelView; className?: string }) {
  const sea = v.product.category === 'sea'
  const caught = v.batch.source || v.batch.origin
  return (
    <CoastMap
      className={className}
      label={sea ? `Caught at sea, landed at ${v.seller.place_name}` : `Grown near ${v.seller.place_name}`}
      pins={[sea ? { x: 548, y: 322, icon: v.product.icon, selected: true } : { x: 300, y: 340, icon: v.product.icon, selected: true }]}
      drawing={
        sea ? (
          <>
            <path d="M548,322 C610,300 660,280 724,262" fill="none" stroke="#14627a" strokeWidth="3" strokeDasharray="2 7" strokeLinecap="round" />
            <circle cx="724" cy="262" r="15" fill="#14627a" fillOpacity="0.18" />
            <circle cx="724" cy="262" r="8" fill="#14627a" stroke="#ffffff" strokeWidth="3" />
            <MapPill x={430} y={268} text={v.seller.place_name} />
            <MapPill x={724} y={306} text={`Caught · ${caught}`} />
          </>
        ) : (
          <MapPill x={300} y={282} text={v.seller.place_name} />
        )
      }
    />
  )
}

export function LabelResult({ v, shopHref, className }: { v: LabelView; shopHref: string; className?: string }) {
  const p = v.product
  const b = v.batch
  const s = v.seller
  const sea = p.category === 'sea'
  const copied = Boolean(v.warnings?.copied)
  const scans = v.scans?.count ?? 0
  const cities = v.scans?.cities ?? []
  const far = v.warnings?.far_cities?.length ? v.warnings.far_cities : cities
  const title = copied ? 'This label may have been copied' : `Verified local ${sea ? 'catch' : 'harvest'}`
  const lead = copied ? 'A real Local Root code, but it’s been scanned too often or too far from where it was sold.' : 'Real label, right seller, right batch.'

  return (
    <article className={cn('flex flex-col gap-3 sm:gap-0 sm:overflow-hidden sm:rounded-[32px] sm:bg-surface', className)} aria-label={`Label ${v.code}`}>
      {/* Tablets and laptops: the drawn coast with a badge */}
      <div className="relative hidden sm:block">
        <JourneyMap v={v} className="h-[240px]" />
        <span
          className={cn(
            'absolute top-5 left-5 flex items-center gap-2 rounded-full py-1.5 pr-4 pl-1.5 text-[15px] font-semibold shadow-pop',
            copied ? 'bg-warn-soft text-warn' : 'bg-kelp text-on-accent',
          )}
        >
          <span className={cn('grid size-7 place-items-center rounded-full', copied ? 'bg-warn text-white' : 'bg-[var(--mint)] text-[#13211c]')}>
            {copied ? <AlertTriangle className="size-4" /> : <Check className="size-4" strokeWidth={3} />}
          </span>
          {copied ? 'Copy suspected' : title}
        </span>
      </div>

      {/* Phones: one big answer first */}
      <div className="flex flex-col items-center gap-2.5 rounded-[32px] bg-surface px-6 pt-8 pb-7 text-center sm:hidden">
        <span className={cn('grid size-[88px] place-items-center rounded-full', copied ? 'bg-warn-soft' : 'bg-kelp-soft')}>
          <span className={cn('grid size-16 place-items-center rounded-full text-white', copied ? 'bg-warn' : 'bg-kelp')}>
            {copied ? <AlertTriangle className="size-8" /> : <Check className="size-8" strokeWidth={2.6} />}
          </span>
        </span>
        <h1 className="mt-2 text-[26px]! leading-tight">{title}</h1>
        <p className="m-0 text-[15.5px] text-muted">{lead}</p>
        <span className="mono mt-1 rounded-full bg-surface-2 px-4 py-1.5 text-[14px] font-semibold">{v.code}</span>
      </div>

      <div className="flex flex-col gap-3 sm:gap-5 sm:p-8">
        <div className="hidden items-start justify-between gap-4 sm:flex">
          <div className="flex flex-col gap-1">
            <h1 className="text-[36px]! leading-tight lg:text-[40px]!">{p.name}</h1>
            <p className="m-0 text-[16px] text-muted">{lead}</p>
          </div>
          <span className="mono flex-none rounded-full bg-surface-2 px-4 py-2 text-[15px] font-semibold">{v.code}</span>
        </div>

        {copied && (
          <p className="m-0 flex gap-3 rounded-[20px] bg-warn-soft p-4 text-[15px] leading-relaxed" role="alert">
            <AlertTriangle className="mt-0.5 size-5 flex-none text-warn" />
            <span>
              {v.sold ? `It was sold to ${v.sold.to}${v.sold.at ? ` on ${whenText(v.sold.at).replace(/,.*/, '')}` : ''}, but it` : 'It'} has been scanned {scans} times
              {far.length ? ` in ${far.join(', ')}` : ''}. Ask the seller where this food came from.
            </span>
          </p>
        )}
        {v.warnings?.late && (
          <p className="m-0 flex gap-3 rounded-[20px] bg-warn-soft p-4 text-[15px] leading-relaxed" role="status">
            <AlertTriangle className="mt-0.5 size-5 flex-none text-warn" />
            <span>
              <b>This batch should be sold out by now.</b> It was {sea ? 'landed' : 'harvested'} {whenText(b.caught_at).replace(', ', ' at ')}. Old labels can be reused on
              other food, so ask the seller.
            </span>
          </p>
        )}

        <div className="grid gap-3 lg:grid-cols-[1.15fr_1fr] lg:gap-4">
          <section className="flex flex-col gap-4 rounded-[28px] bg-surface p-5 sm:rounded-[24px] sm:bg-surface-2 sm:p-6" aria-label="The journey">
            <div className="flex items-center gap-3.5 sm:hidden">
              <span className={cn('grid size-14 flex-none place-items-center rounded-[18px]', sea ? 'bg-tide-soft text-tide' : 'bg-kelp-soft text-kelp')}>
                <ProductIcon icon={p.icon} className="size-7" />
              </span>
              <div className="flex min-w-0 flex-col">
                <b className="text-[19px] leading-tight font-semibold">{p.name}</b>
                <span className="text-[14px] text-muted">
                  {s.display_name} · Licensed {kindWord(s.kind)}
                </span>
              </div>
            </div>
            <b className="hidden text-[17px] font-semibold sm:block">The journey</b>
            <ol className="timeline">
              <li>
                <div>
                  <b>{sea ? 'Caught' : 'Grown'}</b>
                  <span>
                    {b.origin}
                    {sea && b.source ? ` · ${b.source}` : ''}
                  </span>
                </div>
              </li>
              <li>
                <div>
                  <b>{sea ? 'Landed' : p.harvest_verb}</b>
                  <span>
                    {b.when_text ?? whenText(b.caught_at)}
                    {sea ? ` · ${s.place_name}` : ''}
                  </span>
                </div>
              </li>
              <li>
                <div>
                  <b>Labelled and listed on Local Root</b>
                  <span>
                    By {s.display_name} · {qtyText(b.qty_total, p.unit)} in this batch
                    {b.checks_passed ? ' · passed the automatic checks' : ''}
                  </span>
                </div>
              </li>
              {v.sold ? (
                <li>
                  <div>
                    <b>Sold</b>
                    <span>to {v.sold.to}</span>
                  </div>
                </li>
              ) : (
                <li className="todo">
                  <div>
                    <b>With you</b>
                    <span>After pickup at {b.pickup_place}</span>
                  </div>
                </li>
              )}
            </ol>
          </section>

          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-3.5 rounded-[24px] bg-surface p-4 sm:p-5 sm:shadow-[inset_0_0_0_1px_var(--color-line)]">
              <span className="grid size-12 flex-none place-items-center rounded-full bg-kelp-soft text-[16px] font-semibold text-kelp">{initials(s.display_name)}</span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <b className="text-[17px] font-semibold">{s.display_name}</b>
                <span className="flex items-start gap-1.5 text-[14px] font-medium text-kelp">
                  <Check className="mt-0.5 size-4 flex-none" strokeWidth={2.6} />
                  {s.verified_note ?? 'Checked by Local Root'}
                </span>
              </div>
            </div>
            <dl className="m-0 flex flex-col rounded-[24px] bg-surface px-4 sm:px-5 sm:shadow-[inset_0_0_0_1px_var(--color-line)]">
              <div className="flex gap-4 border-b border-line py-3.5">
                <dt className="w-[92px] flex-none text-[14.5px] text-muted">Sold from</dt>
                <dd className="m-0 text-[14.5px] font-medium">
                  {s.place_name}, {s.area_label.replace(/^Near /, 'near ')}
                </dd>
              </div>
              {v.scans ? (
                <div className="flex gap-4 py-3.5">
                  <dt className="w-[92px] flex-none text-[14.5px] text-muted">Scanned</dt>
                  <dd className="m-0 text-[14.5px] font-medium">
                    {scans} time{scans === 1 ? '' : 's'}
                    {cities.length ? ` · ${cities.join(', ')}` : ''}
                  </dd>
                </div>
              ) : (
                <div className="flex gap-4 py-3.5">
                  <dt className="w-[92px] flex-none text-[14.5px] text-muted">Seller</dt>
                  <dd className="m-0 text-[14.5px] font-medium">Licensed {kindWord(s.kind)}</dd>
                </div>
              )}
            </dl>
            {s.phone && (
              <div className="flex items-center justify-between gap-3 rounded-[24px] bg-[#13211c] px-5 py-4 text-white">
                <div className="flex min-w-0 flex-col">
                  <span className="text-[14px] text-white/70">Questions? Call the seller</span>
                  <b className="text-[18px] font-semibold">{s.phone}</b>
                </div>
                <a href={telHref(s.phone)} className="flex flex-none items-center gap-2 rounded-full bg-[var(--mint)] px-5 py-3 text-[15px] font-semibold text-[#13211c]! no-underline">
                  <Phone className="size-4" /> Call
                </a>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col-reverse items-stretch justify-between gap-3 pt-1 sm:flex-row sm:items-center sm:gap-4 sm:border-t sm:border-line sm:pt-5">
          <span className="text-center text-[13.5px] text-muted sm:text-left">Traced by Local Root · Preview: sellers and listings are examples for now</span>
          <a
            href={shopHref}
            className="inline-flex min-h-[54px] items-center justify-between gap-3 rounded-full bg-kelp py-2 pr-2 pl-6 text-[16px] font-semibold whitespace-nowrap text-on-accent! no-underline hover:brightness-95"
          >
            See what {firstName(s.display_name)} has today
            <span aria-hidden className="grid size-10 flex-none place-items-center rounded-full bg-[var(--mint)] text-[#13211c]">
              <ArrowRight className="size-[18px]" strokeWidth={2.4} />
            </span>
          </a>
        </div>
      </div>
    </article>
  )
}

/** The note under a label: what you'd see if something were wrong. */
export function LabelNote({ className }: { className?: string }) {
  return (
    <p className={cn('m-0 flex gap-3 rounded-[24px] bg-surface p-5 text-[15px] leading-relaxed text-muted', className)}>
      <Info className="mt-0.5 size-5 flex-none text-tide" />
      Each label is a one-time code. If it’s been copied, or it’s a code we never issued, you’ll see a warning here instead.
    </p>
  )
}
