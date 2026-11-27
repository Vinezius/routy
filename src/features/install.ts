import { createStore, useStore } from '../lib/store';

/** Captura o convite de instalação do PWA (Chrome/Edge/Android). No iOS a instalação é manual. */
type BeforeInstallPromptEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export const installStore = createStore<BeforeInstallPromptEvent | null>(null);
export const useInstallPrompt = () => useStore(installStore);

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installStore.set(e as BeforeInstallPromptEvent);
});
window.addEventListener('appinstalled', () => installStore.set(null));

export async function promptInstall(): Promise<boolean> {
  const e = installStore.get();
  if (!e) return false;
  await e.prompt();
  const r = await e.userChoice;
  installStore.set(null);
  return r.outcome === 'accepted';
}
