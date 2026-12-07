import { useId, type ReactNode } from 'react'
import { PRODUCT_ICON_PATHS } from '@/components/ProductIcon'
import { cn } from '@/lib/cn'

export interface CoastPin {
  x: number
  y: number
  /** A product icon name (products.icon). */
  icon: string
  /** The seller is there now: a green ring. */
  open?: boolean
  /** The pin being talked about: green, with a halo. */
  selected?: boolean
}

/**
 * A drawn map of the coast (fields, roads, the bay) for the calm look's public
 * pages. It's an illustration, not the live map: the real one is on Shop.
 * The drawing covers its box (it crops rather than stretches), so keep pins
 * away from the edges. Coordinates are in an 860 × 640 frame.
 */
export function CoastMap({ pins = [], label, className, children, bayName = 'SHEDIAC BAY' }: { pins?: CoastPin[]; label?: string; className?: string; children?: ReactNode; bayName?: string }) {
  const raw = useId()
  const id = 'fields' + raw.replace(/[^a-zA-Z0-9]/g, '')
  return (
    <div className={cn('relative overflow-hidden bg-[#dfe8da]', className)}>
      <svg viewBox="0 0 860 640" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
        <defs>
          <pattern id={id} width="250" height="200" patternUnits="userSpaceOnUse" patternTransform="rotate(-16)">
            <rect width="250" height="200" fill="#eef2ea" />
            <rect x="4" y="4" width="118" height="92" rx="5" fill="#a9c695" />
            <rect x="128" y="4" width="118" height="92" rx="5" fill="#c2d8ad" />
            <rect x="4" y="104" width="118" height="92" rx="5" fill="#94b882" />
            <rect x="128" y="104" width="118" height="92" rx="5" fill="#b4cf9f" />
            <path d="M4,18h118M4,32h118M4,46h118M4,60h118M4,74h118M128,118h118M128,132h118M128,146h118M128,160h118M128,174h118" stroke="#ffffff" strokeOpacity="0.22" />
          </pattern>
        </defs>
        <rect width="860" height="640" fill={`url(#${id})`} />
        <g fill="none" stroke="#f7f9f4" strokeWidth="6" strokeLinecap="round">
          <path d="M0,560 C160,500 300,420 420,360 S530,320 560,300" />
          <path d="M0,260 C140,250 280,230 400,190" />
          <path d="M160,640 C300,560 540,520 860,500" />
        </g>
        <path d="M400,0 H860 V460 C800,448 760,400 700,388 C640,376 610,320 560,300 C500,276 470,210 455,160 C440,110 430,60 400,0 Z" fill="#b5dbe3" stroke="#f3f6ef" strokeWidth="5" />
        <g fill="none" stroke="#9accd6" strokeWidth="1.6" strokeLinecap="round">
          <path d="M540,80 q9,-6 18,0 t18,0" />
          <path d="M700,160 q9,-6 18,0 t18,0" />
          <path d="M620,240 q9,-6 18,0 t18,0" />
          <path d="M760,320 q9,-6 18,0 t18,0" />
        </g>
        <text x="610" y="200" fontFamily="Geist, sans-serif" fontSize="13" fontWeight="600" letterSpacing="3" fill="#3f7c89">
          {bayName}
        </text>
        {pins.map((p, i) => (
          <g key={i} transform={`translate(${p.x},${p.y})`}>
            {p.selected && <circle r="38" fill="#1d6b45" fillOpacity="0.18" />}
            <circle cy="3" r={p.selected ? 26 : 22} fill="#13211c" fillOpacity="0.16" />
            <path d={p.selected ? 'M-8,19 L0,32 L8,19 Z' : 'M-6,16 L0,27 L6,16 Z'} fill={p.selected ? '#1d6b45' : '#ffffff'} />
            <circle r={p.selected ? 26 : 22} fill={p.selected ? '#1d6b45' : '#ffffff'} stroke={p.selected ? '#ffffff' : p.open ? '#1d6b45' : 'none'} strokeWidth="3" />
            <svg x={p.selected ? -13 : -12} y={p.selected ? -13 : -12} width={p.selected ? 26 : 24} height={p.selected ? 26 : 24} viewBox="0 0 24 24" fill="none" stroke={p.selected ? '#ffffff' : '#13211c'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d={PRODUCT_ICON_PATHS[p.icon] ?? PRODUCT_ICON_PATHS.fish} />
            </svg>
          </g>
        ))}
      </svg>
      {children}
    </div>
  )
}
