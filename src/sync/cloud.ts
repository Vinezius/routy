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
    const tzKey = `${new Date().getTimezoneOffset()}|v1`;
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

/* Sincroniza sozinho alguns segundos depois de cada alteração */
let timer: ReturnType<typeof setTimeout> | undefined;
dataEvents.addEventListener('change', () => {
  const st = cloudStore.get();
  if (!st.user || st.plan !== 'premium' || !st.autoSync) return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), 4000);
});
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
  const reminders = (item.reminders as { time: string }[] | undefined) ?? [];
  if (item.deleted || item.archived || !reminders.length) return [];
  const now = new Date();
  const mins = reminders.map((r) => {
    const [h, m] = r.time.split(':').map(Number);
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
    return d.getUTCHours() * 60 + d.getUTCMinutes();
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
  const st = cloudStore.get();
  if (!st.user) throw new Error('Entre na sua conta primeiro.');
  if (st.plan !== 'premium') throw new Error('Os lembretes com o app fechado fazem parte do Premium.');
  if (!('Notification' in window)) {
    throw new Error('No iPhone, instale o Routy na Tela de Início e abra por lá para ativar.');
  }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Permita as notificações para o Routy poder te lembrar. 🙂');
  const token = await messagingToken();
  await saveDevice(st.user.uid, token);
  persist({ pushToken: token });
  patch({ pushEnabled: true });
  // garante que os itens já estão na nuvem com os horários calculados
  await syncNow();
}

export async function disablePush(): Promise<void> {
  const st = cloudStore.get();
  const token = persisted.pushToken;
  persist({ pushToken: null });
  patch({ pushEnabled: false });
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
