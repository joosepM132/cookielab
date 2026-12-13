import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Chart, useChartColors } from '../components/Chart'
import { Alert, Badge, Button, Card, Details, Field, Formula, Input, NumberInput, PageHeader, Segmented, Select, Stat, Table, cx } from '../components/ui'
import { api } from '../lib/api'
import { useCompany } from '../lib/auth'
import { int, money, n, pct, signClass } from '../lib/format'
import { settingsOf } from '../lib/settings'
import { must, supabase } from '../lib/supabase'
import type { SimulationResult } from '../lib/types'

type Dist = 'triangular' | 'normal' | 'poisson' | 'empirical'
type Strategy = 'conservative' | 'balanced' | 'aggressive'

const STRATEGIES: { value: Strategy; label: string; desc: string }[] = [
  { value: 'conservative', label: 'Konservatiivne', desc: 'Väikseim kahjumirisk, mis veel saavutab kasumieesmärgi.' },
  { value: 'balanced', label: 'Tasakaalustatud', desc: 'Suurim oodatav kasum, kui kahjumirisk on lubatud piires.' },
  { value: 'aggressive', label: 'Agressiivne', desc: 'Suurim oodatav kasum, riski ei piirata (ainult eelarve ja võimekus).' },
]

interface Inputs {
  name: string
  quantity: number
  price: number
  unit_cost: number
  fixed_costs: number
  salvage: number
  distribution: Dist
  low: number
  mode: number
  high: number
  samples: number[]
  n_simulations: number
  fixSeed: boolean
  seed: number
  target_profit: number
  max_loss: number // %
  useBudget: boolean
  budget: number
  useCapacity: boolean
  capacity: number
  strategy: Strategy
}

interface DemandHistory { product_id: string; name: string; samples: number[]; censored: number; n: number; mean: number; usable: boolean }

export default function Simulation() {
  const company = useCompany()
  const settings = settingsOf(company)
  const c = useChartColors()
  const [params] = useSearchParams()
  const num = (k: string, d: number) => (params.get(k) != null ? Number(params.get(k)) : d)
  const [inp, setInp] = useState<Inputs>({
    name: params.get('name') ?? 'Uus simulatsioon',
    quantity: num('q', 80), price: num('p', 2), unit_cost: num('c', 0.45), fixed_costs: num('f', 20), salvage: num('s', 0),
    distribution: 'triangular', low: num('a', 30), mode: num('m', 60), high: num('b', 110), samples: [],
    n_simulations: settings.default_simulations, fixSeed: true, seed: 2026,
    target_profit: 30, max_loss: settings.default_max_loss * 100,
    useBudget: false, budget: 100, useCapacity: false, capacity: 200, strategy: 'balanced',
  })
  const [productId, setProductId] = useState(params.get('product') ?? '')
  const eventId = params.get('event')
  const [products, setProducts] = useState<{ id: string; name: string; sale_price: number }[]>([])
  const [history, setHistory] = useState<DemandHistory[]>([])
  const [res, setRes] = useState<SimulationResult | null>(null)
  const [lastBody, setLastBody] = useState<ReturnType<typeof body> | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [view, setView] = useState<'simple' | 'full'>('simple')

  useEffect(() => {
    Promise.resolve(supabase.from('products').select('id,name,sale_price').eq('company_id', company.id).eq('archived', false).order('name'))
      .then((r) => setProducts(must(r) as typeof products)).catch(() => {})
    api<{ demand_history: DemandHistory[] }>(`/api/companies/${company.id}/history`).then((h) => setHistory(h.demand_history)).catch(() => {})
  }, [company.id])

  const set = <K extends keyof Inputs>(k: K, v: Inputs[K]) => setInp((s) => ({ ...s, [k]: v }))
  const hist = history.find((h) => h.product_id === productId)

  function body(save: boolean) {
    return {
      name: inp.name, quantity: inp.quantity, price: inp.price, unit_cost: inp.unit_cost, fixed_costs: inp.fixed_costs, salvage: inp.salvage,
      demand: { distribution: inp.distribution, low: inp.low, mode: inp.mode, high: inp.high, samples: inp.distribution === 'empirical' ? hist?.samples ?? [] : [] },
      n_simulations: inp.n_simulations, seed: inp.fixSeed ? inp.seed : null,
      target_profit: inp.target_profit, max_loss_probability: inp.max_loss / 100,
      budget: inp.useBudget ? inp.budget : null, capacity: inp.useCapacity ? inp.capacity : null,
      strategy: inp.strategy, save, company_id: company.id, event_id: eventId, product_id: productId || null,
    }
  }

  async function run() {
    setBusy(true)
    setError(null)
    setSaved(null)
    try {
      const b = body(false)
      const r = await api<SimulationResult>('/api/simulate', { body: b })
      setRes(r)
      setLastBody(b)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    try {
      if (!res || !lastBody) return
      // Salvestatakse täpselt need sisendid ja see seeme, millega kuvatud tulemus arvutati
      const r = await api<SimulationResult>('/api/simulate', { body: { ...lastBody, seed: res.seed, save: true } })
      setSaved(r.saved_id ?? null)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const distInvalid = inp.distribution !== 'poisson' && inp.distribution !== 'empirical' && !(inp.low <= inp.mode && inp.mode <= inp.high)

  return (
    <>
      <PageHeader
        title="Monte Carlo simulatsioon"
        sub="Kui palju toota? Simulatsioon arvutab tuhandete juhuslike nõudlusstsenaariumide põhjal kasumi jaotuse ja leiab parima tootmiskoguse."
      />

      <div className="grid gap-4 xl:grid-cols-[340px_1fr]">
        {/* ---------- Sisendid ---------- */}
        <div className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          <Card title="Toode ja kulud">
            <div className="space-y-3">
              <Field label="Simulatsiooni nimi"><Input value={inp.name} onChange={(e) => set('name', e.target.value)} /></Field>
              <Field label="Toode (valikuline)">
                <Select value={productId} onChange={(e) => {
                  setProductId(e.target.value)
                  const p = products.find((x) => x.id === e.target.value)
                  if (p) set('price', Number(p.sale_price))
                }}>
                  <option value="">–</option>
                  {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Tootmiskogus Q (tk)"><NumberInput value={inp.quantity} onChange={(v) => set('quantity', Math.max(0, Math.round(v)))} min={0} /></Field>
                <Field label="Müügihind p (€)"><NumberInput value={inp.price} onChange={(v) => set('price', v)} min={0} /></Field>
                <Field label="Omahind c (€/tk)"><NumberInput value={inp.unit_cost} onChange={(v) => set('unit_cost', v)} min={0} /></Field>
                <Field label="Püsikulud F (€)"><NumberInput value={inp.fixed_costs} onChange={(v) => set('fixed_costs', v)} min={0} /></Field>
                <Field label="Jääkväärtus s (€/tk)" hint="Müümata toote väärtus (nt saab hiljem müüa)"><NumberInput value={inp.salvage} onChange={(v) => set('salvage', v)} min={0} /></Field>
              </div>
            </div>
          </Card>

          <Card title="Nõudluse hinnang">
            <div className="space-y-3">
              <Field label="Jaotus">
                <Select value={inp.distribution} onChange={(e) => set('distribution', e.target.value as Dist)}>
                  <option value="triangular">Kolmnurkjaotus (min / tõenäoline / max)</option>
                  <option value="normal">Kärbitud normaaljaotus</option>
                  <option value="poisson">Poissoni jaotus</option>
                  <option value="empirical">Empiiriline (varasemad müügid)</option>
                </Select>
              </Field>
              {inp.distribution === 'empirical' ? (
                !productId ? <Alert tone="warn">Vali toode, et kasutada selle varasemaid müügikoguseid.</Alert>
                  : !hist || !hist.usable ? <Alert tone="warn">Sellel tootel on {hist?.n ?? 0} müügitulemust, vaja vähemalt 3.</Alert>
                  : <Alert tone="info">
                      Varasemad müügid: {hist.samples.join(', ')} tk.
                      {hist.censored > 0 && <> {hist.censored} korral müüdi kõik ära, seega tegelik nõudlus võis olla suurem (jaotus alahindab nõudlust).</>}
                    </Alert>
              ) : inp.distribution === 'poisson' ? (
                <Field label="Keskmine nõudlus λ (tk)"><NumberInput value={inp.mode} onChange={(v) => set('mode', v)} min={0} /></Field>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Pessimistlik a"><NumberInput value={inp.low} onChange={(v) => set('low', Math.round(v))} min={0} /></Field>
                  <Field label="Tõenäoline m"><NumberInput value={inp.mode} onChange={(v) => set('mode', Math.round(v))} min={0} /></Field>
                  <Field label="Optimistlik b"><NumberInput value={inp.high} onChange={(v) => set('high', Math.round(v))} min={0} /></Field>
                </div>
              )}
              {distInvalid && <Alert tone="error">Peab kehtima a ≤ m ≤ b.</Alert>}
              {hist && hist.usable && inp.distribution !== 'empirical' && (
                <p className="text-[11px] text-neutral-500">Võrdluseks: varem müüdi keskmiselt {n(hist.mean, 1)} tk ({hist.n} üritust).</p>
              )}
              <p className="text-[11px] text-neutral-500">Need on teie hinnangud, mitte prognoos. Tulemus on täpselt nii hea kui sisestatud eeldused.</p>
            </div>
          </Card>

          <Card title="Eesmärgid ja piirangud">
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Min kasum (€)"><NumberInput value={inp.target_profit} onChange={(v) => set('target_profit', v)} /></Field>
                <Field label="Max kahjumirisk (%)"><NumberInput value={inp.max_loss} onChange={(v) => set('max_loss', Math.min(100, Math.max(0, v)))} min={0} /></Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 flex items-center gap-1.5 text-[12px] font-medium text-neutral-600 dark:text-neutral-400"><input type="checkbox" checked={inp.useBudget} onChange={(e) => set('useBudget', e.target.checked)} /> Eelarve (€)</label>
                  <NumberInput value={inp.budget} onChange={(v) => set('budget', v)} min={0} disabled={!inp.useBudget} />
                </div>
                <div>
                  <label className="mb-1 flex items-center gap-1.5 text-[12px] font-medium text-neutral-600 dark:text-neutral-400"><input type="checkbox" checked={inp.useCapacity} onChange={(e) => set('useCapacity', e.target.checked)} /> Võimekus (tk)</label>
                  <NumberInput value={inp.capacity} onChange={(v) => set('capacity', Math.round(v))} min={0} disabled={!inp.useCapacity} />
                </div>
              </div>
              <Field label="Strateegia" hint={STRATEGIES.find((s) => s.value === inp.strategy)?.desc}>
                <Select value={inp.strategy} onChange={(e) => set('strategy', e.target.value as Strategy)}>
                  {STRATEGIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </Select>
              </Field>
              <Field label={`Simulatsioonide arv: ${int(inp.n_simulations)}`}>
                <input type="range" min={1000} max={100000} step={1000} value={inp.n_simulations} onChange={(e) => set('n_simulations', Number(e.target.value))} className="w-full accent-brand-600" />
              </Field>
              <div className="flex items-end gap-2">
                <label className="flex items-center gap-1.5 pb-2 text-[12px] text-neutral-600 dark:text-neutral-400"><input type="checkbox" checked={inp.fixSeed} onChange={(e) => set('fixSeed', e.target.checked)} /> Fikseeritud seeme</label>
                <NumberInput value={inp.seed} onChange={(v) => set('seed', Math.round(v))} min={0} disabled={!inp.fixSeed} className="w-28" />
              </div>
              <Button variant="primary" className="w-full" onClick={run} disabled={busy || distInvalid}>{busy ? 'Simuleerin…' : 'Käivita simulatsioon'}</Button>
              {eventId && <Link to={`/uritused/${eventId}`} className="block text-center text-[12px] text-neutral-500 hover:underline">← tagasi ürituse juurde</Link>}
            </div>
          </Card>
        </div>

        {/* ---------- Tulemused ---------- */}
        <div className="min-w-0 space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          {!res && !error && (
            <Card>
              <div className="py-12 text-center text-[13px] text-neutral-500">
                Sisesta andmed ja käivita simulatsioon. Vaikimisi genereeritakse {int(inp.n_simulations)} nõudlusstsenaariumi ja hinnatakse kõiki tootmiskoguseid samadel stsenaariumidel.
              </div>
            </Card>
          )}
          {res && <Results res={res} inp={inp} view={view} setView={setView} onSave={save} saved={saved} colors={c} />}
        </div>
      </div>
    </>
  )
}

function Results({ res, inp, view, setView, onSave, saved, colors: c }: {
  res: SimulationResult; inp: Inputs; view: 'simple' | 'full'; setView: (v: 'simple' | 'full') => void
  onSave: () => void; saved: string | null; colors: ReturnType<typeof useChartColors>
}) {
  const s = res.summary
  const chosen = res.strategies[res.strategy as Strategy]
  const ch = res.charts
  const paretoSet = new Set(ch.pareto)

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented value={view} onChange={setView} options={[{ value: 'simple', label: 'Lihtne vaade' }, { value: 'full', label: 'Põhjalik analüüs' }]} />
        <div className="flex items-center gap-2 text-[12px] text-neutral-500">
          <span className="num">{int(res.n_simulations)} stsenaariumi · seeme {res.seed} · {n(res.elapsed_ms, 0)} ms</span>
          {saved ? <Badge tone="pos">Salvestatud</Badge> : <Button size="sm" onClick={onSave}>Salvesta</Button>}
        </div>
      </div>

      {/* Soovitus */}
      <div className={cx('rounded-md border p-4', chosen.feasible ? 'border-brand-500/40 bg-brand-50 dark:border-brand-500/30 dark:bg-brand-600/10' : 'border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/40')}>
        <div className="text-[12px] font-medium text-neutral-500 uppercase">{res.strategy_label} strateegia</div>
        {chosen.feasible ? (
          <>
            <div className="mt-1 text-[17px]">
              Soovitatav tootmiskogus <b className="num">{chosen.q} tk</b>
              <span className="text-neutral-500"> (praegu {inp.quantity})</span>
            </div>
            <div className="num mt-1 text-[13px] text-neutral-700 dark:text-neutral-300">
              Oodatav kasum <b className={signClass(chosen.expected_profit)}>{money(chosen.expected_profit)}</b> · kahjumirisk <b>{pct(chosen.p_loss)}</b>
              {res.recommended && <> · kasumieesmärgi tõenäosus <b>{pct(res.recommended.p_target)}</b></>}
            </div>
            {[...chosen.notes, ...(chosen.warnings ?? [])].map((m) => <div key={m} className="mt-1 text-[12px] text-amber-800 dark:text-amber-300">{m}</div>)}
          </>
        ) : (
          <>
            <div className="mt-1 text-[15px] font-medium text-red-800 dark:text-red-300">Seatud piirangutega lahendust ei eksisteeri</div>
            <div className="mt-1 text-[13px]">{chosen.reason}</div>
          </>
        )}
      </div>

      <Card title="Strateegiate võrdlus (samad stsenaariumid)" pad={false}>
        <Table>
          <thead><tr><th>Strateegia</th><th className="text-right">Tootmiskogus</th><th className="text-right">Oodatav kasum</th><th className="text-right">Kahjumirisk</th><th>Märkus</th></tr></thead>
          <tbody>
            {STRATEGIES.map((st) => {
              const r = res.strategies[st.value]
              return (
                <tr key={st.value} className={st.value === res.strategy ? 'bg-neutral-50 dark:bg-neutral-800/40' : ''}>
                  <td className="font-medium">{st.label}</td>
                  <td className="num text-right">{r.feasible ? r.q : '–'}</td>
                  <td className={`num text-right ${signClass(r.expected_profit)}`}>{r.feasible ? money(r.expected_profit) : '–'}</td>
                  <td className="num text-right">{r.feasible ? pct(r.p_loss) : '–'}</td>
                  <td className="text-[12px] text-neutral-500">{r.feasible ? (r.warnings?.[0] ?? '') : 'Lahendus puudub'}</td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      </Card>

      <div>
        <h3 className="mb-2 text-[13px] font-medium text-neutral-600 dark:text-neutral-400">Tulemused valitud kogusega Q = {inp.quantity}</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Oodatav kasum" value={money(s.expected_profit)} valueClass={signClass(s.expected_profit)} sub={`± ${money(1.96 * s.expected_profit_se)} (95% UV)`} />
          <Stat label="Kahjumisse jäämise tõenäosus" value={pct(s.p_loss)} valueClass={s.p_loss > inp.max_loss / 100 ? 'text-neg dark:text-neg-dark' : ''} />
          <Stat label={`Kasum ≥ ${money(inp.target_profit)}`} value={pct(s.p_target)} />
          <Stat label="90% kasumivahemik" value={`${money(s.p5)} … ${money(s.p95)}`} sub="5. ja 95. protsentiil" />
        </div>
        {view === 'full' && (
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Mediaankasum" value={money(s.median_profit)} valueClass={signClass(s.median_profit)} />
            <Stat label="Kasumi standardhälve" value={money(s.std_profit)} />
            <Stat label="VaR 95%" value={money(s.var)} hint="Kahju, mida ületatakse 5% tõenäosusega (negatiivne = kasum ka halvas stsenaariumis)" sub={s.var <= 0 ? 'ka halvimas 5%-s kasum' : 'kahju halvimas 5%-s'} />
            <Stat label="CVaR 95%" value={money(s.cvar)} hint="Keskmine tulemus halvimas 5% stsenaariumides (märgiga vastupidi)" />
            <Stat label="Keskmiselt müüakse" value={`${n(s.mean_sold, 1)} tk`} />
            <Stat label="Keskmiselt jääb üle" value={`${n(s.mean_unsold, 1)} tk`} />
            <Stat label="Väljamüümise tõenäosus" value={pct(s.p_sellout)} />
            <Stat label="Saamata jäänud müük" value={`${n(s.expected_lost_sales, 1)} tk`} sub={`≈ ${money(s.expected_lost_sales * inp.price)} käivet`} />
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Kasumi tõenäosusjaotus">
          <Chart
            height={260}
            data={[{
              type: 'bar', x: ch.profit_hist.x, y: ch.profit_hist.p.map((v) => v * 100),
              marker: { color: ch.profit_hist.x.map((x) => (x < 0 ? c.neg : c.pos)) },
              hovertemplate: 'Kasum ~%{x:,.1f} €<br>%{y:.2f}% stsenaariumidest<extra></extra>', name: 'Kasum',
            }]}
            layout={{
              xaxis: { title: { text: 'Kasum, €' } }, yaxis: { title: { text: '% stsenaariumidest' } }, bargap: 0.02, showlegend: false,
              shapes: [
                { type: 'line', x0: s.expected_profit, x1: s.expected_profit, yref: 'paper', y0: 0, y1: 1, line: { color: c.ink, width: 1.5, dash: 'dash' } },
                { type: 'line', x0: inp.target_profit, x1: inp.target_profit, yref: 'paper', y0: 0, y1: 1, line: { color: c.s1, width: 1.5, dash: 'dot' } },
              ],
              annotations: [
                { x: s.expected_profit, yref: 'paper', y: 1, text: 'E[kasum]', showarrow: false, yanchor: 'bottom', font: { size: 11, color: c.ink2 } },
                { x: inp.target_profit, yref: 'paper', y: 0.92, text: 'eesmärk', showarrow: false, xanchor: 'left', font: { size: 11, color: c.s1 } },
              ],
            }}
          />
        </Card>
        <Card title="Kasumi muutus sõltuvalt tootmiskogusest">
          <Chart
            height={260}
            data={[
              {
                type: 'scatter', mode: 'lines', x: ch.curve.q, y: ch.curve.expected_profit.map((v, i) => v + ch.curve.std_profit[i]),
                line: { width: 0 }, hoverinfo: 'skip', showlegend: false,
              },
              {
                type: 'scatter', mode: 'lines', x: ch.curve.q, y: ch.curve.expected_profit.map((v, i) => v - ch.curve.std_profit[i]),
                fill: 'tonexty', fillcolor: c.s1 + '22', line: { width: 0 }, name: '± 1 standardhälve', hoverinfo: 'skip',
              },
              { type: 'scatter', mode: 'lines', x: ch.curve.q, y: ch.curve.expected_profit, line: { color: c.s1, width: 2 }, name: 'Oodatav kasum', hovertemplate: 'Q = %{x}<br>E[kasum] %{y:,.2f} €<extra></extra>' },
              ...(chosen.feasible ? [{ type: 'scatter' as const, mode: 'markers' as const, x: [chosen.q!], y: [chosen.expected_profit!], marker: { size: 10, color: c.ink, line: { color: '#fff', width: 2 } }, name: `Soovitus Q = ${chosen.q}`, hovertemplate: 'Soovitus Q = %{x}<br>%{y:,.2f} €<extra></extra>' }] : []),
            ]}
            layout={{
              xaxis: { title: { text: 'Tootmiskogus Q' } }, yaxis: { title: { text: '€' } },
              shapes: [{ type: 'line', x0: inp.quantity, x1: inp.quantity, yref: 'paper', y0: 0, y1: 1, line: { color: c.muted, width: 1, dash: 'dot' } }],
            }}
          />
        </Card>
      </div>

      {view === 'full' && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Nõudluse tõenäosusjaotus">
              <Chart
                height={240}
                data={[
                  { type: 'bar', x: ch.demand_hist.x, y: ch.demand_hist.p.map((v) => v * 100), marker: { color: c.s1 }, name: 'Simuleeritud', hovertemplate: 'Nõudlus %{x} tk<br>%{y:.2f}%<extra></extra>' },
                  ...(ch.demand_hist.theoretical ? [{ type: 'scatter' as const, mode: 'lines' as const, x: ch.demand_hist.x, y: ch.demand_hist.theoretical.map((v) => v * 100), line: { color: c.s2, width: 2 }, name: 'Teoreetiline', hovertemplate: '%{y:.2f}%<extra>teoreetiline</extra>' }] : []),
                ]}
                layout={{ xaxis: { title: { text: 'Nõudlus, tk' } }, yaxis: { title: { text: '%' } }, bargap: 0.02 }}
              />
            </Card>
            <Card title="Kasumi kumulatiivne jaotusfunktsioon">
              <Chart
                height={240}
                data={[{ type: 'scatter', mode: 'lines', x: ch.cdf.x, y: ch.cdf.p.map((v) => v * 100), line: { color: c.s1, width: 2, shape: 'hv' }, hovertemplate: 'P(kasum ≤ %{x:,.2f} €) = %{y:.1f}%<extra></extra>' }]}
                layout={{
                  xaxis: { title: { text: 'Kasum, €' } }, yaxis: { title: { text: 'P(kasum ≤ x), %' }, range: [0, 100] },
                  shapes: [{ type: 'line', x0: 0, x1: 0, yref: 'paper', y0: 0, y1: 1, line: { color: c.neg, width: 1, dash: 'dot' } }],
                }}
              />
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Kahjumirisk sõltuvalt tootmiskogusest">
              <Chart
                height={240}
                data={[
                  { type: 'scatter', mode: 'lines', x: ch.curve.q, y: ch.curve.p_loss.map((v) => v * 100), line: { color: c.neg, width: 2 }, name: 'P(kahjum)', hovertemplate: 'Q = %{x}<br>Kahjumirisk %{y:.1f}%<extra></extra>' },
                  { type: 'scatter', mode: 'lines', x: ch.curve.q, y: ch.curve.p_target.map((v) => v * 100), line: { color: c.s1, width: 2 }, name: 'P(kasum ≥ eesmärk)', hovertemplate: 'Q = %{x}<br>Eesmärgi tõenäosus %{y:.1f}%<extra></extra>' },
                ]}
                layout={{
                  xaxis: { title: { text: 'Tootmiskogus Q' } }, yaxis: { title: { text: '%' }, range: [0, 100] },
                  shapes: [{ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: inp.max_loss, y1: inp.max_loss, line: { color: c.muted, width: 1, dash: 'dash' } }],
                  annotations: [{ xref: 'paper', x: 1, y: inp.max_loss, text: `riskipiir ${n(inp.max_loss, 1)}%`, showarrow: false, xanchor: 'right', yanchor: 'bottom', font: { size: 11, color: c.ink2 } }],
                }}
              />
            </Card>
            <Card title="Risk ja oodatav kasum: Pareto-front">
              <Chart
                height={240}
                data={[
                  {
                    type: 'scatter', mode: 'markers', x: ch.curve.p_loss.map((v) => v * 100), y: ch.curve.expected_profit,
                    marker: { size: 5, color: ch.curve.q.map((_, i) => (paretoSet.has(i) ? c.s1 : c.muted)), opacity: 0.8 },
                    text: ch.curve.q.map(String), name: 'Tootmiskogused',
                    hovertemplate: 'Q = %{text}<br>Kahjumirisk %{x:.1f}%<br>E[kasum] %{y:,.2f} €<extra></extra>',
                  },
                  {
                    type: 'scatter', mode: 'lines', x: ch.pareto.map((i) => ch.curve.p_loss[i] * 100), y: ch.pareto.map((i) => ch.curve.expected_profit[i]),
                    line: { color: c.s1, width: 2 }, name: 'Pareto-front', hoverinfo: 'skip',
                  },
                ]}
                layout={{ xaxis: { title: { text: 'Kahjumirisk, %' } }, yaxis: { title: { text: 'Oodatav kasum, €' } }, showlegend: false }}
              />
              <p className="text-[11px] text-neutral-500">Sinised punktid on mittedomineeritud: ühegi teise kogusega ei saa sama riski juures suuremat oodatavat kasumit.</p>
            </Card>
          </div>

          <Card title={`Tundlikkusanalüüs: oodatav kasum hinna ja nõudluse muutumisel (Q = ${ch.heatmap.q})`}>
            <Chart
              height={300}
              data={[{
                type: 'heatmap', x: ch.heatmap.price_change, y: ch.heatmap.demand_change, z: ch.heatmap.expected_profit,
                colorscale: [[0, '#dc3c3d'], [0.5, c.ink === '#efefef' ? '#383838' : '#efefef'], [1, '#257de0']],
                zmid: 0, text: ch.heatmap.expected_profit.map((r) => r.map((v) => n(v, 0))) as unknown as string[], texttemplate: '%{text}',
                hovertemplate: 'Hind %{x}, nõudlus %{y}<br>E[kasum] %{z:,.2f} €<extra></extra>', colorbar: { title: { text: '€' }, thickness: 10 },
              }]}
              layout={{ xaxis: { title: { text: 'Müügihinna muutus' }, type: 'category' }, yaxis: { title: { text: 'Nõudluse muutus' }, type: 'category' } }}
            />
            <p className="text-[11px] text-neutral-500">Eeldab, et hinnamuutus ei mõjuta nõudlust (mõlemat muudetakse eraldi). Punane = kahjum, sinine = kasum.</p>
          </Card>

          <Details summary="Matemaatiline mudel ja meetod">
            <p><b>Nõudlus</b> on juhuslik suurus. Kolmnurkjaotuse korral D ~ Triangular(a, m, b) = Triangular({inp.low}, {inp.mode}, {inp.high}); väärtused ümardatakse täisarvuks.</p>
            <p className="mt-2"><b>Kasum</b> iga stsenaariumi i korral:</p>
            <Formula>πᵢ = p · min(Q, Dᵢ) + s · (Q − min(Q, Dᵢ)) − c · Q − F</Formula>
            <p>Müümata jäänud tooted on kuludes sees (c·Q makstakse kogu toodangu eest), jääkväärtus s vähendab kahju.</p>
            <p className="mt-2"><b>Riskimõõdud.</b> P(kahjum) = osa stsenaariumidest, kus π &lt; 0. VaR₉₅ = −q₀.₀₅(π), CVaR₉₅ = −E[π | π ≤ q₀.₀₅]. Oodatava kasumi standardviga
              SE = s/√n = {money(s.expected_profit_se)}, kahjumiriski standardviga {pct(s.p_loss_se, 2)}.</p>
            <p className="mt-2"><b>Optimeerimine.</b> Kõiki täisarvulisi Q väärtusi vahemikus {chosen.range ? `${chosen.range[0]}–${chosen.range[1]}` : '0…max nõudlus'} hinnatakse <i>samadel</i> nõudlusstsenaariumidel
              (common random numbers), seega erinevused Q-de vahel ei tulene juhuslikust mürast. Arvutus kasutab sorditud nõudlust ja prefikssummasid, mis annab
              täpselt sama tulemuse nagu iga Q eraldi simuleerimine.</p>
            <Formula>Konservatiivne: min P(π &lt; 0), kui E[π] ≥ eesmärk{'\n'}Tasakaalustatud: max E[π], kui P(π &lt; 0) ≤ riskipiir ja E[π] ≥ eesmärk{'\n'}Agressiivne: max E[π]</Formula>
            <p>Kõigil juhtudel kehtib c·Q + F ≤ eelarve ja Q ≤ tootmisvõimekus.</p>
            <p className="mt-2"><b>Kontroll klassikalise valemiga.</b> Uudistemüüja mudeli kriitiline suhe (p − c)/(p − s) = {n(res.newsvendor.critical_ratio, 3)}, millele vastav
              nõudluse kvantiil on Q = {res.newsvendor.q}. Agressiivse strateegia tulemus ({res.strategies.aggressive.q ?? '–'}) peaks sellega ühtima.</p>
          </Details>
        </>
      )}
    </>
  )
}
