import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Info, LayoutDashboard, LogOut, Settings, ShoppingBag, Store } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { initials } from '@/lib/format'

/** Avatar button with a dropdown (laptops), or Sign in / Get started when signed out (`signUp={false}`: Sign in only). */
export function AccountMenu({ signUp = true }: { signUp?: boolean }) {
  const auth = useAuth()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!auth.ready) return <span className="size-9" />
  if (!auth.userId) {
    const next = encodeURIComponent(pathname + search)
    return (
      <div className="flex items-center gap-1.5">
        <Link to={`/signin?next=${next}`} className="btn sm ghost">
          Sign in
        </Link>
        {signUp && (
          <Link to={`/signup?next=${next}`} className="btn sm hidden sm:inline-flex">
            Get started
          </Link>
        )}
      </div>
    )
  }

  const name = auth.profile?.full_name || 'Your account'
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        onClick={() => setOpen((v) => !v)}
        className="lr-avatar-btn grid size-9 place-items-center rounded-full bg-tide-soft font-display text-[14px] font-bold text-tide ring-offset-2 ring-offset-surface hover:ring-2 hover:ring-line-strong"
      >
        {initials(name)}
      </button>
      {open && (
        <div role="menu" className="lr-menu absolute top-[calc(100%+8px)] right-0 z-50 w-[248px] overflow-hidden rounded-xl border border-line bg-surface shadow-pop">
          <div className="border-b border-line px-4 py-3">
            <div className="truncate font-semibold">{name}</div>
            <div className="small truncate">{auth.email}</div>
          </div>
          <div className="flex flex-col p-1.5">
            <MenuLink to="/orders" icon={ShoppingBag} label="Your orders" />
            {auth.isSeller ? <MenuLink to="/sell" icon={Store} label="Seller dashboard" /> : <MenuLink to="/sell/join" icon={Store} label="Sell on Local Root" />}
            <MenuLink to="/account" icon={Settings} label="Account settings" />
            {auth.isAdmin && <MenuLink to="/admin" icon={LayoutDashboard} label="Admin" />}
            <MenuLink to="/" icon={Info} label="About Local Root" />
          </div>
          <div className="border-t border-line p-1.5">
            <button
              role="menuitem"
              type="button"
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[15px] hover:bg-surface-2"
              onClick={async () => {
                setOpen(false)
                await auth.signOut()
                navigate('/')
              }}
            >
              <LogOut className="size-4 text-muted" /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function MenuLink({ to, icon: Icon, label }: { to: string; icon: typeof Store; label: string }) {
  return (
    <Link role="menuitem" to={to} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[15px] text-ink no-underline hover:bg-surface-2">
      <Icon className="size-4 text-muted" /> {label}
    </Link>
  )
}
