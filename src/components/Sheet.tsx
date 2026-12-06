import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

/** Open sheets, newest last: Escape closes only the top one (a sheet can open over another). */
const openSheets: object[] = []

/**
 * Bottom sheet on phones, centred dialog on laptops. Closes on Escape, the
 * backdrop, or the Close button. Focus moves into the sheet when it opens.
 */
export function Sheet({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const me = {}
    openSheets.push(me)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && openSheets[openSheets.length - 1] === me && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const t = window.setTimeout(() => ref.current?.focus(), 30)
    return () => {
      window.removeEventListener('keydown', onKey)
      openSheets.splice(openSheets.indexOf(me), 1)
      document.body.style.overflow = prev
      window.clearTimeout(t)
    }
  }, [open, onClose])

  if (!open) return null
  return createPortal(
    <div
      className="fixed inset-0 z-[150] flex items-end justify-center bg-[rgba(10,23,28,0.55)] lg:items-center lg:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className="flex max-h-[86dvh] w-full max-w-[560px] flex-col gap-3 overflow-y-auto rounded-t-[22px] bg-surface px-5 pt-[18px] shadow-pop pb-[calc(18px+env(safe-area-inset-bottom))] outline-none lg:rounded-[22px]"
      >
        <div className="grab lg:hidden" />
        <div className="sticky top-0 z-10 -mb-12 flex justify-end">
          <button type="button" aria-label="Close" onClick={onClose} className="grid size-9 place-items-center rounded-full border border-line bg-surface text-ink shadow-card hover:bg-surface-2">
            <X className="size-[18px]" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
