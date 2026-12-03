import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';
import { loadAuth } from './lib/auth';

registerSW({ immediate: true });
// Speicher als dauerhaft markieren, damit der Browser lokale Daten nicht automatisch löscht
void navigator.storage?.persist?.();
void loadAuth();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </React.StrictMode>,
);
