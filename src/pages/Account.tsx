import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Bell, BellRing, ChevronRight, FileText, Info, LayoutDashboard, LifeBuoy, LogOut, Shield, ShoppingBag, Store } from 'lucide-react'
import { DOCS_BUCKET, LicencePhoto } from '@/components/LicencePhoto'
import { NotifyPicker } from '@/components/NotifyPicker'
import { Alert, ErrorNote, PageTitle, Switch } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { kgText, useMyLicence, useSeafoodToday } from '@/lib/buyers'
import { isExampleEmail, notifyText, useFollowActions, useFollows } from '@/lib/follows'
import { useCatalog } from '@/lib/queries'
import { firstName, initials, shortDate } from '@/lib/format'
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

/**
 * A seafood buyer's licence lifts the daily seafood limit. Restaurants, stores
 * and fish plants send theirs; the team checks it and deletes the photo.
 */
function SeafoodLicence() {
  const auth = useAuth()
  const lic = useMyLicence(auth.userId)
  const today = useSeafoodToday(Boolean(auth.userId))
  const qc = useQueryClient()
  const toast = useToast()
  const { hash } = useLocation()
  const ref = useRef<HTMLElement>(null)
  const [editing, setEditing] = useState(false)
  const [business, setBusiness] = useState('')
  const [number, setNumber] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const limit = kgText(today.data?.limit_kg ?? 50)
  const l = lic.data

  // Links from an order page land here.
  useEffect(() => {
    if (hash === '#licence' && !lic.isLoading) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [hash, lic.isLoading])

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['buyer-licence'] })
    qc.invalidateQueries({ queryKey: ['seafood-today'] })
  }
  const send = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('submit_buyer_licence', { p_business: business, p_number: number, p_photo: photo })
      if (error) throw error
    },
    onSuccess: () => {
      refresh()
      setEditing(false)
      toast('Sent. The team will check it, usually within a day.')
    },
  })
  const remove = useMutation({
    mutationFn: async () => {
      if (l?.photo_path) await supabase.storage.from(DOCS_BUCKET).remove([l.photo_path])
      const { error } = await supabase.rpc('withdraw_buyer_licence')
      if (error) throw error
    },
    onSuccess: () => {
      refresh()
      toast('Licence removed')
    },
  })
  const startEditing = () => {
    setBusiness(l?.business_name ?? '')
    setNumber(l?.licence_number ?? '')
    setPhoto(l?.photo_path ?? null)
    setEditing(true)
  }

  return (
    <section ref={ref} id="licence" className="card scroll-mt-20" aria-labelledby="licence-title">
      <h2 id="licence-title">Seafood buyer’s licence</h2>
      {lic.isLoading ? (
        <div className="h-14 animate-pulse rounded-xl bg-surface-2" aria-busy="true" aria-label="Loading your licence" />
      ) : lic.error ? (
        <ErrorNote error={lic.error} />
      ) : editing ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            send.mutate()
          }}
        >
          <label className="field">
            Business name on the licence
            <input value={business} onChange={(e) => setBusiness(e.target.value)} autoComplete="organization" placeholder="Le Coquillage" required />
          </label>
          <label className="field">
            Licence number
            <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="As it’s written on the licence" />
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-[14px] font-semibold">Photo of the licence</span>
            {auth.userId && <LicencePhoto userId={auth.userId} path={photo} onChange={setPhoto} what="seafood buyer’s licence" />}
          </div>
          <p className="small m-0">Add the number, a photo, or both. Only you and the Local Root team see them, and the team deletes the photo once it’s checked.</p>
          {send.error && <Alert tone="bad">{errorMessage(send.error)}</Alert>}
          <div className="flex gap-2">
            <button className="btn" disabled={send.isPending}>
              {send.isPending ? 'Sending…' : 'Send it to the team'}
            </button>
            <button type="button" className="btn alt w-auto!" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : !l ? (
        <>
          <p className="small m-0">
            Buying for a restaurant, store or fish plant? Without a seafood buyer’s licence, each buyer can order up to {limit} of fish and seafood a day. Add your licence and the
            team checks it.
          </p>
          <button type="button" className="btn alt w-fit!" onClick={startEditing}>
            Add your licence
          </button>
        </>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div>
              <b>{l.business_name}</b>
              <div className="small">{l.licence_number ? `Licence ${l.licence_number}` : 'Photo of the licence'}</div>
            </div>
            <span className={`badge ${l.status === 'approved' ? '' : l.status === 'pending' ? 'warn' : 'bad'}`}>
              {l.status === 'approved' ? 'Checked' : l.status === 'pending' ? 'Waiting for a check' : 'Not checked'}
            </span>
          </div>
          <p className="small m-0">
            {l.status === 'approved'
              ? 'No daily limit on fish and seafood for you.'
              : l.status === 'pending'
                ? `Sent ${shortDate(l.submitted_at)}. Until the team checks it, the ${limit} a day limit still applies.`
                : `${l.team_note ?? 'The team couldn’t check this licence.'} You can still order up to ${limit} of fish and seafood a day.`}
          </p>
          {remove.error && <Alert tone="bad">{errorMessage(remove.error)}</Alert>}
          <div className="flex flex-wrap gap-2">
            {l.status !== 'approved' && (
              <button type="button" className="btn alt sm w-auto!" onClick={startEditing}>
                {l.status === 'rejected' ? 'Send it again' : 'Change it'}
              </button>
            )}
            <button type="button" className="btn alt sm w-auto!" disabled={remove.isPending} onClick={() => remove.mutate()}>
              Remove
            </button>
          </div>
        </>
      )}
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
      <SeafoodLicence />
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
