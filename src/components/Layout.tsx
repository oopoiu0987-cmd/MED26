import { backend } from "../lib/supabase";
import { LoadingBlock, Notice } from "./admin/ui";
import { Link, NavLink, Outlet, Navigate, useLocation } from "react-router-dom";
import ThemeToggle from "./ThemeToggle";
import { useAcademicContext, useAuth } from "../lib/auth";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 items-center rounded-xl px-2.5 py-2 text-xs font-medium transition sm:px-4 sm:text-sm ${
    isActive ? "bg-accent/10 text-accent" : "text-muted hover:text-fg"
  }`;
const brandLogo = `${import.meta.env.BASE_URL}brand/med26-charcoal.png`;

export default function Layout() {
  const { isStaff, ready, user, sessionError, retrySession, roleError, retryRole } = useAuth();
  const { pathname, search } = useLocation();
  const academicContext = useAcademicContext();
  // Entry must remain reachable for sign-out even before academic setup or when
  // the role service is unavailable. Callback handles its own session status.
  let routePath = pathname;
  try { routePath = decodeURIComponent(pathname); } catch { /* Invalid route */ }
  routePath = routePath.replace(/\/+$/, "").toLowerCase();
  const isAuthPage = routePath === "/entry" || routePath === "/auth/callback";
  const isChoicePage = routePath === "/onboarding" || routePath === "/modules";
  // Auth providers can return a standard #error fragment, replacing HashRouter's
  // route. Route that cancellation to the callback instead of a 404/choice page.
  const fragmentParams = new URLSearchParams(window.location.hash.slice(1));
  const fragmentError = !window.location.hash.startsWith("#/") &&
    ["error", "error_code", "error_description"].some((key) => fragmentParams.has(key));
  const requireChoice = ready && user && !isStaff && !roleError && !isAuthPage && !isChoicePage;
  const needsAcademicChoice = Boolean(
    requireChoice && !academicContext.year,
  );
  const needsModuleChoice = Boolean(
    requireChoice && academicContext.year && !academicContext.module,
  );
  let justSignedOut = false;
  try { justSignedOut = sessionStorage.getItem("med26-just-signed-out") === "1"; } catch { /* Unavailable storage */ }
  let requireAcademicAfterLogin = false;
  try { requireAcademicAfterLogin = sessionStorage.getItem("med26-require-academic-after-login") === "1"; } catch { /* Unavailable storage */ }
  const forceAcademicSetup = Boolean(
    ready && user && !isStaff && routePath === "/" && !justSignedOut,
  );
  const isQuiz = /\/banks\/[^/]+\/(study|exam|review|deep-dive)$/.test(
    pathname,
  );
  if (!backend.error && fragmentError && routePath !== "/auth/callback") {
    return <Navigate to={`/auth/callback?${fragmentParams.toString()}`} replace />;
  }
  if (!backend.error && requireAcademicAfterLogin && ready && user && !isStaff && !isAuthPage && !isChoicePage) {
    try { sessionStorage.removeItem("med26-require-academic-after-login"); } catch { /* Unavailable storage */ }
    return <Navigate to="/onboarding" replace />;
  }
  if (!backend.error && forceAcademicSetup) return <Navigate to="/onboarding" replace />;
  if (!backend.error && needsAcademicChoice) return <Navigate to="/onboarding" replace state={{ from: pathname + search }} />;
  if (!backend.error && needsModuleChoice) return <Navigate to="/modules" replace state={{ from: pathname + search }} />;
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main-content"
        className="fixed start-4 top-2 z-50 -translate-y-24 rounded-xl bg-accent px-4 py-3 text-accent-fg focus:translate-y-0"
      >
        تخطي إلى المحتوى
      </a>
      <header className="sticky top-0 z-20 border-b border-border/60 bg-bg/70 backdrop-blur-xl">
        <div className="mx-auto flex h-[4.5rem] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="flex items-center gap-3"
            aria-label="ميد٢٦ — الصفحة الرئيسية"
          >
            <img
              src={brandLogo}
              alt="ميد٢٦ — Jazan University"
              width="1850"
              height="850"
              className="brand-logo"
            />
            <span className="hidden text-sm font-semibold tracking-wide text-muted sm:inline">التعليم الطبي <span className="mx-2 text-accent/70">/</span> Clinical Aurora</span>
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
            <span className="hidden rounded-full border border-accent/20 bg-accent/10 px-3 py-1.5 text-[10px] font-bold text-accent sm:inline">نسخة تجريبية</span>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className={`mx-auto w-full flex-1 px-4 py-8 outline-none sm:px-6 sm:py-12 lg:px-8 ${isQuiz ? "max-w-7xl" : "max-w-7xl"}`}
      >
        {backend.error ? (
          <>
            <Notice tone="error">{backend.error}</Notice>
            <div className="mt-8">
              <Outlet key={user?.id ?? "guest"} />
            </div>
          </>
        ) : sessionError && !isAuthPage ? (
          <Notice tone="error">
            تعذّر استعادة جلسة الحساب. تحقق من الاتصال قبل متابعة العمل حتى لا يُحفظ تقدمك كضيف.{" "}
            <button type="button" onClick={retrySession} className="underline">إعادة المحاولة</button>{" "}
            <Link to="/entry" className="underline">خيارات الدخول</Link>
          </Notice>
        ) : !ready && !isAuthPage ? (
          <LoadingBlock label="جارٍ التحقق من تسجيل الدخول…" />
        ) : roleError && !isAuthPage ? (
          <Notice tone="error">
            تعذّر التحقق من صلاحيات الحساب. تحقق من الاتصال ثم أعد المحاولة.{" "}
            <button type="button" onClick={retryRole} className="underline">إعادة المحاولة</button>{" "}
            <Link to="/entry" className="underline">تسجيل الخروج</Link>
          </Notice>
        ) : (
          <Outlet key={user?.id ?? "guest"} />
        )}
      </main>

      <footer className="border-t border-border/60 bg-surface/20 py-8 text-center text-xs text-muted">
        <span dir="rtl">© ميد٢٦</span>
        <span className="mx-3 text-border">/</span>
        <span>مساحتك للتعلّم الطبي</span>
        <span className="mx-3 text-border">/</span>
        <span className="text-accent/80">تعلّم بقصة، وتقدّم بأثر</span>
      </footer>
    </div>
  );
}
