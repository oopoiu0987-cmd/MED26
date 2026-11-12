import Button from '../components/Button';
import Watermark from '../components/Watermark';

export default function WelcomePage() {
  return (
    <section className="relative -mx-4 -my-8 flex min-h-[calc(100dvh-4rem)] items-center justify-center overflow-hidden px-6 py-16 sm:-mx-6 sm:-my-12 sm:px-8 lg:-mx-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgb(var(--accent)/0.12),transparent_60%)]"
      />
      <Watermark />

      <div className="relative z-10 flex max-w-3xl flex-col items-center text-center">
        <p className="mb-6 animate-fade-up text-sm font-medium tracking-wide text-gold" style={{ animationDelay: '100ms' }}>
          MED26
        </p>
        <h1
          className="animate-fade-up text-balance text-3xl font-bold leading-[1.6] tracking-tight sm:text-5xl"
          style={{ animationDelay: '200ms' }}
        >
          أهلاً بكم في بوابة قناة التجميعات والتدريبات
        </h1>
        <div
          aria-hidden="true"
          className="mt-8 h-px w-24 animate-fade-in bg-gradient-to-r from-transparent via-gold to-transparent"
          style={{ animationDelay: '400ms' }}
        />
        <div className="mt-10 animate-fade-up" style={{ animationDelay: '500ms' }}>
          <Button to="/entry">ابدأ</Button>
        </div>
      </div>
    </section>
  );
}
