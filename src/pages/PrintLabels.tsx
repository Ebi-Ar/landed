import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { Printer } from 'lucide-react'
import { LogoMark } from '@/components/Logo'
import { ErrorNote, Loading } from '@/components/ui'
import { cn } from '@/lib/cn'
import { LABEL_SIZES, labelUrl, type LabelSize } from '@/lib/labels'
import { supabase } from '@/lib/supabase'
import { useTitle } from '@/lib/title'

/**
 * Printable pages of QR labels for one set, on Letter or A4, with dashed cut
 * lines: small (20 a page, 4 × 5) or large (6 a page, 2 × 3). A set opens in the
 * size it was made in and can be switched. Sellers print their own sets; admins
 * can print any. Each QR points to /l/<code> and nothing else. Row-level
 * security keeps a seller to their own sets.
 */
export default function PrintLabels({ forAdmin = false }: { forAdmin?: boolean }) {
  useTitle('Print labels')
  const { rollId } = useParams()
  const [blankOnly, setBlankOnly] = useState(true)
  const [pickedSize, setPickedSize] = useState<LabelSize | null>(null)
  const q = useQuery({
    queryKey: ['label-set', rollId],
    queryFn: async () => {
      const roll = await supabase.from('label_rolls').select('*, sellers(display_name)').eq('id', rollId!).single()
      if (roll.error) throw roll.error
      const labels = await supabase.from('labels').select('code, status, batch_id').eq('roll_id', rollId!).order('code')
      if (labels.error) throw labels.error
      return {
        roll: roll.data as { size: number; issued_at: string; print_size: LabelSize | null; sellers: { display_name: string } | null },
        labels: labels.data as Array<{ code: string; status: string; batch_id: string | null }>,
      }
    },
  })
  if (q.isLoading) return <div className="p-4"><Loading /></div>
  if (q.error) return <div className="p-4"><ErrorNote error={q.error} /></div>
  const labels = q.data!.labels.filter((l) => !blankOnly || (l.status === 'blank' && !l.batch_id))
  const seller = q.data!.roll.sellers?.display_name ?? 'Seller'
  const size = pickedSize ?? q.data!.roll.print_size ?? 'small'
  const spec = LABEL_SIZES[size]
  const sheets: (typeof labels)[] = []
  for (let i = 0; i < labels.length; i += spec.perPage) sheets.push(labels.slice(i, i + spec.perPage))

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
              {sheets.length > 1 ? ` on ${sheets.length} pages` : ''}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="seg" role="group" aria-label="Label size">
              {(Object.keys(LABEL_SIZES) as LabelSize[]).map((k) => (
                <button key={k} type="button" aria-pressed={size === k} onClick={() => setPickedSize(k)}>
                  {LABEL_SIZES[k].name} · {LABEL_SIZES[k].perPage} a page
                </button>
              ))}
            </div>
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
            Check the size: each {spec.name.toLowerCase()} sticker should be <b>{spec.sticker}</b>, with a QR code <b>{spec.qr}</b> wide. If they came out smaller,
            the printer shrank them: print again at 100%.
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
        <div key={i} className={cn('label-sheet grid gap-2', size, size === 'large' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 sm:grid-cols-4')}>
          {sheet.map((l) => (
            <div key={l.code} className="label-cell flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-[#9fb3b8] p-2 text-center">
              <div className="label-brand flex items-center gap-1 font-bold">
                <LogoMark size={size === 'large' ? 20 : 14} /> Local Root
              </div>
              <QRCodeSVG value={labelUrl(l.code)} size={size === 'large' ? 240 : 120} level="M" marginSize={1} fgColor="#0F2A33" className="label-qr" />
              <div className="label-code mono">{l.code}</div>
              <div className="label-tag leading-tight text-[#5A7078]">Scan to see where this food came from</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

// Fits both Letter (8.5 × 11 in.) and A4 (8.27 × 11.69 in.) at 100%, with 0.4 in. margins: a grid at most
// 7.4 × 10.05 in., centred, one page per sheet of labels.
//   small: 4 × 5 of 1.85 × 2 in. (4.7 × 5.1 cm) stickers, QR 1.25 in. (3.2 cm)
//   large: 2 × 3 of 3.7 × 3.35 in. (9.4 × 8.5 cm) stickers, QR 2.35 in. (6 cm)
const PRINT_CSS = `
.label-brand { font-size: 11px; }
.label-code { font-size: 13px; }
.label-tag { font-size: 9px; }
.label-qr { width: 104px; height: 104px; }
.label-sheet.large .label-brand { font-size: 15px; }
.label-sheet.large .label-code { font-size: 20px; }
.label-sheet.large .label-tag { font-size: 12px; }
.label-sheet.large .label-qr { width: 200px; height: 200px; }
.label-sheet + .label-sheet { margin-top: 0.5rem; }
@media print {
  @page { margin: 0.4in; }
  .label-sheet { display: grid; gap: 0; justify-content: center; break-after: page; }
  .label-sheet.small { grid-template-columns: repeat(4, 1.85in); grid-auto-rows: 2in; }
  .label-sheet.large { grid-template-columns: repeat(2, 3.7in); grid-auto-rows: 3.35in; }
  .label-sheet + .label-sheet { margin-top: 0; }
  .label-sheet:last-child { break-after: auto; }
  .label-cell { border-radius: 0; border-width: 0.5pt; padding: 0.08in; }
  .label-sheet.small .label-qr { width: 1.25in; height: 1.25in; }
  .label-sheet.large .label-qr { width: 2.35in; height: 2.35in; }
  .label-sheet.large .label-brand { font-size: 14pt; }
  .label-sheet.large .label-code { font-size: 18pt; }
  .label-sheet.large .label-tag { font-size: 10pt; }
}
`
