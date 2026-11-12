/** Reference-logo treatment behind the hero. Decorative; header supplies its name. */
export default function Watermark() {
  return (
    <div aria-hidden="true" className="brand-backdrop pointer-events-none absolute inset-0 select-none">
      <div className="brand-light" />
      <img src="/brand/med26-violet.png" alt="" width="1850" height="850" className="brand-watermark" draggable={false} />
    </div>
  );
}
