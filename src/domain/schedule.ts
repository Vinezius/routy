import type { Entry, Item } from '../db/types';
import {
  type DateKey,
  addDays,
  addMonths,
  dayOfMonth,
  daysInMonth,
  diffDays,
  endOfMonth,
  minKey,
  relativeLabel,
  startOfMonth,
  startOfWeek,
  weekday,
  weekdayInitials,
} from '../lib/dates';

/* ------------------------------------------------------------------ */
/* Agenda                                                              */
/* ------------------------------------------------------------------ */

export function isActiveOn(item: Item, date: DateKey) {
  if (date < item.startDate) return false;
  if (item.endDate && date > item.endDate) return false;
  return true;
}

/** O item aparece neste dia? */
export function isScheduled(item: Item, date: DateKey): boolean {
  if (!isActiveOn(item, date)) return false;
  const f = item.frequency;
  switch (f.type) {
    case 'once':
      return date === item.startDate;
    case 'daily':
      return true;
    case 'weekDays':
      return f.days.includes(weekday(date));
    case 'monthDays': {
      const d = dayOfMonth(date);
      if (f.days.includes(d)) return true;
      // dia 29/30/31 em meses curtos cai no último dia do mês
      const dim = daysInMonth(date);
      return d === dim && f.days.some((x) => x > dim);
    }
    case 'interval':
      return diffDays(item.startDate, date) % Math.max(1, f.every) === 0;
    case 'perPeriod':
      return true;
  }
}

export function periodBounds(date: DateKey, period: 'week' | 'month', firstDay: number): [DateKey, DateKey] {
  if (period === 'week') {
    const s = startOfWeek(date, firstDay);
    return [s, addDays(s, 6)];
  }
  return [startOfMonth(date), endOfMonth(date)];
}

/* ------------------------------------------------------------------ */
/* Avaliação                                                           */
/* ------------------------------------------------------------------ */

/** Meta em unidades internas (timer: segundos). */
export function goalTarget(item: Item): number {
  const g = item.goal;
  if (!g) return 1;
  return item.evaluation === 'timer' ? g.target * 60 : g.target;
}

export function checklistNeed(item: Item): number {
  const total = item.checklist?.length ?? 0;
  if (!total) return 0;
  return item.checklistMin && item.checklistMin > 0 ? Math.min(item.checklistMin, total) : total;
}

export function meetsGoal(item: Item, value: number): boolean {
  const g = item.goal;
  const t = goalTarget(item);
  if (!g) return value > 0;
  switch (g.op) {
    case 'atLeast':
      return value >= t;
    case 'atMost':
      return value <= t;
    case 'exactly':
      return Math.abs(value - t) < 1e-9;
  }
}

export function isSuccess(item: Item, entry?: Entry | null): boolean {
  if (!entry || entry.deleted || entry.status) return false;
  switch (item.evaluation) {
    case 'boolean':
      return entry.value >= 1;
    case 'numeric':
    case 'timer':
      return meetsGoal(item, entry.value);
    case 'checklist': {
      const need = checklistNeed(item);
      return need > 0 && (entry.checks?.length ?? 0) >= need;
    }
  }
}

/** Progresso 0..1 para o anel do botão de check. */
export function progressOf(item: Item, entry?: Entry | null): number {
  if (!entry || entry.deleted || entry.status) return 0;
  if (isSuccess(item, entry)) return 1;
  switch (item.evaluation) {
    case 'boolean':
      return 0;
    case 'numeric':
    case 'timer': {
      if (item.goal?.op === 'atMost') return 0;
      const t = goalTarget(item);
      return t > 0 ? Math.min(1, entry.value / t) : 0;
    }
    case 'checklist': {
      const need = checklistNeed(item);
      return need ? Math.min(1, (entry.checks?.length ?? 0) / need) : 0;
    }
  }
}

export type DayState = 'done' | 'partial' | 'skip' | 'fail' | 'missed' | 'pending' | 'idle';

export function dayState(item: Item, entry: Entry | undefined, date: DateKey, today: DateKey): DayState {
  if (entry && !entry.deleted) {
    if (entry.status === 'skip') return 'skip';
    if (entry.status === 'fail') return 'fail';
    if (isSuccess(item, entry)) return 'done';
    if (progressOf(item, entry) > 0) return 'partial';
  }
  if (!isScheduled(item, date)) return 'idle';
  if (item.frequency.type === 'perPeriod') return date < today ? 'idle' : 'pending';
  return date < today ? 'missed' : 'pending';
}

/** Tarefa única com data passada e ainda não concluída. */
export function isOverdue(item: Item, entry: Entry | undefined, today: DateKey) {
  return (
    item.kind !== 'habit' &&
    item.frequency.type === 'once' &&
    item.startDate < today &&
    !isSuccess(item, entry) &&
    !(entry && !entry.deleted && entry.status)
  );
}

/* ------------------------------------------------------------------ */
/* Estatísticas, sequências e "força"                                  */
/* ------------------------------------------------------------------ */

export interface ItemStats {
  current: number;
  best: number;
  unit: 'day' | 'week' | 'month';
  /** total de dias concluídos */
  total: number;
  /** taxa de sucesso recente (30 dias ou 12 períodos), 0..1 */
  rate: number;
  /** força do hábito (média móvel exponencial), 0..1 */
  score: number;
  /** quantidade de ocorrências avaliadas */
  evaluated: number;
}

export function computeStats(
  item: Item,
  entries: Map<DateKey, Entry>,
  today: DateKey,
  firstDay: number,
): ItemStats {
  let total = 0;
  entries.forEach((e) => {
    if (isSuccess(item, e)) total++;
  });

  const last = item.endDate ? minKey(item.endDate, today) : today;
  const f = item.frequency;

  if (f.type === 'perPeriod') {
    let [pStart] = periodBounds(item.startDate, f.period, firstDay);
    let run = 0,
      best = 0,
      score = 0,
      evaluated = 0;
    const recent: boolean[] = [];
    const alpha = 0.25;
    let guard = 0;
    while (pStart <= last && guard++ < 2000) {
      const pEnd = f.period === 'week' ? addDays(pStart, 6) : endOfMonth(pStart);
      let count = 0;
      for (let d = pStart; d <= pEnd; d = addDays(d, 1)) {
        if (isSuccess(item, entries.get(d))) count++;
      }
      const ok = count >= f.times;
      const isCurrent = today >= pStart && today <= pEnd;
      if (ok) {
        run++;
        best = Math.max(best, run);
        score = score * (1 - alpha) + alpha;
        recent.push(true);
        evaluated++;
      } else if (!isCurrent) {
        run = 0;
        score = score * (1 - alpha);
        recent.push(false);
        evaluated++;
      }
      pStart = f.period === 'week' ? addDays(pStart, 7) : addMonths(pStart, 1);
    }
    const tail = recent.slice(-12);
    return {
      current: run,
      best,
      unit: f.period,
      total,
      rate: tail.length ? tail.filter(Boolean).length / tail.length : 0,
      score,
      evaluated,
    };
  }

  let run = 0,
    best = 0,
    score = 0,
    evaluated = 0,
    recentOk = 0,
    recentN = 0;
  const alpha = 0.1;
  const recentFrom = addDays(today, -29);
  let guard = 0;
  for (let d = item.startDate; d <= last && guard++ < 20000; d = addDays(d, 1)) {
    if (!isScheduled(item, d)) continue;
    const e = entries.get(d);
    if (e && !e.deleted && e.status === 'skip') continue;
    const ok = isSuccess(item, e);
    // hoje ainda não concluído não quebra a sequência
    if (d === today && !ok && !(e && e.status === 'fail')) continue;
    evaluated++;
    if (ok) {
      run++;
      best = Math.max(best, run);
      score = score * (1 - alpha) + alpha;
    } else {
      run = 0;
      score = score * (1 - alpha);
    }
    if (d >= recentFrom) {
      recentN++;
      if (ok) recentOk++;
    }
  }
  return {
    current: run,
    best,
    unit: 'day',
    total,
    rate: recentN ? recentOk / recentN : 0,
    score,
    evaluated,
  };
}

/** Quantas vezes já foi feito no período atual (para "3x por semana"). */
export function periodProgress(item: Item, entries: Map<DateKey, Entry>, date: DateKey, firstDay: number) {
  if (item.frequency.type !== 'perPeriod') return null;
  const [s, e] = periodBounds(date, item.frequency.period, firstDay);
  let done = 0;
  for (let d = s; d <= e; d = addDays(d, 1)) if (isSuccess(item, entries.get(d))) done++;
  return { done, times: item.frequency.times, period: item.frequency.period };
}

export function streakUnitLabel(n: number, unit: ItemStats['unit']) {
  if (unit === 'week') return n === 1 ? 'semana' : 'semanas';
  if (unit === 'month') return n === 1 ? 'mês' : 'meses';
  return n === 1 ? 'dia' : 'dias';
}

/* ------------------------------------------------------------------ */
/* Textos                                                              */
/* ------------------------------------------------------------------ */

export function frequencyLabel(item: Item, firstDay = 0): string {
  const f = item.frequency;
  switch (f.type) {
    case 'once':
      return relativeLabel(item.startDate);
    case 'daily':
      return 'Todos os dias';
    case 'weekDays': {
      const days = [...f.days].sort();
      if (days.length === 7) return 'Todos os dias';
      if (days.join() === '1,2,3,4,5') return 'Dias úteis';
      if (days.join() === '0,6') return 'Fins de semana';
      const names = weekdayInitials(firstDay)
        .filter((w) => days.includes(w.index))
        .map((w) => w.short);
      return names.join(', ');
    }
    case 'monthDays': {
      const days = [...f.days].sort((a, b) => a - b);
      return `Dia${days.length > 1 ? 's' : ''} ${days.join(', ')} do mês`;
    }
    case 'interval':
      return f.every <= 1 ? 'Todos os dias' : `A cada ${f.every} dias`;
    case 'perPeriod':
      return `${f.times}x por ${f.period === 'week' ? 'semana' : 'mês'}`;
  }
}

const OP_WORD = { atLeast: 'Pelo menos', atMost: 'No máximo', exactly: 'Exatamente' } as const;

export function fmtNum(n: number) {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n);
}

export function goalLabel(item: Item): string | null {
  switch (item.evaluation) {
    case 'boolean':
      return null;
    case 'numeric':
      return item.goal
        ? `${OP_WORD[item.goal.op]} ${fmtNum(item.goal.target)}${item.goal.unit ? ' ' + item.goal.unit : ''}`
        : null;
    case 'timer':
      return item.goal ? `${OP_WORD[item.goal.op]} ${fmtNum(item.goal.target)} min` : null;
    case 'checklist': {
      const total = item.checklist?.length ?? 0;
      const need = checklistNeed(item);
      return need === total ? `${total} itens` : `${need} de ${total} itens`;
    }
  }
}

/** Ex.: "3/8 copos", "12/30 min", "2/5". */
export function valueLabel(item: Item, entry?: Entry | null): string | null {
  const v = entry && !entry.deleted ? entry.value : 0;
  switch (item.evaluation) {
    case 'boolean':
      return null;
    case 'numeric':
      return `${fmtNum(v)}/${fmtNum(item.goal?.target ?? 0)}${item.goal?.unit ? ' ' + item.goal.unit : ''}`;
    case 'timer':
      return `${fmtNum(Math.round(v / 60))}/${fmtNum(item.goal?.target ?? 0)} min`;
    case 'checklist':
      return `${entry?.checks?.length ?? 0}/${checklistNeed(item)}`;
  }
}

export function entriesToMap(entries: Entry[] | undefined): Map<DateKey, Entry> {
  const m = new Map<DateKey, Entry>();
  entries?.forEach((e) => {
    if (!e.deleted) m.set(e.date, e);
  });
  return m;
}
