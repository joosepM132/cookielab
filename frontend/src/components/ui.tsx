import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-0.5 text-[13px] text-neutral-500 dark:text-neutral-400">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Card({ title, actions, children, className, pad = true }: {
  title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean
}) {
  return (
    <section className={cx('rounded-md border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-2 border-b border-neutral-200 px-4 py-2.5 dark:border-neutral-800">
          <h2 className="text-[13px] font-medium text-neutral-700 dark:text-neutral-300">{title}</h2>
          {actions}
        </header>
      )}
      <div className={pad ? 'p-4' : ''}>{children}</div>
    </section>
  )
}

export function Stat({ label, value, sub, valueClass, hint }: {
  label: string; value: ReactNode; sub?: ReactNode; valueClass?: string; hint?: string
}) {
  return (
    <div className="min-w-0 rounded-md border border-neutral-200 bg-white px-3.5 py-3 dark:border-neutral-800 dark:bg-neutral-900" title={hint}>
      <div className="truncate text-[12px] text-neutral-500 dark:text-neutral-400">{label}</div>
      <div className={cx('num mt-1 truncate text-lg font-semibold', valueClass)}>{value}</div>
      {sub && <div className="mt-0.5 truncate text-[12px] text-neutral-500 dark:text-neutral-400">{sub}</div>}
    </div>
  )
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'sm' | 'md' }

export function Button({ variant = 'secondary', size = 'md', className, ...p }: BtnProps) {
  return (
    <button
      {...p}
      className={cx(
        'inline-flex items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'h-7 px-2.5 text-[12px]' : 'h-8 px-3 text-[13px]',
        variant === 'primary' && 'bg-brand-600 text-white hover:bg-brand-700',
        variant === 'secondary' && 'border border-neutral-300 bg-white hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:hover:bg-neutral-800',
        variant === 'ghost' && 'text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
        variant === 'danger' && 'border border-red-300 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950',
        className,
      )}
    />
  )
}

const inputCls =
  'h-8 w-full rounded-md border border-neutral-300 bg-white px-2.5 text-[13px] outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 dark:border-neutral-700 dark:bg-neutral-950'

export function Input(p: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...p} className={cx(inputCls, p.type === 'number' && 'num', p.className)} />
}

export function Select(p: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...p} className={cx(inputCls, 'pr-7', p.className)} />
}

export function Textarea(p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cx(inputCls, 'h-auto min-h-16 py-1.5', p.className)} />
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1 block text-[12px] font-medium text-neutral-600 dark:text-neutral-400">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-neutral-500">{hint}</span>}
    </label>
  )
}

/** Numbriväli, mis lubab ka komaga sisestust ja hoiab teksti olekut, kuni kasutaja kirjutab. */
export function NumberInput({ value, onChange, step = 'any', min, ...rest }: {
  value: number | null; onChange: (v: number) => void; step?: string | number; min?: number
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'min'>) {
  const [text, setText] = useState(value == null ? '' : String(value))
  useEffect(() => {
    const parsed = parseFloat(text.replace(',', '.'))
    if (value != null && parsed !== value) setText(String(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <Input
      {...rest}
      inputMode="decimal"
      type="text"
      className="num"
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const v = parseFloat(e.target.value.replace(',', '.'))
        if (isFinite(v) && (min == null || v >= min)) onChange(v)
        else if (e.target.value === '') onChange(0)
      }}
      data-step={step}
    />
  )
}

export function Badge({ children, tone = 'neutral', title }: { children: ReactNode; tone?: 'neutral' | 'demo' | 'pos' | 'neg' | 'warn' | 'info'; title?: string }) {
  return (
    <span
      title={title}
      className={cx(
        'inline-flex items-center rounded px-1.5 py-px text-[11px] font-medium whitespace-nowrap',
        tone === 'neutral' && 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
        tone === 'demo' && 'border border-dashed border-amber-500/70 text-amber-700 dark:text-amber-400',
        tone === 'pos' && 'bg-green-50 text-green-800 dark:bg-green-950 dark:text-green-400',
        tone === 'neg' && 'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400',
        tone === 'warn' && 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
        tone === 'info' && 'bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-300',
      )}
    >
      {children}
    </span>
  )
}

export const DemoBadge = () => <Badge tone="demo" title="Näidisandmed – ei ole päris müügitulemused">Näidis</Badge>

export function Alert({ tone = 'info', children, title }: { tone?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode; title?: string }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : undefined}
      className={cx(
        'rounded-md border px-3 py-2 text-[13px]',
        tone === 'info' && 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200',
        tone === 'warn' && 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
        tone === 'error' && 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300',
        tone === 'ok' && 'border-green-200 bg-green-50 text-green-900 dark:border-green-900 dark:bg-green-950/50 dark:text-green-300',
      )}
    >
      {title && <div className="font-medium">{title}</div>}
      {children}
    </div>
  )
}

export function Loading({ label = 'Laen…' }: { label?: string }) {
  return <div className="py-10 text-center text-[13px] text-neutral-500">{label}</div>
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-md border border-dashed border-neutral-300 px-4 py-8 text-center text-[13px] text-neutral-500 dark:border-neutral-700">
      <div>{children}</div>
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className={cx('w-full text-[13px] [&_td]:px-3 [&_td]:py-1.5 [&_th]:px-3 [&_th]:py-1.5 [&_th]:text-left [&_th]:text-[12px] [&_th]:font-medium [&_th]:text-neutral-500 [&_thead]:border-b [&_thead]:border-neutral-200 dark:[&_thead]:border-neutral-800 [&_tbody_tr]:border-b [&_tbody_tr]:border-neutral-100 dark:[&_tbody_tr]:border-neutral-800/70 [&_tbody_tr:last-child]:border-0', className)}>
        {children}
      </table>
    </div>
  )
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-[8vh]" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className={cx('w-full rounded-md border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900', wide ? 'max-w-2xl' : 'max-w-md')}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-2.5 dark:border-neutral-800">
          <h2 className="text-[14px] font-medium">{title}</h2>
          <button onClick={onClose} className="px-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200" aria-label="Sulge">
            ✕
          </button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  )
}

/** Lahtikäiv "Matemaatika" plokk valemite ja täpsemate näitajate jaoks. */
export function Details({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="group rounded-md border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
      <summary className="cursor-pointer list-none px-4 py-2.5 text-[13px] font-medium text-neutral-700 select-none dark:text-neutral-300">
        <span className="mr-1.5 inline-block text-neutral-400 transition-transform group-open:rotate-90">›</span>
        {summary}
      </summary>
      <div className="border-t border-neutral-200 px-4 py-3 text-[13px] leading-relaxed dark:border-neutral-800">{children}</div>
    </details>
  )
}

export function Formula({ children }: { children: ReactNode }) {
  return <div className="my-2 overflow-x-auto whitespace-pre-line rounded bg-neutral-50 px-3 py-2 font-mono text-[12.5px] dark:bg-neutral-950">{children}</div>
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="inline-flex rounded-md border border-neutral-300 p-0.5 dark:border-neutral-700">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded px-2.5 py-1 text-[12px] font-medium',
            value === o.value ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900' : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
