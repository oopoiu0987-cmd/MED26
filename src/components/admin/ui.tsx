import type { ButtonHTMLAttributes, ReactNode } from 'react';

export const inputCls =
  'w-full rounded-2xl border border-border bg-bg px-4 py-3 text-sm text-fg placeholder:text-muted/70 transition focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25 disabled:opacity-60';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

const variants: Record<Variant, string> = {
  primary: 'border border-gold/70 bg-gold text-secondary shadow-md shadow-gold/20 backdrop-blur-xl hover:bg-gold/90 hover:shadow-lg hover:shadow-gold/30',
  secondary: 'border border-border/80 bg-surface/60 text-fg shadow-sm backdrop-blur-xl hover:border-accent/60 hover:bg-accent/[0.04] hover:text-accent hover:shadow-md',
  danger: 'border border-red-500/40 bg-red-500/10 text-red-700 shadow-sm backdrop-blur-xl hover:bg-red-500/15 hover:shadow-md dark:text-red-300',
  ghost: 'border border-transparent bg-surface/30 text-muted backdrop-blur-xl hover:bg-surface/70 hover:text-fg hover:shadow-sm',
};

export function ActionButton({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return (
    <button
      {...rest}
      type={type}
      className={`inline-flex items-center justify-center gap-2 min-h-10 rounded-xl font-semibold transition-[transform,box-shadow,background-color,border-color,color] duration-300 ease-out motion-safe:hover:-translate-y-0.5 motion-safe:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 ${
        size === 'sm' ? 'px-4 py-2 text-xs' : 'px-5 py-2.5 text-sm'
      } ${variants[variant]} ${className}`}
    />
  );
}

export function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string | null;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && <p className="text-xs leading-relaxed text-muted">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

const tones = {
  error: 'border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300',
  success: 'border-accent/30 bg-accent/10 text-accent',
  warning: 'border-gold/40 bg-gold/10 text-gold',
};

export function Notice({ tone, children }: { tone: keyof typeof tones; children: ReactNode }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`rounded-2xl border px-4 py-3 text-sm leading-relaxed animate-fade-up ${tones[tone]}`}
    >
      {children}
    </div>
  );
}

export function LoadingBlock({ label = 'جارٍ التحميل…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-3 py-16 text-sm text-muted">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-accent/30 border-t-accent" aria-hidden="true" />
      {label}
    </div>
  );
}

export function StatusPill({ published }: { published: boolean }) {
  return (
    <span
      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
        published ? 'bg-accent/10 text-accent' : 'bg-muted/15 text-muted'
      }`}
    >
      {published ? 'منشور' : 'مسودة'}
    </span>
  );
}
