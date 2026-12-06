import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { PinType, SellerKind, SiteKind } from './types'

/** A seller I follow, as public.my_follows() returns it. */
export interface FollowedSeller {
  seller_id: string
  display_name: string
  business_name: string
  kind: SellerKind
  pin_type: PinType | null
  site_kind: SiteKind | null
  area_label: string | null
  followed_at: string
  /** How many of their batches are for sale now. */
  live: number
  /** Email me about anything new they list. */
  notify_all: boolean
  /** Or only about these foods (products.slug). Neither means no email. */
  notify: string[]
}

export interface MyFollows {
  /** The daily "new from sellers you follow" email is on. */
  emails: boolean
  sellers: FollowedSeller[]
}

const followsKey = (userId: string | null) => ['follows', userId] as const

async function call<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}

/** The sellers I follow. Only I can see this list. */
export function useFollows(userId: string | null) {
  return useQuery({
    queryKey: followsKey(userId),
    queryFn: () => call<MyFollows>('my_follows'),
    enabled: Boolean(userId),
    staleTime: 60_000,
  })
}

/** Follow, unfollow, the foods to hear about, and the email switch. Each answers with the whole list, so every Follow button updates at once. */
export function useFollowActions(userId: string | null) {
  const qc = useQueryClient()
  const save = (data: MyFollows) => qc.setQueryData(followsKey(userId), data)
  const toggle = useMutation({
    mutationFn: ({ sellerId, follow }: { sellerId: string; follow: boolean }) =>
      call<MyFollows>(follow ? 'follow_seller' : 'unfollow_seller', { p_seller: sellerId }),
    onSuccess: (data, { sellerId }) => {
      save(data)
      qc.invalidateQueries({ queryKey: ['seller-stats', sellerId] })
    },
  })
  const emails = useMutation({
    mutationFn: (on: boolean) => call<MyFollows>('set_follow_emails', { p_on: on }),
    onSuccess: save,
  })
  const notify = useMutation({
    mutationFn: ({ sellerId, all, products }: { sellerId: string; all: boolean; products: string[] }) =>
      call<MyFollows>('set_follow_notify', { p_seller: sellerId, p_all: all, p_products: products }),
    onSuccess: save,
  })
  return { toggle, emails, notify }
}

/** What a seller's public page shows: followers (how many, never who), batches listed, and since when. */
export interface SellerStats {
  followers: number
  listed: number
  /** When they joined; missing for example sellers. */
  since: string | null
}

export function useSellerStats(sellerId: string | undefined) {
  return useQuery({
    queryKey: ['seller-stats', sellerId],
    queryFn: () => call<SellerStats | null>('seller_stats', { p_seller: sellerId }),
    enabled: Boolean(sellerId),
    staleTime: 60_000,
  })
}

/** For the seller: how many people follow them. Nothing else. */
export interface MyFollowers {
  followers: number
}

export function useMyFollowers(sellerId: string | undefined) {
  return useQuery({
    queryKey: ['my-followers', sellerId],
    queryFn: () => call<MyFollowers>('my_followers'),
    enabled: Boolean(sellerId),
    staleTime: 60_000,
  })
}

/** A notification in the seller's bell. For now only new followers: when, never who. */
export interface FollowerNotice {
  at: string
  /** Since the seller last opened the bell. */
  new: boolean
}
export interface FollowerNotices {
  unseen: number
  items: FollowerNotice[]
}

/** The seller's bell (last 60 days). Checks again every few minutes while the app is open. */
export function useFollowerNotices(sellerId: string | undefined) {
  return useQuery({
    queryKey: ['follower-notices', sellerId],
    queryFn: () => call<FollowerNotices | null>('my_follower_notices'),
    enabled: Boolean(sellerId),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  })
}

/** The seller opened the bell: nothing is new any more. */
export function useSeenFollowerNotices(sellerId: string | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => call<null>('seen_follower_notices'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['follower-notices', sellerId] }),
  })
}

/** "Smelt and lobster", "anything new", or nothing: what a follower gets emails about. */
export function notifyText(f: Pick<FollowedSeller, 'notify_all' | 'notify'>, nameOf: (slug: string) => string) {
  if (f.notify_all) return 'anything new'
  const names = f.notify.map((s) => nameOf(s).toLowerCase())
  if (!names.length) return null
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/** Example accounts (@example.com) never get email. */
export const isExampleEmail = (email: string | null | undefined) => Boolean(email && /@example\.com$/i.test(email))
