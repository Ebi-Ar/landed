import { useEffect, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowLeft, CircleX, ScanLine } from 'lucide-react'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { Logo } from '@/components/Logo'
import { lookup } from '@/label/LabelPage'
import { cn } from '@/lib/cn'
import { normalizeCode } from '@/lib/labels'
import type { LabelLookup } from '@/lib/types'
import { LabelNote, LabelResult, type LabelView } from './LabelResult'

/** The server's answer, in the shape the label card draws. */
export function toView(d: LabelLookup): LabelView {
  const b = d.batch!
  return {
    code: d.code,
    product: d.product!,
    batch: { ...b, source: b.source || null },
    seller: d.seller!,
    scans: d.scans ? { count: d.scans.count, cities: d.scans.cities } : null,
    sold: d.sold ?? null,
    warnings: d.warnings ? { copied: d.warnings.copied, late: d.warnings.late, far_cities: d.warnings.far_cities } : null,
  }
}

const shopHref = (name: string) => `/shop?q=${encodeURIComponent(name)}`

/** Looks the code up (which records a scan) and shows the answer. */
export function CalmLabelPage({ code: raw }: { code: string }) {
  const code = normalizeCode(raw)
  const [data, setData] = useState<LabelLookup | null>(null)

  useEffect(() => {
    let cancelled = false
    setData(null)
    lookup(code).then((d) => !cancelled && setData(d))
    return () => {
      cancelled = true
    }
  }, [code])

  if (!data)
    return (
      <div className="flex flex-col items-center gap-4 rounded-[32px] bg-surface px-6 py-12 text-center" aria-busy="true">
        <span className="size-[88px] animate-pulse rounded-full bg-surface-2" />
        <p className="m-0 text-[16px] text-muted">Checking label {code}…</p>
      </div>
    )

  if (data.status !== 'active') return <Problem data={data} />

  return (
    <>
      <LabelResult v={toView(data)} shopHref={shopHref(data.seller!.display_name)} />
      <LabelNote className="sm:hidden" />
    </>
  )
}

function Problem({ data }: { data: LabelLookup }) {
  const code = data.code
  const [tone, title, text] = ((): ['warn' | 'bad', string, ReactNode] => {
    switch (data.status) {
      case 'not_found':
        return ['bad', 'We never issued this code', <>The code <span className="mono">{code}</span> isn’t one of ours, so it may be fake. Ask the seller for proof of where the food came from.</>]
      case 'blank':
        return ['bad', 'This label hasn’t been set up', <><span className="mono">{code}</span> is a real Local Root label, but no seller has linked it to any food yet. It may be lost or stolen. Don’t trust it, and ask the seller for proof.</>]
      case 'void':
        return ['bad', 'This label was cancelled', <>Local Root cancelled <span className="mono">{code}</span> after a review. Ask the seller where this food came from.</>]
      case 'rate_limited':
        return ['warn', 'Too many checks from this connection', 'Wait a few minutes, then try again.']
      default:
        return ['warn', 'Couldn’t check this label right now', data.message ?? 'Try again in a moment.']
    }
  })()
  const Icon = tone === 'bad' ? CircleX : AlertTriangle
  return (
    <div className="flex flex-col items-center gap-3 rounded-[32px] bg-surface px-6 pt-9 pb-8 text-center sm:px-10" role="alert">
      <span className={cn('grid size-[88px] place-items-center rounded-full', tone === 'bad' ? 'bg-bad-soft' : 'bg-warn-soft')}>
        <span className={cn('grid size-16 place-items-center rounded-full text-white', tone === 'bad' ? 'bg-bad' : 'bg-warn')}>
          <Icon className="size-8" />
        </span>
      </span>
      <h1 className="mt-2 text-[26px]! leading-tight sm:text-[32px]!">{title}</h1>
      <p className="m-0 max-w-[460px] text-[15.5px] leading-relaxed text-muted">{text}</p>
      <span className="mono mt-1 rounded-full bg-surface-2 px-4 py-1.5 text-[14px] font-semibold">{code}</span>
      <a href="/verify" className="mt-3 inline-flex min-h-[50px] items-center rounded-full bg-ink px-6 text-[15.5px] font-semibold text-surface! no-underline">
        Check another label
      </a>
    </div>
  )
}

/** The page a label's QR code opens, on its own without the rest of the app. */
export default function CalmLabelStandalone({ code }: { code?: string }) {
  const fromPath = decodeURIComponent(window.location.pathname.replace(/^\/l\//i, '').replace(/\/$/, ''))
  const c = code ?? fromPath
  if (typeof document !== 'undefined') document.title = `${c} · Local Root label`
  return (
    <div className="min-h-dvh bg-bg">
      <header className="mx-auto flex w-full max-w-[1040px] items-center justify-between gap-3 px-4 pt-[calc(14px+env(safe-area-inset-top))] pb-2 sm:px-6 sm:pt-5">
        <a href="/verify" aria-label="Back to Check a label" className="grid size-11 place-items-center rounded-full bg-surface text-ink! sm:hidden">
          <ArrowLeft className="size-5" />
        </a>
        <b className="text-[17px] font-semibold sm:hidden">Check a label</b>
        <a href="/verify" aria-label="Scan another label" className="grid size-11 place-items-center rounded-full bg-surface text-ink! sm:hidden">
          <ScanLine className="size-5" />
        </a>
        <div className="hidden w-full items-center justify-between rounded-full bg-surface py-2.5 pr-2.5 pl-6 sm:flex">
          <a href="/" aria-label="Local Root home" className="no-underline">
            <Logo />
          </a>
          <a href="/verify" className="rounded-full bg-surface-2 px-5 py-2.5 text-[15px] font-semibold text-ink! no-underline hover:brightness-97">
            Check another label
          </a>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[1040px] flex-col gap-3 px-4 pt-2 pb-12 sm:gap-4 sm:px-6 sm:pt-4">
        <ErrorBoundary>
          <CalmLabelPage code={c} />
        </ErrorBoundary>
        <a href="/" className="mt-2 text-center text-[14px] text-muted underline">
          What is Local Root? Local food from New Brunswick fishers and farmers.
        </a>
      </main>
    </div>
  )
}
