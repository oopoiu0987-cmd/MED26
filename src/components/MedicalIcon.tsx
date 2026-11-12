type Kind = 'pulse' | 'heart' | 'brain' | 'book' | 'lab' | 'arrow' | 'bookmark' | 'check' | 'close' | 'layers';
const paths: Record<Kind, string> = {
  arrow: 'M19 12H5m6-6-6 6 6 6',
  bookmark: 'M6 3h12v18l-6-4-6 4V3Z',
  check: 'm5 12 4 4L19 6',
  close: 'm6 6 12 12M6 18 18 6',
  layers: 'm12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5',
  pulse: 'M2 12h5l3-8 4 16 3-8h5',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z',
  brain:
    'M12 5a3 3 0 0 0-5-2 4 4 0 0 0-3 6 4 4 0 0 0 0 7 4 4 0 0 0 8 3V5Zm0 0a3 3 0 0 1 5-2 4 4 0 0 1 3 6 4 4 0 0 1 0 7 4 4 0 0 1-8 3M7 7l2 2m8-2-2 2M6 14l3-1m9 1-3-1',
  book: 'M12 5C8 2 4 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-2-1-6-2-10 1Zm0 0v15',
  lab: 'M9 3h6m-5 0v7l-6 9a1 1 0 0 0 1 2h14a1 1 0 0 0 1-2l-6-9V3M7 15h10',
};
export function subjectIcon(title: string): Kind {
  if (/heart|cardio|قلب/i.test(title)) return 'heart';
  if (/neuro|brain|عصب|دماغ/i.test(title)) return 'brain';
  if (/chem|pharm|micro|كيمي|أدوية|ادوية|مختبر/i.test(title)) return 'lab';
  if (/anatom|physio|تشريح|فسيولوج/i.test(title)) return 'pulse';
  return 'book';
}
export default function MedicalIcon({ kind = 'pulse', className = 'h-6 w-6' }: { kind?: Kind; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d={paths[kind]} />
    </svg>
  );
}
