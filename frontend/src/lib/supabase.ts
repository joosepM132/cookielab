import { createClient } from '@supabase/supabase-js'

// Kui aadressi lõppu on kogemata kopeeritud /rest/v1/, eemaldame selle
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/, '')
// Uus "publishable key" (sb_publishable_...) või vana "anon" võti
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined

export const supabaseConfigured = Boolean(url && key)

export const supabase = createClient(url || 'http://localhost:54321', key || 'puudub')

/** Viskab vea, kui Supabase'i päring ebaõnnestus, muidu tagastab andmed. */
export function must<R extends { data: unknown; error: { message: string } | null }>(res: R): R['data'] {
  if (res.error) throw new Error(translateError(res.error.message))
  return res.data
}

function translateError(msg: string): string {
  if (msg.includes('duplicate key')) return 'Selline kirje on juba olemas.'
  if (msg.includes('violates check constraint')) return 'Mõni väärtus ei ole lubatud vahemikus.'
  if (msg.includes('violates foreign key')) return 'Seotud kirjet ei leitud.'
  if (msg.includes('row-level security')) return 'Sul puudub selleks õigus.'
  if (msg.includes('Invalid login credentials')) return 'Vale e-post või parool.'
  if (msg.includes('Email not confirmed')) return 'E-post on kinnitamata. Vaata oma postkasti.'
  if (msg.includes('User already registered')) return 'Selle e-postiga kasutaja on juba olemas.'
  if (msg.includes('Password should be')) return 'Parool peab olema vähemalt 6 märki.'
  return msg
}
