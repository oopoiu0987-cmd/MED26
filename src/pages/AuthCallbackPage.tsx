import { useEffect, useState } from "react";
import { Navigate, Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { safeReturnPath } from "../lib/deployment";
import { LoadingBlock, Notice } from "../components/admin/ui";

export default function AuthCallbackPage() {
  const { ready, user } = useAuth();
  const [params] = useSearchParams();
  const [stored] = useState(() => {
    try {
      return sessionStorage.getItem("med26-auth-return");
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (ready && user) {
      try {
        sessionStorage.removeItem("med26-auth-return");
      } catch {
        /* Unavailable storage */
      }
    }
  }, [ready, user]);
  if (params.has("error") || window.location.hash.includes("error="))
    return (
      <Notice tone="error">
        تعذّر تسجيل الدخول. تحقق من رابط العودة في إعدادات المشروع التجريبي.{" "}
        <Link to="/entry">إعادة المحاولة</Link>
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
  return <Navigate to="/onboarding" replace state={{ from: safeReturnPath(params.get("next") ?? stored) }} />;
}
