import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Chart, useChartColors } from '../components/Chart'
import { Alert, Badge, Button, Card, DemoBadge, Details, Empty, Field, Formula, Input, Loading, Modal, NumberInput, PageHeader, Select, Stat, Table } from '../components/ui'
import { api, useLoad } from '../lib/api'
import { useCompany } from '../lib/auth'
import { date, int, money, pct, signClass } from '../lib/format'
import { unitCost } from '../lib/settings'
import { must, supabase } from '../lib/supabase'
import type { Breakeven, EventProduct, EventRow, Expense, Ingredient, Product, RecipeVersion, Sale } from '../lib/types'

const CATEGORIES: Expense['category'][] = ['osalustasu', 'transport', 'tooraine', 'pakend', 'energia', 'muu']

interface PortfolioSim {
  seed: number
  summary: { n: number; expected_profit: number; median_profit: number; std_profit: number; p_loss: number; p5: number; p95: number }
  items: { name: string; quantity: number; expected_contribution: number; mean_sold: number; p_sellout: number; optimal_q: number; optimal_expected_contribution: number }[]
  histogram: { x: number[]; p: number[]; width: number }
}

export default function EventDetail() {
  const { id } = useParams()
  const company = useCompany()
  const nav = useNavigate()
  const c = useChartColors()
  const { data, error, loading, reload } = useLoad(async () => {
    const [e, ep, p, r, i, s, x] = await Promise.all([
      supabase.from('events').select('*').eq('id', id!).single(),
      supabase.from('event_products').select('*').eq('event_id', id!),
      supabase.from('products').select('*').eq('company_id', company.id).order('name'),
      supabase.from('recipe_versions').select('*').eq('company_id', company.id),
      supabase.from('ingredients').select('*').eq('company_id', company.id),
      supabase.from('sales').select('*').eq('event_id', id!),
      supabase.from('expenses').select('*').eq('event_id', id!).order('spent_on'),
    ])
    return {
      event: must(e) as EventRow, lines: must(ep) as EventProduct[], products: must(p) as Product[],
      recipes: must(r) as RecipeVersion[], ingredients: must(i) as Ingredient[], sales: must(s) as Sale[], expenses: must(x) as Expense[],
    }
  }, [id, company.id])
  const [be, setBe] = useState<Breakeven | null>(null)
  const [sim, setSim] = useState<PortfolioSim | null>(null)
  const [simErr, setSimErr] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [results, setResults] = useState(false)

  const lines = data?.lines
  const ev = data?.event
  useEffect(() => {
    if (!lines || !ev) return
    const fixed = Number(ev.participation_fee) + Number(ev.transport_cost) + Number(ev.other_fixed_costs)
    api<Breakeven>('/api/breakeven', {
      body: {
        fixed_costs: fixed,
        lines: lines.map((l) => ({ name: l.product_id, price: Number(l.sale_price), unit_cost: Number(l.unit_cost), quantity: l.planned_quantity })),
      },
    }).then(setBe).catch(() => setBe(null))
    setSimErr(null)
    if (lines.some((l) => l.demand_high > 0)) {
      api<{ simulation: PortfolioSim | null }>(`/api/companies/${company.id}/events/${ev.id}/analysis?n=10000`)
        .then((r) => setSim(r.simulation))
        .catch((e: Error) => setSimErr(e.message))
    } else setSim(null)
  }, [lines, ev, company.id])

  if (loading && !data) return <Loading />
  if (error) return <Alert tone="error">{error}</Alert>
  if (!data) return null
  const { event } = data
  const name = (pid: string) => data.products.find((p) => p.id === pid)?.name ?? '?'
  const fixed = Number(event.participation_fee) + Number(event.transport_cost) + Number(event.other_fixed_costs)
  const usedIds = new Set(data.lines.map((l) => l.product_id))

  function currentCost(pid: string) {
    const vs = data!.recipes.filter((r) => r.product_id === pid)
    const cur = vs.find((r) => r.is_current) ?? vs[0]
    return cur ? Math.round(unitCost(cur, data!.ingredients) * 10000) / 10000 : 0
  }

  async function addLine(pid: string) {
    const p = data!.products.find((x) => x.id === pid)!
    must(await supabase.from('event_products').insert({
      company_id: company.id, event_id: event.id, product_id: pid, planned_quantity: 50,
      sale_price: p.sale_price, unit_cost: currentCost(pid), demand_low: 20, demand_mode: 40, demand_high: 70,
    }))
    reload()
  }

  async function saveLine(l: EventProduct) {
    must(await supabase.from('event_products').update({
      planned_quantity: l.planned_quantity, sale_price: l.sale_price, unit_cost: l.unit_cost, salvage_value: l.salvage_value,
      demand_low: l.demand_low, demand_mode: l.demand_mode, demand_high: l.demand_high,
    }).eq('id', l.id))
    reload()
  }

  async function removeLine(lid: string) {
    must(await supabase.from('event_products').delete().eq('id', lid))
    reload()
  }

  function openInSimulation(l: EventProduct) {
    const q = new URLSearchParams({
      event: event.id, product: l.product_id, q: String(l.planned_quantity), p: String(l.sale_price), c: String(l.unit_cost),
      f: String(fixed), s: String(l.salvage_value), a: String(l.demand_low), m: String(l.demand_mode), b: String(l.demand_high),
      name: `${event.name} – ${name(l.product_id)}`,
    })
    nav(`/simulatsioon?${q}`)
  }

  const actualRevenue = data.sales.reduce((s, x) => s + Number(x.revenue), 0)
  const actualCosts = data.expenses.reduce((s, x) => s + Number(x.amount), 0)

  return (
    <>
      <div className="mb-2 text-[12px]"><Link to="/uritused" className="text-neutral-500 hover:underline">← Müügiüritused</Link></div>
      <PageHeader
        title={event.name}
        sub={<>{date(event.event_date)}{event.location && ` · ${event.location}`} {event.is_demo && <DemoBadge />}</>}
        actions={
          <>
            <Button onClick={() => setEditing(true)}>Muuda</Button>
            <Button variant="primary" onClick={() => setResults(true)}>Sisesta tulemused</Button>
          </>
        }
      />

      {be && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Stat label="Vajalik algkapital" value={money(be.required_capital)} sub={`Püsikulud ${money(be.fixed_costs)}`} hint="Püsikulud + tootmiskulu" />
          <Stat label="Kogukulud" value={money(be.total_cost)} sub={`Tootmine ${money(be.production_cost)}`} />
          <Stat label="Maksimaalne käive" value={money(be.max_revenue)} sub={`${int(be.total_units)} tk`} />
          <Stat label="Maksimaalne kasum" value={money(be.max_profit)} valueClass={signClass(be.max_profit)} sub="Kui kõik müüakse" />
          <Stat label="Tasuvuspunkt" value={be.break_even_reachable ? `${int(be.break_even_units)} tk` : 'Ei saavutata'} valueClass={be.break_even_reachable ? '' : 'text-neg dark:text-neg-dark'} sub={`Min müügiprotsent ${pct(be.min_sell_share, 0)}`} />
          <Stat label="ROI (maksimaalne)" value={pct(be.roi_max, 0)} valueClass={signClass(be.roi_max)} hint="Maksimaalne kasum / kapital" />
        </div>
      )}

      <div className="mt-4">
        <Card title="Müüdavad tooted ja nõudluse hinnang" actions={
          <Select value="" onChange={(e) => e.target.value && addLine(e.target.value)} className="h-7 w-auto text-[12px]">
            <option value="">+ Lisa toode</option>
            {data.products.filter((p) => !p.archived && !usedIds.has(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        } pad={false}>
          {data.lines.length === 0 ? (
            <div className="p-4"><Empty>Lisa üritusele tooted.</Empty></div>
          ) : (
            <Table>
              <thead>
                <tr>
                  <th>Toode</th><th className="w-20 text-right">Kogus</th><th className="w-20 text-right">Hind €</th><th className="w-20 text-right">Omahind €</th>
                  <th className="w-20 text-right">Jääkv. €</th><th className="w-20 text-right" title="Pessimistlik nõudlus">Nõudl. min</th>
                  <th className="w-20 text-right" title="Kõige tõenäolisem">tõenäol.</th><th className="w-20 text-right" title="Optimistlik">max</th><th />
                </tr>
              </thead>
              <tbody>
                {data.lines.map((l) => <LineRow key={l.id + l.planned_quantity + l.demand_mode} line={l} name={name(l.product_id)} onSave={saveLine} onRemove={() => removeLine(l.id)} onSim={() => openInSimulation(l)} />)}
              </tbody>
            </Table>
          )}
          <p className="border-t border-neutral-100 px-3 py-2 text-[11px] text-neutral-500 dark:border-neutral-800">
            Nõudluse hinnang on teie enda oletus (kolmnurkjaotuse parameetrid), mitte prognoos. Varasemate ürituste müüginumbrid leiad lehelt „Ajalugu ja statistika“.
            Omahind võetakse lisamisel aktiivsest retseptist ja salvestatakse ürituse juurde.
          </p>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Tasuvusgraafik">
          {be && be.total_units > 0 ? (
            <Chart
              height={280}
              data={[
                { type: 'scatter', mode: 'lines', name: 'Müügitulu', x: be.chart.units, y: be.chart.revenue, line: { color: c.s1, width: 2 }, hovertemplate: '%{x:.0f} tk müüdud<br>Tulu %{y:,.2f} €<extra></extra>' },
                { type: 'scatter', mode: 'lines', name: 'Kogukulud', x: be.chart.units, y: be.chart.cost, line: { color: c.s2, width: 2 }, hovertemplate: 'Kulud %{y:,.2f} €<extra></extra>' },
                { type: 'scatter', mode: 'lines', name: 'Kasum', x: be.chart.units, y: be.chart.profit, line: { color: c.muted, width: 1.5, dash: 'dot' }, hovertemplate: 'Kasum %{y:,.2f} €<extra></extra>' },
                ...(be.break_even_reachable && be.break_even_units != null ? [{
                  type: 'scatter' as const, mode: 'text+markers' as const, name: 'Tasuvuspunkt', x: [be.break_even_units], y: [be.break_even_revenue],
                  marker: { size: 10, color: c.ink, line: { color: '#fff', width: 2 } }, text: [`${Math.ceil(be.break_even_units)} tk`], textposition: 'top left' as const,
                  hovertemplate: 'Tasuvuspunkt %{x:.0f} tk<extra></extra>', showlegend: false,
                }] : []),
              ]}
              layout={{ xaxis: { title: { text: 'Müüdud tooteid (planeeritud toodete vahekorras)' } }, yaxis: { title: { text: '€' } }, hovermode: 'x unified' }}
            />
          ) : <Empty>Lisa tooted ja kogused.</Empty>}
        </Card>

        <Card title="Ürituse kasumi jaotus (Monte Carlo)">
          {simErr && <Alert tone="error">{simErr}</Alert>}
          {sim ? (
            <>
              <div className="grid grid-cols-3 gap-2 text-[13px]">
                <div><div className="text-[12px] text-neutral-500">Oodatav kasum</div><div className={`num font-semibold ${signClass(sim.summary.expected_profit)}`}>{money(sim.summary.expected_profit)}</div></div>
                <div><div className="text-[12px] text-neutral-500">Kahjumirisk</div><div className="num font-semibold">{pct(sim.summary.p_loss)}</div></div>
                <div><div className="text-[12px] text-neutral-500">90% vahemik</div><div className="num font-semibold">{money(sim.summary.p5)} … {money(sim.summary.p95)}</div></div>
              </div>
              <Chart
                height={200}
                data={[{
                  type: 'bar', x: sim.histogram.x, y: sim.histogram.p.map((v) => v * 100),
                  marker: { color: sim.histogram.x.map((x) => (x < 0 ? c.neg : c.pos)) },
                  hovertemplate: 'Kasum ~%{x:,.0f} €<br>%{y:.2f}% stsenaariumidest<extra></extra>',
                }]}
                layout={{ xaxis: { title: { text: 'Kasum, €' } }, yaxis: { title: { text: '%' } }, bargap: 0.02 }}
              />
              <Table>
                <thead><tr><th>Toode</th><th className="text-right">Plaan</th><th className="text-right">Keskm. müük</th><th className="text-right">Väljamüük</th><th className="text-right">Optimaalne</th><th /></tr></thead>
                <tbody>
                  {sim.items.map((it) => (
                    <tr key={it.name}>
                      <td>{it.name}</td>
                      <td className="num text-right">{it.quantity}</td>
                      <td className="num text-right">{int(it.mean_sold)}</td>
                      <td className="num text-right">{pct(it.p_sellout, 0)}</td>
                      <td className="num text-right font-medium">{it.optimal_q}</td>
                      <td />
                    </tr>
                  ))}
                </tbody>
              </Table>
              <p className="mt-1 text-[11px] text-neutral-500">10 000 stsenaariumi, seeme {sim.seed}. Täpsema analüüsi ja strateegiad leiad toote real nupust „Simuleeri“.</p>
            </>
          ) : !simErr && <Empty>Sisesta toodetele nõudluse hinnang.</Empty>}
        </Card>
      </div>

      {(data.sales.length > 0 || data.expenses.length > 0) && (
        <div className="mt-4">
          <Card title="Tegelikud tulemused">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Tegelik käive" value={money(actualRevenue)} />
              <Stat label="Tegelikud kulud" value={money(actualCosts)} />
              <Stat label="Lõplik kasum" value={money(actualRevenue - actualCosts)} valueClass={signClass(actualRevenue - actualCosts)} />
              <Stat label="Müümata jäi" value={`${int(data.sales.reduce((s, x) => s + x.unsold_qty, 0))} tk`} />
            </div>
            {sim && (
              <p className="mt-3 text-[13px]">
                Simulatsiooni oodatav kasum oli {money(sim.summary.expected_profit)}; kõrvalekalle{' '}
                <span className={signClass(actualRevenue - actualCosts - sim.summary.expected_profit)}>{money(actualRevenue - actualCosts - sim.summary.expected_profit)}</span>.
                {actualRevenue - actualCosts >= sim.summary.p5 && actualRevenue - actualCosts <= sim.summary.p95
                  ? ' Tulemus jäi simulatsiooni 90% vahemikku.' : ' Tulemus jäi väljapoole simulatsiooni 90% vahemikku – vaata nõudluse hinnangud üle.'}
              </p>
            )}
          </Card>
        </div>
      )}

      <div className="mt-4">
        <Details summary="Tasuvusanalüüsi valemid">
          <Formula>Algkapital = F + Σ cᵢ·Qᵢ &nbsp;&nbsp; F = osalustasu + transport + muud püsikulud</Formula>
          <Formula>Max käive = Σ pᵢ·Qᵢ &nbsp;&nbsp; Max kasum = Max käive − Algkapital &nbsp;&nbsp; ROI = Max kasum / Algkapital</Formula>
          <Formula>Min müügiprotsent = Algkapital / Max käive &nbsp;&nbsp; Tasuvuspunkt (tk) = Min müügiprotsent · Σ Qᵢ</Formula>
          Kuna tooted küpsetatakse enne üritust, on ka tootmiskulu üritusel juba tehtud. Seetõttu on kulujoon graafikul horisontaalne
          ja tasuvuspunkt näitab, mitu toodet tuleb müüa, et kõik kulud tagasi teenida.
          {be?.break_even_units_contribution != null && <> Võrdluseks: kui toota ainult müüdav kogus, oleks klassikaline tasuvuspunkt F / kaalutud ühikukate = {int(be.break_even_units_contribution)} tk.</>}
          <Formula>π = Σ [pᵢ·min(Qᵢ, Dᵢ) + sᵢ·(Qᵢ − min(Qᵢ, Dᵢ)) − cᵢ·Qᵢ] − F</Formula>
          Monte Carlo simulatsioonis on iga toote nõudlus Dᵢ sõltumatu kolmnurkjaotusega juhuslik suurus.
        </Details>
      </div>

      <EditEvent open={editing} onClose={() => setEditing(false)} event={event} onSaved={reload} />
      <ResultsModal open={results} onClose={() => setResults(false)} event={event} lines={data.lines} sales={data.sales} expenses={data.expenses} name={name} onSaved={reload} />
    </>
  )
}

function LineRow({ line, name, onSave, onRemove, onSim }: { line: EventProduct; name: string; onSave: (l: EventProduct) => void; onRemove: () => void; onSim: () => void }) {
  const [l, setL] = useState(line)
  const dirty = JSON.stringify(l) !== JSON.stringify(line)
  const invalid = !(l.demand_low <= l.demand_mode && l.demand_mode <= l.demand_high)
  const num = (k: keyof EventProduct, int = false) => (
    <NumberInput value={Number(l[k])} onChange={(v) => setL({ ...l, [k]: int ? Math.round(v) : v })} min={0} className="h-7 text-right" />
  )
  return (
    <tr>
      <td className="whitespace-nowrap font-medium">{name}</td>
      <td>{num('planned_quantity', true)}</td>
      <td>{num('sale_price')}</td>
      <td>{num('unit_cost')}</td>
      <td>{num('salvage_value')}</td>
      <td>{num('demand_low', true)}</td>
      <td>{num('demand_mode', true)}</td>
      <td>{num('demand_high', true)}</td>
      <td className="whitespace-nowrap text-right">
        {invalid && <Badge tone="neg" title="Peab kehtima min ≤ tõenäoline ≤ max">viga</Badge>}
        {dirty && <Button size="sm" variant="primary" disabled={invalid} onClick={() => onSave(l)}>Salvesta</Button>}
        {!dirty && <Button size="sm" variant="ghost" onClick={onSim}>Simuleeri</Button>}
        <button onClick={onRemove} className="ml-1 px-1 text-neutral-400 hover:text-red-600" aria-label="Eemalda">✕</button>
      </td>
    </tr>
  )
}

function EditEvent({ open, onClose, event, onSaved }: { open: boolean; onClose: () => void; event: EventRow; onSaved: () => void }) {
  const [f, setF] = useState(event)
  const [error, setError] = useState<string | null>(null)
  const nav = useNavigate()
  useEffect(() => setF(event), [event])
  async function save() {
    try {
      must(await supabase.from('events').update({
        name: f.name, event_date: f.event_date, location: f.location, participation_fee: f.participation_fee,
        transport_cost: f.transport_cost, other_fixed_costs: f.other_fixed_costs, status: f.status, notes: f.notes,
      }).eq('id', event.id))
      onSaved()
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  async function remove() {
    if (!confirm('Kustutada üritus koos toodete, müügitulemuste ja kuludega?')) return
    must(await supabase.from('events').delete().eq('id', event.id))
    nav('/uritused')
  }
  return (
    <Modal open={open} onClose={onClose} title="Muuda üritust">
      <div className="space-y-3">
        <Field label="Nimetus"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Kuupäev"><Input type="date" value={f.event_date} onChange={(e) => setF({ ...f, event_date: e.target.value })} /></Field>
          <Field label="Staatus">
            <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as EventRow['status'] })}>
              <option value="planned">Planeeritud</option><option value="done">Toimunud</option><option value="cancelled">Tühistatud</option>
            </Select>
          </Field>
          <Field label="Osalustasu (€)"><NumberInput value={Number(f.participation_fee)} onChange={(v) => setF({ ...f, participation_fee: v })} min={0} /></Field>
          <Field label="Transport (€)"><NumberInput value={Number(f.transport_cost)} onChange={(v) => setF({ ...f, transport_cost: v })} min={0} /></Field>
          <Field label="Muud püsikulud (€)"><NumberInput value={Number(f.other_fixed_costs)} onChange={(v) => setF({ ...f, other_fixed_costs: v })} min={0} /></Field>
          <Field label="Asukoht"><Input value={f.location ?? ''} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-between gap-2">
          <Button variant="danger" onClick={remove}>Kustuta</Button>
          <div className="flex gap-2"><Button onClick={onClose}>Loobu</Button><Button variant="primary" onClick={save}>Salvesta</Button></div>
        </div>
      </div>
    </Modal>
  )
}

function ResultsModal({ open, onClose, event, lines, sales, expenses, name, onSaved }: {
  open: boolean; onClose: () => void; event: EventRow; lines: EventProduct[]; sales: Sale[]; expenses: Expense[]; name: (id: string) => string; onSaved: () => void
}) {
  const init = () => lines.map((l) => {
    const s = sales.find((x) => x.product_id === l.product_id)
    return { product_id: l.product_id, produced_qty: s?.produced_qty ?? l.planned_quantity, sold_qty: s?.sold_qty ?? 0, revenue: s ? Number(s.revenue) : 0, sold_out: s?.sold_out ?? false, revenueTouched: !!s }
  })
  const [rows, setRows] = useState(init)
  const [exp, setExp] = useState({ category: 'tooraine' as Expense['category'], amount: 0, description: '' })
  const [error, setError] = useState<string | null>(null)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) setRows(init()) }, [open])

  const price = (pid: string) => Number(lines.find((l) => l.product_id === pid)?.sale_price ?? 0)

  async function save() {
    setError(null)
    try {
      for (const r of rows) {
        if (r.sold_qty > r.produced_qty) throw new Error(`${name(r.product_id)}: müüdud kogus ei saa olla suurem kui toodetud.`)
      }
      must(await supabase.from('sales').upsert(rows.map((r) => ({
        company_id: event.company_id, event_id: event.id, product_id: r.product_id, produced_qty: r.produced_qty,
        sold_qty: r.sold_qty, revenue: r.revenue, sold_out: r.sold_out || r.sold_qty === r.produced_qty,
      })), { onConflict: 'event_id,product_id' }))
      if (event.status === 'planned') must(await supabase.from('events').update({ status: 'done' }).eq('id', event.id))
      onSaved()
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function addExpense() {
    try {
      must(await supabase.from('expenses').insert({ ...exp, company_id: event.company_id, event_id: event.id, description: exp.description || null, spent_on: event.event_date }))
      setExp({ ...exp, amount: 0, description: '' })
      onSaved()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function removeExpense(eid: string) {
    must(await supabase.from('expenses').delete().eq('id', eid))
    onSaved()
  }

  const fixed = Number(event.participation_fee) + Number(event.transport_cost) + Number(event.other_fixed_costs)

  return (
    <Modal open={open} onClose={onClose} title="Ürituse tegelikud tulemused" wide>
      <div className="space-y-4">
        <div>
          <h3 className="mb-2 text-[13px] font-medium">Müük</h3>
          <Table>
            <thead><tr><th>Toode</th><th className="text-right">Toodetud</th><th className="text-right">Müüdud</th><th className="text-right">Käive €</th><th>Kõik müüdi</th></tr></thead>
            <tbody>
              {rows.map((r, i) => {
                const upd = (patch: Partial<typeof r>) => setRows(rows.map((x, j) => (j === i ? { ...x, ...patch } : x)))
                return (
                  <tr key={r.product_id}>
                    <td>{name(r.product_id)}</td>
                    <td><NumberInput value={r.produced_qty} onChange={(v) => upd({ produced_qty: Math.round(v) })} min={0} className="h-7 text-right" /></td>
                    <td><NumberInput value={r.sold_qty} onChange={(v) => upd({ sold_qty: Math.round(v), ...(r.revenueTouched ? {} : { revenue: Math.round(Math.round(v) * price(r.product_id) * 100) / 100 }) })} min={0} className="h-7 text-right" /></td>
                    <td><NumberInput value={r.revenue} onChange={(v) => upd({ revenue: v, revenueTouched: true })} min={0} className="h-7 text-right" /></td>
                    <td><input type="checkbox" checked={r.sold_out || (r.sold_qty === r.produced_qty && r.produced_qty > 0)} onChange={(e) => upd({ sold_out: e.target.checked })} /></td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
          <p className="mt-1 text-[11px] text-neutral-500">„Kõik müüdi“ tähendab, et tegelik nõudlus võis olla suurem – seda arvestatakse ajaloo analüüsis.</p>
        </div>

        <div>
          <h3 className="mb-2 text-[13px] font-medium">Kulud <span className="font-normal text-neutral-500">(planeeritud püsikulud {money(fixed)})</span></h3>
          {expenses.length > 0 && (
            <Table>
              <tbody>
                {expenses.map((x) => (
                  <tr key={x.id}><td className="capitalize">{x.category}</td><td className="text-neutral-500">{x.description}</td><td className="num text-right">{money(Number(x.amount))}</td>
                    <td className="w-8"><button onClick={() => removeExpense(x.id)} className="text-neutral-400 hover:text-red-600" aria-label="Eemalda">✕</button></td></tr>
                ))}
              </tbody>
            </Table>
          )}
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <Field label="Kategooria" className="w-32">
              <Select value={exp.category} onChange={(e) => setExp({ ...exp, category: e.target.value as Expense['category'] })}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Summa €" className="w-24"><NumberInput value={exp.amount} onChange={(v) => setExp({ ...exp, amount: v })} min={0} /></Field>
            <Field label="Kirjeldus" className="min-w-32 flex-1"><Input value={exp.description} onChange={(e) => setExp({ ...exp, description: e.target.value })} /></Field>
            <Button onClick={addExpense} disabled={exp.amount <= 0}>Lisa kulu</Button>
          </div>
        </div>

        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Sulge</Button><Button variant="primary" onClick={save}>Salvesta müük</Button></div>
      </div>
    </Modal>
  )
}
