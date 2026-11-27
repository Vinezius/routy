/**
 * Routy · Cloud Functions
 *
 * sendReminders: roda a cada minuto e envia os lembretes por push (FCM) para quem é Premium
 * e ativou "Lembretes com o app fechado". Usa só dados que já são sincronizados pela nuvem.
 *
 * Proteções de custo: 1 instância no máximo, 256 MiB, sem novas tentativas, e consultas que
 * só leem os itens com lembrete exatamente neste minuto (índice em reminderMinutesUtc).
 */
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getFunctions } from 'firebase-admin/functions';
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onTaskDispatched } from 'firebase-functions/v2/tasks';
import { buildMessage, entryDate, isClosed, isScheduled, localNow, reminderRepeat } from './lib.js';

initializeApp();
const db = getFirestore();
const REGION = 'southamerica-east1';

const INVALID_TOKEN = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

/** Envia para todos os aparelhos do usuário e remove os que não existem mais. */
async function sendToUser(uid, user, data) {
  if (!user.tokens.length) return 0;
  const res = await getMessaging().sendEachForMulticast({
    tokens: user.tokens,
    data,
    webpush: { headers: { Urgency: 'high', TTL: '1800' } },
  });
  const stale = res.responses
    .map((r, i) => (!r.success && INVALID_TOKEN.has(r.error?.code) ? user.tokens[i] : null))
    .filter(Boolean);
  res.responses.forEach((r) => {
    if (!r.success && !INVALID_TOKEN.has(r.error?.code)) logger.warn('Falha no envio', r.error?.code, r.error?.message);
  });
  if (stale.length) {
    await Promise.all(stale.map((t) => db.doc(`users/${uid}/devices/${t}`).delete()));
    user.tokens = user.tokens.filter((t) => !stale.includes(t));
  }
  return res.successCount;
}

async function loadUser(uid, cache) {
  if (cache.has(uid)) return cache.get(uid);
  const [profile, devices] = await Promise.all([
    db.doc(`users/${uid}`).get(),
    db.collection(`users/${uid}/devices`).get(),
  ]);
  const user = {
    plan: profile.get('plan') ?? 'free',
    tz: profile.get('tz'),
    tokens: devices.docs.map((d) => d.id),
  };
  cache.set(uid, user);
  return user;
}

export const sendReminders = onSchedule(
  {
    schedule: 'every 1 minutes',
    timeZone: 'Etc/UTC',
    region: 'southamerica-east1',
    memory: '256MiB',
    maxInstances: 1,
    timeoutSeconds: 50,
    retryCount: 0,
  },
  async (event) => {
    const now = event.scheduleTime ? new Date(event.scheduleTime) : new Date();
    const minute = now.getUTCHours() * 60 + now.getUTCMinutes();

    const snap = await db.collectionGroup('items').where('reminderMinutesUtc', 'array-contains', minute).get();
    if (snap.empty) return;

    const users = new Map();
    let sent = 0;

    for (const doc of snap.docs) {
      const item = doc.data();
      const uid = doc.ref.parent.parent?.id;
      if (!uid || item.deleted || item.archived || !item.reminders?.length) continue;

      const user = await loadUser(uid, users);
      if (user.plan !== 'premium' || !user.tokens.length) continue;

      const { date, time } = localNow(now, user.tz);
      const due = item.reminders.map((r) => ({ r, repeat: reminderRepeat(r, time) })).filter((x) => x.repeat >= 0);
      if (!due.length || !isScheduled(item, date)) continue;

      const entry = await db.doc(`users/${uid}/entries/${item.id}_${entryDate(item, date)}`).get();
      if (entry.exists && isClosed(item, entry.data())) continue;

      for (const { r: reminder, repeat } of due) {
        const { title, body } = buildMessage(item, reminder, Math.random, repeat);
        sent += await sendToUser(uid, user, {
          title,
          body,
          url: '/#/today',
          // 1º aviso usa a mesma tag do lembrete local; repetições usam tag nova para tocar de novo
          tag: repeat ? `${item.id}_${reminder.id}_${repeat}` : `${item.id}_${reminder.id}`,
          alarm: reminder.mode === 'alarm' ? '1' : '0',
        });
      }
    }
    if (sent) logger.info(`Lembretes enviados: ${sent}`);
  },
);

/**
 * Notificação de teste: chamada pelo botão em Configurações. Confirma em segundos
 * que o push chega neste aparelho, sem precisar esperar um lembrete.
 */
export const sendTestPush = onCall(
  { region: 'southamerica-east1', memory: '256MiB', maxInstances: 1, timeoutSeconds: 30 },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Entre na sua conta primeiro.');
    const user = await loadUser(uid, new Map());
    if (user.plan !== 'premium') throw new HttpsError('permission-denied', 'Disponível no Premium.');
    const devices = user.tokens.length;
    if (!devices) return { sent: 0, devices: 0 };
    const sent = await sendToUser(uid, user, {
      title: 'Funcionou! 🎉',
      body: 'É assim que seus lembretes vão chegar, mesmo com o Routy fechado.',
      url: '/#/today',
      tag: 'routy-test',
      alarm: '0',
    });
    logger.info(`Teste de push: ${sent}/${devices}`);
    return { sent, devices };
  },
);

/* ------------------------------------------------------------------ */
/* Timer com o app fechado: aviso no segundo exato via Cloud Tasks     */
/* ------------------------------------------------------------------ */

/**
 * Agenda (action: 'schedule') ou cancela (action: 'cancel') os avisos do timer deste aparelho.
 * Cada início de timer tem um runId; pausar/zerar desativa o runId e os avisos pendentes são ignorados.
 */
export const timerPush = onCall(
  { region: REGION, memory: '256MiB', maxInstances: 2, timeoutSeconds: 30 },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Entre na sua conta primeiro.');
    const { action, runId, token, events } = request.data ?? {};
    if (typeof runId !== 'string' || !/^[w-]{8,64}$/.test(runId)) throw new HttpsError('invalid-argument', 'Timer inválido.');
    const ref = db.doc(`users/${uid}/timers/${runId}`);

    if (action === 'cancel') {
      await ref.set({ active: false, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return { ok: true };
    }

    const user = await loadUser(uid, new Map());
    if (user.plan !== 'premium') throw new HttpsError('permission-denied', 'Disponível no Premium.');
    if (typeof token !== 'string' || !user.tokens.includes(token)) {
      throw new HttpsError('failed-precondition', 'Este aparelho não está com os lembretes ativos.');
    }
    const now = Date.now();
    const valid = (Array.isArray(events) ? events : [])
      .filter((e) => typeof e?.at === 'number' && e.at > now - 5000 && e.at < now + 24 * 3600e3 && typeof e.title === 'string')
      .slice(0, 40)
      .map((e) => ({ at: e.at, title: e.title.slice(0, 80), body: String(e.body ?? '').slice(0, 160), alarm: e.alarm ? '1' : '0' }));

    await ref.set({ active: true, token, events: valid.length, createdAt: FieldValue.serverTimestamp() });
    const queue = getFunctions().taskQueue(`locations/${REGION}/functions/sendTimerPush`);
    await Promise.all(
      valid.map((e) =>
        queue.enqueue(
          { uid, runId, title: e.title, body: e.body, alarm: e.alarm },
          { scheduleTime: new Date(Math.max(e.at, now + 1000)), dispatchDeadlineSeconds: 60 },
        ),
      ),
    );
    return { scheduled: valid.length };
  },
);

/** Disparado pelo Cloud Tasks no horário exato de cada aviso do timer. */
export const sendTimerPush = onTaskDispatched(
  {
    region: REGION,
    memory: '256MiB',
    maxInstances: 2,
    retryConfig: { maxAttempts: 2, minBackoffSeconds: 5 },
    rateLimits: { maxConcurrentDispatches: 10 },
  },
  async (req) => {
    const { uid, runId, title, body, alarm } = req.data ?? {};
    if (!uid || !runId) return;
    const snap = await db.doc(`users/${uid}/timers/${runId}`).get();
    if (!snap.exists || !snap.get('active')) return; // pausado, zerado ou substituído
    const token = snap.get('token');
    if (!token) return;
    await sendToUser(uid, { tokens: [token] }, { title, body, url: '/#/timer', tag: 'routy-timer', alarm: alarm === '1' ? '1' : '0' });
  },
);

// Integração com agendas (Google, iPhone, Outlook)
export * from './agenda.js';
