import type { Company, CompanySettings, Ingredient, RecipeVersion } from './types'

// Tariifide vaikeväärtused on ligikaudsed näidised – iga ettevõte peab need
// oma elektri- ja võrgulepingu järgi seadetes üle kontrollima.
export const DEFAULT_SETTINGS: CompanySettings = {
  bayes_m: 5,
  oven_kw: 2.0,
  default_simulations: 10000,
  default_max_loss: 0.2,
  tariff: {
    package: 'spot',
    fixed_price: 0.15,
    seller_margin: 0.005,
    network_day: 0.06,
    network_night: 0.035,
    renewable_fee: 0.0084,
    excise: 0.0021,
    vat: 0.24,
  },
}

export function settingsOf(c: Company | null): CompanySettings {
  const s = c?.settings ?? {}
  return { ...DEFAULT_SETTINGS, ...s, tariff: { ...DEFAULT_SETTINGS.tariff, ...(s.tariff ?? {}) } }
}

/** Sama valem mis backendis: (tooraine + energia + muu) / partii suurus + pakend. */
export function unitCost(r: RecipeVersion, ingredients: Ingredient[]): number {
  const raw = ingredients.filter((i) => i.recipe_version_id === r.id).reduce((s, i) => s + Number(i.cost), 0)
  if (r.batch_yield <= 0) return 0
  return (raw + Number(r.energy_cost_batch) + Number(r.other_cost_batch)) / r.batch_yield + Number(r.packaging_cost_unit)
}

export function unitEconomics(price: number, cost: number) {
  const profit = price - cost
  return {
    cost,
    profit,
    margin: price > 0 ? profit / price : null,
    markup: cost > 0 ? profit / cost : null,
  }
}
