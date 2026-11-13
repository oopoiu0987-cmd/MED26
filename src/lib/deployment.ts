export interface BackendEnvironment {
  url?: string;
  key?: string;
  stagingUrl?: string;
  stagingKey?: string;
  productionUrl?: string;
  context?: string;
}
const previewHost =
  /^deploy-preview-\d+--poetic-daffodil-d1058f\.netlify\.app$/;
export function backendConfiguration(
  hostname: string,
  env: BackendEnvironment,
) {
  const preview =
    env.context === "deploy-preview" || previewHost.test(hostname);
  if (!preview) return { preview, url: env.url, key: env.key, error: null };
  const blocked = {
    preview,
    url: undefined,
    key: undefined,
    error:
      "معاينة الاختبار متوقفة: يجب إعداد مشروع Supabase تجريبي منفصل والتحقق من اختلافه عن الإنتاج.",
  };
  if (!env.stagingUrl || !env.stagingKey || !env.productionUrl) return blocked;
  try {
    const stage = new URL(env.stagingUrl),
      production = new URL(env.productionUrl);
    if (
      stage.protocol !== "https:" ||
      production.protocol !== "https:" ||
      !/^[a-z0-9]+\.supabase\.co$/.test(stage.hostname) ||
      !/^[a-z0-9]+\.supabase\.co$/.test(production.hostname) ||
      stage.origin === production.origin ||
      stage.pathname !== "/" ||
      stage.username ||
      stage.password ||
      stage.search ||
      stage.hash
    )
      return blocked;
    return { preview, url: stage.origin, key: env.stagingKey, error: null };
  } catch {
    return blocked;
  }
}

/** Never accept a scheme, protocol-relative URL, backslash, or encoded redirect escape. */
export function safeReturnPath(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\x00-\x20]/.test(value)
  )
    return "/subjects";
  try {
    const decoded = decodeURIComponent(value);
    if (
      /[\\\x00-\x20]/.test(decoded) ||
      decoded.startsWith("//") ||
      /^\/(auth\/callback|entry)([/?#]|$)/.test(decoded)
    )
      return "/subjects";
    const url = new URL(value, "https://med26.invalid");
    return url.origin === "https://med26.invalid"
      ? url.pathname + url.search
      : "/subjects";
  } catch {
    return "/subjects";
  }
}
export function authCallbackUrl(origin: string): string {
  return new URL("/auth/callback", origin).href;
}
