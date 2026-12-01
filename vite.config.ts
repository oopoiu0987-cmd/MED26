import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: loadEnv(mode, ".", "").VITE_BASE ?? "/",
  // Only the non-secret deployment context is exposed; never inline the environment.
  define: {
    "import.meta.env.VITE_DEPLOY_CONTEXT": JSON.stringify(
      loadEnv(mode, ".", "").CONTEXT ?? "local",
    ),
  },
}));
