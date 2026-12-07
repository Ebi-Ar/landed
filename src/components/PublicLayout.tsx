import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { AccountMenu } from './AccountMenu'
import { Logo } from './Logo'
import { PreviewBanner } from './PreviewBanner'
import { SiteFooter } from './SiteFooter'
import { useAuth } from '@/lib/auth'
import { isCalm } from '@/lib/design'
import { CalmProsePage, CalmPublicLayout } from '@/calm/CalmPublicLayout'
import { cn } from '@/lib/cn'

const NAV: Array<[string, string]> = [
  ['Shop', '/shop'],
  ['Prices', '/prices'],
  ['Check a label', '/verify'],
  ['For sellers', '/sellers'],
  ['About', '/about'],
]

/** Header, footer and preview notice for the public pages (home, about, legal), in the look the site is using. */
export function PublicLayout({ children }: { children: ReactNode }) {
  return isCalm ? <CalmPublicLayout>{children}</CalmPublicLayout> : <ClassicPublicLayout>{children}</ClassicPublicLayout>
}

/** The classic header, footer and preview notice. */
function ClassicPublicLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const { userId, isSeller } = useAuth()
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [pathname])

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <PreviewBanner />
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-surface/85">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-8 px-4 lg:px-6">
          <Link to="/" aria-label="Local Root home" className="flex-none">
            <Logo />
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
            {NAV.map(([t, to]) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) => cn('rounded-lg px-3 py-2 text-[15px] font-semibold no-underline', isActive ? 'text-ink' : 'text-muted hover:text-ink')}
              >
                {t}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {userId && (
              <Link to={isSeller ? '/sell' : '/shop'} className="btn sm alt hidden sm:inline-flex">
                {isSeller ? 'Seller dashboard' : 'Open Local Root'}
              </Link>
            )}
            <AccountMenu />
            <button
              type="button"
              className="grid size-10 place-items-center rounded-lg text-ink hover:bg-surface-2 lg:hidden"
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
          <nav id="site-menu" aria-label="Main" className="border-t border-line bg-surface px-2 py-2 lg:hidden">
            {NAV.map(([t, to]) => (
              <Link key={to} to={to} className="block rounded-lg px-3 py-3 text-[17px] font-semibold text-ink no-underline hover:bg-surface-2">
                {t}
              </Link>
            ))}
            {!userId && (
              <div className="flex gap-2 border-t border-line px-1 pt-3 pb-1">
                <Link to="/signin" className="btn alt">
                  Sign in
                </Link>
                <Link to="/signup" className="btn">
                  Get started
                </Link>
              </div>
            )}
          </nav>
        )}
      </header>
      <div className="flex-1">{children}</div>
      <SiteFooter />
    </div>
  )
}

/** A plain reading page (about, legal) inside the public layout. */
export function ProsePage({ eyebrow, title, intro, children }: { eyebrow?: string; title: string; intro?: ReactNode; children: ReactNode }) {
  if (isCalm)
    return (
      <CalmProsePage eyebrow={eyebrow} title={title} intro={intro}>
        {children}
      </CalmProsePage>
    )
  return (
    <PublicLayout>
      <article className="mx-auto flex max-w-[760px] flex-col gap-5 px-4 pt-10 pb-16 lg:px-6 lg:pt-16">
        <header className="flex flex-col gap-3">
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <h1 className="text-[36px]! lg:text-[44px]!">{title}</h1>
          {intro && <p className="m-0 text-[18px] text-muted">{intro}</p>}
        </header>
        <div className="prose-landed">{children}</div>
      </article>
    </PublicLayout>
  )
}
