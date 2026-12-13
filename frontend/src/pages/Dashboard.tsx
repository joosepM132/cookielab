import { Link } from 'react-router'
import { Chart, useChartColors } from '../components/Chart'
import { Alert, Badge, Card, DemoBadge, Empty, Loading, PageHeader, Stat, Table } from '../components/ui'
import { api, useLoad } from '../lib/api'
import { useCompany } from '../lib/auth'
import { date, dateTime, int, money, n, pct, signClass } from '../lib/format'

interface DashboardData {
  company: string
  has_demo: boolean
  kpi: {
    revenue: number; expenses: number; profit: number; sold_units: number; profit_per_unit: number | null
    avg_rating: number | null; feedback_count: number; products: number
  }
  most_profitable: { name: string; profit: number; sold: number } | null
  top_rated: { name: string; bayes: number; mean: number; n: number } | null
  product_profit: { product_id: string; name: string; profit: number; revenue: number; sold: number }[]
  ratings: { product_id: string; name: string; n: number; mean: number | null; bayes: number | null; low_data: boolean }[]
  upcoming: { id: string; name: string; event_date: string; capital: number; products: number; is_demo: boolean }[]
  simulations: { id: string; name: string; created_at: string; recommended_q: number | null; strategy: string | null; expected_profit: number | null; p_loss: number | null }[]
  series: { date: string; name: string; revenue: number; expenses: number; profit: number; cumulative_profit: number }[]
}

const STRAT: Record<string, string> = { conservative: 'Konserv.', balanced: 'Tasak.', aggressive: 'Agress.' }

export default function Dashboard() {
  const company = useCompany()
  const { data, error, loading } = useLoad(() => api<DashboardData>(`/api/companies/${company.id}/dashboard`), [company.id])
  const c = useChartColors()

  if (loading && !data) return <Loading />
  if (error) return <Alert tone="error">{error}</Alert>
  if (!data) return null
  const k = data.kpi

  return (
    <>
      <PageHeader
        title="Ülevaade"
        sub={<>{data.company} · kõik näitajad arvutatakse andmebaasis olevatest müügi- ja kuluandmetest {data.has_demo && <DemoBadge />}</>}
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Kogukäive" value={money(k.revenue)} sub={`Kulud ${money(k.expenses)}`} />
        <Stat label="Kogukasum" value={money(k.profit)} valueClass={signClass(k.profit)} sub={k.revenue ? `Marginaal ${pct(k.profit / k.revenue)}` : undefined} />
        <Stat label="Müüdud tooteid" value={int(k.sold_units)} sub={`${k.products} aktiivset toodet`} />
        <Stat label="Kasum toote kohta" value={money(k.profit_per_unit)} valueClass={signClass(k.profit_per_unit)} hint="Kogukasum / müüdud tooted" />
        <Stat label="Keskmine hinnang" value={k.avg_rating != null ? `${n(k.avg_rating, 2)} / 10` : '–'} sub={`${k.feedback_count} tagasisidet`} />
        <Stat
          label="Kõige kasumlikum toode"
          value={data.most_profitable?.name ?? '–'}
          sub={data.most_profitable ? `${money(data.most_profitable.profit)} kasumit` : 'Müügiandmed puuduvad'}
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card title="Käive ja kasum ürituste kaupa" className="xl:col-span-2">
          {data.series.length === 0 ? (
            <Empty>Lõpetatud ürituste müügitulemusi pole veel sisestatud.</Empty>
          ) : (
            <Chart
              height={260}
              data={[
                { type: 'bar', name: 'Käive', x: data.series.map((s) => s.name), y: data.series.map((s) => s.revenue), marker: { color: c.s1 }, hovertemplate: '%{x}<br>Käive %{y:,.2f} €<extra></extra>' },
                { type: 'bar', name: 'Kulud', x: data.series.map((s) => s.name), y: data.series.map((s) => s.expenses), marker: { color: c.s2 }, hovertemplate: '%{x}<br>Kulud %{y:,.2f} €<extra></extra>' },
                {
                  type: 'scatter', mode: 'lines+markers', name: 'Kumulatiivne kasum', x: data.series.map((s) => s.name), y: data.series.map((s) => s.cumulative_profit),
                  line: { color: c.ink, width: 2 }, marker: { size: 8 }, hovertemplate: '%{x}<br>Kumulatiivne kasum %{y:,.2f} €<extra></extra>',
                },
              ]}
              layout={{ barmode: 'group', yaxis: { title: { text: '€' } }, hovermode: 'x unified' }}
            />
          )}
        </Card>

        <Card title="Kõige kõrgemalt hinnatud tooted" actions={<Link to="/tagasiside" className="text-[12px] text-brand-600 hover:underline dark:text-brand-500">Analüüs</Link>} pad={false}>
          {data.ratings.every((r) => r.n === 0) ? (
            <div className="p-4"><Empty>Tagasisidet pole veel antud.</Empty></div>
          ) : (
            <Table>
              <thead>
                <tr><th>Toode</th><th className="text-right">Bayes</th><th className="text-right">Keskm.</th><th className="text-right">n</th></tr>
              </thead>
              <tbody>
                {[...data.ratings].filter((r) => r.n > 0).sort((a, b) => (b.bayes ?? 0) - (a.bayes ?? 0)).map((r, i) => (
                  <tr key={r.product_id}>
                    <td>
                      {i === 0 && <span className="mr-1 text-brand-600 dark:text-brand-500">1.</span>}
                      {r.name} {r.low_data && <Badge tone="warn" title="Alla 5 hinnangu – tulemus pole usaldusväärne">vähe andmeid</Badge>}
                    </td>
                    <td className="num text-right font-medium">{n(r.bayes, 2)}</td>
                    <td className="num text-right text-neutral-500">{n(r.mean, 2)}</td>
                    <td className="num text-right text-neutral-500">{r.n}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <p className="border-t border-neutral-100 px-3 py-2 text-[11px] text-neutral-500 dark:border-neutral-800">
            Järjestus Bayesi korrigeeritud keskmise järgi, et üksikud hinnangud ei moonutaks tulemust.
          </p>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Kasum toodete kaupa" pad={false}>
          {data.product_profit.length === 0 ? (
            <div className="p-4"><Empty>Müügiandmed puuduvad.</Empty></div>
          ) : (
            <Table>
              <thead><tr><th>Toode</th><th className="text-right">Müüdud</th><th className="text-right">Kasum</th></tr></thead>
              <tbody>
                {data.product_profit.map((p) => (
                  <tr key={p.product_id}>
                    <td>{p.name}</td>
                    <td className="num text-right">{int(p.sold)}</td>
                    <td className={`num text-right font-medium ${signClass(p.profit)}`}>{money(p.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <p className="border-t border-neutral-100 px-3 py-2 text-[11px] text-neutral-500 dark:border-neutral-800">
            Käive miinus omahind kogu toodetud koguselt (ka müümata jäänud). Ürituse püsikulud pole jagatud.
          </p>
        </Card>

        <Card title="Eelseisvad müügiüritused" actions={<Link to="/uritused" className="text-[12px] text-brand-600 hover:underline dark:text-brand-500">Kõik</Link>} pad={false}>
          {data.upcoming.length === 0 ? (
            <div className="p-4"><Empty>Planeeritud üritusi pole.</Empty></div>
          ) : (
            <Table>
              <thead><tr><th>Üritus</th><th>Kuupäev</th><th className="text-right">Kapital</th></tr></thead>
              <tbody>
                {data.upcoming.map((e) => (
                  <tr key={e.id}>
                    <td><Link to={`/uritused/${e.id}`} className="hover:underline">{e.name}</Link> {e.is_demo && <DemoBadge />}</td>
                    <td className="whitespace-nowrap text-neutral-500">{date(e.event_date)}</td>
                    <td className="num text-right">{money(e.capital)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>

        <Card title="Viimased simulatsioonid" actions={<Link to="/simulatsioon" className="text-[12px] text-brand-600 hover:underline dark:text-brand-500">Uus</Link>} pad={false}>
          {data.simulations.length === 0 ? (
            <div className="p-4"><Empty>Salvestatud simulatsioone pole.</Empty></div>
          ) : (
            <Table>
              <thead><tr><th>Nimi</th><th className="text-right">E[kasum]</th><th className="text-right">Kahjum</th><th className="text-right">Q*</th></tr></thead>
              <tbody>
                {data.simulations.map((s) => (
                  <tr key={s.id} title={dateTime(s.created_at)}>
                    <td className="max-w-[9rem] truncate">{s.name}</td>
                    <td className={`num text-right ${signClass(s.expected_profit)}`}>{money(s.expected_profit)}</td>
                    <td className="num text-right">{pct(s.p_loss)}</td>
                    <td className="num text-right" title={s.strategy ? STRAT[s.strategy] : undefined}>{s.recommended_q ?? '–'}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  )
}
