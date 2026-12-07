import { Link } from 'react-router-dom'
import { ProductIcon } from '@/components/ProductIcon'
import { cn } from '@/lib/cn'
import { ageText, kmText, money, pinKind, pinWord } from '@/lib/format'
import { fairness, type PriceSummary } from '@/lib/prices'
import { photoUrl } from '@/lib/supabase'
import type { Batch, DirectorySeller, Product } from '@/lib/types'

/** The square food picture: the batch photo if there is one, else the food's icon on a soft colour. */
export function FoodTile({ product, photo, size = 56, className }: { product: Pick<Product, 'icon' | 'category'>; photo?: string | null; size?: number; className?: string }) {
  const sea = product.category === 'sea'
  return (
    <span
      className={cn('grid flex-none place-items-center overflow-hidden rounded-[18px]', sea ? 'bg-tide-soft text-tide' : 'bg-kelp-soft text-kelp', className)}
      style={{ width: size, height: size }}
    >
      {photo ? <img src={photo} alt="" loading="lazy" className="size-full object-cover" /> : <ProductIcon icon={product.icon} className={size >= 64 ? 'size-9' : 'size-7'} />}
    </span>
  )
}

/** One batch for sale, in the calm look: food, seller, distance, age, Here now and Fair price, and the price. */
export function ListingRow({
  batch,
  product,
  seller,
  distance,
  price,
  soft,
  active,
}: {
  batch: Batch
  product: Product
  seller: DirectorySeller | undefined
  distance: number | null
  price: PriceSummary | undefined
  /** On a white panel: a grey card instead of a white one. */
  soft?: boolean
  /** Its seller's pin is the one picked on the map. */
  active?: boolean
}) {
  const age = ageText(product.harvest_verb, batch.caught_or_harvested_at, batch.when_text)
  const fair = batch.seconds ? null : fairness(Number(batch.price), price)
  const notes = [seller?.available_now ? 'Here now' : null, fair === 'fair' ? 'Fair price' : fair === 'below' ? 'Below local range' : null].filter(Boolean).join(' · ')
  return (
    <Link
      to={`/b/${batch.id}`}
      className={cn(
        'flex items-center gap-4 rounded-[24px] p-3.5 text-ink! no-underline transition-shadow sm:p-4',
        soft ? 'bg-surface-2' : 'bg-surface',
        active ? 'shadow-[inset_0_0_0_2px_var(--color-kelp)]' : 'hover:shadow-[inset_0_0_0_1px_var(--color-line-strong)]',
      )}
    >
      <FoodTile product={product} photo={photoUrl(batch.photo_path)} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-start justify-between gap-3">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <b className="text-[17px] leading-snug font-semibold">{product.short_name}</b>
            {batch.seconds && <span className="badge seconds">Seconds</span>}
          </span>
          <span className="flex-none text-[17px] font-semibold tracking-[-0.01em] whitespace-nowrap">
            {money(batch.price)}
            <span className="text-[13px] font-normal text-muted">/{product.unit}</span>
          </span>
        </span>
        <span className="text-[14px] leading-snug text-muted">
          {[seller ? seller.display_name : 'Local seller', seller ? pinWord(pinKind(seller)) : null, distance != null ? kmText(distance).replace(' away', '') : null, age]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {(notes || fair === 'above') && (
          <span className={cn('text-[13.5px] font-semibold', fair === 'above' ? 'text-warn' : 'text-kelp')}>
            {fair === 'above' ? [seller?.available_now ? 'Here now' : null, 'Above local range'].filter(Boolean).join(' · ') : notes}
          </span>
        )}
      </span>
    </Link>
  )
}
