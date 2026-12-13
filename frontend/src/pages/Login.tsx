import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { Alert, Button, Field, Input } from '../components/ui'
import { useAuth } from '../lib/auth'
import { must, supabase } from '../lib/supabase'

export default function Login() {
  const { session } = useAuth()
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  if (session) return <Navigate to="/" replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      if (mode === 'login') {
        must(await supabase.auth.signInWithPassword({ email, password }))
      } else {
        const res = must(await supabase.auth.signUp({ email, password, options: { data: { full_name: name } } }))
        if (!res.session) setInfo('Konto loodud. Kinnita e-post postkasti saadetud lingiga ja logi seejärel sisse.')
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6">
          <div className="text-lg font-semibold tracking-tight">CookieLab</div>
          <p className="mt-1 text-[13px] text-neutral-500">
            Toodete omahind, klientide tagasiside ja müügiürituste riskianalüüs minifirmale.
          </p>
        </div>
        <form onSubmit={submit} className="space-y-3 rounded-md border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
          <h1 className="text-[15px] font-medium">{mode === 'login' ? 'Logi sisse' : 'Loo konto'}</h1>
          {mode === 'signup' && (
            <Field label="Nimi">
              <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </Field>
          )}
          <Field label="E-post">
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </Field>
          <Field label="Parool">
            <Input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </Field>
          {error && <Alert tone="error">{error}</Alert>}
          {info && <Alert tone="ok">{info}</Alert>}
          <Button variant="primary" className="w-full" disabled={busy}>
            {busy ? 'Oota…' : mode === 'login' ? 'Logi sisse' : 'Registreeru'}
          </Button>
        </form>
        <p className="mt-3 text-center text-[13px] text-neutral-500">
          {mode === 'login' ? 'Pole kontot?' : 'Konto on olemas?'}{' '}
          <button className="font-medium text-brand-600 hover:underline dark:text-brand-500" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
            {mode === 'login' ? 'Registreeru' : 'Logi sisse'}
          </button>
        </p>
      </div>
    </div>
  )
}
