import type { ReactNode } from 'react'
import { productGlyph } from '@/components/ProductIcon'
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
 * A drawn map of the coast (land, roads, the bay) for the calm look's public
 * pages. It's an illustration, not the live map: the real one is on Shop.
 * The drawing covers its box (it crops rather than stretches), so keep pins
 * away from the edges. Coordinates are in an 860 × 640 frame.
 */
export function CoastMap({
  pins = [],
  label,
  className,
  children,
  drawing,
  bayName = 'SHEDIAC BAY',
}: {
  pins?: CoastPin[]
  label?: string
  className?: string
  children?: ReactNode
  /** More SVG, drawn over the land and sea but under the pins (same 860 × 640 frame). */
  drawing?: ReactNode
  bayName?: string
}) {
  return (
    <div className={cn('relative overflow-hidden bg-[#eaefe6]', className)}>
      <svg viewBox="0 0 860 640" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
        <rect width="860" height="640" fill="#eaefe6" />
        <g fill="#d5e6ca">
          <path d="M40,90 C90,40 210,50 250,100 C290,150 220,200 150,190 C80,180 0,140 40,90 Z" />
          <path d="M120,400 C170,360 280,380 300,430 C320,480 240,520 170,505 C100,490 70,440 120,400 Z" />
        </g>
        <g fill="none" stroke="#ffffff" strokeWidth="6" strokeLinecap="round">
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
        {drawing}
        {pins.map((p, i) => (
          <g key={i} transform={`translate(${p.x},${p.y})`}>
            {p.selected && <circle r="38" fill="#1d6b45" fillOpacity="0.18" />}
            <circle cy="3" r={p.selected ? 26 : 22} fill="#13211c" fillOpacity="0.16" />
            <path d={p.selected ? 'M-8,19 L0,32 L8,19 Z' : 'M-6,16 L0,27 L6,16 Z'} fill={p.selected ? '#1d6b45' : '#ffffff'} />
            <circle r={p.selected ? 26 : 22} fill={p.selected ? '#1d6b45' : '#ffffff'} stroke={p.selected ? '#ffffff' : p.open ? '#1d6b45' : 'none'} strokeWidth="3" />
            <svg
              x={p.selected ? -13 : -12}
              y={p.selected ? -13 : -12}
              width={p.selected ? 26 : 24}
              height={p.selected ? 26 : 24}
              viewBox="0 0 24 24"
              fill="none"
              stroke={p.selected ? '#ffffff' : '#13211c'}
              color={p.selected ? '#ffffff' : '#13211c'}
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              dangerouslySetInnerHTML={{ __html: productGlyph(p.icon) ?? productGlyph('fish')! }}
            />
          </g>
        ))}
      </svg>
      {children}
    </div>
  )
}
