import MedicalIcon, { subjectIcon } from './MedicalIcon';
import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

interface Props {
  title: string;
  meta?: string;
  description?: string;
  to?: string;
  index?: number;
  children?: ReactNode;
  medicalIcon?: boolean;
}

/** Shared card for subjects, lessons and banks. Renders as a link when `to` is set. */
export default function ContentCard({ title, meta, description, to, index = 0, children, medicalIcon }: Props) {
  const body = (
    <>
      <div className="mb-6 flex items-center justify-between">
        <span className="grid h-12 w-12 place-items-center rounded-2xl border border-accent/20 bg-accent/10 text-accent">
          <MedicalIcon kind={medicalIcon ? subjectIcon(title) : 'book'} />
        </span>
        <span aria-hidden="true" className="font-mono text-xs text-muted">
          {String(index + 1).padStart(2, '0')}
        </span>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h2 className="min-w-0 flex-1 break-words text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{title}</h2>
        {meta && (
          <span className="max-w-full rounded-full bg-accent/10 px-3 py-1 text-xs font-medium text-accent [overflow-wrap:anywhere]">{meta}</span>
        )}
      </div>
      {description && <p className="mt-3 text-sm leading-relaxed text-muted [overflow-wrap:anywhere]">{description}</p>}
      {children}
    </>
  );

  const classes = 'group flex min-w-0 flex-col rounded-2xl glass-panel p-6 shadow-sm animate-fade-up transition duration-300';

  if (to) {
    return (
      <Link
        to={to}
        style={{ animationDelay: `${index * 60}ms` }}
        className={`${classes} hover:-translate-y-0.5 hover:border-accent/50 hover:shadow-xl hover:shadow-accent/10`}
      >
        {body}
        <span className="mt-6 text-sm font-medium text-accent transition group-hover:-translate-x-1">عرض ←</span>
      </Link>
    );
  }

  return (
    <div style={{ animationDelay: `${index * 60}ms` }} className={classes}>
      {body}
    </div>
  );
}
