import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { ArrowRight, Menu, X } from 'lucide-react'
import { AccountMenu } from '@/components/AccountMenu'
import { Logo } from '@/components/Logo'
import { useAuth } from '@/lib/auth'
import { cn } from '@/lib/cn'
import { SITE } from '@/lib/site'
import { CalmPreviewBanner } from './CalmPreviewBanner'

// The front door explains Local Root; the shop, prices and labels live inside the app (CalmShell).
const NAV: Array<[string, string]> = [
  ['For sellers', '/sellers'],
  ['Pricing', '/pricing'],
  ['About', '/about'],
]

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
      ['Privacy', '/privacy'],
      ['Terms', '/terms'],
    ],
  },
]

/** A green pill link with the mint arrow circle: the main action on a calm page. */
export function PillLink({ to, children, light, className }: { to: string; children: ReactNode; light?: boolean; className?: string }) {
  return (
    <Link
      to={to}
      className={cn(
        'inline-flex min-h-[54px] items-center justify-between gap-3 rounded-full py-2 pr-2 pl-6 text-[16px] font-semibold no-underline transition-[filter] hover:brightness-95',
        light ? 'bg-surface text-ink!' : 'bg-kelp text-on-accent!',
        className,
      )}
    >
      {children}
      <span aria-hidden className="grid size-10 flex-none place-items-center rounded-full bg-[var(--mint)] text-[#13211c]">
        <ArrowRight className="size-[18px]" strokeWidth={2.4} />
      </span>
    </Link>
  )
}

/** An outlined pill link: the second action next to a PillLink. */
export function OutlineLink({ to, children, light, className }: { to: string; children: ReactNode; light?: boolean; className?: string }) {
  return (
    <Link
      to={to}
      className={cn(
        'inline-flex min-h-[54px] items-center justify-center rounded-full border-[1.5px] px-6 text-[16px] font-semibold no-underline',
        light ? 'border-white text-white! hover:bg-white/10' : 'border-ink text-ink! hover:bg-surface',
        className,
      )}
    >
      {children}
    </Link>
  )
}

function CalmFooter() {
  return (
    <footer className="no-print mx-auto w-full max-w-[1392px] px-4 pt-16 pb-10 lg:px-6 lg:pt-20">
      <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
        <div className="flex flex-col gap-3">
          <Logo />
          <p className="m-0 max-w-[320px] text-[15px] leading-relaxed text-muted">{SITE.tagline} Fishers and farmers in New Brunswick, one map away.</p>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.title} aria-label={c.title} className="flex flex-col gap-2.5">
            <h2 className="text-[15px]! font-semibold">{c.title}</h2>
            {c.links.map(([t, to]) => (
              <Link key={to} to={to} className="text-[15px] text-muted! no-underline hover:text-ink!">
                {t}
              </Link>
            ))}
          </nav>
        ))}
      </div>
      <div className="mt-12 flex flex-col gap-1 border-t border-line-strong/60 pt-6 text-[14px] text-muted sm:flex-row sm:justify-between">
        <span>
          © {SITE.year} {SITE.name}. All rights reserved.
        </span>
        <span>Made in {SITE.region}</span>
      </div>
    </footer>
  )
}

/** Header, footer and preview notice for the public pages, in the calm look. */
export function CalmPublicLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { userId, isSeller, ready, meLoading } = useAuth()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [pathname])
  // One way in: sellers go to their dashboard, everyone else to the shop.
  // Wait until we know who's signed in, so a seller never sees "Open the shop" flash before "Seller dashboard".
  const known = ready && !meLoading
  const main = userId && isSeller ? { to: '/sell', label: 'Seller dashboard' } : { to: '/shop', label: 'Open the shop' }

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <CalmPreviewBanner />
      <header className="sticky top-0 z-30 bg-bg/90 px-3 pt-[calc(env(safe-area-inset-top)+10px)] pb-2 backdrop-blur supports-[backdrop-filter]:bg-bg/75 lg:px-6 lg:pt-3">
        <div className="mx-auto flex min-h-[60px] max-w-[1392px] items-center gap-3 rounded-full bg-surface py-2 pr-2 pl-5 lg:min-h-[64px] lg:gap-6">
          <Link to="/" aria-label="Local Root home" className="flex-none no-underline">
            <Logo />
          </Link>
          <nav aria-label="Main" className="hidden flex-1 items-center justify-center gap-1 lg:flex">
            {NAV.map(([t, to]) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  cn('rounded-full px-4 py-2.5 text-[15px] font-medium no-underline transition-colors', isActive ? 'bg-ink text-surface!' : 'text-ink! hover:bg-surface-2')
                }
              >
                {t}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1.5 lg:ml-0">
            {!userId && <AccountMenu signUp={false} />}
            {known && (
              <Link to={main.to} className="btn sm hidden sm:inline-flex">
                {main.label}
              </Link>
            )}
            {userId && <AccountMenu />}
            <button
              type="button"
              className="grid size-11 place-items-center rounded-full bg-surface-2 text-ink lg:hidden"
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
              aria-controls="site-menu"
              onClick={() => setOpen((v) => !v)}
            >
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>
        {open && (
          <nav id="site-menu" aria-label="Main" className="mx-auto mt-2 flex max-w-[1392px] flex-col rounded-[28px] bg-surface p-2 shadow-pop lg:hidden">
            {NAV.map(([t, to]) => (
              <Link key={to} to={to} className="block rounded-2xl px-4 py-3 text-[17px] font-medium text-ink! no-underline hover:bg-surface-2">
                {t}
              </Link>
            ))}
            <div className="flex gap-2 px-2 pt-3 pb-2">
              {!userId && (
                <Link to="/signin" className="btn alt">
                  Sign in
                </Link>
              )}
              {known && (
                <Link to={main.to} className="btn">
                  {main.label}
                </Link>
              )}
            </div>
          </nav>
        )}
      </header>
      <div className="flex-1">{children}</div>
      <CalmFooter />
    </div>
  )
}

/** A reading page (privacy, terms) in the calm look: one white card on the grey page. */
export function CalmProsePage({ eyebrow, title, intro, children }: { eyebrow?: string; title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <CalmPublicLayout>
      <article className="mx-auto mt-4 flex max-w-[860px] flex-col gap-6 px-4 pb-4 lg:px-6">
        <div className="flex flex-col gap-6 rounded-[32px] bg-surface px-6 py-10 sm:px-10 lg:px-14 lg:py-14">
          <header className="flex flex-col gap-3">
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            <h1 className="text-[36px]! lg:text-[48px]!">{title}</h1>
            {intro && <p className="m-0 text-[18px] leading-relaxed text-muted">{intro}</p>}
          </header>
          <div className="prose-landed">{children}</div>
        </div>
      </article>
    </CalmPublicLayout>
  )
}
