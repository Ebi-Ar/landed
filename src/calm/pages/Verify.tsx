import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ChevronRight, CircleX, ScanLine, ShieldCheck } from 'lucide-react'
import { QrScanner } from '@/components/QrScanner'
import { Sheet } from '@/components/Sheet'
import { SAMPLE_LABELS } from '@/lib/demo'
import { normalizeCode } from '@/lib/labels'
import { useTitle } from '@/lib/title'
import { useToast } from '@/lib/toast'
import { ExampleLabel } from '../ExampleLabel'

const ICON = { kelp: ShieldCheck, warn: AlertTriangle, bad: CircleX }
const SAMPLES = SAMPLE_LABELS.map((l) => ({ ...l, Icon: ICON[l.tone] }))

const WRONG = [
  { code: 'LR-0X4K8L', tone: 'warn', Icon: AlertTriangle, title: 'This label may have been copied', text: 'It’s a real code, but it was scanned on too many phones, too far from where it was sold. Ask the seller before you buy.' },
  { code: 'LR-QQ7Z2W', tone: 'bad', Icon: CircleX, title: 'We never issued this code', text: 'Somebody made it up. The food may not be what the label says.' },
] as const

/** Check a label: type the code or scan it, or try a sample. */
export default function Verify() {
  useTitle('Check a label')
  const [code, setCode] = useState('')
  const [scan, setScan] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()
  const go = (raw: string) => {
    const c = normalizeCode(raw)
    if (!c) return toast('Type a label code first')
    navigate(`/l/${encodeURIComponent(c)}`)
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5 px-1">
          <h1 className="text-[32px]! lg:text-[40px]!">Is it really local?</h1>
          <p className="m-0 text-[16px] text-muted">Scan the Local Root label on a box, bag or menu, or type its code, to see who caught or grew it.</p>
        </div>
        <form
          className="flex flex-col gap-3 rounded-[30px] bg-surface p-5 sm:p-7"
          onSubmit={(e) => {
            e.preventDefault()
            go(code)
          }}
        >
          <label className="field" htmlFor="code">
            Label code
            <input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="LR-8F3K2Q" autoComplete="off" autoCapitalize="characters" spellCheck={false} className="mono" />
          </label>
          <button className="btn" type="submit">
            Check this label
          </button>
          <button className="btn alt" type="button" onClick={() => setScan(true)}>
            <ScanLine /> Scan with camera
          </button>
          <p className="small m-0">Your phone’s normal camera works too: it opens the label page directly.</p>
        </form>

        <h2 className="mt-2 px-1 text-[20px]!">Try a sample label</h2>
        <div className="flex flex-col gap-2">
          {SAMPLES.map(({ code: c, text, tone, Icon }) => (
            <button key={c} type="button" onClick={() => go(c)} className="flex w-full items-center gap-4 rounded-[22px] bg-surface p-4 text-left hover:shadow-[inset_0_0_0_1px_var(--color-line-strong)]">
              <span className="grid size-12 flex-none place-items-center rounded-[16px]" style={{ background: `var(--${tone}-soft)`, color: `var(--${tone})` }}>
                <Icon className="size-6" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="mono text-[16px]">{c}</b>
                <span className="small">{text}</span>
              </span>
              <ChevronRight className="size-5 flex-none text-muted" />
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-4 lg:pt-[92px]">
        <div className="flex flex-col gap-4 rounded-[30px] bg-[#13211c] p-5 sm:p-7">
          <b className="text-[17px] font-semibold text-white">What a real label shows</b>
          <ExampleLabel className="shadow-none!" />
        </div>
        <div className="flex flex-col gap-3 rounded-[30px] bg-surface p-5 sm:p-7">
          <b className="text-[17px] font-semibold">When something is wrong</b>
          <p className="m-0 text-[15px] text-muted">Each label is a one-time code. If it’s been copied, or it’s a code we never issued, you see a warning instead.</p>
          {WRONG.map(({ code: c, tone, Icon, title, text }) => (
            <button key={c} type="button" onClick={() => go(c)} className="flex w-full items-start gap-3 rounded-[20px] p-4 text-left" style={{ background: `var(--${tone}-soft)` }}>
              <Icon className="mt-0.5 size-5 flex-none" style={{ color: `var(--${tone})` }} />
              <span className="flex flex-col gap-0.5">
                <b className="text-[15.5px] font-semibold">{title}</b>
                <span className="text-[14.5px] text-ink/80">{text}</span>
                <span className="mono mt-1 text-[13px] text-muted">{c}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <Sheet open={scan} onClose={() => setScan(false)} label="Scan a label">
        <h2>Scan a Local Root label</h2>
        {scan && (
          <QrScanner
            onResult={(text) => {
              setScan(false)
              go(text)
            }}
          />
        )}
      </Sheet>
    </div>
  )
}
