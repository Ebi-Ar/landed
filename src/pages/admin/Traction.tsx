import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Copy } from 'lucide-react'
import { Chips, ErrorNote, Loading } from '@/components/ui'
import { money } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { useToast } from '@/lib/toast'

interface Traction {
  today: string
  days: number
  tracking_since: string | null
  daily: Array<{ day: string; visitors: number; views: number; signups: number }>
  visitors: { today: number; week: number; period: number; all: number; views_period: number; mobile_share: number | null }
  people: { accounts: number; accounts_period: number; sellers: number; sellers_approved: number; sellers_period: number; buyers: number }
  activity: { orders: number; orders_picked_up: number; sales_value: number; label_scans: number; price_reports: number; messages: number }
  sources: Array<{ name: string; visitors: number }>
  pages: Array<{ path: string; views: number; visitors: number }>
}

type Period = '7' | '30' | '90'

const n = (v: number) => v.toLocaleString('en-CA')
const dayText = (d: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) =>
  new Date(d + 'T12:00:00').toLocaleDateString('en-CA', opts)

/** Friendly names for where visits came from. */
function sourceName(s: string) {
  if (s === 'direct') return 'Typed or shared directly'
  if (s === 'label scan') return 'Scanned a Local Root label'
  if (/facebook\.com$|^fb\.me$/.test(s)) return 'Facebook'
  if (/instagram\.com$/.test(s)) return 'Instagram'
  if (/^google\./.test(s)) return 'Google'
  if (/^(t\.co|x\.com|twitter\.com)$/.test(s)) return 'X'
  if (/linkedin\.com$|^lnkd\.in$/.test(s)) return 'LinkedIn'
  return s
}

const PAGE_NAMES: Record<string, string> = {
  '/': 'Home page',
  '/shop': 'Shop',
  '/prices': 'Market prices',
  '/pricing': 'Pricing',
  '/try': 'Try Local Root',
  '/sellers': 'For sellers',
  '/signup': 'Sign up',
  '/signin': 'Sign in',
  '/l/:code': 'Label pages (QR scans)',
  '/verify': 'Check a label',
  '/about': 'About',
  '/contact': 'Contact',
  '/sell': 'Seller dashboard',
  '/orders': 'Orders',
}

/** Admin → Traction: real visitors, sign-ups and activity, for the team and for judges. */
export default function TractionTab() {
  const toast = useToast()
  const [period, setPeriod] = useState<Period>('30')
  const q = useQuery({
    queryKey: ['admin', 'traction', period],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_traction', { p_days: Number(period) })
      if (error) throw error
      return data as Traction
    },
    refetchInterval: 60_000,
  })
  const t = q.data
  const cumulative = useMemo(() => {
    if (!t) return []
    const before = t.people.accounts - t.daily.reduce((a, d) => a + d.signups, 0)
    let run = before
    return t.daily.map((d) => ({ day: d.day, accounts: (run += d.signups) }))
  }, [t])

  if (q.isLoading) return <Loading />
  if (q.error) return <ErrorNote error={q.error} />
  if (!t) return null

  const since = t.tracking_since ? dayText(t.tracking_since, { month: 'long', day: 'numeric', year: 'numeric' }) : null
  const summary = [
    `Local Root traction${since ? ` (visits counted since ${since})` : ''}:`,
    `${n(t.visitors.period)} visits in the last ${t.days} days (${n(t.visitors.all)} in total)`,
    `${n(t.people.accounts)} accounts: ${n(t.people.buyers)} buyers and ${n(t.people.sellers)} sellers (${n(t.people.sellers_approved)} approved)`,
    `${n(t.activity.orders)} orders, ${n(t.activity.orders_picked_up)} picked up (${money(t.activity.sales_value)})`,
    `${n(t.activity.label_scans)} label scans and ${n(t.activity.price_reports)} price reports`,
  ].join('\n')

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Chips<Period>
          label="Period"
          value={period}
          onChange={setPeriod}
          options={[
            ['7', 'Last 7 days'],
            ['30', 'Last 30 days'],
            ['90', 'Last 90 days'],
          ]}
        />
        <button
          type="button"
          className="btn alt sm w-fit!"
          onClick={() => navigator.clipboard.writeText(summary).then(() => toast('Summary copied'), () => toast('Couldn’t copy'))}
        >
          <Copy /> Copy summary
        </button>
      </div>

      <section aria-label="Headline numbers" className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
        <Tile label={`Visits, last ${t.days} days`} value={t.visitors.period} note={`${n(t.visitors.today)} today · ${n(t.visitors.all)} in total`} />
        <Tile label="Accounts" value={t.people.accounts} note={`+${n(t.people.accounts_period)} in the last ${t.days} days`} />
        <Tile label="Sellers" value={t.people.sellers} note={`${n(t.people.sellers_approved)} approved · ${n(t.people.buyers)} buyers`} />
        <Tile label="Orders" value={t.activity.orders} note={`${n(t.activity.orders_picked_up)} picked up · ${money(t.activity.sales_value)}`} />
        <Tile label="Label scans" value={t.activity.label_scans} note="Of real sellers’ labels" />
        <Tile label="Price reports" value={t.activity.price_reports} note={`${n(t.activity.messages)} contact messages`} />
      </section>

      <div className="card">
        <h2>Visits per day</h2>
        <p className="small m-0">
          Each person counts once a day.{t.visitors.mobile_share != null ? ` ${t.visitors.mobile_share}% on phones.` : ''}
        </p>
        <DailyVisits data={t.daily} />
      </div>

      <div className="card">
        <h2>Accounts over time</h2>
        <p className="small m-0">Real buyers and sellers. Example accounts and the Local Root team aren’t counted.</p>
        <Accounts data={cumulative} />
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="card">
          <h2>Where visits come from</h2>
          <RankList rows={t.sources.map((s) => ({ name: sourceName(s.name), value: s.visitors }))} empty="No visits yet." unit="visits" />
          <p className="small m-0">
            Add <code>?ref=</code> to a link to see it here, e.g. <code>localroot.ca/?ref=apex</code>.
          </p>
        </div>
        <div className="card">
          <h2>Most-viewed pages</h2>
          <RankList rows={t.pages.map((p) => ({ name: PAGE_NAMES[p.path] ?? p.path, value: p.views }))} empty="No page views yet." unit="views" />
        </div>
      </div>

      <details className="card">
        <summary className="cursor-pointer font-semibold">Daily numbers as a table</summary>
        <div className="overflow-x-auto">
          <table className="w-full text-[14px] tabular-nums">
            <thead>
              <tr className="text-left text-muted">
                <th className="py-1.5 font-semibold">Day</th>
                <th className="py-1.5 text-right font-semibold">Visits</th>
                <th className="py-1.5 text-right font-semibold">Page views</th>
                <th className="py-1.5 text-right font-semibold">New accounts</th>
              </tr>
            </thead>
            <tbody>
              {[...t.daily].reverse().map((d) => (
                <tr key={d.day} className="border-t border-line">
                  <td className="py-1.5">{dayText(d.day, { weekday: 'short', month: 'short', day: 'numeric' })}</td>
                  <td className="py-1.5 text-right">{n(d.visitors)}</td>
                  <td className="py-1.5 text-right">{n(d.views)}</td>
                  <td className="py-1.5 text-right">{n(d.signups)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <p className="small m-0">
        {since ? `Visits are counted since ${since}, on the live site only. ` : 'Visits are counted on the live site only, starting with the first visit. '}
        No cookies, and network addresses are never stored. Bots, previews and the Local Root team’s own visits aren’t counted.
      </p>
    </div>
  )
}

function Tile({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <div className="card gap-1!">
      <span className="small">{label}</span>
      <span className="font-sans text-[30px] leading-tight font-semibold">{n(value)}</span>
      <span className="small">{note}</span>
    </div>
  )
}

const axisTick = { fontSize: 11, fill: 'var(--muted)' }
const tooltipStyle = { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10, fontSize: 12, color: 'var(--ink)' }

function DailyVisits({ data }: { data: Traction['daily'] }) {
  const total = data.reduce((a, d) => a + d.visitors, 0)
  return (
    <div role="img" aria-label={`Visits per day over the last ${data.length} days, ${total} in all. The table below has each day.`}>
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(d: string) => dayText(d)} minTickGap={24} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} tick={axisTick} />
          <Tooltip
            cursor={{ fill: 'var(--surface-2)' }}
            contentStyle={tooltipStyle}
            labelFormatter={(d) => dayText(String(d), { weekday: 'long', month: 'short', day: 'numeric' })}
            formatter={(v, name) => [n(Number(v)), name === 'visitors' ? 'Visits' : String(name)]}
          />
          <Bar dataKey="visitors" fill="var(--kelp)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function Accounts({ data }: { data: Array<{ day: string; accounts: number }> }) {
  const last = data.at(-1)?.accounts ?? 0
  return (
    <div role="img" aria-label={`Real accounts over time, ${last} today.`}>
      <ResponsiveContainer width="100%" height={180}>
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tick={axisTick} tickFormatter={(d: string) => dayText(d)} minTickGap={24} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} tick={axisTick} domain={[0, 'auto']} />
          <Tooltip
            contentStyle={tooltipStyle}
            labelFormatter={(d) => dayText(String(d), { weekday: 'long', month: 'short', day: 'numeric' })}
            formatter={(v) => [n(Number(v)), 'Accounts']}
          />
          <Area dataKey="accounts" type="stepAfter" stroke="none" fill="var(--tide)" fillOpacity={0.1} isAnimationActive={false} />
          <Line dataKey="accounts" type="stepAfter" stroke="var(--tide)" strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

function RankList({ rows, empty, unit }: { rows: Array<{ name: string; value: number }>; empty: string; unit: string }) {
  if (!rows.length) return <p className="sub m-0!">{empty}</p>
  const max = Math.max(...rows.map((r) => r.value), 1)
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {rows.map((r) => (
        <li key={r.name} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-[14.5px]">
            <span className="min-w-0 truncate">{r.name}</span>
            <span className="tabular-nums text-muted">
              {n(r.value)} {unit}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-surface-2" aria-hidden>
            <div className="h-1.5 rounded-full bg-kelp" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  )
}
