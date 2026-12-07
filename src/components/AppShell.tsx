import { Suspense } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ChartLine, CircleUser, LayoutDashboard, Plus, ScanLine, ShoppingBag, Store, Sun, User, type LucideIcon } from 'lucide-react'
import { AccountMenu } from './AccountMenu'
import { FollowerBell } from './FollowerBell'
import { Logo } from './Logo'
import { PreviewBanner } from './PreviewBanner'
import { SiteFooter } from './SiteFooter'
import { Loading } from './ui'
import { useAuth } from '@/lib/auth'
import { useBuyerOrders, useSellerOrders } from '@/lib/queries'
import { cn } from '@/lib/cn'

export interface Tab {
  to: string
  /** Label in the laptop top bar. */
  label: string
  /** Shorter label under the icon on phones. */
  short?: string
  icon: LucideIcon
  badge?: number
  end?: boolean
  /** Only in the phone tab bar (the laptop top bar has the account menu instead). */
  phoneOnly?: boolean
  primary?: boolean
}

export function useTabs(selling: boolean): Tab[] {
  const { userId, seller } = useAuth()
  const { pathname, search } = useLocation()
  const buyerOrders = useBuyerOrders(selling ? null : userId)
  const sellerOrders = useSellerOrders(selling ? seller?.id : undefined)
  if (!selling) {
    const ready = (buyerOrders.data ?? []).filter((o) => o.status === 'ready').length
    return [
      { to: '/shop', label: 'Shop', icon: Store },
      { to: '/prices', label: 'Market prices', short: 'Prices', icon: ChartLine },
      { to: '/verify', label: 'Check a label', short: 'Scan', icon: ScanLine },
      { to: '/orders', label: 'Orders', icon: ShoppingBag, badge: ready },
      userId
        ? { to: '/account', label: 'Account', icon: CircleUser, phoneOnly: true }
        : { to: `/signin?next=${encodeURIComponent(pathname + search)}`, label: 'Sign in', icon: CircleUser, phoneOnly: true },
    ]
  }
  const fresh = (sellerOrders.data ?? []).filter((o) => o.status === 'ordered').length
  return [
    { to: '/sell', label: 'Today', icon: Sun, end: true },
    { to: '/sell/orders', label: 'Orders', icon: ShoppingBag, badge: fresh },
    { to: '/sell/add', label: 'Add batch', short: 'Add', icon: Plus, primary: true },
    { to: '/sell/prices', label: 'Market prices', short: 'Prices', icon: ChartLine },
    { to: '/sell/profile', label: 'Profile', icon: User },
  ]
}

/** Buying / Selling switch for people who are both. */
export function ModeSwitch({ selling }: { selling: boolean }) {
  const navigate = useNavigate()
  const { isSeller } = useAuth()
  if (!isSeller) return null
  return (
    <div className="flex rounded-full border border-line bg-surface-2 p-[3px]" role="group" aria-label="Mode">
      {(['Buying', 'Selling'] as const).map((m) => {
        const on = (m === 'Selling') === selling
        return (
          <button
            key={m}
            type="button"
            aria-pressed={on}
            onClick={() => !on && navigate(m === 'Selling' ? '/sell' : '/shop')}
            className={cn('rounded-full px-2.5 py-[5px] text-[13.5px] font-semibold lg:px-3', on ? 'bg-ink text-surface' : 'text-muted hover:text-ink')}
          >
            {m}
          </button>
        )
      })}
    </div>
  )
}

export function Count({ n, phone }: { n?: number; phone?: boolean }) {
  if (!n) return null
  return (
    <span
      className={cn(
        'min-w-[18px] rounded-full bg-kelp px-1 text-center text-[11px] leading-[18px] font-bold text-on-accent',
        phone && 'absolute top-0 left-[calc(50%+7px)]',
      )}
      aria-label={`${n} new`}
    >
      {n}
    </span>
  )
}

function TopLink({ tab }: { tab: Tab }) {
  return (
    <NavLink
      to={tab.to}
      end={tab.end}
      className={({ isActive }) =>
        cn(
          'relative flex h-16 items-center gap-2 px-3 text-[15px] font-semibold no-underline',
          'after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t after:bg-kelp after:opacity-0',
          isActive ? 'text-ink after:opacity-100' : 'text-muted hover:text-ink',
        )
      }
    >
      {tab.primary && <tab.icon className="size-4" strokeWidth={2.2} />}
      {tab.label}
      <Count n={tab.badge} />
    </NavLink>
  )
}

function PhoneTab({ tab }: { tab: Tab }) {
  const Icon = tab.icon
  if (tab.primary)
    return (
      <NavLink to={tab.to} end={tab.end} className="flex flex-col items-center gap-0.5 pt-0.5 text-[11.5px] font-semibold text-ink no-underline" aria-label={tab.label}>
        <span className="grid size-9 place-items-center rounded-full bg-kelp text-on-accent shadow-card">
          <Icon className="size-5" strokeWidth={2.4} />
        </span>
        {tab.short ?? tab.label}
      </NavLink>
    )
  return (
    <NavLink
      to={tab.to}
      end={tab.end}
      className={({ isActive }) =>
        cn('relative flex flex-col items-center gap-1 py-1.5 text-[11.5px] font-semibold no-underline', isActive ? 'text-kelp' : 'text-muted')
      }
    >
      {({ isActive }) => (
        <>
          <Icon className="size-[22px]" strokeWidth={isActive ? 2.2 : 1.8} />
          <span>{tab.short ?? tab.label}</span>
          <Count n={tab.badge} phone />
        </>
      )}
    </NavLink>
  )
}

export function AppShell() {
  const { pathname } = useLocation()
  const selling = pathname.startsWith('/sell') && pathname !== '/sell/join'
  const tabs = useTabs(selling)
  const { isAdmin, isSeller } = useAuth()
  const full = pathname === '/shop'
  const wide = pathname === '/prices' || pathname === '/sell/prices' || pathname.startsWith('/admin')

  return (
    <div className="flex min-h-dvh flex-col">
      <PreviewBanner />
      <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/95 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-surface/85">
        <div className="mx-auto flex h-14 max-w-[1200px] items-center gap-3 px-4 lg:h-16 lg:gap-6 lg:px-6">
          <Link to="/" aria-label="Local Root home" className="flex-none">
            {/* The seller app's top bar also has the bell: on the narrowest phones, the mark alone. */}
            <Logo textClassName={selling ? 'max-[374px]:hidden' : undefined} />
          </Link>
          <nav className="hidden items-center lg:flex" aria-label={selling ? 'Selling' : 'Buying'}>
            {tabs
              .filter((t) => !t.phoneOnly)
              .map((t) => (
                <TopLink key={t.to} tab={t} />
              ))}
            {isAdmin && !selling && <TopLink tab={{ to: '/admin', label: 'Admin', icon: LayoutDashboard }} />}
          </nav>
          <div className="ml-auto flex items-center gap-1.5 lg:gap-2.5">
            {selling && <FollowerBell />}
            <ModeSwitch selling={selling} />
            {!isSeller && !selling && (
              <Link to="/sell/join" className="btn sm ghost hidden lg:inline-flex">
                Sell on Local Root
              </Link>
            )}
            {/* Phones get Account as a tab when buying; sellers keep the menu up here. */}
            <div className={cn(!selling && 'hidden lg:block')}>
              <AccountMenu />
            </div>
          </div>
        </div>
      </header>

      <main
        className={cn(
          'flex w-full flex-1 flex-col',
          full ? 'pb-[76px] lg:pb-0' : 'mx-auto gap-4 px-4 pt-5 pb-[100px] lg:px-6 lg:pt-10 lg:pb-6',
          !full && (wide ? 'max-w-[1200px]' : 'max-w-[760px]'),
        )}
      >
        <Suspense fallback={<Loading />}>
          <div key={pathname} className={cn('rise flex flex-col', full ? 'flex-1' : 'gap-4')}>
            <Outlet />
          </div>
        </Suspense>
      </main>
      {!full && (
        <div className="hidden lg:block">
          <SiteFooter compact />
        </div>
      )}

      {/* Bottom tabs on phones */}
      <nav
        className="no-print fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-surface/95 px-1 pt-1 pb-[calc(6px+env(safe-area-inset-bottom))] backdrop-blur lg:hidden"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}
        aria-label={selling ? 'Selling' : 'Buying'}
      >
        {tabs.map((t) => (
          <PhoneTab key={t.label} tab={t} />
        ))}
      </nav>
    </div>
  )
}
