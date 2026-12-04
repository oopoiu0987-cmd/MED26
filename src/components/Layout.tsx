import { backend } from "../lib/supabase";
import { Notice } from "./admin/ui";
import { Link, NavLink, Outlet, Navigate, useLocation } from "react-router-dom";
import ThemeToggle from "./ThemeToggle";
import { useAuth } from "../lib/auth";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 items-center rounded-xl px-2.5 py-2 text-xs font-medium transition sm:px-4 sm:text-sm ${
    isActive ? "bg-accent/10 text-accent" : "text-muted hover:text-fg"
  }`;
const brandLogo = `${import.meta.env.BASE_URL}brand/med26-purple.png`;

export default function Layout() {
  const { isStaff, ready, user } = useAuth();
  const { pathname } = useLocation();
  let academicContext: { year?: string; module?: string } = {};
  try {
    academicContext = JSON.parse(localStorage.getItem("med26-academic-context-v2") ?? "{}");
  } catch {
    academicContext = {};
  }
  const needsAcademicChoice = Boolean(
    ready && user && !isStaff && pathname !== "/onboarding" && pathname !== "/modules" && pathname !== "/auth/callback" &&
      !academicContext.year,
  );
  const needsModuleChoice = Boolean(
    ready && user && !isStaff && pathname !== "/onboarding" && pathname !== "/modules" && pathname !== "/auth/callback" &&
      academicContext.year && !academicContext.module,
  );
  const isQuiz = /\/banks\/[^/]+\/(study|exam|review|deep-dive)$/.test(
    pathname,
  );
  if (needsAcademicChoice) return <Navigate to="/onboarding" replace state={{ from: pathname }} />;
  if (needsModuleChoice) return <Navigate to="/modules" replace state={{ from: pathname }} />;
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main-content"
        className="fixed start-4 top-2 z-50 -translate-y-24 rounded-xl bg-accent px-4 py-3 text-accent-fg focus:translate-y-0"
      >
        تخطي إلى المحتوى
      </a>
      <header className="sticky top-0 z-20 border-b border-border/70 bg-bg/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex items-center gap-3"
            aria-label="MED26 — الصفحة الرئيسية"
          >
            <img
              src={brandLogo}
              alt="MED26 — Jazan University"
              width="1850"
              height="850"
              className="brand-logo"
            />
            <span className="hidden text-sm text-muted sm:inline">
              التعليم الطبي
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <nav
              aria-label="التنقل الرئيسي"
              className="flex items-center gap-1"
            >
              <NavLink to="/dashboard" className={navClass}>
                مساحتي
              </NavLink>
              <NavLink to="/focus" className={navClass}>
                غرف المذاكرة
              </NavLink>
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

      <main
        id="main-content"
        tabIndex={-1}
        className={`mx-auto w-full flex-1 px-4 py-8 outline-none sm:px-6 sm:py-12 lg:px-8 ${isQuiz ? "max-w-7xl" : "max-w-6xl"}`}
      >
        {backend.error ? (
          <Notice tone="error">{backend.error}</Notice>
        ) : (
          <Outlet key={user?.id ?? "guest"} />
        )}
      </main>

      <footer className="border-t border-border/70 py-6 text-center text-xs text-muted">
        <span dir="ltr">© MED26</span>
        <span className="mx-3 text-border">/</span>
        <span>مساحتك للتعلّم الطبي</span>
      </footer>
    </div>
  );
}
