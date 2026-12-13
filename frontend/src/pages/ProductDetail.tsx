import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import ElectricityCalc from '../components/ElectricityCalc'
import QrCode from '../components/QrCode'
import { Alert, Badge, Button, Card, DemoBadge, Details, Empty, Field, Formula, Input, Loading, Modal, NumberInput, PageHeader, Select, Stat, Table, Textarea, cx } from '../components/ui'
import { useLoad } from '../lib/api'
import { useCompany } from '../lib/auth'
import { date, money, n, pct, signClass } from '../lib/format'
import { unitCost, unitEconomics } from '../lib/settings'
import { must, supabase } from '../lib/supabase'
import type { Batch, EventRow, Ingredient, Product, RecipeVersion } from '../lib/types'

export default function ProductDetail() {
  const { id } = useParams()
  const company = useCompany()
  const { data, error, loading, reload } = useLoad(async () => {
    const [p, r, i, b, e] = await Promise.all([
      supabase.from('products').select('*').eq('id', id!).single(),
      supabase.from('recipe_versions').select('*').eq('product_id', id!).order('version_no'),
      supabase.from('ingredients').select('*').eq('company_id', company.id),
      supabase.from('production_batches').select('*').eq('product_id', id!).order('produced_on', { ascending: false }),
      supabase.from('events').select('id,name,event_date').eq('company_id', company.id).order('event_date', { ascending: false }),
    ])
    return {
      product: must(p) as Product,
      recipes: must(r) as RecipeVersion[],
      ingredients: must(i) as Ingredient[],
      batches: must(b) as Batch[],
      events: must(e) as Pick<EventRow, 'id' | 'name' | 'event_date'>[],
    }
  }, [id, company.id])
  const [versionId, setVersionId] = useState<string | null>(null)
  const [qr, setQr] = useState<{ token: string; label: string } | null>(null)
  const [editing, setEditing] = useState(false)
  const [addingBatch, setAddingBatch] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    if (data && (!versionId || !data.recipes.some((r) => r.id === versionId))) {
      const cur = data.recipes.find((r) => r.is_current) ?? data.recipes[data.recipes.length - 1]
      setVersionId(cur?.id ?? null)
    }
  }, [data, versionId])

  if (loading && !data) return <Loading />
  if (error) return <Alert tone="error">{error}</Alert>
  if (!data) return null
  const { product, recipes, ingredients, batches } = data
  const version = recipes.find((r) => r.id === versionId) ?? null
  const ings = ingredients.filter((i) => i.recipe_version_id === versionId)
  const cost = version ? unitCost(version, ingredients) : null
  const econ = cost != null ? unitEconomics(Number(product.sale_price), cost) : null

  async function toggleArchive() {
    must(await supabase.from('products').update({ archived: !product.archived }).eq('id', product.id))
    reload()
  }

  async function newVersion() {
    const notes = prompt('Mida retseptis muudad? (valikuline)') ?? undefined
    const nid = must(await supabase.rpc('new_recipe_version', { p_product: product.id, p_notes: notes || null })) as string
    setVersionId(nid)
    reload()
  }

  async function makeCurrent(v: RecipeVersion) {
    must(await supabase.from('recipe_versions').update({ is_current: false }).eq('product_id', product.id))
    must(await supabase.from('recipe_versions').update({ is_current: true }).eq('id', v.id))
    reload()
  }

  return (
    <>
      <div className="mb-2 text-[12px]"><Link to="/tooted" className="text-neutral-500 hover:underline">← Tooted</Link></div>
      <PageHeader
        title={product.name}
        sub={<>{product.description} {product.is_demo && <DemoBadge />} {product.archived && <Badge>arhiveeritud</Badge>}</>}
        actions={
          <>
            <Button onClick={() => setQr({ token: product.feedback_token, label: product.name })}>Tagasiside QR</Button>
            <Button onClick={() => setEditing(true)}>Muuda</Button>
            <Button variant={product.archived ? 'secondary' : 'danger'} onClick={toggleArchive}>{product.archived ? 'Taasta' : 'Arhiveeri'}</Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Müügihind" value={money(Number(product.sale_price))} />
        <Stat label="Omahind" value={money(cost)} sub={version ? `retsept v${version.version_no}` : undefined} />
        <Stat label="Ühikukasum" value={money(econ?.profit)} valueClass={signClass(econ?.profit)} />
        <Stat label="Kasumimarginaal" value={pct(econ?.margin)} hint="(hind − omahind) / hind" />
        <Stat label="Juurdehindlus" value={pct(econ?.markup, 0)} hint="(hind − omahind) / omahind" />
      </div>

      {msg && <div className="mt-3"><Alert tone="ok">{msg}</Alert></div>}

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Card
            title="Retsept"
            actions={
              <div className="flex items-center gap-2">
                <Select value={versionId ?? ''} onChange={(e) => setVersionId(e.target.value)} className="h-7 w-auto text-[12px]">
                  {recipes.map((r) => (
                    <option key={r.id} value={r.id}>v{r.version_no}{r.is_current ? ' (aktiivne)' : ''}</option>
                  ))}
                </Select>
                <Button size="sm" onClick={newVersion}>Uus versioon</Button>
              </div>
            }
          >
            {!version ? (
              <Empty action={<Button onClick={newVersion}>Loo retsept</Button>}>Retsepti pole.</Empty>
            ) : (
              <RecipeEditor key={version.id} version={version} ingredients={ings} onChange={reload} onMakeCurrent={() => makeCurrent(version)} onSaved={setMsg} />
            )}
          </Card>

          <Details summary="Kuidas omahind arvutatakse">
            <Formula>omahind = (Σ tooraine + energia partii kohta + muud kulud partii kohta) / partii suurus + pakend tk kohta</Formula>
            <Formula>kasumimarginaal = (p − c) / p &nbsp;&nbsp; juurdehindlus = (p − c) / c</Formula>
            Retseptiversioonid salvestatakse eraldi. Igale tagasisidele märgitakse retseptiversioon, millega toode
            tehti, seega saab tagasiside lehel võrrelda, kuidas retsepti muutmine mõjutas hinnanguid ja omahinda.
          </Details>
        </div>

        <Card title="Tootmispartiid" actions={<Button size="sm" onClick={() => setAddingBatch(true)}>Lisa partii</Button>} pad={false}>
          {batches.length === 0 ? (
            <div className="p-4"><Empty>Partiisid pole. Partii QR-kood seob tagasiside konkreetse küpsetuskorraga.</Empty></div>
          ) : (
            <Table>
              <thead><tr><th>Kood</th><th>Kuupäev</th><th className="text-right">Tk</th><th /></tr></thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td className="font-mono text-[12px]">{b.batch_code} {b.is_demo && <DemoBadge />}
                      <div className="text-[11px] text-neutral-500">v{recipes.find((r) => r.id === b.recipe_version_id)?.version_no ?? '?'}
                        {b.event_id && ` · ${data.events.find((e) => e.id === b.event_id)?.name ?? ''}`}</div>
                    </td>
                    <td className="whitespace-nowrap text-neutral-500">{date(b.produced_on)}</td>
                    <td className="num text-right">{b.quantity}</td>
                    <td className="text-right"><Button size="sm" variant="ghost" onClick={() => setQr({ token: b.feedback_token, label: `${product.name} ${b.batch_code}` })}>QR</Button></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>

      <Modal open={!!qr} onClose={() => setQr(null)} title={`Tagasiside QR: ${qr?.label ?? ''}`}>
        {qr && <QrCode token={qr.token} label={qr.label} />}
        <p className="mt-3 text-[12px] text-neutral-500">Klient ei vaja kontot. Tagasisidelehel ei kuvata hindu ega muid ettevõtte andmeid.</p>
      </Modal>

      <EditProduct open={editing} onClose={() => setEditing(false)} product={product} onSaved={reload} />
      <AddBatch open={addingBatch} onClose={() => setAddingBatch(false)} product={product} recipes={recipes} events={data.events} onSaved={reload} />
    </>
  )
}

function RecipeEditor({ version, ingredients, onChange, onMakeCurrent, onSaved }: {
  version: RecipeVersion; ingredients: Ingredient[]; onChange: () => void; onMakeCurrent: () => void; onSaved: (m: string) => void
}) {
  const [v, setV] = useState(version)
  const [rows, setRows] = useState(ingredients)
  const [newIng, setNewIng] = useState({ name: '', quantity: 0, unit: 'g', cost: 0 })
  const [calcOpen, setCalcOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dirty = JSON.stringify(v) !== JSON.stringify(version) || JSON.stringify(rows) !== JSON.stringify(ingredients)

  useEffect(() => setRows(ingredients), [ingredients])

  const rawCost = rows.reduce((s, i) => s + Number(i.cost), 0)
  const cost = unitCost(v, rows)

  async function save() {
    setError(null)
    try {
      must(await supabase.from('recipe_versions').update({
        notes: v.notes, batch_yield: v.batch_yield, packaging_cost_unit: v.packaging_cost_unit,
        energy_cost_batch: v.energy_cost_batch, other_cost_batch: v.other_cost_batch,
      }).eq('id', v.id))
      for (const r of rows) {
        const orig = ingredients.find((i) => i.id === r.id)
        if (orig && JSON.stringify(orig) !== JSON.stringify(r)) {
          must(await supabase.from('ingredients').update({ name: r.name, quantity: r.quantity, unit: r.unit, cost: r.cost }).eq('id', r.id))
        }
      }
      onSaved(`Retsept v${v.version_no} salvestatud.`)
      onChange()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function addIngredient() {
    if (!newIng.name.trim()) return
    try {
      must(await supabase.from('ingredients').insert({ ...newIng, company_id: v.company_id, recipe_version_id: v.id }))
      setNewIng({ name: '', quantity: 0, unit: 'g', cost: 0 })
      onChange()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function remove(id: string) {
    must(await supabase.from('ingredients').delete().eq('id', id))
    onChange()
  }

  const upd = (id: string, patch: Partial<Ingredient>) => setRows(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)))

  return (
    <div className="space-y-4">
      {!version.is_current && (
        <Alert tone="info">
          See on vanem versioon. Tagasiside seotakse aktiivse versiooniga.{' '}
          <button className="underline" onClick={onMakeCurrent}>Tee aktiivseks</button>
        </Alert>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="Partii suurus (tk)"><NumberInput value={v.batch_yield} onChange={(x) => setV({ ...v, batch_yield: Math.max(1, Math.round(x)) })} min={1} /></Field>
        <Field label="Pakend tk kohta (€)"><NumberInput value={Number(v.packaging_cost_unit)} onChange={(x) => setV({ ...v, packaging_cost_unit: x })} min={0} /></Field>
        <Field label="Energia partii kohta (€)" hint={<button type="button" className="text-brand-600 hover:underline dark:text-brand-500" onClick={() => setCalcOpen(true)}>Arvuta Eleringi hinnaga</button>}>
          <NumberInput value={Number(v.energy_cost_batch)} onChange={(x) => setV({ ...v, energy_cost_batch: x })} min={0} />
        </Field>
        <Field label="Muud kulud partii kohta (€)"><NumberInput value={Number(v.other_cost_batch)} onChange={(x) => setV({ ...v, other_cost_batch: x })} min={0} /></Field>
      </div>
      <Field label="Märkused"><Input value={v.notes ?? ''} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>

      <Table>
        <thead><tr><th>Koostisosa</th><th className="w-24 text-right">Kogus</th><th className="w-20">Ühik</th><th className="w-28 text-right">Kulu partiis (€)</th><th className="w-10" /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td><Input value={r.name} onChange={(e) => upd(r.id, { name: e.target.value })} className="h-7" /></td>
              <td><NumberInput value={Number(r.quantity)} onChange={(x) => upd(r.id, { quantity: x })} min={0} className="h-7 text-right" /></td>
              <td><Input value={r.unit} onChange={(e) => upd(r.id, { unit: e.target.value })} className="h-7" /></td>
              <td><NumberInput value={Number(r.cost)} onChange={(x) => upd(r.id, { cost: x })} min={0} className="h-7 text-right" /></td>
              <td><button onClick={() => remove(r.id)} className="px-1 text-neutral-400 hover:text-red-600" aria-label="Eemalda">✕</button></td>
            </tr>
          ))}
          <tr>
            <td><Input placeholder="Lisa koostisosa…" value={newIng.name} onChange={(e) => setNewIng({ ...newIng, name: e.target.value })} className="h-7" onKeyDown={(e) => e.key === 'Enter' && addIngredient()} /></td>
            <td><NumberInput value={newIng.quantity} onChange={(x) => setNewIng({ ...newIng, quantity: x })} min={0} className="h-7 text-right" /></td>
            <td><Input value={newIng.unit} onChange={(e) => setNewIng({ ...newIng, unit: e.target.value })} className="h-7" /></td>
            <td><NumberInput value={newIng.cost} onChange={(x) => setNewIng({ ...newIng, cost: x })} min={0} className="h-7 text-right" /></td>
            <td><Button size="sm" onClick={addIngredient} disabled={!newIng.name.trim()}>+</Button></td>
          </tr>
        </tbody>
      </Table>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-3 dark:border-neutral-800">
        <div className="num text-[13px] text-neutral-600 dark:text-neutral-400">
          Tooraine {money(rawCost)} · partii kokku {money(rawCost + Number(v.energy_cost_batch) + Number(v.other_cost_batch) + Number(v.packaging_cost_unit) * v.batch_yield)} ·{' '}
          <span className="font-semibold text-neutral-900 dark:text-neutral-100">omahind {n(cost, 3)} € / tk</span>
        </div>
        <Button variant="primary" onClick={save} disabled={!dirty} className={cx(!dirty && 'opacity-40')}>Salvesta muudatused</Button>
      </div>
      {error && <Alert tone="error">{error}</Alert>}

      <Modal open={calcOpen} onClose={() => setCalcOpen(false)} title="Partii elektrikulu" wide>
        <ElectricityCalc onUse={(total) => { setV({ ...v, energy_cost_batch: Math.round(total * 10000) / 10000 }); setCalcOpen(false) }} />
      </Modal>
    </div>
  )
}

function EditProduct({ open, onClose, product, onSaved }: { open: boolean; onClose: () => void; product: Product; onSaved: () => void }) {
  const [name, setName] = useState(product.name)
  const [desc, setDesc] = useState(product.description ?? '')
  const [price, setPrice] = useState(Number(product.sale_price))
  const [error, setError] = useState<string | null>(null)
  async function save() {
    try {
      must(await supabase.from('products').update({ name, description: desc || null, sale_price: price }).eq('id', product.id))
      onSaved()
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Muuda toodet">
      <div className="space-y-3">
        <Field label="Nimetus"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Kirjeldus"><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <Field label="Müügihind (€)"><NumberInput value={price} onChange={setPrice} min={0} /></Field>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Loobu</Button><Button variant="primary" onClick={save}>Salvesta</Button></div>
      </div>
    </Modal>
  )
}

function AddBatch({ open, onClose, product, recipes, events, onSaved }: {
  open: boolean; onClose: () => void; product: Product; recipes: RecipeVersion[]; events: Pick<EventRow, 'id' | 'name' | 'event_date'>[]; onSaved: () => void
}) {
  const cur = recipes.find((r) => r.is_current)
  const [code, setCode] = useState('')
  const [day, setDay] = useState(new Date().toISOString().slice(0, 10))
  const [qty, setQty] = useState(cur?.batch_yield ?? 30)
  const [recipe, setRecipe] = useState(cur?.id ?? '')
  const [eventId, setEventId] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function save() {
    try {
      must(await supabase.from('production_batches').insert({
        company_id: product.company_id, product_id: product.id, recipe_version_id: recipe || null,
        event_id: eventId || null, batch_code: code.trim(), produced_on: day, quantity: qty,
      }))
      onSaved()
      onClose()
      setCode('')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Uus tootmispartii">
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Partii kood"><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="nt SOKO-03" /></Field>
          <Field label="Valmistatud"><Input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
          <Field label="Kogus (tk)"><NumberInput value={qty} onChange={(v) => setQty(Math.round(v))} min={0} /></Field>
          <Field label="Retsept">
            <Select value={recipe} onChange={(e) => setRecipe(e.target.value)}>
              {recipes.map((r) => <option key={r.id} value={r.id}>v{r.version_no}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Müügiüritus (valikuline)">
          <Select value={eventId} onChange={(e) => setEventId(e.target.value)}>
            <option value="">–</option>
            {events.map((e) => <option key={e.id} value={e.id}>{e.name} ({date(e.event_date)})</option>)}
          </Select>
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Loobu</Button><Button variant="primary" onClick={save} disabled={!code.trim()}>Salvesta</Button></div>
      </div>
    </Modal>
  )
}
