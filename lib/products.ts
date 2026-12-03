export type BillingInterval = 'month' | 'year'

export const PRO_PLANS = {
  monthly: {
    id: 'nota-pro-monthly',
    name: 'Nota Pro Bulanan',
    description: 'Akses Nota Pro dengan perpanjangan bulanan.',
    interval: 'month',
    amount: 20_000,
    currency: 'idr',
  },
  yearly: {
    id: 'nota-pro-yearly',
    name: 'Nota Pro Tahunan',
    description: 'Akses Nota Pro dengan perpanjangan tahunan.',
    interval: 'year',
    amount: 220_000,
    currency: 'idr',
  },
} as const satisfies Record<string, {
  id: string
  name: string
  description: string
  interval: BillingInterval
  amount: number
  currency: 'idr'
}>
