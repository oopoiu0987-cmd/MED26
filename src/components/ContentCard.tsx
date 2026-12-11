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

/** Shared story card for subjects, lessons and banks. */
export default function ContentCard({ title, meta, description, to, index = 0, children, medicalIcon }: Props) {
  const body = (
    <>
      <div className="mb-7 flex items-center justify-between">
        <span className="relative grid h-14 w-14 place-items-center rounded-[18px] border border-accent/25 bg-gradient-to-br from-accent/20 to-secondary/15 text-accent shadow-[0_10px_30px_rgb(var(--accent)/.12)] transition duration-300 group-hover:rotate-3 group-hover:scale-110">
          <MedicalIcon kind={medicalIcon ? subjectIcon(title) : 'book'} />
          <span className="absolute -end-1 -top-1 h-2.5 w-2.5 rounded-full bg-gold shadow-[0_0_0_4px_rgb(var(--surface))]" />
        </span>
        <span aria-hidden="true" className="font-mono text-xs tracking-[.2em] text-muted/70">{String(index + 1).padStart(2, '0')}</span>
      </div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h2 className="min-w-0 flex-1 break-words text-xl font-semibold leading-snug [overflow-wrap:anywhere]">{title}</h2>
        {meta && <span className="max-w-full rounded-full bg-accent/10 px-3 py-1 text-xs font-semibold text-accent [overflow-wrap:anywhere]">{meta}</span>}
      </div>
      {description && <p className="mt-3 text-sm leading-loose text-muted [overflow-wrap:anywhere]">{description}</p>}
      {children}
    </>
  );

  const classes = 'group relative flex min-w-0 flex-col overflow-hidden rounded-[28px] border border-border/70 bg-surface/70 p-6 shadow-[0_18px_55px_rgb(3_12_28/.08)] backdrop-blur-xl animate-fade-up transition duration-500 before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-accent/70 before:to-transparent';

  if (to) {
    return (
      <Link to={to} style={{ animationDelay: `${index * 60}ms` }} className={`${classes} hover:-translate-y-2 hover:border-accent/55 hover:shadow-[0_28px_70px_rgb(var(--accent)/.15)]`}>
        {body}
        <span className="mt-7 inline-flex items-center gap-2 text-sm font-bold text-accent transition group-hover:gap-3">فتح المسار <span aria-hidden="true">←</span></span>
      </Link>
    );
  }

  return <div style={{ animationDelay: `${index * 60}ms` }} className={classes}>{body}</div>;
}
