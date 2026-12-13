export interface Company {
  id: string
  name: string
  description: string | null
  settings: Partial<CompanySettings>
  role?: 'owner' | 'member'
}

export interface Tariff {
  package: 'spot' | 'fixed'
  fixed_price: number
  seller_margin: number
  network_day: number
  network_night: number
  renewable_fee: number
  excise: number
  vat: number
}

export interface CompanySettings {
  bayes_m: number
  oven_kw: number
  default_simulations: number
  default_max_loss: number
  tariff: Tariff
}

export interface Product {
  id: string
  company_id: string
  name: string
  description: string | null
  sale_price: number
  archived: boolean
  feedback_token: string
  is_demo: boolean
  created_at: string
}

export interface RecipeVersion {
  id: string
  company_id: string
  product_id: string
  version_no: number
  notes: string | null
  batch_yield: number
  packaging_cost_unit: number
  energy_cost_batch: number
  other_cost_batch: number
  is_current: boolean
  created_at: string
}

export interface Ingredient {
  id: string
  company_id: string
  recipe_version_id: string
  name: string
  quantity: number
  unit: string
  cost: number
}

export interface Batch {
  id: string
  company_id: string
  product_id: string
  recipe_version_id: string | null
  event_id: string | null
  batch_code: string
  produced_on: string
  quantity: number
  energy_kwh: number | null
  energy_cost: number | null
  notes: string | null
  feedback_token: string
  is_demo: boolean
}

export interface EventRow {
  id: string
  company_id: string
  name: string
  event_date: string
  location: string | null
  participation_fee: number
  transport_cost: number
  other_fixed_costs: number
  status: 'planned' | 'done' | 'cancelled'
  notes: string | null
  is_demo: boolean
}

export interface EventProduct {
  id: string
  company_id: string
  event_id: string
  product_id: string
  planned_quantity: number
  sale_price: number
  unit_cost: number
  salvage_value: number
  demand_low: number
  demand_mode: number
  demand_high: number
}

export interface Sale {
  id: string
  company_id: string
  event_id: string
  product_id: string
  produced_qty: number
  sold_qty: number
  unsold_qty: number
  revenue: number
  sold_out: boolean
  is_demo: boolean
}

export interface Expense {
  id: string
  company_id: string
  event_id: string | null
  category: 'osalustasu' | 'transport' | 'tooraine' | 'pakend' | 'energia' | 'muu'
  amount: number
  description: string | null
  spent_on: string
  is_demo: boolean
}

export interface Describe {
  n: number
  mean: number | null
  median: number | null
  std: number | null
  ci: [number, number] | null
  distribution: Record<string, number>
  low_data: boolean
  message: string | null
  label?: string
}

export interface SimSummary {
  n: number
  expected_profit: number
  expected_profit_se: number
  median_profit: number
  std_profit: number
  p_loss: number
  p_loss_se: number
  p_target: number
  p5: number
  p95: number
  mean_sold: number
  mean_unsold: number
  p_sellout: number
  expected_lost_sales: number
  var: number
  cvar: number
  alpha: number
  min_profit: number
  max_profit: number
}

export interface StrategyResult {
  feasible: boolean
  strategy: string
  q?: number
  expected_profit?: number
  p_loss?: number
  range?: [number, number]
  candidates_evaluated?: number
  reason?: string
  notes: string[]
  warnings?: string[]
}

export interface SimulationResult {
  seed: number
  n_simulations: number
  elapsed_ms: number
  summary: SimSummary
  strategies: Record<'conservative' | 'balanced' | 'aggressive', StrategyResult>
  strategy: string
  strategy_label: string
  recommended: SimSummary | null
  newsvendor: { critical_ratio: number; q: number }
  saved_id?: string
  charts: {
    profit_hist: { x: number[]; p: number[]; width: number }
    recommended_profit_hist: { x: number[]; p: number[]; width: number }
    demand_hist: { x: number[]; p: number[]; theoretical: number[] | null }
    cdf: { x: number[]; p: number[] }
    curve: { q: number[]; expected_profit: number[]; std_profit: number[]; p_loss: number[]; p_target: number[] }
    pareto: number[]
    heatmap: { price_change: string[]; demand_change: string[]; expected_profit: number[][]; q: number }
  }
}

export interface Breakeven {
  fixed_costs: number
  production_cost: number
  required_capital: number
  total_cost: number
  total_units: number
  max_revenue: number
  max_profit: number
  roi_max: number | null
  break_even_revenue: number
  break_even_units: number | null
  min_sell_share: number | null
  break_even_reachable: boolean
  break_even_units_contribution: number | null
  chart: { sold_share: number[]; units: number[]; revenue: number[]; cost: number[]; profit: number[] }
}
