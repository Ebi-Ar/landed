import { Suspense } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { Info, LayoutDashboard } from 'lucide-react'
import { AccountMenu } from '@/components/AccountMenu'
import { Count, ModeSwitch, useTabs, type Tab } from '@/components/AppShell'
import { FollowerBell } from '@/components/FollowerBell'
import { Logo } from '@/components/Logo'
import { SiteFooter } from '@/components/SiteFooter'
import { Loading } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { cn } from '@/lib/cn'
import { CalmPreviewBanner } from './CalmPreviewBanner'

/** Laptop top bar link: a dark pill when it's the page you're on. */
function TopLink({ tab }: { tab: Tab }) {
  return (
    <NavLink
      to={tab.to}
      end={tab.end}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-1.5 rounded-full px-4 py-2.5 text-[15px] font-medium whitespace-nowrap no-underline transition-colors',
          isActive ? 'bg-ink text-surface!' : 'text-ink! hover:bg-surface-2',
        )
      }
    >
      {tab.primary && <tab.icon className="size-4" strokeWidth={2.2} />}
      {tab.label}
      <Count n={tab.badge} />
    </NavLink>
  )
}

/** Phone tab: an icon in the floating bar; the page you're on sits in a mint circle. */
function PhoneTab({ tab }: { tab: Tab }) {
  const Icon = tab.icon
  return (
    <NavLink to={tab.to} end={tab.end} aria-label={tab.label} className="relative grid size-12 place-items-center rounded-full no-underline">
      {({ isActive }) => (
        <>
          <span
            className={cn(
              'grid size-12 place-items-center rounded-full transition-colors',
              tab.primary ? 'bg-surface text-ink' : isActive ? 'bg-[var(--mint)] text-[#13211c]' : 'text-white',
            )}
          >
            <Icon className="size-[22px]" strokeWidth={tab.primary || isActive ? 2.2 : 1.8} />
          </span>
          {tab.badge ? (
            <span className="absolute top-1 right-1 grid min-w-[18px] place-items-center rounded-full bg-[var(--mint)] px-1 text-[11px] leading-[18px] font-bold text-[#13211c]" aria-label={`${tab.badge} new`}>
              {tab.badge}
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  )
}

/** The app around Shop, Prices, Orders, the seller screens and Admin, in the calm look. */
export function CalmShell() {
  const { pathname } = useLocation()
  const selling = pathname.startsWith('/sell') && pathname !== '/sell/join'
  const tabs = useTabs(selling)
  const { isAdmin, isSeller, userId } = useAuth()
  const full = pathname === '/shop'
  // A listing on a phone: the map runs to the top edge and the order bar sits at the bottom, so no top bar or tab bar.
  const listing = /^\/b\/[^/]+\/?$/.test(pathname)
  const wide = listing || pathname === '/prices' || pathname === '/orders' || pathname === '/verify' || pathname === '/sell/prices' || pathname.startsWith('/admin')

  return (
    <div className={cn('flex flex-col', full ? 'h-dvh lg:h-auto lg:min-h-dvh' : 'min-h-dvh')}>
      <CalmPreviewBanner />
      <header
        className={cn(
          'no-print sticky top-0 z-30 bg-bg/90 px-3 pt-[calc(env(safe-area-inset-top)+10px)] pb-2 backdrop-blur supports-[backdrop-filter]:bg-bg/75 lg:px-6 lg:pt-3',
          listing && 'max-lg:hidden',
        )}
      >
        <div className="mx-auto flex min-h-[60px] max-w-[1392px] items-center gap-3 rounded-full bg-surface py-2 pr-2 pl-5 lg:min-h-[64px] lg:gap-6">
          {/* Inside the app the logo goes to the app's own first screen; the round (i) button and the account menu lead back to the home page. */}
          <Link to={selling ? '/sell' : '/shop'} aria-label={selling ? 'Seller dashboard' : 'Shop'} className="flex-none no-underline">
            <Logo textClassName={selling ? 'max-sm:hidden' : undefined} />
          </Link>
          <nav className="hidden flex-1 items-center justify-center gap-1 lg:flex" aria-label={selling ? 'Selling' : 'Buying'}>
            {tabs
              .filter((t) => !t.phoneOnly)
              .map((t) => (
                <TopLink key={t.to} tab={t} />
              ))}
            {isAdmin && !selling && <TopLink tab={{ to: '/admin', label: 'Admin', icon: LayoutDashboard }} />}
          </nav>
          <div className="ml-auto flex items-center gap-1.5 lg:ml-0 lg:gap-2">
            {selling && <FollowerBell />}
            <ModeSwitch selling={selling} />
            {!isSeller && !selling && (
              <Link to="/sell/join" className="btn sm alt hidden xl:inline-flex">
                Sell on Local Root
              </Link>
            )}
            <div className={cn(!selling && 'hidden lg:block')}>
              <AccountMenu />
            </div>
            {/* Signed in on a laptop, About Local Root is in the account menu instead. */}
            {!selling && (
              <Link
                to="/"
                aria-label="About Local Root"
                title="About Local Root"
                className={cn('grid size-11 flex-none place-items-center rounded-full bg-surface-2 text-ink! no-underline hover:bg-line', userId && 'lg:hidden')}
              >
                <Info className="size-5" />
              </Link>
            )}
          </div>
        </div>
      </header>

      <main
        className={cn(
          'flex w-full flex-1 flex-col',
          full ? 'min-h-0' : listing ? 'mx-auto gap-4 pb-[170px] lg:px-6 lg:pt-8 lg:pb-8' : 'mx-auto gap-4 px-4 pt-4 pb-[120px] lg:px-6 lg:pt-8 lg:pb-8',
          !full && (wide ? 'max-w-[1280px]' : 'max-w-[820px]'),
        )}
      >
        <Suspense fallback={<Loading />}>
          <div key={pathname} className={cn('rise flex flex-col', full ? 'min-h-0 flex-1' : 'gap-4')}>
            <Outlet />
          </div>
        </Suspense>
      </main>
      {!full && (
        <div className="hidden lg:block">
          <SiteFooter compact />
        </div>
      )}

      {/* Phones: a floating bar of icons */}
      <nav
        className={cn(
          'no-print fixed inset-x-4 bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 mx-auto flex h-16 max-w-[440px] items-center justify-between rounded-full bg-[#13211c] px-2 shadow-[0_14px_32px_-12px_rgba(19,33,28,0.6)] lg:hidden',
          listing && 'hidden',
        )}
        aria-label={selling ? 'Selling' : 'Buying'}
      >
        {tabs.map((t) => (
          <PhoneTab key={t.label} tab={t} />
        ))}
      </nav>
    </div>
  )
}
