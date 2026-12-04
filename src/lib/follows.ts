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

/** Follow, unfollow, and the email switch. Each answers with the whole list, so every Follow button updates at once. */
export function useFollowActions(userId: string | null) {
  const qc = useQueryClient()
  const save = (data: MyFollows) => qc.setQueryData(followsKey(userId), data)
  const toggle = useMutation({
    mutationFn: ({ sellerId, follow }: { sellerId: string; follow: boolean }) =>
      call<MyFollows>(follow ? 'follow_seller' : 'unfollow_seller', { p_seller: sellerId }),
    onSuccess: save,
  })
  const emails = useMutation({
    mutationFn: (on: boolean) => call<MyFollows>('set_follow_emails', { p_on: on }),
    onSuccess: save,
  })
  return { toggle, emails }
}

/** How many people follow this seller (the seller's own count; never who). */
export function useFollowerCount(sellerId: string | undefined) {
  return useQuery({
    queryKey: ['followers', sellerId],
    queryFn: () => call<number>('my_follower_count'),
    enabled: Boolean(sellerId),
    staleTime: 60_000,
  })
}

/** Example accounts (@example.com) never get email. */
export const isExampleEmail = (email: string | null | undefined) => Boolean(email && /@example\.com$/i.test(email))
