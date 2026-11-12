import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

interface Props {
  title: string;
  meta?: string;
  description?: string;
  to?: string;
  index?: number;
  children?: ReactNode;
}

/** Shared card for subjects, lessons and banks. Renders as a link when `to` is set. */
export default function ContentCard({ title, meta, description, to, index = 0, children }: Props) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-lg font-semibold leading-snug">{title}</h2>
        {meta && <span className="shrink-0 rounded-full bg-accent/10 px-3 py-1 text-xs font-medium text-accent">{meta}</span>}
      </div>
      {description && <p className="mt-3 text-sm leading-relaxed text-muted">{description}</p>}
      {children}
    </>
  );

  const classes =
    'group flex flex-col rounded-3xl border border-border bg-surface p-6 shadow-sm animate-fade-up transition duration-300';

  if (to) {
    return (
      <Link
        to={to}
        style={{ animationDelay: `${index * 60}ms` }}
        className={`${classes} hover:-translate-y-1 hover:border-accent/50 hover:shadow-xl hover:shadow-accent/10`}
      >
        {body}
        <span className="mt-6 text-sm font-medium text-accent opacity-0 transition group-hover:opacity-100">
          عرض ←
        </span>
      </Link>
    );
  }

  return (
    <div style={{ animationDelay: `${index * 60}ms` }} className={classes}>
      {body}
    </div>
  );
}
