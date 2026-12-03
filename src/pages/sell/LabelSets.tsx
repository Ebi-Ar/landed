import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { Alert } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { shortDate } from '@/lib/format'
import { LABEL_SIZES, MAX_BLANK_LABELS, MAX_PAGES, type LabelSize } from '@/lib/labels'
import { useBlankLabelCount, useLabelSets } from '@/lib/queries'
import { errorMessage, supabase } from '@/lib/supabase'
import { useToast } from '@/lib/toast'

/**
 * Profile → Labels: sellers print their own labels, free, on Letter or A4
 * sticker paper (small, 20 a page, or large, 6 a page), or order a printed
 * roll from the team.
 */
export function LabelSets() {
  const auth = useAuth()
  const seller = auth.seller
  const toast = useToast()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [size, setSize] = useState<LabelSize>('small')
  const [pages, setPages] = useState(1)
  const blank = useBlankLabelCount(seller?.id)
  const sets = useLabelSets(seller?.id)
  const make = useMutation({
    mutationFn: async (v: { pages: number; size: LabelSize }) => {
      const { data, error } = await supabase.rpc('print_labels', { p_sheets: v.pages, p_size: v.size })
      if (error) throw error
      return data as { roll_id: string; size: number }
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['seller', 'labels'] })
      navigate(`/sell/labels/${r.roll_id}`)
    },
  })
  const orderRoll = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('request_label_roll')
      if (error) throw error
    },
    onSuccess: () => {
      auth.refreshMe()
      toast('Roll requested. The Local Root team will mail it out.')
    },
  })
  if (!seller) return null

  const approved = seller.status === 'approved'
  const perPage = LABEL_SIZES[size].perPage
  const maxPages = Math.max(0, Math.min(MAX_PAGES, Math.floor((MAX_BLANK_LABELS - (blank.data ?? 0)) / perPage)))
  const chosen = Math.min(pages, maxPages)

  return (
    <div className="card" id="labels">
      <div>
        <h2>Labels</h2>
        <span className="small">{blank.data ?? '–'} blank labels · they only work for your account</span>
      </div>
      <p className="small m-0">
        Print your own labels, free, on normal sticker paper (Letter or A4). Fish and seafood need waterproof sticker paper that holds up on ice. Each label goes
        on one batch.
      </p>
      {!approved ? (
        <span className="small">You can make labels once your seller account is approved.</span>
      ) : blank.isLoading ? null : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            make.mutate({ pages: chosen, size })
          }}
        >
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Label size">
            {(Object.keys(LABEL_SIZES) as LabelSize[]).map((k) => {
              const s = LABEL_SIZES[k]
              return (
                <button key={k} type="button" className="pick" aria-pressed={size === k} onClick={() => setSize(k)}>
                  <span className="text-[15px]">{s.name}</span>
                  <span className="small font-normal">
                    {s.sticker} · {s.perPage} a page
                  </span>
                  <span className="small font-normal">{s.use}</span>
                </button>
              )
            })}
          </div>
          {maxPages === 0 ? (
            <span className="small">
              You have {blank.data} blank labels, and the most you can hold at once is {MAX_BLANK_LABELS}. Use some first, or print them again below.
            </span>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <label className="field">
                How many pages
                <select value={chosen} onChange={(e) => setPages(Number(e.target.value))}>
                  {Array.from({ length: maxPages }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'page' : 'pages'} · {n * perPage} labels
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn sm" disabled={make.isPending}>
                <Printer /> {make.isPending ? 'Making…' : 'Make and print'}
              </button>
            </div>
          )}
        </form>
      )}
      {make.error && <Alert tone="bad">{errorMessage(make.error)}</Alert>}
      {approved && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <span className="small">No printer? Order a printed roll and we’ll mail it to you.</span>
          <button className="btn sm alt" disabled={Boolean(seller.roll_requested_at) || orderRoll.isPending} onClick={() => orderRoll.mutate()}>
            {seller.roll_requested_at ? `Requested ${shortDate(seller.roll_requested_at)}` : 'Order a roll'}
          </button>
        </div>
      )}
      {orderRoll.error && <Alert tone="bad">{errorMessage(orderRoll.error)}</Alert>}
      {sets.data && sets.data.length > 0 && (
        <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
          {sets.data.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2 py-2">
              <span className="small">
                {s.note === 'Printed by the seller' ? 'Printed by you' : 'Roll from Local Root'}
                {s.print_size ? ` · ${LABEL_SIZES[s.print_size].name}` : ''} · {s.size} labels · {shortDate(s.issued_at)} · {s.blank} blank
              </span>
              {s.blank > 0 && (
                <Link to={`/sell/labels/${s.id}`} className="link text-[14px]!">
                  Print again
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
