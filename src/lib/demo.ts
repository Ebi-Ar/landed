/** Shared demo accounts from supabase/seed. Sample data only; reset every morning. */
export const DEMO_PASSWORD = 'landed-demo'
export const showDemo = (import.meta.env.VITE_DEMO_LOGINS ?? 'true') !== 'false'

export const DEMO_ACCOUNTS = [
  {
    key: 'buyer',
    email: 'buyer@example.com',
    next: '/shop',
    role: 'Buyer',
    name: 'Sam Gallant',
    text: 'Browse the map, order lobster for pickup at the wharf and follow the order as the seller confirms it.',
  },
  {
    key: 'marc',
    email: 'marc@example.com',
    next: '/sell',
    role: 'Fisher',
    name: 'Marc Leblanc',
    text: 'Switch “At the wharf now” on, check today’s fair price, list a new batch with a label and handle orders.',
  },
  {
    key: 'lise',
    email: 'lise@example.com',
    next: '/sell',
    role: 'Farmer',
    name: 'Lise Ouellette',
    text: 'Sell vegetables from the farm stand and at the market, and see how harvest listings are checked.',
  },
] as const

export const SAMPLE_LABELS = [
  { code: 'LD-8F3K2Q', text: 'A real label on today’s lobster', tone: 'kelp' },
  { code: 'LD-0X4K8L', text: 'A real label that someone copied', tone: 'warn' },
  { code: 'LD-QQ7Z2W', text: 'A made-up label', tone: 'bad' },
] as const
