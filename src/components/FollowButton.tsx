import { Link, useLocation } from 'react-router-dom'
import { Check, Plus } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { isExampleEmail, useFollowActions, useFollows } from '@/lib/follows'
import { errorMessage } from '@/lib/supabase'
import { useToast } from '@/lib/toast'
import { firstName } from '@/lib/format'
import { cn } from '@/lib/cn'

/** Follow / Following for one seller. Signed out, it goes to sign-in and back. Hidden on the seller's own pages. */
export function FollowButton({ sellerId, name, className }: { sellerId: string; name: string; className?: string }) {
  const auth = useAuth()
  const { pathname, search } = useLocation()
  const follows = useFollows(auth.userId)
  const { toggle } = useFollowActions(auth.userId)
  const toast = useToast()

  if (auth.seller?.id === sellerId) return null
  if (!auth.userId)
    return (
      <Link
        to={`/signin?next=${encodeURIComponent(pathname + search)}`}
        className={cn('btn sm alt flex-none', className)}
        aria-label={`Sign in to follow ${name}`}
      >
        <Plus /> Follow
      </Link>
    )

  const busy = toggle.isPending && toggle.variables?.sellerId === sellerId
  const following = busy ? Boolean(toggle.variables?.follow) : Boolean(follows.data?.sellers.some((s) => s.seller_id === sellerId))
  const who = firstName(name)
  return (
    <button
      type="button"
      className={cn('btn sm flex-none', following && 'alt', className)}
      aria-pressed={following}
      aria-label={`Follow ${name}`}
      aria-busy={busy}
      disabled={follows.isLoading}
      onClick={() => {
        if (toggle.isPending) return
        toggle.mutate(
          { sellerId, follow: !following },
          {
            onSuccess: (d) =>
              toast(
                following
                  ? `You unfollowed ${who}`
                  : d.emails && !isExampleEmail(auth.email)
                    ? `Following ${who}. We’ll email you when they list something new, at most once a day.`
                    : `Following ${who}`,
              ),
            onError: (e) => toast(errorMessage(e)),
          },
        )
      }}
    >
      {following ? <Check /> : <Plus />}
      {following ? 'Following' : 'Follow'}
    </button>
  )
}
