import '@fontsource-variable/nunito/wght.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { requestPersistentStorage } from './db/db';
import { ensureSeed, migrateAlarmsToNotifications } from './db/repo';
import { applyTheme, settingsStore } from './lib/settings';
import { navigate } from './lib/router';
import { initCloud } from './sync/cloud';

applyTheme();
// No iPhone, o estado :active (retorno visual do toque) só funciona com um ouvinte de toque na página.
document.addEventListener('touchstart', () => undefined, { passive: true });

void ensureSeed().then(migrateAlarmsToNotifications);
if (settingsStore.get().onboarded) void requestPersistentStorage();
void initCloud();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
  // clique numa notificação com o app aberto
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type === 'routy:navigate' && typeof e.data.url === 'string') {
      const hash = e.data.url.split('#')[1];
      if (hash) navigate(hash);
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
