import { useState, type FormEvent } from 'react'
import { Alert, Button, Field, Input, Textarea } from '../components/ui'
import { useAuth } from '../lib/auth'
import { must, supabase } from '../lib/supabase'

export default function Onboarding() {
  const { refreshCompanies, selectCompany, signOut, session } = useAuth()
  const [name, setName] = useState('')
  const [desc, setDesc] = useState('')
  const [demo, setDemo] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const id = must(await supabase.rpc('create_company', { p_name: name, p_description: desc || null })) as string
      if (demo) must(await supabase.rpc('seed_demo_data', { p_company: id }))
      selectCompany(id)
      await refreshCompanies()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={submit} className="w-full max-w-md space-y-3 rounded-md border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
        <h1 className="text-[15px] font-medium">Lisa ettevõte</h1>
        <p className="text-[13px] text-neutral-500">
          Kõik andmed (tooted, üritused, tagasiside) kuuluvad ettevõttele. Hiljem saad seadetes lisada
          teisi liikmeid.
        </p>
        <Field label="Ettevõtte nimi">
          <Input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} placeholder="nt Kuldpruun ÕF" />
        </Field>
        <Field label="Kirjeldus (valikuline)">
          <Textarea value={desc} onChange={(e) => setDesc(e.target.value)} />
        </Field>
        <label className="flex items-start gap-2 text-[13px]">
          <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} className="mt-0.5" />
          <span>
            Lisa näidisandmed (3 toodet, 4 üritust, tagasiside). Need on tähistatud sildiga „Näidis“ ja
            neid saab seadetes ühe nupuga kustutada.
          </span>
        </label>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex items-center justify-between pt-1">
          <button type="button" onClick={signOut} className="text-[12px] text-neutral-500 hover:underline">
            Logi välja ({session?.user.email})
          </button>
          <Button variant="primary" disabled={busy}>{busy ? 'Loon…' : 'Loo ettevõte'}</Button>
        </div>
      </form>
    </div>
  )
}
