import { useSyncExternalStore } from 'react';

/**
 * Roteador por hash: funciona offline, em qualquer hospedagem e com o botão "voltar"
 * do Android/iOS. Abas trocam com `replace` (como no app nativo); telas internas empilham.
 */
function read() {
  const h = window.location.hash.replace(/^#/, '');
  return h || '/today';
}

function subscribe(fn: () => void) {
  window.addEventListener('hashchange', fn);
  window.addEventListener('popstate', fn);
  return () => {
    window.removeEventListener('hashchange', fn);
    window.removeEventListener('popstate', fn);
  };
}

export function useRoute(): string {
  return useSyncExternalStore(subscribe, read, read);
}

function depth(): number {
  const s = window.history.state as { routyDepth?: number } | null;
  return s?.routyDepth ?? 0;
}

export function navigate(path: string, opts: { replace?: boolean } = {}) {
  if (read() === path && !opts.replace) return;
  const url = window.location.pathname + window.location.search + '#' + path;
  if (opts.replace) window.history.replaceState({ routyDepth: depth() }, '', url);
  else window.history.pushState({ routyDepth: depth() + 1 }, '', url);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/** Volta uma tela; se a tela foi aberta direto (link/atalho), vai para o fallback. */
export function goBack(fallback = '/today') {
  if (depth() > 0) window.history.back();
  else navigate(fallback, { replace: true });
}

export function matchRoute(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean);
  const a = path.split('?')[0].split('/').filter(Boolean);
  if (p.length !== a.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return params;
}
