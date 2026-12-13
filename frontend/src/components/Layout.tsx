import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { useAuth, useTheme } from '../lib/auth'
import { cx } from './ui'

const NAV = [
  { to: '/', label: 'Ülevaade', end: true },
  { to: '/tooted', label: 'Tooted ja retseptid' },
  { to: '/tagasiside', label: 'Klienditagasiside' },
  { to: '/uritused', label: 'Müügiüritused' },
  { to: '/simulatsioon', label: 'Monte Carlo simulatsioon' },
  { to: '/finants', label: 'Finantsanalüüs' },
  { to: '/ajalugu', label: 'Ajalugu ja statistika' },
  { to: '/seaded', label: 'Seaded' },
]

export default function Layout() {
  const { company, companies, selectCompany, session, signOut } = useAuth()
  const { dark, toggle } = useTheme()
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  const current = NAV.find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to)))

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-12 items-center gap-2 px-4">
        <svg width="20" height="20" viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="6" fill="#8a5a24" />
          <rect x="8" y="17" width="4" height="7" rx="1" fill="#fff" />
          <rect x="14" y="12" width="4" height="12" rx="1" fill="#fff" />
          <rect x="20" y="8" width="4" height="16" rx="1" fill="#fff" />
        </svg>
        <span className="text-[14px] font-semibold tracking-tight">CookieLab</span>
      </div>

      <div className="px-3 pb-3">
        {companies.length > 1 ? (
          <select
            value={company?.id}
            onChange={(e) => selectCompany(e.target.value)}
            className="h-8 w-full rounded-md border border-neutral-300 bg-white px-2 text-[13px] dark:border-neutral-700 dark:bg-neutral-950"
            aria-label="Ettevõte"
          >
            {companies.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        ) : (
          <div className="truncate rounded-md bg-neutral-100 px-2.5 py-1.5 text-[13px] font-medium dark:bg-neutral-800">{company?.name}</div>
        )}
      </div>

      <nav className="flex-1 space-y-px px-2">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            onClick={() => setOpen(false)}
            className={({ isActive }) =>
              cx(
                'block rounded-md px-2.5 py-1.5 text-[13px]',
                isActive
                  ? 'bg-brand-50 font-medium text-brand-700 dark:bg-brand-600/15 dark:text-brand-100'
                  : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100',
              )
            }
          >
            {n.label}
          </NavLink>
        ))}
      </nav>

      <div className="space-y-1 border-t border-neutral-200 p-3 text-[12px] dark:border-neutral-800">
        <button onClick={toggle} className="block w-full rounded px-2 py-1 text-left text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800">
          {dark ? 'Hele režiim' : 'Tume režiim'}
        </button>
        <div className="truncate px-2 text-neutral-500" title={session?.user.email}>{session?.user.email}</div>
        <button onClick={signOut} className="block w-full rounded px-2 py-1 text-left text-neutral-600 hover:bg-neutral-100 dark:text-neutral-400 dark:hover:bg-neutral-800">
          Logi välja
        </button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 border-r border-neutral-200 bg-white lg:block dark:border-neutral-800 dark:bg-neutral-900">
        {sidebar}
      </aside>

      {/* mobiil */}
      <div className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-neutral-200 bg-white px-3 lg:hidden dark:border-neutral-800 dark:bg-neutral-900">
        <button onClick={() => setOpen(true)} className="rounded px-2 py-1 text-[13px] font-medium" aria-label="Ava menüü">
          ☰ <span className="ml-1">{current?.label ?? 'CookieLab'}</span>
        </button>
        <span className="truncate text-[12px] text-neutral-500">{company?.name}</span>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <aside className="absolute inset-y-0 left-0 w-64 bg-white dark:bg-neutral-900" onClick={(e) => e.stopPropagation()}>
            {sidebar}
          </aside>
        </div>
      )}

      <main className="min-w-0 flex-1 px-4 py-5 lg:px-8 lg:py-7">
        <div className="mx-auto max-w-[1280px]">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
