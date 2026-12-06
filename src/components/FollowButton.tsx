import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Bell, BellRing, Check, Plus } from 'lucide-react'
import { NotifyPicker } from './NotifyPicker'
import { useAuth } from '@/lib/auth'
import { notifyText, useFollowActions, useFollows } from '@/lib/follows'
import { useCatalog } from '@/lib/queries'
import { errorMessage } from '@/lib/supabase'
import { useToast } from '@/lib/toast'
import { firstName } from '@/lib/format'
import { cn } from '@/lib/cn'

/**
 * Follow / Following for one seller, like on Instagram. Following only
 * follows. Once following, the bell next to Following is where the buyer
 * turns on notifications themselves: for some of the seller's foods, or for
 * anything new. Signed out, it goes to sign-in and back. Hidden on the
 * seller's own pages.
 */
export function FollowButton({ sellerId, name, className, wide }: { sellerId: string; name: string; className?: string; wide?: boolean }) {
  const auth = useAuth()
  const { pathname, search } = useLocation()
  const follows = useFollows(auth.userId)
  const { toggle } = useFollowActions(auth.userId)
  const cat = useCatalog()
  const toast = useToast()
  const [picker, setPicker] = useState(false)

  if (auth.seller?.id === sellerId) return null
  if (!auth.userId)
    return (
      <Link
        to={`/signin?next=${encodeURIComponent(pathname + search)}`}
        className={cn('btn sm flex-none', wide && 'flex-1', className)}
        aria-label={`Sign in to follow ${name}`}
      >
        <Plus /> Follow
      </Link>
    )

  const busy = toggle.isPending && toggle.variables?.sellerId === sellerId
  const mine = follows.data?.sellers.find((s) => s.seller_id === sellerId)
  const following = busy ? Boolean(toggle.variables?.follow) : Boolean(mine)
  const who = firstName(name)
  const about = mine ? notifyText(mine, (slug) => cat.productBySlug[slug]?.short_name ?? slug) : null

  return (
    <div className={cn('flex flex-none items-center gap-1.5', wide && 'flex-1', className)}>
      <button
        type="button"
        className={cn('btn sm', following && 'alt', wide && 'flex-1')}
        aria-pressed={following}
        aria-label={following ? `Following ${name}. Tap to unfollow` : `Follow ${name}`}
        aria-busy={busy}
        disabled={follows.isLoading}
        onClick={() => {
          if (toggle.isPending) return
          toggle.mutate(
            { sellerId, follow: !following },
            {
              onSuccess: () => toast(following ? `You unfollowed ${who}` : `You follow ${who}. Tap the bell to get notified when ${who} lists.`),
              onError: (e) => toast(errorMessage(e)),
            },
          )
        }}
      >
        {following ? <Check /> : <Plus />}
        {following ? 'Following' : 'Follow'}
      </button>
      {following && !busy && (
        <button
          type="button"
          className={cn('btn sm alt w-auto! px-2.5!', about && 'text-tide!')}
          aria-label={about ? `Notifications from ${who} on: ${about}. Change` : `Turn on notifications from ${who}`}
          title={about ? `Notified about ${about}` : 'Notifications off. Tap to turn on'}
          onClick={() => setPicker(true)}
        >
          {about ? <BellRing /> : <Bell />}
        </button>
      )}
      <NotifyPicker sellerId={sellerId} name={name} open={picker} onClose={() => setPicker(false)} />
    </div>
  )
}
