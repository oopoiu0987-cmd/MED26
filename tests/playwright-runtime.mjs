// Optional local-browser harness dependency, never downloaded automatically.
// Use MED26_PLAYWRIGHT_MODULE for an already-installed external Playwright module.
let runtime;
try {
  runtime = await import(process.env.MED26_PLAYWRIGHT_MODULE || 'playwright');
} catch {
  throw new Error('Node Playwright is required for legacy browser fixtures. Set MED26_PLAYWRIGHT_MODULE to an installed module, or use npm run test:browser with tests/browser-requirements.txt. No browser test has run.');
}
export const chromium = runtime.chromium;
export const APP_BASE = (process.env.MED26_APP_URL || 'http://localhost:5174').replace(/\/$/, '');
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(APP_BASE).hostname)) {
  throw new Error('Browser fixtures require a local app server; never run them against production.');
}
