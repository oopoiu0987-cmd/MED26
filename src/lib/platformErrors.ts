import { UserError, describeError } from "./errors.ts";
export function throwPlatformError(error: unknown): never {
  const code =
    error && typeof error === "object"
      ? (error as { code?: unknown }).code
      : null;
  if (
    ["PGRST205", "PGRST204", "PGRST202", "42P01", "42703", "42883"].includes(
      String(code),
    )
  )
    throw new UserError(
      "لم يكتمل إعداد ميزات المنصة في قاعدة البيانات المحددة. يجب التحقق من الترحيل 0009 وتحديث مخطط PostgREST في المشروع التجريبي؛ لا تغيّر صلاحيات الوصول أو تستخدم قاعدة الإنتاج.",
    );
  // Preserve a safe explanation through useAsync, which otherwise wraps plain PostgREST objects.
  throw new UserError(describeError(error));
}
