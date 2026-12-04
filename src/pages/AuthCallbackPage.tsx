import { useEffect, useState } from "react";
import { Navigate, Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { safeReturnPath } from "../lib/deployment";
import { LoadingBlock, Notice } from "../components/admin/ui";

export default function AuthCallbackPage() {
  const { ready, user, sessionError, retrySession, roleError, retryRole, isStaff } = useAuth();
  const [params] = useSearchParams();
  // PKCE error parameters may precede the HashRouter fragment on GitHub Pages.
  const outerParams = new URLSearchParams(window.location.search);
  const fragmentParams = new URLSearchParams(window.location.hash.slice(1));
  const oauthError = ["error", "error_code", "error_description"].some((key) =>
    params.has(key) || outerParams.has(key) || fragmentParams.has(key),
  );
  const [stored] = useState(() => {
    try {
      return sessionStorage.getItem("med26-auth-return");
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (ready && user && !roleError && !oauthError) {
      try {
        sessionStorage.removeItem("med26-auth-return");
        sessionStorage.removeItem("med26-just-signed-out");
        sessionStorage.removeItem("med26-require-academic-after-login");
      } catch {
        /* Unavailable storage */
      }
    }
  }, [ready, user, roleError, oauthError]);
  if (oauthError)
    return (
      <Notice tone="error">
        تعذّر تسجيل الدخول أو تم إلغاؤه. حاول مرة أخرى، وتحقق من إعداد رابط العودة إذا استمر الخطأ.{" "}
        <Link to="/entry">إعادة المحاولة</Link>
      </Notice>
    );
  if (sessionError)
    return (
      <Notice tone="error">
        تعذّر التحقق من جلسة تسجيل الدخول. تحقق من الاتصال ثم أعد المحاولة.{" "}
        <button type="button" className="underline" onClick={retrySession}>إعادة المحاولة</button>{" "}
        <Link to="/entry">العودة إلى تسجيل الدخول</Link>
      </Notice>
    );
  if (!ready) return <LoadingBlock label="جارٍ التحقق من تسجيل الدخول…" />;
  if (!user)
    return (
      <Notice tone="error">
        لم تكتمل جلسة تسجيل الدخول على هذا الموقع.{" "}
        <Link to="/entry">العودة إلى تسجيل الدخول</Link>
      </Notice>
    );
  if (roleError)
    return (
      <Notice tone="error">
        تعذّر التحقق من صلاحيات الحساب.{" "}
        <button type="button" className="underline" onClick={retryRole}>إعادة المحاولة</button>{" "}
        <Link to="/entry">العودة إلى تسجيل الدخول</Link>
      </Notice>
    );
  // Every student starts at academic setup after Google sign-in, including
  // returning accounts. This keeps the requested year/module flow consistent.
  const requested = safeReturnPath(params.get("next") ?? outerParams.get("next") ?? stored);
  const target = !isStaff ? "/onboarding" : requested;
  return <Navigate to={target} replace />;
}
