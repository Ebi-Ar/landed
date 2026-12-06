import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { BuyerLicence, SeafoodToday } from './types'

/**
 * Seafood buyers. Without a checked seafood buyer's licence, a buyer can order
 * up to 50 kg of fish and seafood a day (supabase/migrations/*_buyers_leftovers_listing_impact.sql).
 */

/** My seafood buyer's licence, if I sent one. */
export function useMyLicence(userId: string | null | undefined) {
  return useQuery({
    queryKey: ['buyer-licence', userId],
    queryFn: async () => {
      const { data, error } = await supabase.from('buyer_licences').select('*').eq('profile_id', userId!).maybeSingle()
      if (error) throw error
      return data as BuyerLicence | null
    },
    enabled: Boolean(userId),
  })
}

/** How much fish and seafood I can still order today. */
export function useSeafoodToday(enabled: boolean) {
  return useQuery({
    queryKey: ['seafood-today'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_seafood_today')
      if (error) throw error
      return data as SeafoodToday | null
    },
    enabled,
  })
}

/** "50 kg" */
export const kgText = (kg: number) => `${Number.isInteger(kg) ? kg : Number(kg.toFixed(1))} kg`
