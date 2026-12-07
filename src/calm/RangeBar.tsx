import { cn } from '@/lib/cn'

/**
 * The local price range as a bar: the green part is the fair range, the dot a price
 * (today's middle price, or a listing's price). Decoration: say the numbers in text too.
 */
export function RangeBar({ low, high, at, dashed, className }: { low: number; high: number; at: number; dashed?: boolean; className?: string }) {
  const span = Math.max(high - low, 0.01)
  const min = Math.min(low - span * 0.45, at - span * 0.1)
  const max = Math.max(high + span * 0.45, at + span * 0.1)
  const pos = (v: number) => `${Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100))}%`
  return (
    <div className={cn('relative h-3 rounded-full bg-surface-2', className)} aria-hidden>
      <span
        className="absolute inset-y-0.5 rounded-full"
        style={{
          left: pos(low),
          right: `calc(100% - ${pos(high)})`,
          background: dashed ? 'repeating-linear-gradient(90deg, var(--kelp-soft) 0 8px, transparent 8px 11px)' : 'var(--kelp-soft)',
        }}
      />
      <span
        className="absolute top-1/2 grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-surface shadow-[0_0_0_2px_var(--color-kelp)]"
        style={{ left: pos(at) }}
      >
        <span className="size-2.5 rounded-full bg-kelp" />
      </span>
    </div>
  )
}
