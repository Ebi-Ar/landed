import { useState } from 'react'
import { Link } from 'react-router-dom'
import { X } from 'lucide-react'

const KEY = 'landed.preview-note'

/** The calm look's version of the Preview line: a soft green strip. Closing it hides it for this visit. */
export function CalmPreviewBanner() {
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem(KEY) === 'hidden'
    } catch {
      return false
    }
  })
  if (hidden) return null
  return (
    <div className="no-print relative z-40 bg-kelp-soft text-ink">
      <div className="mx-auto flex max-w-[1392px] items-center gap-3 px-4 py-2.5 text-[14px] leading-snug lg:px-6">
        <p className="m-0 min-w-0 flex-1 text-center">
          <b className="font-semibold">Preview</b> · The sellers, listings and prices shown are examples while we sign up our first fishers and farmers.{' '}
          <Link to="/about#preview" className="font-semibold whitespace-nowrap text-ink! underline underline-offset-2">
            Learn more
          </Link>
        </p>
        <button
          type="button"
          aria-label="Hide this notice"
          className="grid size-7 flex-none place-items-center rounded-full text-ink/70 hover:bg-surface/60 hover:text-ink"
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
