import { Link } from 'react-router-dom'
import { Logo } from './Logo'
import { SITE } from '@/lib/site'
import { cn } from '@/lib/cn'

const COLUMNS: Array<{ title: string; links: Array<[string, string]> }> = [
  {
    title: 'Buy',
    links: [
      ['Shop local food', '/shop'],
      ['Market prices', '/prices'],
      ['Check a label', '/verify'],
      ['Your orders', '/orders'],
    ],
  },
  {
    title: 'Sell',
    links: [
      ['Sell on Local Root', '/sell/join'],
      ['How labels work', '/about#labels'],
      ['Seller sign in', '/signin?next=/sell'],
    ],
  },
  {
    title: 'Company',
    links: [
      ['About', '/about'],
      ['Pricing', '/pricing'],
      ['Try Local Root', '/try'],
      ['Contact', '/contact'],
    ],
  },
  {
    title: 'Legal',
    links: [
      ['Privacy', '/privacy'],
      ['Terms', '/terms'],
    ],
  },
]

/** Full footer for public pages; `compact` is the one-line version inside the app. */
export function SiteFooter({ compact }: { compact?: boolean }) {
  if (compact)
    return (
      <footer className="no-print mt-10 border-t border-line">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-5 text-[13.5px] text-muted lg:px-6">
          <span>
            © {SITE.year} {SITE.name} · {SITE.region}
          </span>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-1">
            {[
              ['About', '/about'],
              ['Contact', '/contact'],
              ['Privacy', '/privacy'],
              ['Terms', '/terms'],
            ].map(([t, to]) => (
              <Link key={to} to={to} className="text-muted hover:text-ink">
                {t}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    )
  return (
    <footer className="no-print border-t border-line bg-surface">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-12 lg:grid-cols-[1.3fr_repeat(4,1fr)] lg:px-6">
        <div className="flex flex-col gap-3">
          <Logo />
          <p className="m-0 max-w-[260px] text-[14.5px] text-muted">{SITE.tagline} Fishers and farmers in New Brunswick, one map away.</p>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.title} aria-label={c.title} className="flex flex-col gap-2.5">
            <h2 className="font-sans! text-[13px]! font-bold! tracking-[0.06em] text-muted uppercase">{c.title}</h2>
            {c.links.map(([t, to]) => (
              <Link key={to} to={to} className="text-[15px] text-ink no-underline hover:text-tide">
                {t}
              </Link>
            ))}
          </nav>
        ))}
      </div>
      <div className={cn('border-t border-line')}>
        <div className="mx-auto flex max-w-[1200px] flex-col gap-1 px-4 py-5 text-[13.5px] text-muted sm:flex-row sm:justify-between lg:px-6">
          <span>
            © {SITE.year} {SITE.name}. All rights reserved.
          </span>
          <span>Made in {SITE.region}</span>
        </div>
      </div>
    </footer>
  )
}
