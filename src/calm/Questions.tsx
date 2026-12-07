import type { ReactNode } from 'react'
import { OutlineLink } from './CalmPublicLayout'

/**
 * A questions section: the heading centred on top, the questions in one centred column,
 * and a "Still have a question?" card at the end. Used on Home, For sellers and Pricing.
 */
export function Questions({ eyebrow, title, items, children }: { eyebrow?: string; title: string; items: Array<[string, ReactNode]>; children?: ReactNode }) {
  return (
    <section className="pt-16 lg:pt-24">
      <div className="mx-auto flex w-full max-w-[860px] flex-col">
        <div className="mb-8 flex flex-col items-center gap-3 px-2 text-center">
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <h2 className="text-[34px]! leading-tight lg:text-[44px]!">{title}</h2>
        </div>
        <div className="flex flex-col gap-2">
          {items.map(([q, a]) => (
            <details key={q} className="group rounded-[24px] bg-surface px-6">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-[17px] font-semibold">
                {q}
                <span className="grid size-8 flex-none place-items-center rounded-full bg-surface-2 text-[20px] leading-none text-ink transition-transform group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="m-0 pb-6 text-[16px] leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
        <div className="mt-4 flex flex-col items-start gap-4 rounded-[24px] bg-kelp-soft p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <b className="text-[17px] font-semibold">Still have a question?</b>
            <span className="text-[15.5px] text-ink/75">A person reads every message.</span>
          </div>
          <OutlineLink to="/contact" className="min-h-[46px]! flex-none">
            Contact us
          </OutlineLink>
        </div>
        {children && <div className="mt-8 flex justify-center">{children}</div>}
      </div>
    </section>
  )
}
