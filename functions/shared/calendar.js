/**
 * Conversão de itens do Routy para agendas: arquivo ICS (iPhone, Outlook, assinatura),
 * link "Adicionar ao Google Agenda" e evento da API do Google Calendar.
 * Sem dependências: usado pelo app (Vite) e pelas Cloud Functions (Node).
 *
 * Os lembretes NÃO viram alarmes da agenda — o próprio Routy já avisa, então
 * evitamos notificações duplicadas.
 */

const WEEKDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const pad = (n) => String(n).padStart(2, '0');
const parts = (k) => k.split('-').map(Number);
export const SITE = 'https://routy-habitos.web.app';

function addDaysKey(k, n) {
  const [y, m, d] = parts(k);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function addMinutes(dateKey, time, minutes) {
  const [y, m, d] = parts(dateKey);
  const [hh, mm] = time.split(':').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, hh, mm + minutes));
  return {
    date: `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`,
    time: `${pad(dt.getUTCHours())}:${pad(dt.getUTCMinutes())}`,
  };
}

/** Diferença (minutos) entre o fuso e UTC numa data/hora local. Ex.: São Paulo = -180. */
export function tzOffsetMinutes(tz, dateKey, time = '12:00') {
  const [y, m, d] = parts(dateKey);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  try {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
        .formatToParts(new Date(guess))
        .map((x) => [x.type, x.value]),
    );
    return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - guess) / 60000;
  } catch {
    return 0;
  }
}

const utcStamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/* --------------------------------- Regras -------------------------------- */

/** Quais itens vão para a agenda: tarefas e eventos sempre; hábitos só com horário. */
export function isCalendarEligible(item) {
  if (!item || item.deleted || item.archived || !item.startDate) return false;
  if (item.frequency?.type === 'perPeriod') return false; // "3x por semana" não tem dias fixos
  if (item.kind === 'habit') return !!item.time;
  return true;
}

/**
 * Horário que vai para a agenda: o do item; se não houver, o do primeiro lembrete
 * (uma tarefa "às 15:00" costuma ter só o lembrete). Hábitos só com horário próprio.
 */
export function effectiveTime(item) {
  if (item.time) return item.time;
  if (item.kind === 'habit') return null;
  const times = (item.reminders ?? []).map((r) => r.time).filter(Boolean).sort();
  return times[0] ?? null;
}

/** Duração e horários do evento (sem horário nem lembrete = dia inteiro). */
export function eventTimes(item) {
  const time = effectiveTime(item);
  if (!time) return { allDay: true, startDate: item.startDate, endDate: addDaysKey(item.startDate, 1) };
  const minutes = item.kind === 'event' ? Math.max(5, item.duration || 60) : 30;
  const end = addMinutes(item.startDate, time, minutes);
  return { allDay: false, startDate: item.startDate, startTime: time, endDate: end.date, endTime: end.time };
}

/** Regra de repetição (RFC 5545) equivalente à frequência do item. */
export function rrule(item, tz) {
  const f = item.frequency ?? { type: 'once' };
  let r;
  switch (f.type) {
    case 'daily':
      r = 'FREQ=DAILY';
      break;
    case 'weekDays':
      if (!f.days?.length) return null;
      r = `FREQ=WEEKLY;BYDAY=${[...f.days].sort().map((d) => WEEKDAY[d]).join(',')}`;
      break;
    case 'monthDays':
      if (!f.days?.length) return null;
      r = `FREQ=MONTHLY;BYMONTHDAY=${[...f.days].sort((a, b) => a - b).join(',')}`;
      break;
    case 'interval':
      r = `FREQ=DAILY;INTERVAL=${Math.max(1, f.every || 1)}`;
      break;
    default:
      return null;
  }
  if (item.endDate) {
    if (!effectiveTime(item)) r += `;UNTIL=${item.endDate.replace(/-/g, '')}`;
    else {
      // fim do último dia no fuso da pessoa, em UTC (exigência do formato)
      const [y, m, d] = parts(item.endDate);
      const off = tzOffsetMinutes(tz, item.endDate, '23:59');
      r += `;UNTIL=${utcStamp(Date.UTC(y, m - 1, d, 23, 59, 59) - off * 60000)}`;
    }
  }
  return r;
}

export function eventDescription(item) {
  const kind = { habit: 'Hábito', task: 'Tarefa', event: 'Evento' }[item.kind] ?? 'Item';
  return [item.description?.trim(), `${kind} do Routy · ${SITE}`].filter(Boolean).join('\n\n');
}

/* ----------------------------------- ICS ---------------------------------- */

const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Quebra linhas longas (75 bytes) como manda o padrão ICS. */
function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '';
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = ch;
    } else cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const icsDate = (k) => k.replace(/-/g, '');
const icsLocal = (k, t) => `${icsDate(k)}T${t.replace(':', '')}00`;

export function icsEvent(item, { tz, now = Date.now() }) {
  const t = eventTimes(item);
  const lines = [
    'BEGIN:VEVENT',
    `UID:${item.id}@routy-habitos.web.app`,
    `DTSTAMP:${utcStamp(now)}`,
    `SUMMARY:${esc(item.name)}`,
  ];
  if (t.allDay) {
    lines.push(`DTSTART;VALUE=DATE:${icsDate(t.startDate)}`, `DTEND;VALUE=DATE:${icsDate(t.endDate)}`);
  } else {
    lines.push(`DTSTART;TZID=${tz}:${icsLocal(t.startDate, t.startTime)}`, `DTEND;TZID=${tz}:${icsLocal(t.endDate, t.endTime)}`);
  }
  const r = rrule(item, tz);
  if (r) lines.push(`RRULE:${r}`);
  lines.push(`DESCRIPTION:${esc(eventDescription(item))}`, `URL:${SITE}/#/item/${item.id}`, 'END:VEVENT');
  return lines;
}

export function buildIcs(items, { tz, name = 'Routy', now = Date.now() } = {}) {
  const zone = tz || 'America/Sao_Paulo';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Routy//Routy 1.0//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(name)}`,
    `X-WR-TIMEZONE:${zone}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...items.filter(isCalendarEligible).flatMap((i) => icsEvent(i, { tz: zone, now })),
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

/* ------------------------------ Google Agenda ----------------------------- */

/** Link que abre o Google Agenda com o evento preenchido (sem login no Routy). */
export function googleCalendarUrl(item, { tz }) {
  const t = eventTimes(item);
  const dates = t.allDay
    ? `${icsDate(t.startDate)}/${icsDate(t.endDate)}`
    : `${icsLocal(t.startDate, t.startTime)}/${icsLocal(t.endDate, t.endTime)}`;
  const p = new URLSearchParams({ action: 'TEMPLATE', text: item.name ?? '', dates, details: eventDescription(item) });
  if (!t.allDay && tz) p.set('ctz', tz);
  const r = rrule(item, tz);
  if (r) p.set('recur', `RRULE:${r}`);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

/** Evento no formato da API do Google Calendar (agenda "Routy"). */
export function googleEventResource(item, { tz }) {
  const t = eventTimes(item);
  const start = t.allDay ? { date: t.startDate } : { dateTime: `${t.startDate}T${t.startTime}:00`, timeZone: tz };
  const end = t.allDay ? { date: t.endDate } : { dateTime: `${t.endDate}T${t.endTime}:00`, timeZone: tz };
  const r = rrule(item, tz);
  return {
    summary: item.name ?? '',
    description: eventDescription(item),
    start,
    end,
    ...(r ? { recurrence: [`RRULE:${r}`] } : {}),
    reminders: { useDefault: false, overrides: [] },
    source: { title: 'Routy', url: `${SITE}/#/item/${item.id}` },
    extendedProperties: { private: { routyId: item.id } },
  };
}
