import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { must, supabase } from './supabase'
import type { Company } from './types'

interface AuthState {
  session: Session | null
  ready: boolean
  companies: Company[]
  company: Company | null
  selectCompany: (id: string) => void
  refreshCompanies: () => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [companies, setCompanies] = useState<Company[]>([])
  const [companyId, setCompanyId] = useState<string | null>(localStorage.getItem('company'))

  const refreshCompanies = useCallback(async () => {
    const rows = must(
      await supabase.from('company_members').select('role, companies(id, name, description, settings)'),
    ) as unknown as { role: 'owner' | 'member'; companies: Company }[]
    setCompanies(rows.filter((r) => r.companies).map((r) => ({ ...r.companies, role: r.role })))
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (!data.session) setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id
  useEffect(() => {
    if (!userId) {
      setCompanies([])
      return
    }
    refreshCompanies()
      .catch(() => setCompanies([]))
      .finally(() => setReady(true))
  }, [userId, refreshCompanies])

  const company = companies.find((c) => c.id === companyId) ?? companies[0] ?? null

  const selectCompany = (id: string) => {
    localStorage.setItem('company', id)
    setCompanyId(id)
  }

  const signOut = async () => {
    await supabase.auth.signOut()
    localStorage.removeItem('company')
  }

  return (
    <Ctx.Provider value={{ session, ready, companies, company, selectCompany, refreshCompanies, signOut }}>
      {children}
    </Ctx.Provider>
  )
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth väljaspool AuthProviderit')
  return v
}

/** Valitud ettevõte; lehtedel, mis on kaitstud, on see alati olemas. */
export function useCompany(): Company {
  const { company } = useAuth()
  if (!company) throw new Error('Ettevõte puudub')
  return company
}

export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const toggle = () => {
    const next = !dark
    document.documentElement.classList.toggle('dark', next)
    localStorage.setItem('theme', next ? 'dark' : 'light')
    setDark(next)
    window.dispatchEvent(new Event('themechange'))
  }
  useEffect(() => {
    const h = () => setDark(document.documentElement.classList.contains('dark'))
    window.addEventListener('themechange', h)
    return () => window.removeEventListener('themechange', h)
  }, [])
  return { dark, toggle }
}
