import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './lib/auth';
import { ThemeProvider } from './lib/theme';
import './index.css';

if (import.meta.env.BASE_URL !== "/" && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  });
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
