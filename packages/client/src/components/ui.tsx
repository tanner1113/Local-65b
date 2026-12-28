import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

export function PageTitle({ title, detail }: { title: string; detail?: string }) {
  return (
    <header className="mb-5">
      <h1 className="text-3xl font-bold text-navy-dark">{title}</h1>
      {detail ? <p className="mt-2 max-w-3xl text-lg text-slate-700">{detail}</p> : null}
    </header>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  const hasCustomBackground = /(?:^|\s)bg-/.test(className);
  const hasCustomBorder = /(?:^|\s)border-(?!solid|dashed|dotted|none|\d)/.test(className);
  return (
    <section
      className={`rounded-2xl p-5 shadow-sm ${hasCustomBorder ? '' : 'border border-slate-300'} ${
        hasCustomBackground ? '' : 'bg-white'
      } ${className}`}
    >
      {children}
    </section>
  );
}

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: 'info' | 'warn' | 'error' | 'ok';
  children: ReactNode;
}) {
  const tones = {
    info: 'border-steel bg-steel-soft text-navy-dark',
    warn: 'border-amber-500 bg-amber-100 text-amber-950',
    error: 'border-red-700 bg-red-50 text-red-950',
    ok: 'border-green-700 bg-green-50 text-green-950',
  };
  return <div className={`rounded-xl border-2 px-4 py-3 text-base font-medium ${tones[tone]}`}>{children}</div>;
}

export function UnavailableNotice({ title, detail }: { title: string; detail: string }) {
  return (
    <Card>
      <h2 className="text-2xl font-bold text-navy-dark">{title}</h2>
      <p className="mt-2 text-lg text-slate-700">{detail}</p>
    </Card>
  );
}

const buttonBase =
  'inline-flex min-h-12 items-center justify-center rounded-xl px-4 py-2 text-base font-bold disabled:cursor-not-allowed disabled:opacity-60';

export function Button({
  tone = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'primary' | 'secondary' | 'danger' | 'ok' | 'ghost' }) {
  const tones = {
    primary: 'bg-navy text-white hover:bg-navy-dark',
    secondary: 'border-2 border-navy bg-white text-navy hover:bg-steel-soft',
    danger: 'bg-red-800 text-white hover:bg-red-900',
    ok: 'bg-ok text-white hover:bg-green-800',
    ghost: 'bg-transparent text-navy hover:bg-steel-soft',
  };
  return <button className={`${buttonBase} ${tones[tone]} ${className}`} {...props} />;
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-base font-bold text-navy-dark">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-base text-slate-600">{hint}</span> : null}
    </label>
  );
}

const controlClass =
  'w-full rounded-xl border-2 border-slate-400 bg-white px-3 py-2 text-base text-ink min-h-12';

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${controlClass} ${className}`} {...props} />;
}

export function SelectInput({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${controlClass} ${className}`} {...props} />;
}

export function TextArea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${controlClass} min-h-28 ${className}`} {...props} />;
}

export function StatusBadge({ status }: { status?: string | null }) {
  if (!status) {
    return <span className="rounded-full bg-slate-200 px-3 py-1 text-sm font-bold text-slate-800">No status yet</span>;
  }
  const tones: Record<string, string> = {
    Open: 'bg-steel text-white',
    'Step 1': 'bg-navy text-white',
    'Step 2': 'bg-navy text-white',
    'Step 3': 'bg-navy-dark text-white',
    Arbitration: 'bg-amber-700 text-white',
    Settled: 'bg-ok text-white',
    Withdrawn: 'bg-slate-600 text-white',
  };
  return (
    <span className={`rounded-full px-3 py-1 text-sm font-bold ${tones[status] ?? 'bg-slate-700 text-white'}`}>
      {status}
    </span>
  );
}
