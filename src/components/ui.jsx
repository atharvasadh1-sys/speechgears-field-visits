import { Loader2, X } from 'lucide-react';
import { STATUSES, SEVERITY } from '../lib/constants';

export function Logo({ light = false, size = 'md' }) {
  const s = size === 'sm' ? 'h-7 w-7' : 'h-9 w-9';
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 64 64" className={s} aria-hidden>
        <rect width="64" height="64" rx="14" fill={light ? '#ffffff' : '#10274d'} />
        <circle cx="32" cy="32" r="13" fill="none" stroke="#14a39a" strokeWidth="6" />
        <path d="M32 8v8M32 48v8M8 32h8M48 32h8" stroke="#14a39a" strokeWidth="6" strokeLinecap="round" />
      </svg>
      <div className="leading-tight">
        <div className={`font-bold tracking-tight ${light ? 'text-white' : 'text-navy-800'}`}>Speechgears</div>
        <div className={`text-[11px] font-medium ${light ? 'text-teal-100' : 'text-teal-600'}`}>Field Visits</div>
      </div>
    </div>
  );
}

export function Spinner({ label, className = '' }) {
  return (
    <div className={`flex items-center justify-center gap-2 py-10 text-sm text-slate-500 ${className}`}>
      <Loader2 className="h-5 w-5 animate-spin text-teal-600" /> {label}
    </div>
  );
}

export function StatusBadge({ status }) {
  const s = STATUSES[status] || STATUSES.draft;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${s.cls}`}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.dot }} />
      {s.label}
    </span>
  );
}

export function SeverityTag({ severity }) {
  const s = SEVERITY[severity] || SEVERITY.info;
  return <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${s.cls}`}>{s.label}</span>;
}

export function KpiCard({ label, value, sub, icon: Icon, tone = 'navy' }) {
  const tones = {
    navy: 'bg-navy-50 text-navy-700', teal: 'bg-teal-50 text-teal-700',
    amber: 'bg-amber-50 text-amber-700', red: 'bg-red-50 text-red-700',
  };
  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
        {Icon && <div className={`rounded-lg p-2 ${tones[tone]}`}><Icon className="h-4 w-4" /></div>}
      </div>
      <div className="mt-1 text-3xl font-bold text-navy-900">{value ?? '—'}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export function Alert({ tone = 'error', children, className = '' }) {
  const t = {
    error: 'bg-red-50 text-red-800 border-red-200', warn: 'bg-amber-50 text-amber-900 border-amber-200',
    info: 'bg-sky-50 text-sky-900 border-sky-200', ok: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  };
  return <div className={`rounded-lg border px-3 py-2.5 text-sm ${t[tone]} ${className}`}>{children}</div>;
}

export function Modal({ open, onClose, title, children, wide }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1000] flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={onClose}>
      <div className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white sm:rounded-2xl ${wide ? 'sm:max-w-4xl' : 'sm:max-w-lg'}`}
        onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-100 bg-white px-4 py-3">
          <h3 className="font-semibold text-navy-900">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-slate-100" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function Empty({ title, children }) {
  return (
    <div className="py-12 text-center">
      <div className="font-semibold text-slate-700">{title}</div>
      {children && <div className="mt-1 text-sm text-slate-500">{children}</div>}
    </div>
  );
}
