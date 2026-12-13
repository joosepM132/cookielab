import { Chart, useChartColors } from '../components/Chart'
import ElectricityCalc from '../components/ElectricityCalc'
import { Alert, Card, Empty, Loading, PageHeader, Stat, Table } from '../components/ui'
import { api, useLoad } from '../lib/api'
import { useCompany } from '../lib/auth'
import { money, pct, signClass } from '../lib/format'

interface FinanceData {
  months: { month: string; revenue: number; expenses: number; profit: number }[]
  expenses_by_category: Record<string, number>
  units: { product_id: string; name: string; price: number; economics: { unit_cost: number; unit_profit: number; margin: number | null; markup: number | null } | null; cost_history: { version_no: number; unit_cost: number }[] }[]
  totals: { revenue: number; expenses: number; profit: number; margin: number | null }
}

const MONTHS = ['jaan', 'veebr', 'märts', 'apr', 'mai', 'juuni', 'juuli', 'aug', 'sept', 'okt', 'nov', 'dets']
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`

export default function Finance() {
  const company = useCompany()
  const c = useChartColors()
  const { data, error, loading } = useLoad(() => api<FinanceData>(`/api/companies/${company.id}/finance`), [company.id])

  if (loading && !data) return <Loading />
  if (error) return <Alert tone="error">{error}</Alert>
  if (!data) return null
  const t = data.totals
  const cats = Object.entries(data.expenses_by_category).sort((a, b) => b[1] - a[1])

  return (
    <>
      <PageHeader title="Finantsanalüüs" sub="Tegelikud käibed ja kulud andmebaasist ning toodete ühikumajandus." />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Käive kokku" value={money(t.revenue)} />
        <Stat label="Kulud kokku" value={money(t.expenses)} />
        <Stat label="Kasum" value={money(t.profit)} valueClass={signClass(t.profit)} />
        <Stat label="Kasumimarginaal" value={pct(t.margin)} valueClass={signClass(t.margin)} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Käive, kulud ja kasum kuude kaupa" className="lg:col-span-2">
          {data.months.length === 0 ? <Empty>Andmed puuduvad.</Empty> : (
            <Chart
              height={260}
              data={[
                { type: 'bar', name: 'Käive', x: data.months.map((m) => monthLabel(m.month)), y: data.months.map((m) => m.revenue), marker: { color: c.s1 }, hovertemplate: 'Käive %{y:,.2f} €<extra></extra>' },
                { type: 'bar', name: 'Kulud', x: data.months.map((m) => monthLabel(m.month)), y: data.months.map((m) => m.expenses), marker: { color: c.s2 }, hovertemplate: 'Kulud %{y:,.2f} €<extra></extra>' },
                { type: 'scatter', mode: 'lines+markers', name: 'Kasum', x: data.months.map((m) => monthLabel(m.month)), y: data.months.map((m) => m.profit), line: { color: c.ink, width: 2 }, marker: { size: 8 }, hovertemplate: 'Kasum %{y:,.2f} €<extra></extra>' },
              ]}
              layout={{ barmode: 'group', hovermode: 'x unified', yaxis: { title: { text: '€' } } }}
            />
          )}
        </Card>
        <Card title="Kulud kategooriate kaupa" pad={false}>
          {cats.length === 0 ? <div className="p-4"><Empty>Kulusid pole.</Empty></div> : (
            <Table>
              <tbody>
                {cats.map(([k, v]) => (
                  <tr key={k}>
                    <td className="capitalize">{k}</td>
                    <td className="w-1/2">
                      <div className="h-1.5 rounded-full bg-neutral-100 dark:bg-neutral-800">
                        <div className="h-1.5 rounded-full" style={{ width: `${(v / t.expenses) * 100}%`, background: c.s2 }} />
                      </div>
                    </td>
                    <td className="num text-right">{money(v)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      <div className="mt-4">
        <Card title="Toodete ühikumajandus (aktiivne retsept)" pad={false}>
          <Table>
            <thead><tr><th>Toode</th><th className="text-right">Hind</th><th className="text-right">Omahind</th><th className="text-right">Ühikukasum</th><th className="text-right">Marginaal</th><th className="text-right">Juurdehindlus</th><th>Omahind versiooniti</th></tr></thead>
            <tbody>
              {data.units.map((u) => (
                <tr key={u.product_id}>
                  <td className="font-medium">{u.name}</td>
                  <td className="num text-right">{money(u.price)}</td>
                  <td className="num text-right">{money(u.economics?.unit_cost)}</td>
                  <td className={`num text-right ${signClass(u.economics?.unit_profit)}`}>{money(u.economics?.unit_profit)}</td>
                  <td className="num text-right">{pct(u.economics?.margin)}</td>
                  <td className="num text-right">{pct(u.economics?.markup, 0)}</td>
                  <td className="num text-[12px] text-neutral-500">{u.cost_history.map((h) => `v${h.version_no}: ${money(h.unit_cost)}`).join(' → ')}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>

      <div className="mt-4">
        <Card title="Küpsetamise elektrikulu (Eleringi börsihind)">
          <p className="mb-3 text-[13px] text-neutral-600 dark:text-neutral-400">
            Arvuta, kui palju maksis ahju kasutamine konkreetsel ajal. Börsihind tuleb Eleringi avalikust API-st, võrgutasud ja maksud seadetest.
            Tulemuse saab kanda retsepti energiakuluks (toote leht → „Arvuta Eleringi hinnaga“).
          </p>
          <ElectricityCalc />
        </Card>
      </div>
    </>
  )
}
