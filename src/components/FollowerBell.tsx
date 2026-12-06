import { useCallback, useEffect, useState } from 'react'
import { Bell, UserPlus } from 'lucide-react'
import { Sheet } from './Sheet'
import { useAuth } from '@/lib/auth'
import { useFollowerNotices, useMyFollowers, useSeenFollowerNotices, type FollowerNotices } from '@/lib/follows'
import { cn } from '@/lib/cn'

/** "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", "2 weeks ago". */
function ago(iso: string) {
  const mins = Math.max(0, (Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${Math.floor(mins)} min ago`
  if (mins < 60 * 24) return `${Math.floor(mins / 60)} h ago`
  const days = Math.floor(mins / 1440)
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  return `${Math.floor(days / 7)} weeks ago`
}

/**
 * The seller's notifications bell, like on Instagram: a number for what's new
 * since they last looked, and the list. For now it holds new followers (when,
 * never who); later it can hold other kinds of notifications.
 */
export function FollowerBell() {
  const { seller } = useAuth()
  const notices = useFollowerNotices(seller?.id)
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  if (!seller) return null
  const n = notices.data?.unseen ?? 0

  return (
    <>
      <button
        type="button"
        className="relative grid size-9 flex-none place-items-center rounded-full text-ink hover:bg-surface-2"
        aria-label={n ? `Notifications: ${n} new` : 'Notifications'}
        onClick={() => setOpen(true)}
      >
        <Bell className="size-[22px]" strokeWidth={1.9} />
        {n > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] rounded-full bg-kelp px-1 text-center text-[11px] leading-[18px] font-bold text-on-accent">
            {n > 9 ? '9+' : n}
          </span>
        )}
      </button>
      <Sheet open={open} onClose={close} label="Notifications">
        {/* Mounted only while open, so "new" marks stay put while the seller reads them. */}
        {open && <Notices sellerId={seller.id} />}
      </Sheet>
    </>
  )
}

function Notices({ sellerId }: { sellerId: string }) {
  const notices = useFollowerNotices(sellerId)
  const followers = useMyFollowers(sellerId)
  const { mutate: markSeen } = useSeenFollowerNotices(sellerId)
  // What was new when the bell opened; it stays marked until the sheet closes.
  const [snap, setSnap] = useState<FollowerNotices | null>(notices.data ?? null)
  if (!snap && notices.data) setSnap(notices.data)
  useEffect(() => {
    if (snap?.unseen) markSeen()
  }, [snap, markSeen])
  const total = followers.data?.followers

  return (
    <>
      <div className="pr-11">
        <h2 className="m-0">Notifications</h2>
        {total != null && (
          <p className="small mt-1 mb-0">
            {total === 0 ? 'No followers yet' : `${total} ${total === 1 ? 'person follows' : 'people follow'} you`}
          </p>
        )}
      </div>

      {notices.error && !snap ? (
        <p className="sub m-0">Couldn’t load your notifications. Try again in a minute.</p>
      ) : !snap ? (
        <div className="h-[120px] animate-pulse rounded-xl bg-surface-2" aria-busy="true" aria-label="Loading" />
      ) : snap.items.length ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {snap.items.map((it, i) => (
            <li key={i} className={cn('flex items-center gap-3 rounded-xl p-2.5', it.new && 'bg-tide-soft')}>
              <span className="grid size-10 flex-none place-items-center rounded-full bg-surface-2 text-muted" aria-hidden>
                <UserPlus className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <b>New follower</b> <span className="small">· {ago(it.at)}</span>
              </span>
              {it.new && <span className="size-2 flex-none rounded-full bg-kelp" aria-label="New" />}
            </li>
          ))}
        </ul>
      ) : (
        <p className="sub m-0">No notifications yet.</p>
      )}
    </>
  )
}
