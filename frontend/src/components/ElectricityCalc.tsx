import { useState } from 'react'
import { api } from '../lib/api'
import { useCompany } from '../lib/auth'
import { money, n } from '../lib/format'
import { settingsOf } from '../lib/settings'
import type { Tariff } from '../lib/types'
import { Chart, useChartColors } from './Chart'
import { Alert, Button, Field, Input, NumberInput, Segmented, Select, Table } from './ui'

interface CostResult {
  kwh: number
  breakdown: { spot: number | null; seller_margin: number; energy: number; network: number; renewable_fee: number; excise: number; vat: number }
  total_without_vat: number
  total: number
  avg_price_kwh: number | null
  intervals: { ts: string; kwh: number; price_mwh: number; day: boolean }[]
  source: 'api' | 'cache' | null
}

function todayLocal() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Küpsetamise elektrikulu Eleringi börsihinna (või fikseeritud hinna) põhjal. */
export default function ElectricityCalc({ onUse }: { onUse?: (total: number, kwh: number) => void }) {
  const company = useCompany()
  const s = settingsOf(company)
  const [day, setDay] = useState(todayLocal())
  const [time, setTime] = useState('10:00')
  const [duration, setDuration] = useState(1.5)
  const [mode, setMode] = useState<'power' | 'energy' | 'manual'>('power')
  const [power, setPower] = useState(s.oven_kw)
  const [energy, setEnergy] = useState(2)
  const [manual, setManual] = useState(0.5)
  const [pkg, setPkg] = useState<Tariff['package']>(s.tariff.package)
  const [res, setRes] = useState<CostResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const c = useChartColors()

  async function calc() {
    setBusy(true)
    setError(null)
    setRes(null)
    try {
      const r = await api<CostResult>('/api/electricity/cost', {
        body: {
          start: `${day}T${time}:00`,
          duration_h: duration,
          power_kw: mode === 'power' ? power : null,
          energy_kwh: mode === 'energy' ? energy : null,
          tariff: { ...s.tariff, package: pkg },
        },
      })
      setRes(r)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const rows = res
    ? [
        ...(res.breakdown.spot != null ? [['Börsihind (Elering)', res.breakdown.spot]] : []),
        ...(res.breakdown.seller_margin ? [['Müüja marginaal', res.breakdown.seller_margin]] : []),
        ...(pkg === 'fixed' ? [['Energia (fikseeritud hind)', res.breakdown.energy]] : []),
        ['Võrgutasu', res.breakdown.network],
        ['Taastuvenergia tasu', res.breakdown.renewable_fee],
        ['Elektriaktsiis', res.breakdown.excise],
        [`Käibemaks ${Math.round(s.tariff.vat * 100)}%`, res.breakdown.vat],
      ] as [string, number][]
    : []

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'power', label: 'Ahju võimsus' },
            { value: 'energy', label: 'Mõõdetud kWh' },
            { value: 'manual', label: 'Sisestan käsitsi' },
          ]}
        />
      </div>

      {mode === 'manual' ? (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Elektrikulu kokku (€)" hint="Nt arve põhjal või kui API ei tööta">
            <NumberInput value={manual} onChange={setManual} min={0} />
          </Field>
          <div className="flex items-end">
            {onUse && <Button variant="primary" onClick={() => onUse(manual, 0)}>Kasuta seda summat</Button>}
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Küpsetamise kuupäev">
              <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
            </Field>
            <Field label="Algus">
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
            <Field label="Kestus (h)">
              <NumberInput value={duration} onChange={setDuration} min={0} />
            </Field>
            {mode === 'power' ? (
              <Field label="Ahju võimsus (kW)" hint="Keskmine, mitte maksimaalne">
                <NumberInput value={power} onChange={setPower} min={0} />
              </Field>
            ) : (
              <Field label="Energiakulu (kWh)">
                <NumberInput value={energy} onChange={setEnergy} min={0} />
              </Field>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Elektripakett" className="w-48">
              <Select value={pkg} onChange={(e) => setPkg(e.target.value as Tariff['package'])}>
                <option value="spot">Börsihind</option>
                <option value="fixed">Fikseeritud ({n(s.tariff.fixed_price, 4)} €/kWh)</option>
              </Select>
            </Field>
            <Button variant="primary" onClick={calc} disabled={busy}>{busy ? 'Arvutan…' : 'Arvuta'}</Button>
          </div>
        </>
      )}

      {error && (
        <Alert tone="error">
          {error}
          {mode !== 'manual' && (
            <button className="ml-2 underline" onClick={() => setMode('manual')}>Sisesta käsitsi</button>
          )}
        </Alert>
      )}

      {res && mode !== 'manual' && (
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <Table>
              <tbody>
                {rows.map(([label, v]) => (
                  <tr key={label}><td>{label}</td><td className="num text-right">{money(v)}</td></tr>
                ))}
                <tr className="font-semibold"><td>Kokku ({n(res.kwh, 2)} kWh)</td><td className="num text-right">{money(res.total)}</td></tr>
              </tbody>
            </Table>
            <p className="mt-2 text-[11px] text-neutral-500">
              Keskmine hind {n(res.avg_price_kwh, 3)} €/kWh. Tariifid on pärit seadetest.
              {res.source && <> Börsihinnad: Elering ({res.source === 'cache' ? 'andmebaasi vahemälust' : 'API'}).</>}
            </p>
            {onUse && <Button className="mt-3" variant="primary" onClick={() => onUse(res.total, res.kwh)}>Kasuta tulemust</Button>}
          </div>
          {res.intervals.length > 0 && pkg === 'spot' && (
            <Chart
              height={200}
              data={[{
                type: 'bar',
                x: res.intervals.map((i) => i.ts),
                y: res.intervals.map((i) => i.price_mwh / 10),
                marker: { color: c.s1 },
                hovertemplate: '%{x|%H:%M}<br>%{y:.2f} senti/kWh<extra></extra>',
              }]}
              layout={{ yaxis: { title: { text: 's/kWh' } }, xaxis: { tickformat: '%H:%M', type: 'date' } }}
            />
          )}
        </div>
      )}
    </div>
  )
}
