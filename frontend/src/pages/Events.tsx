import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Chart, useChartColors } from '../components/Chart'
import { Alert, Badge, Button, Card, DemoBadge, Empty, Field, Input, Loading, Modal, NumberInput, PageHeader, Segmented, Table } from '../components/ui'
import { api, useLoad } from '../lib/api'
import { useCompany } from '../lib/auth'
import { date, int, money, pct, signClass } from '../lib/format'
import { must, supabase } from '../lib/supabase'
import type { EventProduct, EventRow } from '../lib/types'

const STATUS: Record<EventRow['status'], { label: string; tone: 'info' | 'neutral' | 'warn' }> = {
  planned: { label: 'Planeeritud', tone: 'info' },
  done: { label: 'Toimunud', tone: 'neutral' },
  cancelled: { label: 'Tühistatud', tone: 'warn' },
}

interface CompareRow {
  id: string; name: string; event_date: string; is_demo: boolean; capital: number; break_even_units: number | null
  min_sell_share: number | null; roi_max: number | null; expected_profit: number | null; p_loss: number | null
  expected_roi: number | null; optimal: { name: string; planned: number; optimal_q: number }[]
}

export default function Events() {
  const company = useCompany()
  const [filter, setFilter] = useState<'planned' | 'all'>('planned')
  const [adding, setAdding] = useState(false)
  const { data, error, loading, reload } = useLoad(async () => {
    const [e, ep] = await Promise.all([
      supabase.from('events').select('*').eq('company_id', company.id).order('event_date', { ascending: false }),
      supabase.from('event_products').select('*').eq('company_id', company.id),
    ])
    return { events: must(e) as EventRow[], lines: must(ep) as EventProduct[] }
  }, [company.id])

  if (loading && !data) return <Loading />
  if (error) return <Alert tone="error">{error}</Alert>
  if (!data) return null
  const list = data.events.filter((e) => filter === 'all' || e.status === 'planned')

  return (
    <>
      <PageHeader
        title="Müügiüritused"
        sub="Planeeri laatu, arvuta tasuvuspunkt ja võrdle ürituste riski ning oodatavat kasumit."
        actions={
          <>
            <Segmented value={filter} onChange={setFilter} options={[{ value: 'planned', label: 'Planeeritud' }, { value: 'all', label: 'Kõik' }]} />
            <Button variant="primary" onClick={() => setAdding(true)}>Lisa üritus</Button>
          </>
        }
      />

      {list.length === 0 ? (
        <Empty action={<Button variant="primary" onClick={() => setAdding(true)}>Lisa üritus</Button>}>Üritusi pole.</Empty>
      ) : (
        <Card pad={false}>
          <Table>
            <thead>
              <tr><th>Üritus</th><th>Kuupäev</th><th>Staatus</th><th className="text-right">Püsikulud</th><th className="text-right">Tooteid</th><th className="text-right">Kapital</th><th className="text-right">Max käive</th></tr>
            </thead>
            <tbody>
              {list.map((e) => {
                const lines = data.lines.filter((l) => l.event_id === e.id)
                const fixed = Number(e.participation_fee) + Number(e.transport_cost) + Number(e.other_fixed_costs)
                const capital = fixed + lines.reduce((s, l) => s + Number(l.unit_cost) * l.planned_quantity, 0)
                const maxRev = lines.reduce((s, l) => s + Number(l.sale_price) * l.planned_quantity, 0)
                return (
                  <tr key={e.id}>
                    <td><Link to={`/uritused/${e.id}`} className="font-medium hover:underline">{e.name}</Link> {e.is_demo && <DemoBadge />}
                      {e.location && <div className="text-[12px] text-neutral-500">{e.location}</div>}
                    </td>
                    <td className="whitespace-nowrap">{date(e.event_date)}</td>
                    <td><Badge tone={STATUS[e.status].tone}>{STATUS[e.status].label}</Badge></td>
                    <td className="num text-right">{money(fixed)}</td>
                    <td className="num text-right">{lines.length}</td>
                    <td className="num text-right">{money(capital)}</td>
                    <td className="num text-right">{money(maxRev)}</td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        </Card>
      )}

      <div className="mt-6">
        <EventComparison companyId={company.id} />
      </div>

      <AddEvent open={adding} onClose={() => setAdding(false)} companyId={company.id} onSaved={reload} />
    </>
  )
}

function EventComparison({ companyId }: { companyId: string }) {
  const c = useChartColors()
  const { data, error, loading } = useLoad(() => api<{ events: CompareRow[]; n_simulations: number; seed: number }>(`/api/companies/${companyId}/events/compare`), [companyId])
  if (loading) return <Card title="Ürituste võrdlus"><Loading label="Simuleerin üritusi…" /></Card>
  if (error) return <Alert tone="error">{error}</Alert>
  if (!data || data.events.length === 0)
    return <Card title="Ürituste võrdlus"><Empty>Võrdlemiseks lisa planeeritud üritustele tooted ja nõudluse hinnangud.</Empty></Card>

  const ev = data.events.filter((e) => e.expected_profit != null)
  return (
    <Card title="Ürituste võrdlus: risk ja oodatav kasum">
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <Chart
            height={300}
            data={[{
              type: 'scatter', mode: 'text+markers',
              x: ev.map((e) => (e.p_loss ?? 0) * 100), y: ev.map((e) => e.expected_profit ?? 0),
              text: ev.map((e) => e.name), textposition: 'top center', textfont: { size: 11, color: c.ink2 },
              marker: { size: ev.map((e) => Math.max(10, Math.min(30, Math.sqrt(e.capital) * 2))), color: c.s1, line: { color: '#fff', width: 2 } },
              customdata: ev.map((e) => [e.capital, e.expected_roi]),
              hovertemplate: '<b>%{text}</b><br>Kahjumirisk %{x:.1f}%<br>Oodatav kasum %{y:,.2f} €<br>Kapital %{customdata[0]:,.2f} €<extra></extra>',
            }]}
            layout={{
              xaxis: { title: { text: 'Kahjumirisk P(kasum < 0), %' }, rangemode: 'tozero' },
              yaxis: { title: { text: 'Oodatav kasum, €' } },
              showlegend: false,
            }}
          />
          <p className="text-[11px] text-neutral-500">Ülemine vasak nurk = suurem kasum väiksema riskiga. Punkti suurus näitab vajalikku kapitali.</p>
        </div>
        <div className="lg:col-span-3">
          <Table>
            <thead>
              <tr><th>Üritus</th><th className="text-right">Kapital</th><th className="text-right">E[kasum]</th><th className="text-right">Kahjumirisk</th><th className="text-right">Tasuvuspunkt</th><th className="text-right">ROI</th><th>Optimaalne kogus</th></tr>
            </thead>
            <tbody>
              {data.events.map((e) => (
                <tr key={e.id}>
                  <td><Link to={`/uritused/${e.id}`} className="hover:underline">{e.name}</Link> {e.is_demo && <DemoBadge />}<div className="text-[11px] text-neutral-500">{date(e.event_date)}</div></td>
                  <td className="num text-right">{money(e.capital)}</td>
                  <td className={`num text-right font-medium ${signClass(e.expected_profit)}`}>{money(e.expected_profit)}</td>
                  <td className="num text-right">{pct(e.p_loss)}</td>
                  <td className="num text-right" title="Müüa tuleb see osa toodangust">{int(e.break_even_units)} tk<div className="text-[11px] text-neutral-500">{pct(e.min_sell_share, 0)}</div></td>
                  <td className={`num text-right ${signClass(e.expected_roi)}`} title="Oodatav kasum / kapital">{pct(e.expected_roi, 0)}</td>
                  <td className="text-[12px]">
                    {e.optimal.map((o) => (
                      <div key={o.name} className="num whitespace-nowrap">{o.name}: {o.optimal_q} <span className="text-neutral-500">(plaan {o.planned})</span></div>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="mt-2 text-[11px] text-neutral-500">
            {int(data.n_simulations)} simulatsiooni ürituse kohta, seeme {data.seed}. Nõudlus põhineb kasutaja sisestatud hinnangutel (kolmnurkjaotus),
            mitte tõendatud prognoosil. Optimaalne kogus maksimeerib toote oodatavat kasumipanust.
          </p>
        </div>
      </div>
    </Card>
  )
}

function AddEvent({ open, onClose, companyId, onSaved }: { open: boolean; onClose: () => void; companyId: string; onSaved: () => void }) {
  const nav = useNavigate()
  const [f, setF] = useState({ name: '', event_date: '', location: '', participation_fee: 0, transport_cost: 0, other_fixed_costs: 0 })
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      const row = must(await supabase.from('events').insert({ ...f, company_id: companyId, location: f.location || null }).select().single()) as EventRow
      onSaved()
      onClose()
      nav(`/uritused/${row.id}`)
    } catch (err) {
      setError((err as Error).message)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Uus müügiüritus">
      <form onSubmit={submit} className="space-y-3">
        <Field label="Nimetus"><Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="nt Kooli kevadlaat" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Kuupäev"><Input type="date" required value={f.event_date} onChange={(e) => setF({ ...f, event_date: e.target.value })} /></Field>
          <Field label="Asukoht"><Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field>
          <Field label="Osalustasu (€)"><NumberInput value={f.participation_fee} onChange={(v) => setF({ ...f, participation_fee: v })} min={0} /></Field>
          <Field label="Transport (€)"><NumberInput value={f.transport_cost} onChange={(v) => setF({ ...f, transport_cost: v })} min={0} /></Field>
          <Field label="Muud püsikulud (€)" hint="Laudlina, sildid, kassa…"><NumberInput value={f.other_fixed_costs} onChange={(v) => setF({ ...f, other_fixed_costs: v })} min={0} /></Field>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2"><Button type="button" onClick={onClose}>Loobu</Button><Button variant="primary">Salvesta</Button></div>
      </form>
    </Modal>
  )
}
