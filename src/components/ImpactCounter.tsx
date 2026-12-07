import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

interface Impact {
  paid: number
  orders: number
  seconds_kg: number
  leftovers_kg: number
  sellers: number
  /** No real sale yet: these are the example world's numbers. */
  sample: boolean
}

export const whole = (n: number) => Math.round(n).toLocaleString('en-CA')

/**
 * Money paid to sellers, seconds sold and leftovers sent to farms. Example
 * numbers until the first real sale, and it says so. Shows nothing if the
 * numbers can't be loaded.
 */
export function useImpact() {
  return useQuery({
    queryKey: ['impact'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('impact_stats')
      if (error) throw error
      return data as Impact
    },
    staleTime: 5 * 60_000,
  })
}

export function ImpactCounter() {
  const q = useImpact()
  const d = q.data
  if (!d) return null
  const stats: Array<[string, string]> = [
    ['$' + whole(d.paid), 'paid to local fishers and farmers, at pickup'],
    [whole(d.seconds_kg) + ' kg', 'of seconds sold instead of thrown out: food that’s just as good, for less'],
    [whole(d.leftovers_kg) + ' kg', 'of shells, fish waste and spoiled produce sent to farms for compost and feed'],
  ]
  return (
    <section className="border-y border-line bg-surface" aria-labelledby="impact-title">
      <div className="mx-auto max-w-[1200px] px-4 py-14 lg:px-6 lg:py-20">
        <div className="mb-8 flex max-w-[640px] flex-col gap-3">
          <span className="eyebrow">Local food, nothing wasted</span>
          <h2 id="impact-title" className="text-[34px]! leading-tight lg:text-[42px]!">
            Money stays local. Food stays out of the dump.
          </h2>
        </div>
        <ul className="m-0 grid list-none gap-5 p-0 md:grid-cols-3">
          {stats.map(([n, text]) => (
            <li key={text} className="card gap-2! p-6!">
              <span className="font-display text-[44px] leading-none font-bold text-kelp">{n}</span>
              <span className="text-[16px] text-muted">{text}</span>
            </li>
          ))}
        </ul>
        {d.sample && <p className="small mt-4 mb-0">Example numbers from the preview. Real numbers start with our first sellers.</p>}
      </div>
    </section>
  )
}
