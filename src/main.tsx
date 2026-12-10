import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/onest';
import '@fontsource-variable/geist-mono';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installDiagnostics } from './utils/diagnostics';
import './index.css';

/**
 * Dev-only probe so the boundary fallback can be exercised manually:
 * open http://localhost:5173/?crash=1
 */
function CrashProbe() {
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('crash')) {
    throw new Error('Crash probe: intentional error for ErrorBoundary testing');
  }
  return null;
}

function initialLanguage(): 'en' | 'vi' {
  try {
    const raw = localStorage.getItem('hermes-office-3d:settings:v1');
    return raw && JSON.parse(raw).language === 'vi' ? 'vi' : 'en';
  } catch {
    return 'en';
  }
}

installDiagnostics();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary language={initialLanguage()}>
      <CrashProbe />
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
