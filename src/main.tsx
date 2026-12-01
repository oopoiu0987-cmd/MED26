import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './lib/auth';
import { ThemeProvider } from './lib/theme';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <AuthProvider>
        {import.meta.env.BASE_URL === "/" ? (
          <BrowserRouter>
            <App />
          </BrowserRouter>
        ) : (
          <HashRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <App />
          </HashRouter>
        )}
      </AuthProvider>
    </ThemeProvider>
  </StrictMode>,
);
