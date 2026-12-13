const eur = new Intl.NumberFormat('et-EE', { style: 'currency', currency: 'EUR' })
const eur0 = new Intl.NumberFormat('et-EE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })
const num = new Intl.NumberFormat('et-EE', { maximumFractionDigits: 2 })
const dateFmt = new Intl.DateTimeFormat('et-EE', { day: 'numeric', month: 'short', year: 'numeric' })
const dateTimeFmt = new Intl.DateTimeFormat('et-EE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

const dash = '–'

export const money = (v: number | null | undefined) => (v == null || !isFinite(v) ? dash : eur.format(v))
export const money0 = (v: number | null | undefined) => (v == null || !isFinite(v) ? dash : eur0.format(v))
export const n = (v: number | null | undefined, digits = 2) =>
  v == null || !isFinite(v) ? dash : new Intl.NumberFormat('et-EE', { maximumFractionDigits: digits }).format(v)
export const int = (v: number | null | undefined) => (v == null ? dash : num.format(Math.round(v)))
export const pct = (v: number | null | undefined, digits = 1) =>
  v == null || !isFinite(v) ? dash : `${(v * 100).toFixed(digits).replace('.', ',')}%`
export const date = (s: string | null | undefined) => (s ? dateFmt.format(new Date(s)) : dash)
export const dateTime = (s: string | null | undefined) => (s ? dateTimeFmt.format(new Date(s)) : dash)

/** Positiivne / negatiivne majandusnäitaja värviga. */
export const signClass = (v: number | null | undefined) =>
  v == null ? '' : v > 0 ? 'text-pos dark:text-pos-dark' : v < 0 ? 'text-neg dark:text-neg-dark' : ''

export const toNum = (s: string) => {
  const v = parseFloat(s.replace(',', '.'))
  return isFinite(v) ? v : 0
}
