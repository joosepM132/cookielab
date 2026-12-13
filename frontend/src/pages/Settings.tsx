import { useState } from 'react'
import { Alert, Button, Card, Field, Input, NumberInput, PageHeader, Select, Table, Textarea } from '../components/ui'
import { useLoad } from '../lib/api'
import { useAuth, useCompany, useTheme } from '../lib/auth'
import { date } from '../lib/format'
import { settingsOf } from '../lib/settings'
import { must, supabase } from '../lib/supabase'
import type { CompanySettings, Tariff } from '../lib/types'

export default function Settings() {
  const company = useCompany()
  const { refreshCompanies, selectCompany, session } = useAuth()
  const { dark, toggle } = useTheme()
  const isOwner = company.role === 'owner'
  const [name, setName] = useState(company.name)
  const [desc, setDesc] = useState(company.description ?? '')
  const [s, setS] = useState<CompanySettings>(settingsOf(company))
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [email, setEmail] = useState('')
  const [newCompany, setNewCompany] = useState('')

  const members = useLoad(async () => {
    const rows = must(await supabase.from('company_members').select('user_id, role, joined_at, users(email, full_name)').eq('company_id', company.id)) as unknown as
      { user_id: string; role: string; joined_at: string; users: { email: string; full_name: string | null } | null }[]
    return rows
  }, [company.id])

  const setT = <K extends keyof Tariff>(k: K, v: Tariff[K]) => setS({ ...s, tariff: { ...s.tariff, [k]: v } })

  async function run(fn: () => Promise<void>, ok: string) {
    setMsg(null)
    try {
      await fn()
      setMsg({ tone: 'ok', text: ok })
    } catch (e) {
      setMsg({ tone: 'error', text: (e as Error).message })
    }
  }

  const save = () => run(async () => {
    must(await supabase.from('companies').update({ name, description: desc || null, settings: s }).eq('id', company.id))
    await refreshCompanies()
  }, 'Seaded salvestatud.')

  const addMember = () => run(async () => {
    const r = must(await supabase.rpc('add_member_by_email', { p_company: company.id, p_email: email })) as string
    if (r === 'not_found') throw new Error('Sellise e-postiga kasutajat ei leitud. Ta peab enne CookieLabis konto looma.')
    setEmail('')
    members.reload()
  }, 'Liige lisatud.')

  const seed = () => run(async () => { must(await supabase.rpc('seed_demo_data', { p_company: company.id })) }, 'Näidisandmed lisatud.')
  const unseed = () => {
    if (!confirm('Kustutada kõik näidisandmed (tooted, üritused, tagasiside, kulud, millel on silt „Näidis“)?')) return
    run(async () => { must(await supabase.rpc('delete_demo_data', { p_company: company.id })) }, 'Näidisandmed kustutatud.')
  }
  const createCompany = () => run(async () => {
    const id = must(await supabase.rpc('create_company', { p_name: newCompany })) as string
    await refreshCompanies()
    selectCompany(id)
    setNewCompany('')
  }, 'Ettevõte loodud.')

  return (
    <>
      <PageHeader title="Seaded" actions={<Button variant="primary" onClick={save} disabled={!isOwner}>Salvesta seaded</Button>} />
      {msg && <div className="mb-4"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      {!isOwner && <div className="mb-4"><Alert tone="info">Ettevõtte seadeid saab muuta ainult omanik.</Alert></div>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Ettevõte">
          <div className="space-y-3">
            <Field label="Nimi"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Kirjeldus"><Textarea value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
            <div className="flex items-center justify-between text-[13px]">
              <span>Kuvarežiim</span>
              <Button size="sm" onClick={toggle}>{dark ? 'Lülita heledaks' : 'Lülita tumedaks'}</Button>
            </div>
          </div>
        </Card>

        <Card title="Analüüsi vaikeväärtused">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Bayesi eeljaotuse kaal m" hint="Mitme „keskmise“ hinnangu jagu kaalub üldine keskmine. Suurem m = ettevaatlikum pingerida.">
              <NumberInput value={s.bayes_m} onChange={(v) => setS({ ...s, bayes_m: Math.max(0, v) })} min={0} />
            </Field>
            <Field label="Simulatsioonide arv"><NumberInput value={s.default_simulations} onChange={(v) => setS({ ...s, default_simulations: Math.min(100000, Math.max(1000, Math.round(v))) })} min={0} /></Field>
            <Field label="Max kahjumirisk (%)"><NumberInput value={s.default_max_loss * 100} onChange={(v) => setS({ ...s, default_max_loss: Math.min(100, Math.max(0, v)) / 100 })} min={0} /></Field>
            <Field label="Ahju keskmine võimsus (kW)"><NumberInput value={s.oven_kw} onChange={(v) => setS({ ...s, oven_kw: v })} min={0} /></Field>
          </div>
        </Card>

        <Card title="Elektritariif">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Pakett">
              <Select value={s.tariff.package} onChange={(e) => setT('package', e.target.value as Tariff['package'])}>
                <option value="spot">Börsihind</option><option value="fixed">Fikseeritud hind</option>
              </Select>
            </Field>
            {s.tariff.package === 'fixed'
              ? <Field label="Fikseeritud hind (€/kWh, km-ta)"><NumberInput value={s.tariff.fixed_price} onChange={(v) => setT('fixed_price', v)} min={0} /></Field>
              : <Field label="Müüja marginaal (€/kWh)"><NumberInput value={s.tariff.seller_margin} onChange={(v) => setT('seller_margin', v)} min={0} /></Field>}
            <Field label="Võrgutasu päeval (€/kWh)" hint="E–R 7–22"><NumberInput value={s.tariff.network_day} onChange={(v) => setT('network_day', v)} min={0} /></Field>
            <Field label="Võrgutasu öösel (€/kWh)" hint="Öö ja nädalavahetus"><NumberInput value={s.tariff.network_night} onChange={(v) => setT('network_night', v)} min={0} /></Field>
            <Field label="Taastuvenergia tasu (€/kWh)"><NumberInput value={s.tariff.renewable_fee} onChange={(v) => setT('renewable_fee', v)} min={0} /></Field>
            <Field label="Elektriaktsiis (€/kWh)"><NumberInput value={s.tariff.excise} onChange={(v) => setT('excise', v)} min={0} /></Field>
            <Field label="Käibemaks (%)"><NumberInput value={s.tariff.vat * 100} onChange={(v) => setT('vat', v / 100)} min={0} /></Field>
          </div>
          <p className="mt-3 text-[11px] text-neutral-500">Vaikeväärtused on ligikaudsed. Kontrolli võrgutasud oma võrguettevõtja hinnakirjast ja marginaal elektrilepingust.</p>
        </Card>

        <Card title="Liikmed" pad={false}>
          <Table>
            <thead><tr><th>Kasutaja</th><th>Roll</th><th>Liitus</th></tr></thead>
            <tbody>
              {(members.data ?? []).map((m) => (
                <tr key={m.user_id}>
                  <td>{m.users?.full_name || m.users?.email || m.user_id.slice(0, 8)}{m.user_id === session?.user.id && <span className="text-neutral-500"> (sina)</span>}</td>
                  <td>{m.role === 'owner' ? 'omanik' : 'liige'}</td>
                  <td className="text-neutral-500">{date(m.joined_at)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          {isOwner && (
            <div className="flex gap-2 border-t border-neutral-100 p-3 dark:border-neutral-800">
              <Input type="email" placeholder="liikme e-post" value={email} onChange={(e) => setEmail(e.target.value)} />
              <Button onClick={addMember} disabled={!email}>Lisa</Button>
            </div>
          )}
        </Card>

        <Card title="Näidisandmed">
          <p className="mb-3 text-[13px] text-neutral-600 dark:text-neutral-400">
            Näidisandmed on mõeldud rakenduse proovimiseks. Need on igal pool tähistatud sildiga „Näidis“ ega ole päris müügitulemused.
          </p>
          <div className="flex gap-2">
            <Button onClick={seed}>Lisa näidisandmed</Button>
            <Button variant="danger" onClick={unseed}>Kustuta näidisandmed</Button>
          </div>
        </Card>

        <Card title="Uus ettevõte">
          <p className="mb-3 text-[13px] text-neutral-600 dark:text-neutral-400">CookieLab sobib ka teistele väikeettevõtetele. Iga ettevõtte andmed on teistest eraldatud.</p>
          <div className="flex gap-2">
            <Input placeholder="Ettevõtte nimi" value={newCompany} onChange={(e) => setNewCompany(e.target.value)} />
            <Button onClick={createCompany} disabled={newCompany.trim().length < 2}>Loo</Button>
          </div>
        </Card>
      </div>
    </>
  )
}
