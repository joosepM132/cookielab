import { useState } from 'react'
import { useParams } from 'react-router'
import { Alert, Button, Loading, Textarea, cx } from '../components/ui'
import { useLoad } from '../lib/api'
import { must, supabase } from '../lib/supabase'

const QUESTIONS = [
  { key: 'p_taste', label: 'Maitse' },
  { key: 'p_texture', label: 'Tekstuur' },
  { key: 'p_appearance', label: 'Välimus' },
  { key: 'p_size', label: 'Suurus' },
  { key: 'p_value', label: 'Hinna ja kvaliteedi suhe' },
  { key: 'p_overall', label: 'Üldine rahulolu' },
] as const

type Key = (typeof QUESTIONS)[number]['key']

interface Target {
  product_name: string
  product_description: string | null
  company_name: string
  batch_code: string | null
}

/** Avalik leht: klient ei pea sisse logima. Andmebaasist loetakse ainult toote nimi. */
export default function PublicFeedback() {
  const { token } = useParams()
  const { data, error, loading } = useLoad(async () => {
    const rows = must(await supabase.rpc('get_feedback_target', { p_token: token })) as Target[]
    return rows[0] ?? null
  }, [token])
  const [scores, setScores] = useState<Partial<Record<Key, number>>>({})
  const [buy, setBuy] = useState<boolean | null>(null)
  const [comment, setComment] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const complete = QUESTIONS.every((q) => scores[q.key])

  async function submit() {
    setBusy(true)
    setErr(null)
    try {
      must(await supabase.rpc('submit_feedback', {
        p_token: token, ...scores, p_would_buy: buy, p_comment: comment || null,
      }))
      setSent(true)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <Loading />
  return (
    <div className="mx-auto min-h-screen max-w-md px-4 py-8">
      {error && <Alert tone="error">Lehte ei õnnestunud laadida. Proovi hiljem uuesti.</Alert>}
      {!error && !data && <Alert tone="warn">See tagasisidelink ei ole enam kehtiv.</Alert>}
      {data && (sent ? (
        <div className="rounded-md border border-neutral-200 bg-white p-6 text-center dark:border-neutral-800 dark:bg-neutral-900">
          <div className="text-[15px] font-medium">Aitäh!</div>
          <p className="mt-1 text-[13px] text-neutral-500">Sinu hinnang aitab {data.company_name} meeskonnal küpsiseid paremaks teha.</p>
        </div>
      ) : (
        <>
          <div className="mb-5">
            <div className="text-[12px] text-neutral-500">{data.company_name}</div>
            <h1 className="text-xl font-semibold tracking-tight">{data.product_name}</h1>
            {data.product_description && <p className="mt-0.5 text-[13px] text-neutral-500">{data.product_description}</p>}
            {data.batch_code && <p className="mt-1 font-mono text-[11px] text-neutral-400">Partii {data.batch_code}</p>}
          </div>

          <p className="mb-4 text-[13px] text-neutral-600 dark:text-neutral-400">Hinda skaalal 1–10 (1 = väga halb, 10 = suurepärane). Konto pole vaja.</p>

          <div className="space-y-5">
            {QUESTIONS.map((q) => (
              <fieldset key={q.key}>
                <legend className="mb-1.5 text-[13px] font-medium">{q.label}</legend>
                <div className="grid grid-cols-10 gap-1">
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setScores({ ...scores, [q.key]: v })}
                      aria-pressed={scores[q.key] === v}
                      className={cx(
                        'num h-9 rounded border text-[13px]',
                        scores[q.key] === v
                          ? 'border-brand-600 bg-brand-600 text-white'
                          : 'border-neutral-300 bg-white hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900',
                      )}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </fieldset>
            ))}

            <fieldset>
              <legend className="mb-1.5 text-[13px] font-medium">Kas ostaksid seda toodet uuesti?</legend>
              <div className="flex gap-2">
                {[{ v: true, l: 'Jah' }, { v: false, l: 'Ei' }].map((o) => (
                  <button key={o.l} type="button" onClick={() => setBuy(buy === o.v ? null : o.v)}
                    className={cx('h-9 flex-1 rounded border text-[13px]', buy === o.v ? 'border-brand-600 bg-brand-600 text-white' : 'border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900')}>
                    {o.l}
                  </button>
                ))}
              </div>
            </fieldset>

            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium">Kommentaar (valikuline)</span>
              <Textarea value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} placeholder="Mis meeldis, mida muuta?" />
            </label>

            {err && <Alert tone="error">{err}</Alert>}
            <Button variant="primary" className="h-10 w-full" disabled={!complete || busy} onClick={submit}>
              {busy ? 'Saadan…' : complete ? 'Saada tagasiside' : 'Vasta kõigile hinnangutele'}
            </Button>
          </div>
        </>
      ))}
    </div>
  )
}
