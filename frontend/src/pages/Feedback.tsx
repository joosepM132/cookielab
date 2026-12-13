import { useState } from 'react'
import { Chart, useChartColors } from '../components/Chart'
import { Alert, Badge, Button, Card, Details, Empty, Field, Formula, Loading, PageHeader, Select, Stat, Table } from '../components/ui'
import { api, useLoad } from '../lib/api'
import { useCompany } from '../lib/auth'
import { dateTime, n, pct } from '../lib/format'
import { must, supabase } from '../lib/supabase'
import type { Describe, Product, RecipeVersion } from '../lib/types'

interface Stats {
  global_mean: number
  bayes_m: number
  ratings: { product_id: string; name: string; n: number; mean: number | null; bayes: number | null; low_data: boolean }[]
  criteria: Record<string, Describe>
  n: number
  would_buy_again: { yes: number; n: number; share: number | null }
  comments: { comment: string; overall: number; created_at: string; product_id: string }[]
  versions: { id: string; version_no: number; notes: string | null; n: number; mean: number | null; ci: [number, number] | null; bayes: number }[]
}

interface Compare {
  n_a: number; n_b: number; mean_a: number | null; mean_b: number | null; sufficient: boolean; conclusion: string
  diff?: number; t_statistic?: number | null; t_pvalue?: number; u_statistic?: number; u_pvalue?: number
  bootstrap_ci?: [number, number]; cohens_d?: number | null; significant?: boolean; criterion: string
}

const CRIT_OPTS = [
  ['overall', 'Üldine rahulolu'], ['taste', 'Maitse'], ['texture', 'Tekstuur'],
  ['appearance', 'Välimus'], ['size', 'Suurus'], ['value_for_money', 'Hinna ja kvaliteedi suhe'],
] as const

export default function Feedback() {
  const company = useCompany()
  const c = useChartColors()
  const [productId, setProductId] = useState('')
  const [versionId, setVersionId] = useState('')
  const [crit, setCrit] = useState('overall')

  const base = useLoad(async () => {
    const [p, r] = await Promise.all([
      supabase.from('products').select('id,name,archived').eq('company_id', company.id).order('name'),
      supabase.from('recipe_versions').select('id,product_id,version_no,notes').eq('company_id', company.id).order('version_no'),
    ])
    return { products: must(p) as Pick<Product, 'id' | 'name' | 'archived'>[], recipes: must(r) as Pick<RecipeVersion, 'id' | 'product_id' | 'version_no' | 'notes'>[] }
  }, [company.id])

  const qs = new URLSearchParams()
  if (productId) qs.set('product_id', productId)
  if (versionId) qs.set('recipe_version_id', versionId)
  const stats = useLoad(() => api<Stats>(`/api/companies/${company.id}/feedback/stats?${qs}`), [company.id, productId, versionId])

  if ((base.loading && !base.data) || (stats.loading && !stats.data)) return <Loading />
  if (base.error || stats.error) return <Alert tone="error">{base.error || stats.error}</Alert>
  if (!base.data || !stats.data) return null
  const s = stats.data
  const sel = s.criteria[crit]
  const versions = base.data.recipes.filter((r) => r.product_id === productId)

  return (
    <>
      <PageHeader title="Klienditagasiside" sub="Hinnangud kogutakse QR-koodiga avalikult lehelt (vt toote leht → Tagasiside QR)." />

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label="Toode" className="w-56">
          <Select value={productId} onChange={(e) => { setProductId(e.target.value); setVersionId('') }}>
            <option value="">Kõik tooted</option>
            {base.data.products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        {productId && (
          <Field label="Retseptiversioon" className="w-40">
            <Select value={versionId} onChange={(e) => setVersionId(e.target.value)}>
              <option value="">Kõik</option>
              {versions.map((v) => <option key={v.id} value={v.id}>v{v.version_no}</option>)}
            </Select>
          </Field>
        )}
        {stats.loading && <span className="pb-2 text-[12px] text-neutral-500">uuendan…</span>}
      </div>

      {s.n === 0 ? (
        <Empty>Valitud filtriga tagasisidet pole.</Empty>
      ) : (
        <>
          {s.n < 5 && <div className="mb-3"><Alert tone="warn">Ainult {s.n} hinnangut. Statistilised näitajad on väga ebakindlad, järeldusi ei tasu veel teha.</Alert></div>}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Hinnanguid" value={s.n} />
            <Stat label="Üldine rahulolu (keskmine)" value={n(s.criteria.overall.mean, 2)} sub={s.criteria.overall.ci ? `95% UV ${n(s.criteria.overall.ci[0], 2)}–${n(s.criteria.overall.ci[1], 2)}` : 'UV arvutamiseks vähe andmeid'} />
            <Stat label="Mediaan / standardhälve" value={`${n(s.criteria.overall.median, 1)} / ${n(s.criteria.overall.std, 2)}`} />
            <Stat label="Ostaks uuesti" value={pct(s.would_buy_again.share, 0)} sub={`${s.would_buy_again.yes} / ${s.would_buy_again.n} vastanut`} />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card title="Kriteeriumite keskmised (95% usaldusvahemik)">
              <Chart
                height={250}
                data={[{
                  type: 'bar', orientation: 'h',
                  y: CRIT_OPTS.map(([k]) => s.criteria[k].label ?? k).reverse(),
                  x: CRIT_OPTS.map(([k]) => s.criteria[k].mean ?? 0).reverse(),
                  error_x: {
                    type: 'data', symmetric: false, color: c.ink2, thickness: 1.5, width: 4,
                    array: CRIT_OPTS.map(([k]) => { const d = s.criteria[k]; return d.ci && d.mean != null ? d.ci[1] - d.mean : 0 }).reverse(),
                    arrayminus: CRIT_OPTS.map(([k]) => { const d = s.criteria[k]; return d.ci && d.mean != null ? d.mean - d.ci[0] : 0 }).reverse(),
                  },
                  marker: { color: c.s1 },
                  hovertemplate: '%{y}: %{x:.2f}<extra></extra>',
                }]}
                layout={{ xaxis: { range: [0, 10.2], dtick: 1 }, margin: { l: 8, r: 12, t: 8, b: 8 } }}
              />
            </Card>
            <Card title="Hinnangute jaotus" actions={
              <Select value={crit} onChange={(e) => setCrit(e.target.value)} className="h-7 w-auto text-[12px]">
                {CRIT_OPTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            }>
              <Chart
                height={250}
                data={[{
                  type: 'bar',
                  x: Object.keys(sel.distribution),
                  y: Object.values(sel.distribution),
                  marker: { color: c.s1 },
                  hovertemplate: 'Hinnang %{x}: %{y} korda<extra></extra>',
                }]}
                layout={{ xaxis: { title: { text: 'Hinnang' }, type: 'category' }, yaxis: { title: { text: 'Arv' } } }}
              />
              <div className="num mt-1 text-[12px] text-neutral-500">
                n = {sel.n} · keskmine {n(sel.mean, 2)} · mediaan {n(sel.median, 1)} · SD {n(sel.std, 2)}
              </div>
            </Card>
          </div>
        </>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Toodete pingerida" pad={false}>
          <Table>
            <thead><tr><th>Toode</th><th className="text-right">n</th><th className="text-right">Keskmine</th><th className="text-right">Bayesi keskmine</th></tr></thead>
            <tbody>
              {s.ratings.map((r) => (
                <tr key={r.product_id}>
                  <td>{r.name} {r.low_data && r.n > 0 && <Badge tone="warn">vähe andmeid</Badge>}</td>
                  <td className="num text-right">{r.n}</td>
                  <td className="num text-right text-neutral-500">{n(r.mean, 2)}</td>
                  <td className="num text-right font-medium">{r.n ? n(r.bayes, 2) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="border-t border-neutral-100 px-3 py-2 text-[11px] text-neutral-500 dark:border-neutral-800">
            Üldine keskmine C = {n(s.global_mean, 2)}, eeljaotuse kaal m = {s.bayes_m} (muudetav seadetes).
          </p>
        </Card>

        {productId && s.versions.length > 0 ? (
          <Card title="Retseptiversioonid" pad={false}>
            <Table>
              <thead><tr><th>Versioon</th><th className="text-right">n</th><th className="text-right">Keskmine</th><th className="text-right">95% UV</th><th className="text-right">Bayes</th></tr></thead>
              <tbody>
                {s.versions.map((v) => (
                  <tr key={v.id}>
                    <td>v{v.version_no} <span className="text-[12px] text-neutral-500">{v.notes}</span></td>
                    <td className="num text-right">{v.n}</td>
                    <td className="num text-right">{n(v.mean, 2)}</td>
                    <td className="num text-right text-neutral-500">{v.ci ? `${n(v.ci[0], 2)}–${n(v.ci[1], 2)}` : '–'}</td>
                    <td className="num text-right font-medium">{v.n ? n(v.bayes, 2) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        ) : (
          <Card title="Viimased kommentaarid" pad={false}>
            <Comments s={s} products={base.data.products} />
          </Card>
        )}
      </div>

      {productId && s.versions.length > 0 && (
        <div className="mt-4"><Card title="Viimased kommentaarid" pad={false}><Comments s={s} products={base.data.products} /></Card></div>
      )}

      <div className="mt-4">
        <CompareTool companyId={company.id} products={base.data.products} recipes={base.data.recipes} />
      </div>

      <div className="mt-4">
        <Details summary="Statistilised meetodid">
          <p><b>Bayesi korrigeeritud keskmine</b> tõmbab väheste hinnangutega toote keskmise üldise keskmise poole:</p>
          <Formula>R = (v · r + m · C) / (v + m)</Formula>
          <p>kus v on toote hinnangute arv, r toote keskmine, C kõigi toodete keskmine ja m eeljaotuse kaal. Näiteks üks hinnang 10 annab
            R = (1·10 + {s.bayes_m}·{n(s.global_mean, 2)}) / {1 + s.bayes_m} = {n((10 + s.bayes_m * s.global_mean) / (1 + s.bayes_m), 2)}.</p>
          <p className="mt-2"><b>95% usaldusvahemik</b> keskmisele (Studenti t-jaotus):</p>
          <Formula>x̄ ± t₀.₉₇₅;ₙ₋₁ · s / √n</Formula>
          <p className="mt-2"><b>Võrdlus.</b> Kahte gruppi võrreldakse Welchi t-testiga (ei eelda võrdseid dispersioone), Mann–Whitney U-testiga
            (ei eelda normaaljaotust) ja bootstrap-meetodiga (5000 kordust, fikseeritud seeme). Erinevust peetakse oluliseks ainult siis, kui
            t-testi p &lt; 0,05 <i>ja</i> bootstrap-usaldusvahemik ei sisalda nulli. Alla 5 hinnanguga gruppide puhul järeldusi ei tehta.</p>
        </Details>
      </div>
    </>
  )
}

function Comments({ s, products }: { s: Stats; products: Pick<Product, 'id' | 'name'>[] }) {
  if (s.comments.length === 0) return <div className="p-4"><Empty>Kommentaare pole.</Empty></div>
  return (
    <ul className="max-h-80 divide-y divide-neutral-100 overflow-y-auto dark:divide-neutral-800">
      {s.comments.map((cm, i) => (
        <li key={i} className="px-4 py-2 text-[13px]">
          <div>{cm.comment}</div>
          <div className="mt-0.5 text-[11px] text-neutral-500">
            {products.find((p) => p.id === cm.product_id)?.name} · üldine {cm.overall}/10 · {dateTime(cm.created_at)}
          </div>
        </li>
      ))}
    </ul>
  )
}

function CompareTool({ companyId, products, recipes }: {
  companyId: string; products: Pick<Product, 'id' | 'name'>[]; recipes: Pick<RecipeVersion, 'id' | 'product_id' | 'version_no'>[]
}) {
  const [a, setA] = useState({ product_id: products[0]?.id ?? '', recipe_version_id: '' })
  const [b, setB] = useState({ product_id: products[1]?.id ?? products[0]?.id ?? '', recipe_version_id: '' })
  const [criterion, setCriterion] = useState('overall')
  const [res, setRes] = useState<Compare | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run() {
    setError(null)
    try {
      setRes(await api<Compare>(`/api/companies/${companyId}/feedback/compare`, {
        body: {
          a: { product_id: a.product_id, recipe_version_id: a.recipe_version_id || null },
          b: { product_id: b.product_id, recipe_version_id: b.recipe_version_id || null },
          criterion,
        },
      }))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const groupSel = (g: typeof a, set: (v: typeof a) => void, label: string) => (
    <div className="flex gap-2">
      <Field label={`Grupp ${label}`} className="w-44">
        <Select value={g.product_id} onChange={(e) => set({ product_id: e.target.value, recipe_version_id: '' })}>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </Field>
      <Field label="Versioon" className="w-24">
        <Select value={g.recipe_version_id} onChange={(e) => set({ ...g, recipe_version_id: e.target.value })}>
          <option value="">Kõik</option>
          {recipes.filter((r) => r.product_id === g.product_id).map((r) => <option key={r.id} value={r.id}>v{r.version_no}</option>)}
        </Select>
      </Field>
    </div>
  )

  return (
    <Card title="Toodete või retseptiversioonide võrdlus">
      <div className="flex flex-wrap items-end gap-4">
        {groupSel(a, setA, 'A')}
        {groupSel(b, setB, 'B')}
        <Field label="Kriteerium" className="w-48">
          <Select value={criterion} onChange={(e) => setCriterion(e.target.value)}>
            {CRIT_OPTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        <Button variant="primary" onClick={run} disabled={!a.product_id || !b.product_id}>Võrdle</Button>
      </div>
      {error && <div className="mt-3"><Alert tone="error">{error}</Alert></div>}
      {res && (
        <div className="mt-4 space-y-3">
          <Alert tone={!res.sufficient ? 'warn' : res.significant ? 'ok' : 'info'}>{res.conclusion}</Alert>
          <Table>
            <thead><tr><th>Näitaja</th><th className="text-right">Väärtus</th></tr></thead>
            <tbody>
              <tr><td>Keskmine A (n = {res.n_a})</td><td className="num text-right">{n(res.mean_a, 2)}</td></tr>
              <tr><td>Keskmine B (n = {res.n_b})</td><td className="num text-right">{n(res.mean_b, 2)}</td></tr>
              {res.sufficient && (
                <>
                  <tr><td>Vahe A − B</td><td className="num text-right">{n(res.diff, 2)}</td></tr>
                  <tr><td>Bootstrap 95% UV vahele</td><td className="num text-right">{res.bootstrap_ci ? `${n(res.bootstrap_ci[0], 2)} … ${n(res.bootstrap_ci[1], 2)}` : '–'}</td></tr>
                  <tr><td>Welchi t-test: t / p</td><td className="num text-right">{n(res.t_statistic, 3)} / {n(res.t_pvalue, 4)}</td></tr>
                  <tr><td>Mann–Whitney U: U / p</td><td className="num text-right">{n(res.u_statistic, 1)} / {n(res.u_pvalue, 4)}</td></tr>
                  <tr><td>Efekti suurus (Cohen d)</td><td className="num text-right">{n(res.cohens_d, 2)}</td></tr>
                </>
              )}
            </tbody>
          </Table>
        </div>
      )}
    </Card>
  )
}
