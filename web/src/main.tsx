import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import './index.css';

// Keep the installed app up to date without asking. People forget to reload,
// and an out-of-date service worker is what silently stops push notifications
// from arriving after a deploy.
registerSW({ immediate: true });

const container = document.getElementById('root');
if (!container) throw new Error('Root element is missing from index.html');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
);
