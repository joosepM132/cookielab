import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:8000'

/** Päring FastAPI backendile. Sisseloginud kasutaja JWT lisatakse automaatselt. */
export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  const doFetch = () =>
    fetch(API_URL + path, {
      method: opts.method ?? (opts.body ? 'POST' : 'GET'),
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    })
  // Tasuta server (Render) jääb jõudeolekus magama ja ärkab kuni ~60 s.
  // Proovime seni uuesti, kuni server vastab.
  let res: Response | null = null
  const started = Date.now()
  while (!res) {
    try {
      const r = await doFetch()
      if ((r.status === 502 || r.status === 503) && Date.now() - started < 90_000) throw new Error('ärkab')
      res = r
    } catch {
      if (Date.now() - started > 90_000) throw new Error('Arvutusserveriga ei saa ühendust. Proovi mõne aja pärast uuesti.')
      await new Promise((ok) => setTimeout(ok, 3000))
    }
  }
  if (!res.ok) {
    let msg = `Viga ${res.status}`
    try {
      const j = await res.json()
      if (typeof j.detail === 'string') msg = j.detail
      else if (Array.isArray(j.detail)) msg = j.detail.map((d: { msg: string }) => d.msg).join('; ')
    } catch {
      /* vastus polnud JSON */
    }
    throw new Error(msg)
  }
  return res.json() as Promise<T>
}

/** Lihtne andmete laadimise hook: { data, error, loading, reload }. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const counter = useRef(0)

  const run = useCallback(() => {
    const id = ++counter.current
    setLoading(true)
    setError(null)
    fn()
      .then((d) => id === counter.current && setData(d))
      .catch((e: Error) => id === counter.current && setError(e.message))
      .finally(() => id === counter.current && setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  useEffect(() => {
    run()
  }, [run])

  return { data, error, loading, reload: run, setData }
}
