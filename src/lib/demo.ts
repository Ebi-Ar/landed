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
    text: 'Browse the map, order Marc’s catch of the day for pickup at the wharf and follow the order as he confirms it.',
  },
  {
    key: 'marc',
    email: 'marc@example.com',
    next: '/sell',
    role: 'Fisher',
    name: 'Marc Leblanc',
    text: 'Lobster from August to October, snow crab in spring, smelt in winter. Check today’s fair price, list a batch with a label and handle orders.',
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

/** The label on Marc's catch, shown on the home page. Its batch keeps this id all year while the catch follows the seasons. */
export const EXAMPLE_LABEL = { code: 'LR-8F3K2Q', batchId: '30000000-0000-4000-8000-000000000001' } as const

export const SAMPLE_LABELS = [
  { code: 'LR-8F3K2Q', text: 'A real label on Marc’s latest catch', tone: 'kelp' },
  { code: 'LR-0X4K8L', text: 'A real label that someone copied', tone: 'warn' },
  { code: 'LR-QQ7Z2W', text: 'A made-up label', tone: 'bad' },
] as const
