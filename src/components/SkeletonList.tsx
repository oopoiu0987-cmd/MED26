export default function SkeletonList({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="جارٍ التحميل">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="h-56 rounded-2xl border border-border bg-surface bg-[linear-gradient(90deg,transparent,rgb(var(--accent)/0.08),transparent)] bg-[length:200%_100%] animate-shimmer" />
      ))}
    </div>
  );
}
