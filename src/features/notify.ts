/** Notificações do sistema com detecção honesta de suporte (Safari/iOS tem regras próprias). */

export const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

export type NotifySupport = 'granted' | 'denied' | 'default' | 'needs-install' | 'unsupported';

export function notifySupport(): NotifySupport {
  if (!('Notification' in window)) return isIOS() && !isStandalone() ? 'needs-install' : 'unsupported';
  return Notification.permission as NotifySupport;
}

export async function requestNotifyPermission(): Promise<NotifySupport> {
  if (!('Notification' in window)) return notifySupport();
  try {
    const r = await Notification.requestPermission();
    return r as NotifySupport;
  } catch {
    return notifySupport();
  }
}

export async function showSystemNotification(
  title: string,
  opts: { body?: string; tag?: string; requireInteraction?: boolean; url?: string } = {},
) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  const options: NotificationOptions & { renotify?: boolean } = {
    body: opts.body,
    tag: opts.tag,
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    requireInteraction: opts.requireInteraction,
    data: { url: opts.url ?? '/#/today' },
  };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, options);
      return true;
    }
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

/** Número no ícone do app (Chrome/Edge instalado, iOS 16.4+ na tela inicial). */
export function setAppBadge(count: number) {
  const nav = navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  try {
    if (count > 0) void nav.setAppBadge?.(count);
    else void nav.clearAppBadge?.();
  } catch {
    /* sem suporte */
  }
}
