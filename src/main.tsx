import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {resolveHmrStatus} from './shared/hmrStatus.ts';

const hmrStatus = resolveHmrStatus({
  isDev: import.meta.env.DEV,
  disableHmrEnv: import.meta.env.VITE_DISABLE_HMR,
  hasImportMetaHot: Boolean(import.meta.hot),
});
console.info(hmrStatus.message);

(window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

createRoot(document.getElementById('root')!).render(<App />);
