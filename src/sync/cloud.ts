/**
 * Backup/sincronização na nuvem (Premium).
 * Estratégia: local-first. Cada registro tem `updatedAt` e `dirty`; enviamos os "sujos"
 * e baixamos o que mudou no servidor desde a última vez (vence a edição mais recente).
 */
import { db, SYNC_TABLES, type SyncTable } from '../db/db';
import { dataEvents } from '../db/repo';
import { createStore, safeStorage, useStore } from '../lib/store';
import { getFirebase, isFirebaseConfigured, vapidKey } from './firebase';

export type Plan = 'free' | 'premium';

export interface CloudUser {
  uid: string;
  name: string | null;
  email: string | null;
  photo: string | null;
}

export interface CloudState {
  configured: boolean;
  status: 'off' | 'loading' | 'signedOut' | 'signedIn';
  syncing: boolean;
  user: CloudUser | null;
  plan: Plan;
  autoSync: boolean;
  lastSyncAt: number | null;
  error: string | null;
  /** lembretes por push (app fechado) ativos neste aparelho */
  pushEnabled: boolean;
  /** último erro ao ativar o push (mostrado na tela, não só num aviso passageiro) */
  pushError: string | null;
  /** conexão com o Google Agenda (opção 3) */
  googleCalendar: { connected: boolean; email?: string | null; calendarId?: string; allCalendars?: boolean; error?: string | null } | null;
  /** link secreto da assinatura ICS (opção 2) */
  calendarFeedToken: string | null;
}

interface Persisted {
  autoSync: boolean;
  lastSyncAt: number | null;
  lastPullAt: number;
  signedIn: boolean;
  /** fuso + versão usados no último cálculo de reminderMinutesUtc */
  tzKey?: string;
  pushToken?: string | null;
}
const KEY = 'routy.cloud';
let persisted = safeStorage.get<Persisted>(KEY, { autoSync: true, lastSyncAt: null, lastPullAt: 0, signedIn: false });
function persist(patch: Partial<Persisted>) {
  persisted = { ...persisted, ...patch };
  safeStorage.set(KEY, persisted);
}

export const cloudStore = createStore<CloudState>({
  configured: isFirebaseConfigured,
  status: isFirebaseConfigured ? 'signedOut' : 'off',
  syncing: false,
  user: null,
  plan: 'free',
  autoSync: persisted.autoSync,
  lastSyncAt: persisted.lastSyncAt,
  error: null,
  pushEnabled: !!persisted.pushToken,
  pushError: null,
  googleCalendar: null,
  calendarFeedToken: null,
});

export const useCloud = () => useStore(cloudStore);

const patch = (p: Partial<CloudState>) => cloudStore.set((s) => ({ ...s, ...p }));

function friendlyError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code.includes('popup-closed') || code.includes('cancelled-popup')) return 'Login cancelado.';
  if (code.includes('network')) return 'Sem conexão com a internet.';
  if (code.includes('permission-denied')) return 'Sem permissão: o backup na nuvem é exclusivo do Premium.';
  if (code.includes('unauthorized-domain')) return 'Domínio não autorizado no Firebase Authentication.';
  if (code.includes('operation-not-allowed')) return 'Ative o login com Google no console do Firebase.';
  return (e as Error)?.message || 'Erro desconhecido.';
}

/* ------------------------------ Sessão ------------------------------ */

let started = false;

/** Só carrega o SDK do Firebase se a pessoa já entrou antes (privacidade e desempenho). */
export async function initCloud() {
  if (!isFirebaseConfigured || started) return;
  if (!persisted.signedIn) return;
  await startAuthListener();
}

async function startAuthListener() {
  if (started) return;
  started = true;
  patch({ status: 'loading' });
  try {
    const { auth } = await getFirebase();
    const { onAuthStateChanged, getRedirectResult } = await import('firebase/auth');
    getRedirectResult(auth).catch((e) => patch({ error: friendlyError(e) }));
    onAuthStateChanged(auth, async (u) => {
      if (!u) {
        persist({ signedIn: false });
        patch({ status: 'signedOut', user: null, plan: 'free' });
        return;
      }
      persist({ signedIn: true });
      patch({
        status: 'signedIn',
        user: { uid: u.uid, name: u.displayName, email: u.email, photo: u.photoURL },
        error: null,
      });
      try {
        const plan = await loadProfile(u.uid);
        patch({ plan });
        if (plan === 'premium' && cloudStore.get().autoSync) void syncNow();
        if (plan === 'premium' && persisted.pushToken) void refreshPushToken();
      } catch (e) {
        patch({ error: friendlyError(e) });
      }
    });
  } catch (e) {
    started = false;
    patch({ status: 'signedOut', error: friendlyError(e) });
  }
}

async function loadProfile(uid: string): Promise<Plan> {
  const { db: fs } = await getFirebase();
  const { doc, getDoc, setDoc, serverTimestamp } = await import('firebase/firestore');
  const ref = doc(fs, 'users', uid);
  const snap = await getDoc(ref);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!snap.exists()) {
    await setDoc(ref, { plan: 'free', createdAt: serverTimestamp(), tz, locale: navigator.language });
    return 'free';
  }
  const data = snap.data();
  if (data.tz !== tz) await setDoc(ref, { tz }, { merge: true }).catch(() => undefined);
  patch({ googleCalendar: data.googleCalendar ?? null, calendarFeedToken: data.calendarFeedToken ?? null });
  return data.plan === 'premium' ? 'premium' : 'free';
}

export async function refreshPlan() {
  const u = cloudStore.get().user;
  if (!u) return;
  try {
    patch({ plan: await loadProfile(u.uid), error: null });
  } catch (e) {
    patch({ error: friendlyError(e) });
  }
}

const isStandaloneIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) && (navigator as Navigator & { standalone?: boolean }).standalone;

export async function signInWithGoogle() {
  patch({ error: null });
  try {
    await startAuthListener();
    const { auth } = await getFirebase();
    const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = await import('firebase/auth');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    if (isStandaloneIOS()) {
      await signInWithRedirect(auth, provider);
      return;
    }
    try {
      await signInWithPopup(auth, provider);
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (code.includes('popup-blocked') || code.includes('operation-not-supported')) {
        await signInWithRedirect(auth, provider);
      } else throw e;
    }
  } catch (e) {
    patch({ error: friendlyError(e) });
  }
}

export async function signOutCloud() {
  try {
    await disablePush();
    const { auth } = await getFirebase();
    const { signOut } = await import('firebase/auth');
    await signOut(auth);
    persist({ signedIn: false, lastPullAt: 0 });
    // tudo volta a ser "não enviado" para um próximo login
    await Promise.all(SYNC_TABLES.map((t) => db.table(t).toCollection().modify({ dirty: 1 })));
  } catch (e) {
    patch({ error: friendlyError(e) });
  }
}

export function setAutoSync(on: boolean) {
  persist({ autoSync: on });
  patch({ autoSync: on });
}

/* --------------------------- Sincronização -------------------------- */

let syncing: Promise<void> | null = null;

export function syncNow(): Promise<void> {
  if (syncing) return syncing;
  syncing = doSync().finally(() => {
    syncing = null;
  });
  return syncing;
}

async function doSync() {
  const st = cloudStore.get();
  if (!st.user || st.plan !== 'premium') return;
  if (!navigator.onLine) {
    patch({ error: 'Sem conexão: sincronizo quando a internet voltar.' });
    return;
  }
  patch({ syncing: true, error: null });
  try {
    const { db: fs } = await getFirebase();
    const { collection, doc, writeBatch, serverTimestamp, query, where, getDocs, Timestamp } = await import(
      'firebase/firestore'
    );
    const uid = st.user.uid;

    // 0) Mudou o fuso/horário de verão? Recalcula os horários dos lembretes na nuvem.
    const tzKey = `${new Date().getTimezoneOffset()}|v2`;
    if (persisted.tzKey !== tzKey) {
      await db.items.filter((i) => (i.reminders?.length ?? 0) > 0).modify({ dirty: 1 });
      persist({ tzKey });
    }

    // 1) Envia alterações locais
    for (const table of SYNC_TABLES) {
      const rows = (await db.table(table).where('dirty').equals(1).toArray()) as Record<string, unknown>[];
      for (let i = 0; i < rows.length; i += 400) {
        const slice = rows.slice(i, i + 400);
        const batch = writeBatch(fs);
        for (const row of slice) {
          const { dirty: _dirty, ...data } = row;
          const extra = table === 'items' ? { reminderMinutesUtc: reminderMinutesUtc(data) } : {};
          batch.set(doc(fs, 'users', uid, table, String(row.id)), { ...data, ...extra, serverUpdatedAt: serverTimestamp() });
        }
        await batch.commit();
        await db.transaction('rw', db.table(table), async () => {
          for (const row of slice) {
            const cur = await db.table(table).get(row.id as string);
            if (cur && cur.updatedAt === row.updatedAt) await db.table(table).update(row.id as string, { dirty: 0 });
          }
        });
      }
    }

    // 2) Baixa o que mudou no servidor
    let maxPull = persisted.lastPullAt;
    for (const table of SYNC_TABLES as readonly SyncTable[]) {
      const q = query(
        collection(fs, 'users', uid, table),
        where('serverUpdatedAt', '>', Timestamp.fromMillis(persisted.lastPullAt)),
      );
      const snap = await getDocs(q);
      const incoming: Record<string, unknown>[] = [];
      snap.forEach((d) => {
        const { serverUpdatedAt, ...data } = d.data() as Record<string, unknown> & {
          serverUpdatedAt?: { toMillis(): number };
        };
        if (serverUpdatedAt) maxPull = Math.max(maxPull, serverUpdatedAt.toMillis());
        incoming.push(data);
      });
      if (!incoming.length) continue;
      await db.transaction('rw', db.table(table), async () => {
        for (const remote of incoming) {
          const local = await db.table(table).get(remote.id as string);
          if (!local || (remote.updatedAt as number) > (local.updatedAt as number)) {
            await db.table(table).put({ ...remote, dirty: 0 });
          }
        }
      });
    }
    persist({ lastPullAt: maxPull, lastSyncAt: Date.now() });
    patch({ syncing: false, lastSyncAt: Date.now() });
  } catch (e) {
    patch({ syncing: false, error: friendlyError(e) });
  }
}

/* Sincroniza logo depois de cada alteração */
let timer: ReturnType<typeof setTimeout> | undefined;
let pendingChanges = false;
const canAutoSync = () => {
  const st = cloudStore.get();
  return !!st.user && st.plan === 'premium' && st.autoSync;
};
dataEvents.addEventListener('change', () => {
  if (!canAutoSync()) return;
  pendingChanges = true;
  clearTimeout(timer);
  timer = setTimeout(() => {
    pendingChanges = false;
    void syncNow();
  }, 1500);
});
// No iPhone o app é congelado assim que sai da tela: envia na hora o que estiver pendente.
const flush = () => {
  if (!pendingChanges || !canAutoSync()) return;
  clearTimeout(timer);
  pendingChanges = false;
  void syncNow();
};
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flush();
});
window.addEventListener('pagehide', flush);
window.addEventListener('online', () => {
  const st = cloudStore.get();
  if (st.user && st.plan === 'premium' && st.autoSync) void syncNow();
});

/* ------------------------------ Push (FCM) --------------------------- */

/**
 * Minutos do dia (UTC) em que este item tem lembrete. A Cloud Function consulta
 * os itens do minuto atual por esse campo, então ela lê só o necessário.
 */
function reminderMinutesUtc(item: Record<string, unknown>): number[] {
  const reminders = (item.reminders as { time: string; mode?: string }[] | undefined) ?? [];
  if (item.deleted || item.archived || !reminders.length) return [];
  const now = new Date();
  const mins = reminders.flatMap((r) => {
    const [h, m] = r.time.split(':').map(Number);
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
    const base = d.getUTCHours() * 60 + d.getUTCMinutes();
    // alarme com o app fechado insiste mais 2 vezes (1 por minuto) — ver functions/lib.js
    const repeats = r.mode === 'alarm' ? 3 : 1;
    return Array.from({ length: repeats }, (_, k) => (base + k) % 1440);
  });
  return [...new Set(mins)];
}

async function messagingToken(): Promise<string> {
  const { app } = await getFirebase();
  const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
  if (!(await isSupported())) {
    throw new Error(
      /iPad|iPhone|iPod/.test(navigator.userAgent)
        ? 'No iPhone, instale o Routy na Tela de Início e abra por lá para ativar.'
        : 'Este navegador não suporta notificações push.',
    );
  }
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) throw new Error('Disponível só no app publicado (https://routy-habitos.web.app).');
  // Sem chave VAPID própria, o Firebase usa a chave padrão dele.
  return getToken(getMessaging(app), { vapidKey: vapidKey || undefined, serviceWorkerRegistration: reg });
}

async function saveDevice(uid: string, token: string) {
  const { db: fs } = await getFirebase();
  const { doc, setDoc, serverTimestamp } = await import('firebase/firestore');
  await setDoc(doc(fs, 'users', uid, 'devices', token), {
    userAgent: navigator.userAgent,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Ativa os lembretes com o app fechado neste aparelho (Premium).
 * Precisa ser chamado direto de um toque do usuário (exigência do iPhone para pedir permissão).
 */
export async function enablePush(): Promise<void> {
  patch({ pushError: null });
  try {
    await doEnablePush();
  } catch (e) {
    const msg = pushErrorMessage(e);
    patch({ pushError: msg });
    console.warn('[Routy] falha ao ativar push', e);
    throw new Error(msg);
  }
}

function pushErrorMessage(e: unknown): string {
  const code = String((e as { code?: string })?.code ?? '');
  const text = String((e as Error)?.message ?? e);
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent);
  if (code.includes('permission-blocked') || code.includes('permission-default') || /denied/i.test(text)) {
    return ios
      ? 'As notificações estão bloqueadas. No iPhone: Ajustes → Notificações → Routy → Permitir Notificações.'
      : 'As notificações estão bloqueadas para este site. Libere nas configurações do navegador.';
  }
  if (code.includes('token-subscribe') || code.includes('failed-service-worker') || /push service/i.test(text)) {
    return 'O serviço de push do aparelho recusou o cadastro. Feche o Routy por completo, abra de novo e tente outra vez.';
  }
  return text || 'Não foi possível ativar agora. Tente de novo.';
}

async function doEnablePush(): Promise<void> {
  const st = cloudStore.get();
  if (!st.user) throw new Error('Entre na sua conta primeiro.');
  if (st.plan !== 'premium') throw new Error('Os lembretes com o app fechado fazem parte do Premium.');
  if (!('Notification' in window)) {
    throw new Error('No iPhone, instale o Routy na Tela de Início e abra por lá para ativar.');
  }
  const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('denied');
  const token = await messagingToken();
  await saveDevice(st.user.uid, token);
  persist({ pushToken: token });
  patch({ pushEnabled: true });
  // garante que os itens já estão na nuvem com os horários calculados
  await syncNow();
}

export interface TimerPushEvent {
  /** horário exato (ms) */
  at: number;
  title: string;
  body: string;
  alarm?: boolean;
}

/** Push do timer só existe para Premium com os lembretes da nuvem ativos neste aparelho. */
export const canPushTimer = () => {
  const st = cloudStore.get();
  return !!st.user && st.plan === 'premium' && !!persisted.pushToken;
};

async function callTimerPush(payload: Record<string, unknown>) {
  const { app } = await getFirebase();
  const { getFunctions, httpsCallable } = await import('firebase/functions');
  return httpsCallable(getFunctions(app, 'southamerica-east1'), 'timerPush')(payload);
}

/** Agenda na nuvem os avisos deste timer (chegam mesmo com o app fechado). */
export async function scheduleTimerPush(runId: string, events: TimerPushEvent[]): Promise<boolean> {
  if (!canPushTimer() || !events.length) return false;
  try {
    await callTimerPush({ action: 'schedule', runId, token: persisted.pushToken, events });
    return true;
  } catch (e) {
    console.warn('[Routy] não foi possível agendar o aviso do timer', e);
    return false;
  }
}

export async function cancelTimerPush(runId: string): Promise<void> {
  if (!cloudStore.get().user) return;
  try {
    await callTimerPush({ action: 'cancel', runId });
  } catch (e) {
    console.warn('[Routy] não foi possível cancelar o aviso do timer', e);
  }
}

/** Pede à nuvem uma notificação de teste para os aparelhos desta conta. */
export async function sendTestPush(): Promise<{ sent: number; devices: number }> {
  if (!cloudStore.get().user) throw new Error('Entre na sua conta primeiro.');
  const { app } = await getFirebase();
  const { getFunctions, httpsCallable } = await import('firebase/functions');
  const call = httpsCallable<unknown, { sent: number; devices: number }>(
    getFunctions(app, 'southamerica-east1'),
    'sendTestPush',
  );
  return (await call({})).data;
}

export async function disablePush(): Promise<void> {
  const st = cloudStore.get();
  const token = persisted.pushToken;
  persist({ pushToken: null });
  patch({ pushEnabled: false, pushError: null });
  if (!token) return;
  try {
    const { app, db: fs } = await getFirebase();
    const { getMessaging, deleteToken } = await import('firebase/messaging');
    const { doc, deleteDoc } = await import('firebase/firestore');
    if (st.user) await deleteDoc(doc(fs, 'users', st.user.uid, 'devices', token));
    await deleteToken(getMessaging(app));
  } catch {
    /* o servidor também limpa tokens inválidos sozinho */
  }
}

/** O navegador pode trocar o token com o tempo: renova ao abrir o app. */
async function refreshPushToken() {
  const st = cloudStore.get();
  if (!st.user || !persisted.pushToken || Notification?.permission !== 'granted') return;
  try {
    const token = await messagingToken();
    if (token !== persisted.pushToken) {
      const { db: fs } = await getFirebase();
      const { doc, deleteDoc } = await import('firebase/firestore');
      await deleteDoc(doc(fs, 'users', st.user.uid, 'devices', persisted.pushToken)).catch(() => undefined);
      persist({ pushToken: token });
    }
    await saveDevice(st.user.uid, token);
  } catch {
    /* tenta de novo na próxima abertura */
  }
}

/* ------------------------------- Agendas ------------------------------- */

async function callable<T>(name: string, data: Record<string, unknown> = {}): Promise<T> {
  const { app } = await getFirebase();
  const { getFunctions, httpsCallable } = await import('firebase/functions');
  try {
    return (await httpsCallable<Record<string, unknown>, T>(getFunctions(app, 'southamerica-east1'), name)(data)).data;
  } catch (e) {
    throw new Error((e as Error).message || 'Não foi possível falar com a nuvem agora.');
  }
}

/** Endereço público (secreto) da agenda ICS deste usuário. */
export const calendarFeedUrl = (token: string) => `https://routy-habitos.web.app/agenda/${token}.ics`;

export async function createCalendarFeed(): Promise<string> {
  const { token } = await callable<{ token: string }>('calendarFeed', { action: 'create' });
  patch({ calendarFeedToken: token });
  return token;
}

export async function revokeCalendarFeed(): Promise<void> {
  await callable('calendarFeed', { action: 'revoke' });
  patch({ calendarFeedToken: null });
}

/** Leva a pessoa ao consentimento do Google; ela volta em #/settings/calendar. */
export async function connectGoogleCalendar(): Promise<void> {
  await syncNow(); // os itens precisam estar na nuvem para irem ao Google
  const { url } = await callable<{ url: string }>('googleCalendarConnect');
  window.location.assign(url);
}

export async function disconnectGoogleCalendar(removeCalendar = true): Promise<void> {
  await callable('googleCalendarDisconnect', { removeCalendar });
  patch({ googleCalendar: null });
  googleEventsCache.clear();
}

export interface GoogleEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string | null;
  link: string | null;
  /** nome da agenda (null = principal) */
  calendar?: string | null;
  color?: string | null;
}

const googleEventsCache = new Map<string, { at: number; events: GoogleEvent[] }>();

/** Compromissos da agenda principal do Google num intervalo (com cache de 5 min). */
export async function fetchGoogleEvents(fromKey: string, toKey: string, force = false): Promise<GoogleEvent[]> {
  const key = `${fromKey}|${toKey}`;
  const hit = googleEventsCache.get(key);
  if (!force && hit && Date.now() - hit.at < 60_000) return hit.events;
  const toIso = (k: string, end = false) => {
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d + (end ? 1 : 0)).toISOString();
  };
  const { events } = await callable<{ events: GoogleEvent[] }>('googleCalendarEvents', {
    timeMin: toIso(fromKey),
    timeMax: toIso(toKey, true),
  });
  googleEventsCache.set(key, { at: Date.now(), events });
  return events;
}

// Ao voltar para o app (ex.: depois de autorizar no Google), atualiza o status da conta.
let lastProfileRefresh = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !cloudStore.get().user) return;
  if (Date.now() - lastProfileRefresh < 30_000) return;
  lastProfileRefresh = Date.now();
  void refreshPlan();
});
