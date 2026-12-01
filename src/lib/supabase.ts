import { backendConfiguration } from "./deployment";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const backend = backendConfiguration(window.location.hostname, {
  url: import.meta.env.VITE_SUPABASE_URL,
  key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  stagingUrl: import.meta.env.VITE_STAGING_SUPABASE_URL,
  stagingKey: import.meta.env.VITE_STAGING_SUPABASE_PUBLISHABLE_KEY,
  productionUrl: import.meta.env.VITE_PRODUCTION_SUPABASE_URL,
  context: import.meta.env.VITE_DEPLOY_CONTEXT,
});
const url = backend.url;
const publishableKey = backend.key;

/** False when env vars are missing; the app then runs with empty content and guest-only access. */
export const isSupabaseConfigured = Boolean(url && publishableKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(url!, publishableKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        // PKCE works for production and previews and avoids provider redirects
        // landing on a content route before the SPA restores the session.
        flowType: "pkce",
      },
    })
  : null;
