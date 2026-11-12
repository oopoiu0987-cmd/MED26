import { Link, NavLink, Outlet } from 'react-router-dom';
import ThemeToggle from './ThemeToggle';
import { useAuth } from '../lib/auth';

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-full px-4 py-2 text-sm font-medium transition ${
    isActive ? 'bg-accent/10 text-accent' : 'text-muted hover:text-fg'
  }`;

export default function Layout() {
  const { isStaff, ready } = useAuth();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-border/70 bg-bg/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-baseline gap-2" aria-label="MED26 — الصفحة الرئيسية">
            <span dir="ltr" className="text-xl font-extrabold tracking-tight text-accent">
              MED26
            </span>
            <span className="hidden text-sm text-muted sm:inline">قناة التجميعات</span>
          </Link>
          <div className="flex items-center gap-2">
            <nav aria-label="التنقل الرئيسي" className="flex items-center gap-1">
              <NavLink to="/subjects" className={navClass}>
                المواد
              </NavLink>
              {ready && isStaff && (
                <NavLink to="/admin" className={navClass}>
                  الإدارة
                </NavLink>
              )}
              <NavLink to="/entry" className={navClass}>
                الدخول
              </NavLink>
            </nav>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <Outlet />
      </main>

      <footer className="border-t border-border/70 py-6 text-center text-xs text-muted">
        <span dir="ltr">© MED26</span>
      </footer>
    </div>
  );
}
