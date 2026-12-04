import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const base = env.VITE_BASE || "/";
  // Routing and OAuth require an absolute deployment path, not a relative asset base.
  if (!base.startsWith("/") || base.startsWith("//") || /[?#\\]/.test(base)) {
    throw new Error("VITE_BASE must be an absolute URL path, e.g. /MED26/.");
  }
  return {
    plugins: [react()],
    base: base.endsWith("/") ? base : `${base}/`,
    // Expose only this non-secret deployment context; never inline the environment.
    define: {
      "import.meta.env.VITE_DEPLOY_CONTEXT": JSON.stringify(
        env.VITE_DEPLOY_CONTEXT || env.CONTEXT || "local",
      ),
    },
  };
});
