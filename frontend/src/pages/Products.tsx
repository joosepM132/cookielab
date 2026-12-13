import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Alert, Badge, Button, Card, DemoBadge, Empty, Field, Input, Loading, Modal, NumberInput, PageHeader, Table, Textarea } from '../components/ui'
import { useLoad } from '../lib/api'
import { useCompany } from '../lib/auth'
import { money, pct, signClass } from '../lib/format'
import { unitCost, unitEconomics } from '../lib/settings'
import { must, supabase } from '../lib/supabase'
import type { Ingredient, Product, RecipeVersion } from '../lib/types'

export default function Products() {
  const company = useCompany()
  const [showArchived, setShowArchived] = useState(false)
  const [adding, setAdding] = useState(false)
  const { data, error, loading, reload } = useLoad(async () => {
    const [products, recipes, ingredients] = await Promise.all([
      supabase.from('products').select('*').eq('company_id', company.id).order('created_at'),
      supabase.from('recipe_versions').select('*').eq('company_id', company.id),
      supabase.from('ingredients').select('*').eq('company_id', company.id),
    ])
    return {
      products: must(products) as Product[],
      recipes: must(recipes) as RecipeVersion[],
      ingredients: must(ingredients) as Ingredient[],
    }
  }, [company.id])

  if (loading && !data) return <Loading />
  if (error) return <Alert tone="error">{error}</Alert>
  if (!data) return null

  const list = data.products.filter((p) => showArchived || !p.archived)

  return (
    <>
      <PageHeader
        title="Tooted ja retseptid"
        sub="Omahind arvutatakse aktiivse retseptiversiooni koostisosadest ja kuludest."
        actions={
          <>
            <label className="flex items-center gap-1.5 text-[13px] text-neutral-600 dark:text-neutral-400">
              <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Näita arhiveerituid
            </label>
            <Button variant="primary" onClick={() => setAdding(true)}>Lisa toode</Button>
          </>
        }
      />

      {list.length === 0 ? (
        <Empty action={<Button variant="primary" onClick={() => setAdding(true)}>Lisa esimene toode</Button>}>Tooteid pole veel lisatud.</Empty>
      ) : (
        <Card pad={false}>
          <Table>
            <thead>
              <tr>
                <th>Toode</th>
                <th className="text-right">Hind</th>
                <th className="text-right">Omahind</th>
                <th className="text-right">Ühikukasum</th>
                <th className="text-right">Marginaal</th>
                <th className="text-right">Juurdehindlus</th>
                <th>Retsept</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const versions = data.recipes.filter((r) => r.product_id === p.id)
                const cur = versions.find((r) => r.is_current) ?? [...versions].sort((a, b) => b.version_no - a.version_no)[0]
                const e = cur ? unitEconomics(Number(p.sale_price), unitCost(cur, data.ingredients)) : null
                return (
                  <tr key={p.id} className={p.archived ? 'opacity-50' : ''}>
                    <td>
                      <Link to={`/tooted/${p.id}`} className="font-medium hover:underline">{p.name}</Link>{' '}
                      {p.is_demo && <DemoBadge />} {p.archived && <Badge>arhiveeritud</Badge>}
                      {p.description && <div className="max-w-xs truncate text-[12px] text-neutral-500">{p.description}</div>}
                    </td>
                    <td className="num text-right">{money(Number(p.sale_price))}</td>
                    <td className="num text-right">{e ? money(e.cost) : '–'}</td>
                    <td className={`num text-right font-medium ${signClass(e?.profit)}`}>{e ? money(e.profit) : '–'}</td>
                    <td className="num text-right">{pct(e?.margin)}</td>
                    <td className="num text-right">{pct(e?.markup, 0)}</td>
                    <td className="text-neutral-500">{cur ? `v${cur.version_no}` : <Badge tone="warn">puudub</Badge>}</td>
                  </tr>
                )
              })}
            </tbody>
          </Table>
        </Card>
      )}

      <AddProduct open={adding} onClose={() => setAdding(false)} onSaved={reload} companyId={company.id} />
    </>
  )
}

function AddProduct({ open, onClose, onSaved, companyId }: { open: boolean; onClose: () => void; onSaved: () => void; companyId: string }) {
  const nav = useNavigate()
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [price, setPrice] = useState(1.5)
  const [yieldQ, setYieldQ] = useState(30)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const p = must(await supabase.from('products').insert({ company_id: companyId, name, description: desc || null, sale_price: price }).select().single()) as Product
      must(await supabase.from('recipe_versions').insert({ company_id: companyId, product_id: p.id, version_no: 1, batch_yield: yieldQ, notes: 'Esimene versioon' }))
      onSaved()
      onClose()
      nav(`/tooted/${p.id}`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Uus toode">
      <form onSubmit={submit} className="space-y-3">
        <Field label="Nimetus"><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Kirjeldus"><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Müügihind (€)"><NumberInput value={price} onChange={setPrice} min={0} /></Field>
          <Field label="Partii suurus (tk)" hint="Mitu tükki ühest retseptist tuleb"><NumberInput value={yieldQ} onChange={(v) => setYieldQ(Math.max(1, Math.round(v)))} min={1} /></Field>
        </div>
        <p className="text-[12px] text-neutral-500">Koostisosad ja kulud lisad järgmisel lehel.</p>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>Loobu</Button>
          <Button variant="primary" disabled={busy}>Salvesta</Button>
        </div>
      </form>
    </Modal>
  )
}
