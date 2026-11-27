/**
 * Integração com agendas (Premium):
 *  - Opção 2: link de assinatura ICS (iPhone, Outlook, Google) — calendarFeed + calendarIcs
 *  - Opção 3: conexão com o Google Agenda — connect/callback/disconnect, leitura dos eventos
 *    e envio dos itens do Routy para uma agenda "Routy" criada na conta da pessoa.
 *
 * Escopos mínimos: calendar.app.created (só a agenda que o app cria) + calendar.events.readonly.
 * Tokens do Google ficam em privateTokens/{uid} (as regras bloqueiam o acesso pelo app).
 */
import { createHash, randomBytes } from 'node:crypto';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { defineSecret, defineString } from 'firebase-functions/params';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall, onRequest } from 'firebase-functions/v2/https';
import { SITE, buildIcs, googleEventResource, isCalendarEligible } from './shared/calendar.js';

const REGION = 'southamerica-east1';
const CLIENT_ID = defineString('GOOGLE_OAUTH_CLIENT_ID');
const CLIENT_SECRET = defineSecret('GOOGLE_OAUTH_SECRET');
const REDIRECT_URI = `${SITE}/calendar/callback`;
const SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.app.created',
  'https://www.googleapis.com/auth/calendar.events.readonly',
  // só a LISTA de agendas (nomes/cores), para mostrar compromissos de todas as agendas visíveis
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
];
const CAL_API = 'https://www.googleapis.com/calendar/v3';
const DEFAULT_TZ = 'America/Sao_Paulo';

const db = () => getFirestore();
const base = { region: REGION, memory: '256MiB', maxInstances: 2 };

async function requirePremium(uid) {
  if (!uid) throw new HttpsError('unauthenticated', 'Entre na sua conta primeiro.');
  const snap = await db().doc(`users/${uid}`).get();
  if (snap.get('plan') !== 'premium') throw new HttpsError('permission-denied', 'Disponível no Premium.');
  return snap;
}

/* ====================== Opção 2: link de assinatura ======================= */

export const calendarFeed = onCall({ ...base, timeoutSeconds: 30 }, async (req) => {
  const uid = req.auth?.uid;
  const user = await requirePremium(uid);
  const action = req.data?.action;
  const old = user.get('calendarFeedToken');
  if (action === 'get') return { token: old ?? null };
  if (old) await db().doc(`calendarFeeds/${old}`).delete();
  if (action === 'revoke') {
    await db().doc(`users/${uid}`).set({ calendarFeedToken: FieldValue.delete() }, { merge: true });
    return { token: null };
  }
  const token = randomBytes(24).toString('base64url');
  await db().doc(`calendarFeeds/${token}`).set({ uid, createdAt: FieldValue.serverTimestamp() });
  await db().doc(`users/${uid}`).set({ calendarFeedToken: token }, { merge: true });
  return { token };
});

/** Serve o arquivo da agenda: https://routy-habitos.web.app/agenda/<token>.ics */
export const calendarIcs = onRequest({ ...base, timeoutSeconds: 30, invoker: 'public' }, async (req, res) => {
  const token = (req.path.match(/([A-Za-z0-9_-]{20,})(?:\.ics)?\/?$/) || [])[1];
  if (!token) return void res.status(404).send('Agenda não encontrada');
  const feed = await db().doc(`calendarFeeds/${token}`).get();
  if (!feed.exists) return void res.status(404).send('Este link foi desativado. Gere um novo no Routy.');
  const uid = feed.get('uid');
  const user = await db().doc(`users/${uid}`).get();
  if (user.get('plan') !== 'premium') return void res.status(403).send('Agenda disponível no Routy Premium.');
  const items = (await db().collection(`users/${uid}/items`).get()).docs.map((d) => d.data());
  res.set('Content-Type', 'text/calendar; charset=utf-8');
  res.set('Cache-Control', 'private, max-age=300');
  res.set('Content-Disposition', 'inline; filename="routy.ics"');
  res.send(buildIcs(items, { tz: user.get('tz') || DEFAULT_TZ, name: 'Routy' }));
});

/* =================== Opção 3: conexão com o Google Agenda ================== */

async function exchange(params) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID.value(), client_secret: CLIENT_SECRET.value(), ...params }),
  });
  const j = await r.json();
  if (!r.ok) {
    const e = new Error(j.error_description || j.error || 'token');
    e.code = j.error;
    throw e;
  }
  return j;
}

const accessCache = new Map();

async function accessToken(uid) {
  const hit = accessCache.get(uid);
  if (hit && hit.exp > Date.now() + 60_000) return hit.token;
  const priv = await db().doc(`privateTokens/${uid}`).get();
  const refresh = priv.get('refreshToken');
  if (!refresh) throw new HttpsError('failed-precondition', 'Conecte o Google Agenda primeiro.');
  try {
    const j = await exchange({ grant_type: 'refresh_token', refresh_token: refresh });
    accessCache.set(uid, { token: j.access_token, exp: Date.now() + j.expires_in * 1000 });
    return j.access_token;
  } catch (e) {
    if (e.code === 'invalid_grant') {
      // a pessoa revogou o acesso na conta Google: marca como desconectado
      await db().doc(`users/${uid}`).set({ googleCalendar: { connected: false, error: 'revogado' } }, { merge: true });
      throw new HttpsError('failed-precondition', 'O acesso ao Google Agenda expirou. Conecte de novo em Configurações → Agenda.');
    }
    throw e;
  }
}

async function gapi(uid, method, path, body) {
  const token = await accessToken(uid);
  const r = await fetch(`${CAL_API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(j.error?.message || `Google Calendar ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return j;
}

/** Inicia a conexão: devolve a URL de consentimento do Google. */
export const googleCalendarConnect = onCall({ ...base, timeoutSeconds: 30 }, async (req) => {
  const uid = req.auth?.uid;
  await requirePremium(uid);
  const state = randomBytes(16).toString('hex');
  await db().doc(`oauthStates/${state}`).set({ uid, createdAt: Date.now() });
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search = new URLSearchParams({
    client_id: CLIENT_ID.value(),
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
    ...(req.auth?.token?.email ? { login_hint: req.auth.token.email } : {}),
  }).toString();
  return { url: u.toString() };
});

const back = (res, status, reason) =>
  res.redirect(302, `${SITE}/#/settings/calendar?google=${status}${reason ? `&motivo=${encodeURIComponent(reason)}` : ''}`);

/** Volta do Google: troca o código pelos tokens, cria a agenda "Routy" e envia os itens. */
export const googleCalendarCallback = onRequest(
  { ...base, timeoutSeconds: 120, secrets: [CLIENT_SECRET], invoker: 'public' },
  async (req, res) => {
    const { code, state, error } = req.query;
    if (error) return back(res, 'cancelado');
    if (typeof code !== 'string' || typeof state !== 'string') return back(res, 'erro', 'resposta inválida');
    const st = await db().doc(`oauthStates/${state}`).get();
    if (!st.exists || Date.now() - st.get('createdAt') > 15 * 60_000) return back(res, 'erro', 'link expirado, tente de novo');
    const uid = st.get('uid');
    await st.ref.delete();
    try {
      const tok = await exchange({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI });
      const granted = String(tok.scope || '');
      if (!granted.includes('calendar.app.created') || !granted.includes('calendar.events.readonly')) {
        return back(res, 'erro', 'marque as duas permissões da agenda');
      }
      let email = null;
      try {
        email = JSON.parse(Buffer.from(tok.id_token.split('.')[1], 'base64url').toString()).email ?? null;
      } catch {
        /* sem e-mail */
      }
      const priv = await db().doc(`privateTokens/${uid}`).get();
      const refreshToken = tok.refresh_token || priv.get('refreshToken');
      if (!refreshToken) return back(res, 'erro', 'o Google não enviou a autorização; tente de novo');
      await db().doc(`privateTokens/${uid}`).set({ refreshToken, scope: granted, email, connectedAt: FieldValue.serverTimestamp() });
      accessCache.set(uid, { token: tok.access_token, exp: Date.now() + tok.expires_in * 1000 });

      const user = await db().doc(`users/${uid}`).get();
      const tz = user.get('tz') || DEFAULT_TZ;
      let calendarId = user.get('googleCalendar')?.calendarId;
      if (calendarId) {
        try {
          await gapi(uid, 'GET', `/calendars/${encodeURIComponent(calendarId)}`);
        } catch {
          calendarId = null;
        }
      }
      if (!calendarId) {
        const cal = await gapi(uid, 'POST', '/calendars', {
          summary: 'Routy',
          description: 'Tarefas, eventos e hábitos com horário do Routy. Atualizada automaticamente.',
          timeZone: tz,
        });
        calendarId = cal.id;
      }
      const allCalendars = granted.includes('calendar.calendarlist.readonly');
      await db().doc(`users/${uid}`).set(
        { googleCalendar: { connected: true, email, calendarId, allCalendars, connectedAt: FieldValue.serverTimestamp(), error: null } },
        { merge: true },
      );
      const sent = await fullSync(uid, calendarId, tz);
      logger.info(`Google Agenda conectado: ${sent} itens enviados`);
      return back(res, 'ok');
    } catch (e) {
      logger.error('Falha ao conectar o Google Agenda', e);
      return back(res, 'erro', 'não foi possível concluir a conexão');
    }
  },
);

export const googleCalendarDisconnect = onCall({ ...base, timeoutSeconds: 60, secrets: [CLIENT_SECRET] }, async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Entre na sua conta primeiro.');
  const user = await db().doc(`users/${uid}`).get();
  const calendarId = user.get('googleCalendar')?.calendarId;
  const removeCalendar = req.data?.removeCalendar !== false;
  try {
    if (calendarId && removeCalendar) await gapi(uid, 'DELETE', `/calendars/${encodeURIComponent(calendarId)}`);
  } catch (e) {
    logger.warn('Não foi possível apagar a agenda Routy', e.message);
  }
  const priv = await db().doc(`privateTokens/${uid}`).get();
  const refresh = priv.get('refreshToken');
  if (refresh) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`, { method: 'POST' }).catch(() => undefined);
  await priv.ref.delete().catch(() => undefined);
  accessCache.delete(uid);
  const maps = await db().collection(`users/${uid}/gcalMap`).get();
  await Promise.all(maps.docs.map((d) => d.ref.delete()));
  await db().doc(`users/${uid}`).set({ googleCalendar: FieldValue.delete() }, { merge: true });
  return { ok: true };
});

/**
 * Lista os compromissos das agendas visíveis da pessoa (ou só da principal, se a permissão
 * de listar agendas não foi concedida) para mostrar na tela Hoje. Nada é armazenado.
 */
export const googleCalendarEvents = onCall({ ...base, timeoutSeconds: 30, secrets: [CLIENT_SECRET] }, async (req) => {
  const uid = req.auth?.uid;
  const user = await requirePremium(uid);
  const { timeMin, timeMax } = req.data ?? {};
  if (!timeMin || !timeMax) throw new HttpsError('invalid-argument', 'Período inválido.');
  const routyCalendar = user.get('googleCalendar')?.calendarId;

  let calendars = [{ id: 'primary', name: null, color: null }];
  try {
    const list = await gapi(uid, 'GET', '/users/me/calendarList?minAccessRole=reader&maxResults=50');
    const visible = (list.items || []).filter((c) => c.selected !== false && !c.hidden && !c.deleted && c.id !== routyCalendar);
    if (visible.length) {
      calendars = visible.slice(0, 12).map((c) => ({
        id: c.id,
        name: c.primary ? null : c.summaryOverride || c.summary || null,
        color: c.backgroundColor || null,
      }));
    }
  } catch (e) {
    if (e.status !== 403) logger.warn('Não foi possível listar as agendas', e.status, e.message);
  }

  const q = new URLSearchParams({ timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
  const lists = await Promise.all(
    calendars.map(async (cal) => {
      try {
        const j = await gapi(uid, 'GET', `/calendars/${encodeURIComponent(cal.id)}/events?${q}`);
        return (j.items || [])
          .filter((e) => e.status !== 'cancelled')
          .map((e) => ({
            id: `${cal.id}:${e.id}`,
            title: e.summary || '(sem título)',
            start: e.start?.dateTime || e.start?.date,
            end: e.end?.dateTime || e.end?.date,
            allDay: !e.start?.dateTime,
            location: e.location || null,
            link: e.htmlLink || null,
            calendar: cal.name,
            color: cal.color,
          }));
      } catch (e) {
        if (e instanceof HttpsError) throw e;
        logger.warn('Falha ao ler uma agenda', e.status, e.message);
        return [];
      }
    }),
  );
  const events = lists.flat().sort((x, y) => String(x.start).localeCompare(String(y.start)));
  logger.info(`Compromissos lidos: ${events.length} em ${calendars.length} agenda(s)`);
  return { events, calendars: calendars.length };
});

/* ------------------------- Routy → agenda "Routy" ------------------------- */

const hashOf = (obj) => createHash('sha1').update(JSON.stringify(obj)).digest('hex');

/** Cria, atualiza ou apaga o evento do Google que corresponde a um item. */
async function upsertEvent(uid, calendarId, tz, itemId, item) {
  const mapRef = db().doc(`users/${uid}/gcalMap/${itemId}`);
  const map = await mapRef.get();
  const desired = item && isCalendarEligible(item) ? googleEventResource(item, { tz }) : null;
  const cal = `/calendars/${encodeURIComponent(calendarId)}/events`;

  if (!desired) {
    if (map.exists) {
      await gapi(uid, 'DELETE', `${cal}/${map.get('eventId')}`).catch((e) => {
        if (e.status !== 404 && e.status !== 410) throw e;
      });
      await mapRef.delete();
    }
    return false;
  }
  const hash = hashOf(desired);
  if (map.exists && map.get('hash') === hash) return false;
  if (map.exists) {
    try {
      await gapi(uid, 'PUT', `${cal}/${map.get('eventId')}`, desired);
      await mapRef.set({ eventId: map.get('eventId'), hash });
      return true;
    } catch (e) {
      if (e.status !== 404 && e.status !== 410) throw e;
    }
  }
  const ev = await gapi(uid, 'POST', cal, desired);
  await mapRef.set({ eventId: ev.id, hash });
  return true;
}

async function fullSync(uid, calendarId, tz) {
  const items = await db().collection(`users/${uid}/items`).get();
  let n = 0;
  for (const d of items.docs) {
    try {
      if (await upsertEvent(uid, calendarId, tz, d.id, d.data())) n++;
    } catch (e) {
      logger.warn('Falha ao enviar item ao Google', d.id, e.message);
    }
  }
  return n;
}

/** A cada alteração de item sincronizada pela nuvem, atualiza a agenda "Routy" no Google. */
export const syncItemToGoogle = onDocumentWritten(
  { document: 'users/{uid}/items/{itemId}', ...base, timeoutSeconds: 60, secrets: [CLIENT_SECRET] },
  async (event) => {
    const { uid, itemId } = event.params;
    const user = await db().doc(`users/${uid}`).get();
    const g = user.get('googleCalendar');
    if (!g?.connected || !g.calendarId || user.get('plan') !== 'premium') return;
    const after = event.data?.after?.exists ? event.data.after.data() : null;
    try {
      await upsertEvent(uid, g.calendarId, user.get('tz') || DEFAULT_TZ, itemId, after);
    } catch (e) {
      logger.warn('Falha ao atualizar o Google Agenda', itemId, e.message);
    }
  },
);
