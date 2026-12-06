import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { Bell, BellRing, ChevronRight, FileText, Info, LayoutDashboard, LifeBuoy, LogOut, Shield, ShoppingBag, Store } from 'lucide-react'
import { NotifyPicker } from '@/components/NotifyPicker'
import { Alert, ErrorNote, PageTitle, Switch } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { isExampleEmail, notifyText, useFollowActions, useFollows } from '@/lib/follows'
import { useCatalog } from '@/lib/queries'
import { firstName, initials } from '@/lib/format'
import { errorMessage, supabase } from '@/lib/supabase'
import { useToast } from '@/lib/toast'
import { cn } from '@/lib/cn'

/** The sellers I follow, each with its notifications bell and Unfollow, and the switch for all those notifications. */
function FollowedSellers() {
  const auth = useAuth()
  const follows = useFollows(auth.userId)
  const { toggle, emails } = useFollowActions(auth.userId)
  const cat = useCatalog()
  const toast = useToast()
  const [picking, setPicking] = useState<{ id: string; name: string } | null>(null)
  const list = follows.data?.sellers ?? []
  const emailsOn = emails.isPending && emails.variables !== undefined ? emails.variables : (follows.data?.emails ?? true)
  return (
    <section className="card" aria-labelledby="follows-title">
      <h2 id="follows-title">Sellers you follow</h2>
      {follows.isLoading ? (
        <div className="h-14 animate-pulse rounded-xl bg-surface-2" aria-busy="true" aria-label="Loading the sellers you follow" />
      ) : follows.error ? (
        <ErrorNote error={follows.error} />
      ) : !list.length ? (
        <p className="small m-0">
          Tap <b>Follow</b> on a seller’s page, pin or listing. Then tap the bell to get notified when they list.{' '}
          <Link to="/shop?view=map" className="link text-[14px]!">
            Find sellers
          </Link>
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {list.map((s) => (
            <li key={s.seller_id} className="flex items-center gap-2.5">
              <div className={cn('avatar size-[38px]! text-[13px]!', s.kind === 'farmer' && 'land')}>{initials(s.display_name)}</div>
              <Link to={`/s/${s.seller_id}`} className="flex min-w-0 flex-1 flex-col text-ink no-underline">
                <span className="name truncate">{s.display_name}</span>
                <span className="small truncate">
                  {[s.area_label, s.live ? `${s.live} for sale now` : 'Nothing for sale right now'].filter(Boolean).join(' · ')}
                </span>
                <span className="small truncate">
                  {(() => {
                    const about = notifyText(s, (slug) => cat.productBySlug[slug]?.short_name ?? slug)
                    return about ? `Notified about ${about}` : 'Notifications off'
                  })()}
                </span>
              </Link>
              <button
                type="button"
                className="btn sm alt w-auto! px-2.5!"
                aria-label={`Notifications from ${s.display_name}`}
                onClick={() => setPicking({ id: s.seller_id, name: s.display_name })}
              >
                {s.notify_all || s.notify.length ? <BellRing /> : <Bell />}
              </button>
              <button
                type="button"
                className="btn sm alt"
                aria-label={`Unfollow ${s.display_name}`}
                disabled={toggle.isPending && toggle.variables?.sellerId === s.seller_id}
                onClick={() =>
                  toggle.mutate(
                    { sellerId: s.seller_id, follow: false },
                    { onSuccess: () => toast(`You unfollowed ${firstName(s.display_name)}`), onError: (e) => toast(errorMessage(e)) },
                  )
                }
              >
                Unfollow
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > 0 && (
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
          <div>
            <b>Notifications from sellers you follow</b>
            <div className="small">
              By email, only for the foods you picked, at most one a day.
              {isExampleEmail(auth.email) ? ' Example accounts never get email.' : ' Each one has a link to stop them.'}
            </div>
          </div>
          <Switch
            on={emailsOn}
            label="Notifications from sellers you follow"
            onChange={(v) =>
              emails.mutate(v, {
                onSuccess: () => toast(v ? 'Notifications on, for the foods you picked' : 'Notifications from sellers you follow are off'),
                onError: (e) => toast(errorMessage(e)),
              })
            }
          />
        </div>
      )}
      {picking && <NotifyPicker sellerId={picking.id} name={picking.name} open onClose={() => setPicking(null)} />}
    </section>
  )
}

export default function Account() {
  const auth = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  useEffect(() => {
    setName(auth.profile?.full_name ?? '')
    setPhone(auth.profile?.phone ?? '')
  }, [auth.profile])
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('profiles').update({ full_name: name.trim(), phone: phone.trim() || null }).eq('id', auth.userId!)
      if (error) throw error
    },
    onSuccess: () => {
      auth.refreshMe()
      toast('Saved')
    },
  })
  return (
    <>
      <PageTitle title="Your account" docTitle="Account" sub={auth.email ?? ''} />
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate()
        }}
      >
        <label className="field">
          Your name
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <label className="field">
          Phone
          <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" autoComplete="tel" placeholder="(506) 555-0100" />
        </label>
        <p className="small m-0">Sellers see your first name and last initial on orders. Your phone is shown to buyers only if you sell and turn “Show my phone number” on.</p>
        {save.error && <Alert tone="bad">{errorMessage(save.error)}</Alert>}
        <button className="btn" disabled={save.isPending}>
          Save
        </button>
      </form>
      <FollowedSellers />
      <nav aria-label="More" className="card gap-0! p-1.5!">
        {[
          ...(auth.isSeller ? [['Seller dashboard', '/sell', Store]] : [['Sell on Local Root', '/sell/join', Store]]),
          ['Your orders', '/orders', ShoppingBag],
          ...(auth.isAdmin ? [['Admin', '/admin', LayoutDashboard]] : []),
          ['Help and contact', '/contact', LifeBuoy],
          ['About Local Root', '/about', Info],
          ['Privacy policy', '/privacy', Shield],
          ['Terms of use', '/terms', FileText],
        ].map(([label, to, Icon]) => {
          const I = Icon as typeof Store
          return (
            <Link key={to as string} to={to as string} className="flex items-center gap-3 rounded-lg px-3 py-3 text-[16px] text-ink no-underline hover:bg-surface-2">
              <I className="size-[18px] text-muted" />
              <span className="flex-1">{label as string}</span>
              <ChevronRight className="size-4 text-muted" />
            </Link>
          )
        })}
      </nav>
      <button
        className="btn alt"
        onClick={async () => {
          await auth.signOut()
          navigate('/')
        }}
      >
        <LogOut /> Sign out
      </button>
    </>
  )
}
