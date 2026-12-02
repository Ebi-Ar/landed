import { useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Tag } from 'lucide-react'
import { Sheet } from '@/components/Sheet'
import { Alert } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { money } from '@/lib/format'
import { usePriceIndex, useProducts } from '@/lib/queries'
import { errorMessage, supabase } from '@/lib/supabase'
import { useToast } from '@/lib/toast'

type Kind = 'bought' | 'sold' | 'saw'
const KINDS: Array<[Kind, string]> = [
  ['bought', 'I bought it'],
  ['saw', 'I saw the price'],
  ['sold', 'I sold it'],
]

/** "Report a price" button and form. Reports go into the nightly Price Index. */
export function ReportPrice({ product: fixed, className = 'btn alt' }: { product?: string; className?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <Tag /> Report a price
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label="Report a price">
        {open && <ReportForm fixed={fixed} onDone={() => setOpen(false)} />}
      </Sheet>
    </>
  )
}

function ReportForm({ fixed, onDone }: { fixed?: string; onDone: () => void }) {
  const { userId, isSeller } = useAuth()
  const { pathname, search } = useLocation()
  const products = useProducts()
  const { summary } = usePriceIndex()
  const qc = useQueryClient()
  const toast = useToast()
  const list = useMemo(() => (products.data ?? []).filter((p) => p.sellable).sort((a, b) => a.sort - b.sort), [products.data])
  const [slug, setSlug] = useState(fixed ?? '')
  const [kind, setKind] = useState<Kind>(isSeller ? 'sold' : 'bought')
  const [price, setPrice] = useState('')
  const [place, setPlace] = useState('')
  const p = list.find((x) => x.slug === slug)
  const range = slug ? summary?.[slug] : undefined

  const send = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('report_price', { p_product: slug, p_price: Number(price), p_kind: kind, p_place: place || null })
      if (error) throw error
      return data as { replaced: boolean }
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['index'] })
      toast(r.replaced ? 'Updated your report for today' : 'Thanks. Your price counts in tonight’s update.')
      onDone()
    },
  })

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h2>Report a price</h2>
        <p className="small m-0">
          Seen a price at a wharf, farm stand, market or store? Reports help everyone know what a fair price looks like. They count in the Price Index from
          tonight.
        </p>
      </div>
      {!userId ? (
        <>
          <Alert tone="info">Sign in to report a price, so each report comes from a real person.</Alert>
          <Link className="btn" to={`/signin?next=${encodeURIComponent(pathname + search)}`}>
            Sign in to report
          </Link>
        </>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            send.mutate()
          }}
        >
          {!fixed && (
            <label className="field">
              Food
              <select required value={slug} onChange={(e) => setSlug(e.target.value)}>
                <option value="" disabled>
                  Pick a food
                </option>
                {list.map((x) => (
                  <option key={x.slug} value={x.slug}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-[14px] font-semibold">Where is the price from?</legend>
            <div className="flex flex-wrap gap-2">
              {KINDS.map(([k, t]) => (
                <button key={k} type="button" className="chip" aria-pressed={kind === k} onClick={() => setKind(k)}>
                  {t}
                </button>
              ))}
            </div>
          </fieldset>
          <label className="field">
            Price{p ? ` per ${p.unit}` : ''}
            <input
              required
              type="number"
              inputMode="decimal"
              min="0.05"
              max="1000"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder={range ? range.avg.toFixed(2) : 'e.g. 8.50'}
            />
            {range && p && (
              <span className="help">
                Today’s fair range: {money(range.low)} to {money(range.high)} per {p.unit}
              </span>
            )}
          </label>
          <label className="field">
            <span>
              Where <span className="font-normal text-muted">(optional)</span>
            </span>
            <input maxLength={80} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Dieppe Market, or Sobeys Shediac" />
          </label>
          {send.error && <Alert tone="bad">{errorMessage(send.error)}</Alert>}
          <button className="btn" disabled={send.isPending || !slug}>
            {send.isPending ? 'Sending…' : 'Send report'}
          </button>
          <p className="small m-0 text-center">Only the Local Root team sees who sent a report. One report per food per day; a new one replaces it.</p>
        </form>
      )}
    </div>
  )
}
