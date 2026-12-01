import { Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import EmptyState from "../EmptyState";
import { useAuth } from "../../lib/auth";
import { LoadingBlock } from "./ui";

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition ${
    isActive
      ? "border-accent/50 bg-accent/10 text-accent"
      : "border-border bg-surface text-muted hover:text-fg"
  }`;

function AdminShell() {
  const { role } = useAuth();
  return (
    <div className="space-y-8">
      <nav
        aria-label="أقسام لوحة الإدارة"
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
      >
        <NavLink to="/admin" end className={tabClass}>
          الرئيسية
        </NavLink>
        <NavLink to="/admin/chat" className={tabClass}>
          شات الإدارة
        </NavLink>
        <NavLink to="/admin/platform" className={tabClass}>
          مركز المنصة
        </NavLink>
        <NavLink to="/admin/subjects" className={tabClass}>
          المحتوى
        </NavLink>
        {role === "owner" && (
          <NavLink to="/admin/team" className={tabClass}>
            الإداريون
          </NavLink>
        )}
      </nav>
      <Outlet />
    </div>
  );
}

/** Blocks everyone except the owner and admins. RLS enforces the same rule on the server. */
export function StaffGate() {
  const { configured, ready, user, isStaff, roleError } = useAuth();
  const location = useLocation();

  if (!configured) {
    return (
      <EmptyState
        title="الإدارة غير متاحة"
        description="لم يتم إعداد خدمة البيانات بعد."
      />
    );
  }
  if (!ready) return <LoadingBlock label="جارٍ التحقق من الصلاحيات…" />;
  if (roleError) {
    return (
      <EmptyState
        title="تعذّر التحقق من الصلاحيات"
        description="تحقق من اتصالك ثم أعد تحميل الصفحة."
      />
    );
  }
  if (!user)
    return (
      <Navigate
        to={`/entry?next=${encodeURIComponent(location.pathname + location.search)}`}
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  if (!isStaff) {
    return (
      <EmptyState
        title="غير مصرح"
        description="هذه الصفحة متاحة للمالك والمشرفين فقط."
      />
    );
  }
  return <AdminShell />;
}

/** Owner-only pages. Admins are redirected to a neutral message. */
export function OwnerGate() {
  const { ready, role } = useAuth();
  if (!ready) return <LoadingBlock label="جارٍ التحقق من الصلاحيات…" />;
  if (role !== "owner") {
    return (
      <EmptyState
        title="غير مصرح"
        description="إدارة الإداريين متاحة للمالك فقط."
      />
    );
  }
  return <Outlet />;
}
