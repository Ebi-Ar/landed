import { Link } from 'react-router-dom'
import { BadgeCheck } from 'lucide-react'
import { ProductIcon } from '@/components/ProductIcon'
import { cn } from '@/lib/cn'
import { EXAMPLE_LABEL } from '@/lib/demo'
import { whenText } from '@/lib/format'
import { useBatch, useProducts } from '@/lib/queries'

/**
 * The real example label, read from its batch so it always matches the label page:
 * Marc's catch follows the seasons. Reading the batch doesn't count as a scan.
 */
export function ExampleLabel({ className }: { className?: string }) {
  const batch = useBatch(EXAMPLE_LABEL.batchId).data
  const product = useProducts().data?.find((p) => p.slug === batch?.product_id)
  const name = product?.name ?? 'Marc’s latest catch'
  const caught = batch ? [batch.origin_text, batch.source_text].filter(Boolean).join(' · ') : 'Marie-Claire II'
  const landed = batch ? `${batch.when_text ?? whenText(batch.caught_or_harvested_at)} · ${batch.pickup_place}` : 'Pointe-du-Chêne wharf'
  return (
    <div className={cn('flex flex-col gap-4 rounded-[28px] bg-surface p-5 shadow-pop', className)} aria-label={`Example: a verified label on ${name.toLowerCase()}`}>
      <div className="flex items-center gap-3.5">
        <span className="grid size-14 flex-none place-items-center rounded-[18px] bg-tide-soft text-tide">
          <ProductIcon icon={product?.icon ?? 'fish'} className="size-7" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="badge">
            <BadgeCheck /> Verified local catch
          </span>
          <b className="truncate text-[19px] leading-tight font-semibold">{name}</b>
        </div>
      </div>
      <ol className="timeline">
        <li>
          <div>
            <b>Caught</b>
            <span>{caught}</span>
          </div>
        </li>
        <li>
          <div>
            <b>Landed</b>
            <span>{landed}</span>
          </div>
        </li>
        <li className="todo">
          <div>
            <b>With you</b>
            <span>After pickup</span>
          </div>
        </li>
      </ol>
      <div className="flex items-center justify-between border-t border-line pt-3.5">
        <span className="mono small">{EXAMPLE_LABEL.code}</span>
        <Link to={`/l/${EXAMPLE_LABEL.code}`} className="link text-[14px]!">
          Open this label →
        </Link>
      </div>
    </div>
  )
}
