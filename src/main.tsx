import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './lib/auth';
import { ThemeProvider } from './lib/theme';
import { captureInstallEvents } from './components/MobileFeatures';
import './index.css';

captureInstallEvents();

if (import.meta.env.PROD && window.isSecureContext && "serviceWorker" in navigator) {
  const register = () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
      scope: import.meta.env.BASE_URL,
      updateViaCache: "none",
    }).catch(() => {
      // Installation is optional: unsupported/blocked storage must not break studying.
      console.warn("MED26: تعذّر تفعيل ميزات التثبيت والعمل دون اتصال.");
    });
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <AuthProvider>
        {import.meta.env.BASE_URL === "/" ? (
          <BrowserRouter>
            <App />
          </BrowserRouter>
        ) : (
          <HashRouter>
            <App />
          </HashRouter>
        )}
      </AuthProvider>
    </ThemeProvider>
  </StrictMode>,
);
