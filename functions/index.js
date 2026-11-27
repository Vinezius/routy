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
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { logger } from 'firebase-functions';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { buildMessage, entryDate, isClosed, isScheduled, localNow } from './lib.js';

initializeApp();
const db = getFirestore();

const INVALID_TOKEN = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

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
      const due = item.reminders.filter((r) => r.time === time);
      if (!due.length || !isScheduled(item, date)) continue;

      const entry = await db.doc(`users/${uid}/entries/${item.id}_${entryDate(item, date)}`).get();
      if (entry.exists && isClosed(item, entry.data())) continue;

      for (const reminder of due) {
        const { title, body } = buildMessage(item, reminder);
        const res = await getMessaging().sendEachForMulticast({
          tokens: user.tokens,
          data: {
            title,
            body,
            url: '/#/today',
            tag: `${item.id}_${reminder.id}`,
            alarm: reminder.mode === 'alarm' ? '1' : '0',
          },
          webpush: { headers: { Urgency: 'high', TTL: '1800' } },
        });
        sent += res.successCount;

        // Remove aparelhos que desinstalaram o app ou revogaram a permissão
        const stale = res.responses
          .map((r, i) => (!r.success && INVALID_TOKEN.has(r.error?.code) ? user.tokens[i] : null))
          .filter(Boolean);
        if (stale.length) {
          await Promise.all(stale.map((t) => db.doc(`users/${uid}/devices/${t}`).delete()));
          user.tokens = user.tokens.filter((t) => !stale.includes(t));
        }
      }
    }
    if (sent) logger.info(`Lembretes enviados: ${sent}`);
  },
);
