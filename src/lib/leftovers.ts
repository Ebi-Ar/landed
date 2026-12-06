import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { SellerKind } from './types'

/**
 * Nothing Wasted: fishers post shells, fish waste and dead seafood, farms post
 * spoiled produce, and farms ask for them. Never food for people
 * (supabase/migrations/*_buyers_leftovers_listing_impact.sql).
 */

export type LeftoverKind = 'shells' | 'fish_waste' | 'dead_seafood' | 'produce_feed' | 'produce_compost'
export type LeftoverStatus = 'open' | 'claimed' | 'done' | 'withdrawn'
export type LeftoverRequestStatus = 'requested' | 'accepted' | 'declined' | 'cancelled' | 'done'

interface RequestBase {
  id: number
  status: LeftoverRequestStatus
  delivery: boolean
  note: string | null
  delivery_fee: number | null
  delivery_when: string | null
  kg_moved: number | null
}

/** A farm's request, as the poster (or the team) sees it. The phone shows once accepted. */
export interface LeftoverRequest extends RequestBase {
  created_at: string
  done_at: string | null
  farm: { id: string; display_name: string; area_label: string | null; phone: string | null }
}

/** My own request on a post. The poster's phone shows once accepted. */
export interface MyLeftoverRequest extends RequestBase {
  seller_phone: string | null
}

export interface Leftover {
  id: number
  kind: LeftoverKind
  kg: number
  ready_until: string | null
  note: string | null
  status: LeftoverStatus
  created_at: string
  is_sample: boolean
  /** The phone is only there for the team. */
  seller: { id: string; display_name: string; kind: SellerKind; area_label: string | null; place_name: string | null; phone: string | null }
  km: number | null
  /** Every request, for the poster and the team; null for anyone else. */
  requests: LeftoverRequest[] | null
  my_request: MyLeftoverRequest | null
}

export interface LeftoverBoard {
  can_request: boolean
  can_post_sea: boolean
  can_post_land: boolean
  mine: Leftover[]
  open: Leftover[]
  asked: Leftover[]
}

export const KINDS: Array<{ kind: LeftoverKind; name: string; use: string; sea: boolean }> = [
  { kind: 'shells', name: 'Shells', use: 'Oyster, mussel, clam or lobster shells. For compost or soil.', sea: true },
  { kind: 'fish_waste', name: 'Fish heads, frames and guts', use: 'For compost only.', sea: true },
  { kind: 'dead_seafood', name: 'Dead lobster or crab', use: 'Died before it was sold. For compost only.', sea: true },
  { kind: 'produce_feed', name: 'Spoiled fruit and vegetables, for animals', use: 'Bruised or soft. For pigs, cattle or chickens.', sea: false },
  { kind: 'produce_compost', name: 'Spoiled fruit and vegetables, for compost', use: 'Too far gone for animals.', sea: false },
]
export const kindInfo = (k: LeftoverKind) => KINDS.find((x) => x.kind === k)!

export function useLeftoverBoard(enabled: boolean) {
  return useQuery({
    queryKey: ['leftovers', 'board'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('leftover_board')
      if (error) throw error
      return data as LeftoverBoard
    },
    enabled,
  })
}

/** Any board action, refreshing the board (and the team's list) after. */
export function useLeftoverAction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ name, args }: { name: string; args: Record<string, unknown>; done?: string }) => {
      const { data, error } = await supabase.rpc(name, args)
      if (error) throw error
      return data
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['leftovers'] }),
  })
}
