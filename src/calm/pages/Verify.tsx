import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowRight, Camera, ChevronRight, CircleX, Lock, ScanLine } from 'lucide-react'
import { QrScanner } from '@/components/QrScanner'
import { Sheet } from '@/components/Sheet'
import { EXAMPLE_LABEL, SAMPLE_LABELS } from '@/lib/demo'
import { normalizeCode } from '@/lib/labels'
import { useBatch, useCatalog } from '@/lib/queries'
import { useTitle } from '@/lib/title'
import { useToast } from '@/lib/toast'
import { LabelResult, type LabelView } from '../label/LabelResult'

const DOT = { kelp: 'bg-kelp', warn: 'bg-warn', bad: 'bg-bad' } as const

/**
 * The example label (Marc's catch), drawn from its batch. Reading the batch is not a scan,
 * so showing it here doesn't touch the label's scan count.
 */
function useExampleLabel(): LabelView | null {
  const batch = useBatch(EXAMPLE_LABEL.batchId).data
  const cat = useCatalog()
  const p = batch ? cat.productBySlug[batch.product_id] : undefined
  const s = batch ? cat.sellerById[batch.seller_id] : undefined
  if (!batch || !p || !s) return null
  return {
    code: EXAMPLE_LABEL.code,
    product: p,
    batch: {
      origin: batch.origin_text,
      source: batch.source_text || null,
      when_text: batch.when_text,
      caught_at: batch.caught_or_harvested_at,
      qty_total: batch.qty_total,
      pickup_place: batch.pickup_place,
      checks_passed: batch.check_results.length > 0 && batch.check_results.every((c) => c.ok),
    },
    seller: s,
  }
}

/** Check a label: type the code or scan it, or try a sample. The real example label shows beside it. */
export default function Verify() {
  useTitle('Check a label')
  const [code, setCode] = useState('')
  const [scan, setScan] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()
  const example = useExampleLabel()
  const go = (raw: string) => {
    const c = normalizeCode(raw)
    if (!c) return toast('Type a label code first')
    navigate(`/l/${encodeURIComponent(c)}`)
  }

  return (
    <div className="flex flex-col gap-10 lg:gap-14">
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(340px,420px)_minmax(0,1fr)] lg:gap-5">
        <div className="flex flex-col gap-4">
          <form
            className="flex flex-col gap-4 rounded-[32px] bg-surface p-6 sm:p-8"
            onSubmit={(e) => {
              e.preventDefault()
              go(code)
            }}
          >
            <span className="grid size-14 place-items-center rounded-[18px] bg-kelp-soft text-kelp">
              <ScanLine className="size-7" />
            </span>
            <div className="flex flex-col gap-2">
              <h1 className="text-[34px]! leading-[1.05] lg:text-[40px]!">Is it really local?</h1>
              <p className="m-0 text-[16px] leading-relaxed text-muted">Scan the Local Root label on a box, bag or menu, or type its code, to see who caught or grew it.</p>
            </div>
            <label className="field mt-1" htmlFor="code">
              Label code
              <input
                id="code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="LR-8F3K2Q"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="mono min-h-[58px]! text-[18px]! tracking-[0.06em]"
              />
            </label>
            <button
              className="inline-flex min-h-[54px] items-center justify-between gap-3 rounded-full bg-kelp py-2 pr-2 pl-6 text-[16px] font-semibold text-on-accent hover:brightness-95"
              type="submit"
            >
              Check this label
              <span aria-hidden className="grid size-10 place-items-center rounded-full bg-[var(--mint)] text-[#13211c]">
                <ArrowRight className="size-[18px]" strokeWidth={2.4} />
              </span>
            </button>
            <button
              className="inline-flex min-h-[54px] items-center justify-center gap-2.5 rounded-full bg-surface text-[16px] font-semibold shadow-[inset_0_0_0_1.5px_var(--color-ink)] hover:bg-surface-2"
              type="button"
              onClick={() => setScan(true)}
            >
              <Camera className="size-[18px]" /> Scan with camera
            </button>
            <p className="m-0 text-[14.5px] leading-relaxed text-muted">Your phone’s normal camera works too: it opens the label page directly.</p>
          </form>

          <div className="flex flex-col rounded-[32px] bg-surface p-3 pt-5">
            <b className="px-3 pb-2 text-[18px] font-semibold">Try a sample label</b>
            {SAMPLE_LABELS.map(({ code: c, text, tone }) => {
              const showing = c === EXAMPLE_LABEL.code && example
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => go(c)}
                  className="flex w-full items-center gap-3.5 rounded-[20px] px-3 py-3.5 text-left hover:bg-surface-2 aria-[current=true]:bg-surface-2"
                  aria-current={showing ? true : undefined}
                >
                  <span className={`size-2.5 flex-none rounded-full ${DOT[tone]}`} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <b className="mono text-[15.5px] font-semibold">{c}</b>
                    <span className="text-[14.5px] text-muted">{text}</span>
                  </span>
                  {showing ? (
                    <span className="hidden flex-none text-[13.5px] font-semibold text-kelp lg:inline">Showing</span>
                  ) : null}
                  <ChevronRight className={`size-5 flex-none text-muted ${showing ? 'lg:hidden' : ''}`} />
                </button>
              )
            })}
          </div>
        </div>

        {example ? (
          <LabelResult v={example} shopHref={`/shop?q=${encodeURIComponent(example.seller.display_name)}`} className="max-lg:hidden" />
        ) : (
          <div className="h-[640px] animate-pulse rounded-[32px] bg-surface max-lg:hidden" aria-hidden />
        )}
      </div>

      <section className="flex flex-col gap-4" aria-labelledby="wrong">
        <div className="flex flex-col gap-1.5 px-1">
          <h2 id="wrong" className="text-[26px]! lg:text-[32px]!">
            When something is wrong
          </h2>
          <p className="m-0 text-[16px] text-muted">Each label is a one-time code. If it’s been copied, or it’s a code we never issued, you see a warning instead.</p>
        </div>
        <div className="grid gap-3 md:grid-cols-3 lg:gap-4">
          <button type="button" onClick={() => go('LR-0X4K8L')} className="flex gap-4 rounded-[28px] bg-surface p-6 text-left hover:shadow-[inset_0_0_0_1px_var(--color-line-strong)]">
            <span className="grid size-[52px] flex-none place-items-center rounded-[16px] bg-warn-soft text-warn">
              <AlertTriangle className="size-6" />
            </span>
            <span className="flex flex-col gap-1">
              <span className="mono text-[13px] text-muted">LR-0X4K8L</span>
              <b className="text-[18px] leading-snug font-semibold">This label may have been copied</b>
              <span className="text-[15px] leading-relaxed text-muted">
                It’s a real code, but it was scanned on too many phones, too far from where it was sold. Ask the seller before you buy.
              </span>
            </span>
          </button>
          <button type="button" onClick={() => go('LR-QQ7Z2W')} className="flex gap-4 rounded-[28px] bg-surface p-6 text-left hover:shadow-[inset_0_0_0_1px_var(--color-line-strong)]">
            <span className="grid size-[52px] flex-none place-items-center rounded-[16px] bg-bad-soft text-bad">
              <CircleX className="size-6" />
            </span>
            <span className="flex flex-col gap-1">
              <span className="mono text-[13px] text-muted">LR-QQ7Z2W</span>
              <b className="text-[18px] leading-snug font-semibold">We never issued this code</b>
              <span className="text-[15px] leading-relaxed text-muted">This label isn’t from Local Root, so don’t trust it. You can let us know where you saw it.</span>
            </span>
          </button>
          <div className="flex gap-4 rounded-[28px] bg-surface p-6">
            <span className="grid size-[52px] flex-none place-items-center rounded-[16px] bg-tide-soft text-tide">
              <Lock className="size-6" />
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-[13px] text-muted">Your privacy</span>
              <b className="text-[18px] leading-snug font-semibold">A scan records very little</b>
              <span className="text-[15px] leading-relaxed text-muted">
                Only an approximate town and a scrambled device id.{' '}
                <Link to="/about#labels" className="font-semibold text-ink! underline underline-offset-2">
                  How labels work
                </Link>
              </span>
            </span>
          </div>
        </div>
      </section>

      <Sheet open={scan} onClose={() => setScan(false)} label="Scan a label">
        <h2>Scan a Local Root label</h2>
        {scan && (
          <QrScanner
            onResult={(text) => {
              setScan(false)
              go(text)
            }}
          />
        )}
      </Sheet>
    </div>
  )
}
