import { Link } from 'react-router'
import { Chart, useChartColors } from '../components/Chart'
import { Alert, Badge, Card, DemoBadge, Details, Empty, Loading, PageHeader, Table } from '../components/ui'
import { api, useLoad } from '../lib/api'
import { useCompany } from '../lib/auth'
import { date, int, money, n, signClass } from '../lib/format'

interface HistoryData {
  events: {
    event_id: string; name: string; event_date: string; is_demo: boolean; revenue: number; costs: number; actual_profit: number
    simulation: { id: string; name: string; expected_profit: number | null; p5: number | null; p95: number | null } | null
    deviation: number | null; within_90: boolean | null
    products: { name: string; produced: number; sold: number; unsold: number; revenue: number; sold_out: boolean; demand_estimate: [number, number, number] | null; within_estimate: boolean | null }[]
  }[]
  demand_history: { product_id: string; name: string; samples: number[]; censored: number; n: number; mean: number; usable: boolean }[]
}

export default function History() {
  const company = useCompany()
  const c = useChartColors()
  const { data, error, loading } = useLoad(() => api<HistoryData>(`/api/companies/${company.id}/history`), [company.id])

  if (loading && !data) return <Loading />
  if (error) return <Alert tone="error">{error}</Alert>
  if (!data) return null
  const withSim = data.events.filter((e) => e.simulation?.expected_profit != null)

  return (
    <>
      <PageHeader title="Ajalugu ja statistika" sub="Tegelikud tulemused võrrelduna simulatsioonide ja nõudluse hinnangutega." />

      <Alert tone="info">
        Siin eristatakse kolme liiki andmeid: <b>tegelikud</b> müügitulemused, teie <b>hinnangud</b> nõudlusele ning <b>simuleeritud</b> tulemused.
        Varasemad müüginumbrid aitavad hinnanguid põhjendada, kuid väikese andmemahu juures ei ole need usaldusväärne prognoos.
      </Alert>

      {data.events.length === 0 ? (
        <div className="mt-4"><Empty>Ühelgi üritusel pole veel tegelikke tulemusi. Sisesta need ürituse lehel nupust „Sisesta tulemused“.</Empty></div>
      ) : (
        <>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card title="Tegelik kasum vs simulatsiooni ootus">
              {withSim.length === 0 ? (
                <Empty>Üritustega seotud salvestatud simulatsioone pole. Ava simulatsioon ürituse lehelt ja salvesta see enne üritust.</Empty>
              ) : (
                <Chart
                  height={260}
                  data={[
                    {
                      type: 'scatter', mode: 'markers', name: 'Simulatsioon (90% vahemik)', x: withSim.map((e) => e.name), y: withSim.map((e) => e.simulation!.expected_profit!),
                      error_y: { type: 'data', symmetric: false, array: withSim.map((e) => (e.simulation!.p95 ?? 0) - e.simulation!.expected_profit!), arrayminus: withSim.map((e) => e.simulation!.expected_profit! - (e.simulation!.p5 ?? 0)), color: c.s1, thickness: 1.5 },
                      marker: { size: 9, color: c.s1 }, hovertemplate: 'Oodatav %{y:,.2f} €<extra></extra>',
                    },
                    { type: 'scatter', mode: 'markers', name: 'Tegelik', x: withSim.map((e) => e.name), y: withSim.map((e) => e.actual_profit), marker: { size: 10, color: c.s2, symbol: 'diamond', line: { color: '#fff', width: 2 } }, hovertemplate: 'Tegelik %{y:,.2f} €<extra></extra>' },
                  ]}
                  layout={{ yaxis: { title: { text: 'Kasum, €' } } }}
                />
              )}
            </Card>
            <Card title="Ürituste tulemused" pad={false}>
              <Table>
                <thead><tr><th>Üritus</th><th className="text-right">Käive</th><th className="text-right">Kulud</th><th className="text-right">Kasum</th><th className="text-right">Kõrvalekalle</th></tr></thead>
                <tbody>
                  {data.events.map((e) => (
                    <tr key={e.event_id}>
                      <td><Link to={`/uritused/${e.event_id}`} className="hover:underline">{e.name}</Link> {e.is_demo && <DemoBadge />}<div className="text-[11px] text-neutral-500">{date(e.event_date)}</div></td>
                      <td className="num text-right">{money(e.revenue)}</td>
                      <td className="num text-right">{money(e.costs)}</td>
                      <td className={`num text-right font-medium ${signClass(e.actual_profit)}`}>{money(e.actual_profit)}</td>
                      <td className="num text-right">
                        {e.deviation != null ? (
                          <>
                            <span className={signClass(e.deviation)}>{money(e.deviation)}</span>
                            <div>{e.within_90 ? <Badge tone="pos">90% vahemikus</Badge> : <Badge tone="warn">väljaspool</Badge>}</div>
                          </>
                        ) : <span className="text-[12px] text-neutral-500">simulatsioon puudub</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          </div>

          <div className="mt-4">
            <Card title="Müük vs nõudluse hinnang toodete kaupa" pad={false}>
              <Table>
                <thead><tr><th>Üritus</th><th>Toode</th><th className="text-right">Toodetud</th><th className="text-right">Müüdud</th><th className="text-right">Üle jäi</th><th className="text-right">Hinnang (min / tõen. / max)</th><th>Hinnang vs tegelik</th></tr></thead>
                <tbody>
                  {data.events.flatMap((e) => e.products.map((p) => (
                    <tr key={e.event_id + p.name}>
                      <td className="text-neutral-500">{e.name}</td>
                      <td>{p.name}</td>
                      <td className="num text-right">{p.produced}</td>
                      <td className="num text-right">{p.sold}{p.sold_out && <span title="Kõik müüdi – nõudlus võis olla suurem"> +</span>}</td>
                      <td className="num text-right">{p.unsold}</td>
                      <td className="num text-right text-neutral-500">{p.demand_estimate ? p.demand_estimate.join(' / ') : '–'}</td>
                      <td>
                        {p.within_estimate == null ? '–' : p.sold_out && p.within_estimate ? <Badge tone="info">väljamüük</Badge>
                          : p.within_estimate ? <Badge tone="pos">vahemikus</Badge> : <Badge tone="warn">väljaspool</Badge>}
                      </td>
                    </tr>
                  )))}
                </tbody>
              </Table>
              <p className="border-t border-neutral-100 px-3 py-2 text-[11px] text-neutral-500 dark:border-neutral-800">„+“ tähendab, et kõik müüdi ära: tegelik nõudlus oli vähemalt nii suur (tsenseeritud vaatlus).</p>
            </Card>
          </div>
        </>
      )}

      {data.demand_history.length > 0 && (
        <div className="mt-4">
          <Card title="Varasem müük toodete kaupa (nõudluse eelduste põhjendamiseks)" pad={false}>
            <Table>
              <thead><tr><th>Toode</th><th className="text-right">Üritusi</th><th>Müüdud kogused</th><th className="text-right">Keskmine</th><th>Kasutatav empiirilise jaotusena</th></tr></thead>
              <tbody>
                {data.demand_history.map((h) => (
                  <tr key={h.product_id}>
                    <td>{h.name}</td>
                    <td className="num text-right">{h.n}</td>
                    <td className="num">{h.samples.join(', ')}</td>
                    <td className="num text-right">{n(h.mean, 1)}</td>
                    <td>{h.usable ? <Badge tone="pos">jah</Badge> : <Badge>vaja ≥ 3 ({int(3 - h.n)} veel)</Badge>}{h.censored > 0 && <span className="ml-1 text-[11px] text-neutral-500">{h.censored}× väljamüük</span>}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </div>
      )}

      <div className="mt-4">
        <Details summary="Kuidas ajaloolisi andmeid tõlgendada">
          Kui toode müüdi täielikult välja, on müüdud kogus nõudluse <i>alampiir</i>, mitte nõudlus ise. Seetõttu alahindab lihtne keskmine
          nõudlust. Simulatsioonilehel saab valida empiirilise jaotuse, mis valib juhuslikult varasemaid müügikoguseid (bootstrap), kuid
          see on mõistlik alles siis, kui samalaadseid üritusi on olnud mitu. Erinevad üritused (koolilaat vs linnalaat) ei ole omavahel
          otseselt võrreldavad.
        </Details>
      </div>
    </>
  )
}
