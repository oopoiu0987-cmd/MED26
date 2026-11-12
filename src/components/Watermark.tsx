/** Oversized translucent brand mark behind page content. Decorative only. */
export default function Watermark() {
  return (
    <span
      aria-hidden="true"
      dir="ltr"
      className="pointer-events-none absolute inset-0 flex select-none items-center justify-center overflow-hidden whitespace-nowrap text-[min(38vw,30rem)] font-extrabold leading-none tracking-tighter text-accent/[0.07] animate-fade-in"
    >
      MED26
    </span>
  );
}
