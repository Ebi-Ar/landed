import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { Printer } from 'lucide-react'
import { LogoMark } from '@/components/Logo'
import { ErrorNote, Loading } from '@/components/ui'
import { LABELS_PER_SHEET, labelUrl } from '@/lib/labels'
import { supabase } from '@/lib/supabase'
import { useTitle } from '@/lib/title'

/**
 * Printable pages of QR labels for one set: 20 to a Letter or A4 page (4 × 5), with
 * dashed cut lines. Sellers print their own sets; admins can print any. Each QR
 * points to /l/<code> and nothing else. Row-level security keeps a seller to
 * their own sets.
 */
export default function PrintLabels({ forAdmin = false }: { forAdmin?: boolean }) {
  useTitle('Print labels')
  const { rollId } = useParams()
  const [blankOnly, setBlankOnly] = useState(true)
  const q = useQuery({
    queryKey: ['label-set', rollId],
    queryFn: async () => {
      const roll = await supabase.from('label_rolls').select('*, sellers(display_name)').eq('id', rollId!).single()
      if (roll.error) throw roll.error
      const labels = await supabase.from('labels').select('code, status, batch_id').eq('roll_id', rollId!).order('code')
      if (labels.error) throw labels.error
      return {
        roll: roll.data as { size: number; issued_at: string; sellers: { display_name: string } | null },
        labels: labels.data as Array<{ code: string; status: string; batch_id: string | null }>,
      }
    },
  })
  if (q.isLoading) return <div className="p-4"><Loading /></div>
  if (q.error) return <div className="p-4"><ErrorNote error={q.error} /></div>
  const labels = q.data!.labels.filter((l) => !blankOnly || (l.status === 'blank' && !l.batch_id))
  const seller = q.data!.roll.sellers?.display_name ?? 'Seller'
  const sheets: (typeof labels)[] = []
  for (let i = 0; i < labels.length; i += LABELS_PER_SHEET) sheets.push(labels.slice(i, i + LABELS_PER_SHEET))

  return (
    <div className="mx-auto max-w-[900px] bg-white p-4 text-[#0F2A33] print:max-w-none print:p-0">
      <style>{PRINT_CSS}</style>
      <div className="no-print mb-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <Link to={forAdmin ? '/admin' : '/sell/profile#labels'} className="link">
              ← {forAdmin ? 'Admin' : 'Profile'}
            </Link>
            <h1 className="mt-1">
              {forAdmin ? `Labels for ${seller}` : 'Your labels'} · {labels.length} {labels.length === 1 ? 'label' : 'labels'}
              {sheets.length > 1 ? ` on ${sheets.length} sheets` : ''}
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <label className="small flex items-center gap-1.5">
              <input type="checkbox" checked={blankOnly} onChange={(e) => setBlankOnly(e.target.checked)} /> Blank labels only
            </label>
            <button className="btn sm" disabled={labels.length === 0} onClick={() => window.print()}>
              <Printer /> Print
            </button>
          </div>
        </div>
        <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-[15px] leading-snug">
          <li>
            Load <b>sticker paper</b> in normal printer size: full sheets of Letter (8.5 × 11 in.) or A4. For fish and seafood, use <b>waterproof</b> vinyl or
            polyester sticker paper so the labels hold up on ice and in water.
          </li>
          <li>
            Print at <b>100% (“Actual size”)</b>, not “Fit to page”. A laser printer is best: inkjet ink can run when wet unless the paper is made for inkjet. Libraries
            and print shops have laser printers.
          </li>
          <li>
            Check the size: each sticker should be about <b>5 × 5 cm</b> (2 × 2 in.), with a QR code about <b>3 cm</b> wide. If they came out smaller, the printer
            shrank them: print again at 100%.
          </li>
          <li>Cut along the dashed lines.</li>
          <li>
            Check one: in <b>Add a batch</b>, scan a label. If it opens the next step, your labels scan fine. You don’t have to finish.
          </li>
        </ol>
        <p className="small m-0">
          These labels only work for {forAdmin ? `${seller}’s` : 'your'} account. Keep blank ones safe: if someone scans a blank label, they see a warning and the Local
          Root team is told. Lost some? Print the blank ones again from this page; no new codes are made.
        </p>
      </div>

      {sheets.map((sheet, i) => (
        <div key={i} className="label-sheet grid grid-cols-2 gap-2 sm:grid-cols-4">
          {sheet.map((l) => (
            <div key={l.code} className="label-cell flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[#9fb3b8] p-2 text-center">
              <div className="flex items-center gap-1 text-[11px] font-bold">
                <LogoMark size={14} /> Local Root
              </div>
              <QRCodeSVG value={labelUrl(l.code)} size={120} level="M" marginSize={1} fgColor="#0F2A33" className="label-qr" />
              <div className="mono text-[13px]">{l.code}</div>
              <div className="text-[9px] leading-tight text-[#5A7078]">Scan to see where this food came from</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

// Fits both Letter (8.5 × 11 in.) and A4 (8.27 × 11.69 in.): 0.4 in. margins, 4 columns × 5 rows of
// 1.85 × 2 in. (4.7 × 5.1 cm) stickers, a 7.4 × 10 in. grid centred on the page, one page per 20 labels.
const PRINT_CSS = `
.label-qr { width: 104px; height: 104px; }
.label-sheet + .label-sheet { margin-top: 0.5rem; }
@media print {
  @page { margin: 0.4in; }
  .label-sheet { display: grid; grid-template-columns: repeat(4, 1.85in); grid-auto-rows: 2in; gap: 0; justify-content: center; break-after: page; }
  .label-sheet + .label-sheet { margin-top: 0; }
  .label-sheet:last-child { break-after: auto; }
  .label-cell { border-radius: 0; border-width: 0.5pt; padding: 0.08in; }
  .label-qr { width: 1.25in; height: 1.25in; }
}
`
