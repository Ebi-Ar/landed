import { useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'

const KEY = 'landed.preview-note'

/**
 * Local Root is live, but the sellers, listings and prices are examples until the
 * first sellers sign up. One honest line at the top replaces per-page notes.
 * Closing it hides it for this visit only.
 */
export function PreviewBanner() {
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem(KEY) === 'hidden'
    } catch {
      return false
    }
  })
  if (hidden) return null
  return (
    <div className="no-print relative z-40 bg-ink text-surface">
      <div className="mx-auto flex max-w-[1200px] items-center gap-3 px-4 py-2 text-[13.5px] leading-snug lg:px-6">
        <span className="flex-none rounded-full bg-kelp px-2 py-[1px] text-[11.5px] font-bold tracking-[0.04em] text-on-accent uppercase">Preview</span>
        <p className="m-0 min-w-0 flex-1">
          The sellers, listings and prices shown are examples while we sign up our first fishers and farmers.{' '}
          <Link to="/about#preview" className="font-semibold whitespace-nowrap text-surface underline underline-offset-2">
            Learn more
          </Link>
        </p>
        <button
          type="button"
          aria-label="Hide this notice"
          className="grid size-7 flex-none place-items-center rounded-md text-surface/80 hover:bg-white/10 hover:text-surface"
          onClick={() => {
            setHidden(true)
            try {
              sessionStorage.setItem(KEY, 'hidden')
            } catch {
              /* private mode: hide for this page only */
            }
          }}
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  )
}
