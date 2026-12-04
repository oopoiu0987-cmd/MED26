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
    const url = new URL(value, "https://med26.invalid");
    if (url.origin !== "https://med26.invalid") return "/subjects";
    // Normalize dot segments before checking route names. React Router also
    // matches decoded paths and defaults to case-insensitive route matching.
    const decoded = decodeURIComponent(url.pathname);
    if (
      /[\\\x00-\x20]/.test(decodeURIComponent(value)) ||
      decoded.startsWith("//") ||
      /^\/(auth\/callback|entry|onboarding|modules)([/?#]|$)/i.test(
        new URL(decoded, "https://med26.invalid").pathname,
      )
    )
      return "/subjects";
    return url.pathname + url.search;
  } catch {
    return "/subjects";
  }
}
export function authCallbackUrl(origin: string, base = "/"): string {
  // Subpath deployments use HashRouter and must load the existing index page;
  // root deployments use BrowserRouter and their configured SPA fallback.
  return new URL(base === "/" ? "/auth/callback" : `${base}#/auth/callback`, origin).href;
}
