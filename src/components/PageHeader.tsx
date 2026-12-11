import type { ReactNode } from 'react';

interface Props {
  title: string;
  description?: string;
  actions?: ReactNode;
}

export default function PageHeader({ title, description, actions }: Props) {
  return (
    <div className="mb-8 flex flex-col gap-4 animate-fade-up sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <span aria-hidden="true" className="mb-4 flex gap-1.5"><span className="h-1.5 w-8 rounded-full bg-accent" /><span className="h-1.5 w-3 rounded-full bg-honey" /></span>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-muted leading-relaxed">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
