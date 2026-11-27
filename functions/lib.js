/**
 * Lógica pura dos lembretes (sem Firebase), testável com `npm test`.
 * Espelha src/domain/schedule.ts do app — mantenha as duas em sincronia.
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
/** Mesmas mensagens usadas pelos lembretes locais do app. */
export const MESSAGES = require('./reminder-messages.json');

export const DEFAULT_TZ = 'America/Sao_Paulo';

/* ------------------------------ Datas ------------------------------ */

const parts = (k) => k.split('-').map(Number);
const utcDay = (k) => {
  const [y, m, d] = parts(k);
  return Date.UTC(y, m - 1, d) / 86400000;
};
const weekday = (k) => {
  const [y, m, d] = parts(k);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};
const daysInMonth = (k) => {
  const [y, m] = parts(k);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/** Data (AAAA-MM-DD) e hora (HH:MM) locais no fuso do usuário. */
export function localNow(now, tz) {
  let fmt;
  try {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || DEFAULT_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    return localNow(now, DEFAULT_TZ);
  }
  const p = Object.fromEntries(fmt.formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/* ----------------------------- Lembretes --------------------------- */

/** Alarme com o app fechado: avisa até 3 vezes, uma por minuto, até a pessoa concluir. */
export const ALARM_REPEATS = 3;

const toMin = (t) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
};

/**
 * Qual aviso deste lembrete cai no horário local informado:
 * 0 = no horário; 1 e 2 = repetições do alarme; -1 = nenhum.
 */
export function reminderRepeat(reminder, localTime) {
  const diff = (toMin(localTime) - toMin(reminder.time) + 1440) % 1440;
  const max = reminder.mode === 'alarm' ? ALARM_REPEATS : 1;
  return diff < max ? diff : -1;
}

/* ------------------------------ Agenda ----------------------------- */

export function isScheduled(item, date) {
  if (!item?.startDate || date < item.startDate) return false;
  if (item.endDate && date > item.endDate) return false;
  const f = item.frequency ?? { type: 'daily' };
  switch (f.type) {
    case 'once':
      return date === item.startDate;
    case 'daily':
    case 'perPeriod':
      return true;
    case 'weekDays':
      return (f.days ?? []).includes(weekday(date));
    case 'monthDays': {
      const d = parts(date)[2];
      const dim = daysInMonth(date);
      return (f.days ?? []).includes(d) || (d === dim && (f.days ?? []).some((x) => x > dim));
    }
    case 'interval':
      return (utcDay(date) - utcDay(item.startDate)) % Math.max(1, f.every ?? 1) === 0;
    default:
      return false;
  }
}

function goalTarget(item) {
  const g = item.goal;
  if (!g) return 1;
  return item.evaluation === 'timer' ? g.target * 60 : g.target;
}

/** O dia já foi resolvido (feito, pulado ou "não consegui")? */
export function isClosed(item, entry) {
  if (!entry || entry.deleted) return false;
  if (entry.status) return true;
  switch (item.evaluation) {
    case 'numeric':
    case 'timer': {
      const g = item.goal;
      const t = goalTarget(item);
      if (!g) return entry.value > 0;
      if (g.op === 'atMost') return entry.value <= t;
      if (g.op === 'exactly') return Math.abs(entry.value - t) < 1e-9;
      return entry.value >= t;
    }
    case 'checklist': {
      const total = item.checklist?.length ?? 0;
      const need = item.checklistMin > 0 ? Math.min(item.checklistMin, total) : total;
      return need > 0 && (entry.checks?.length ?? 0) >= need;
    }
    default:
      return entry.value >= 1;
  }
}

/** Data em que o registro do item fica salvo (tarefas únicas usam a própria data). */
export const entryDate = (item, localDate) => (item.frequency?.type === 'once' ? item.startDate : localDate);

/* ----------------------------- Mensagens --------------------------- */

const fmtNum = (n) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n);

function targetText(item) {
  const g = item.goal;
  if (!g) return '';
  const amount = item.evaluation === 'timer' ? `${fmtNum(g.target)} minutos` : `${fmtNum(g.target)}${g.unit ? ' ' + g.unit : ''}`;
  return g.op === 'atMost' ? `no máximo ${amount}` : amount;
}

function pool(item, reminder, repeat = 0) {
  if (reminder?.mode === 'alarm') return repeat > 0 ? [MESSAGES.alarmRepeat[Math.min(repeat, MESSAGES.alarmRepeat.length) - 1]] : MESSAGES.alarm;
  if (item.kind === 'event') return MESSAGES.event;
  if (item.kind === 'task') return item.evaluation === 'checklist' ? MESSAGES.checklist : MESSAGES.task;
  return MESSAGES[item.evaluation] ?? MESSAGES.habit;
}

export function buildMessage(item, reminder, random = Math.random, repeat = 0) {
  const list = pool(item, reminder, repeat);
  const tpl = list[Math.floor(random() * list.length)] ?? list[0];
  const vars = { name: item.name ?? 'Routy', target: targetText(item), time: item.time || reminder?.time || '' };
  const fill = (s) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '').replace(/\s+/g, ' ').trim();
  return { title: fill(tpl.title), body: fill(tpl.body) };
}
