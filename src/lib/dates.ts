/** Datas locais no formato AAAA-MM-DD (sem fuso), usadas como chave em todo o app. */
export type DateKey = string;

const pad = (n: number) => String(n).padStart(2, '0');

export function toKey(d: Date): DateKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromKey(k: DateKey): Date {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayKey(): DateKey {
  return toKey(new Date());
}

export function addDays(k: DateKey, n: number): DateKey {
  const d = fromKey(k);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

function utc(k: DateKey) {
  const [y, m, d] = k.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Quantidade de dias de a até b (b - a). */
export function diffDays(a: DateKey, b: DateKey): number {
  return Math.round((utc(b) - utc(a)) / 86400000);
}

export function weekday(k: DateKey): number {
  return fromKey(k).getDay();
}

export function startOfWeek(k: DateKey, firstDay: number): DateKey {
  const off = (weekday(k) - firstDay + 7) % 7;
  return addDays(k, -off);
}

export function startOfMonth(k: DateKey): DateKey {
  return k.slice(0, 8) + '01';
}

export function daysInMonth(k: DateKey): number {
  const d = fromKey(k);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

export function endOfMonth(k: DateKey): DateKey {
  return k.slice(0, 8) + pad(daysInMonth(k));
}

export function addMonths(k: DateKey, n: number): DateKey {
  const d = fromKey(startOfMonth(k));
  d.setMonth(d.getMonth() + n);
  return toKey(d);
}

export function dayOfMonth(k: DateKey): number {
  return Number(k.slice(8, 10));
}

export function minKey(a: DateKey, b: DateKey) {
  return a < b ? a : b;
}
export function maxKey(a: DateKey, b: DateKey) {
  return a > b ? a : b;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const clean = (s: string) => s.replace('.', '');

const fmtWeekShort = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
const fmtWeekLong = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });
const fmtDayMonth = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' });
const fmtFull = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtMonthYear = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const fmtMonthShort = new Intl.DateTimeFormat('pt-BR', { month: 'short' });

/** "Seg" */
export function weekdayShort(k: DateKey) {
  return cap(clean(fmtWeekShort.format(fromKey(k)))).slice(0, 3);
}
export function weekdayLong(k: DateKey) {
  return cap(fmtWeekLong.format(fromKey(k)));
}
/** "27 de nov." */
export function dayMonth(k: DateKey) {
  return fmtDayMonth.format(fromKey(k));
}
/** "Quinta-feira, 27 de novembro" */
export function fullDate(k: DateKey) {
  return cap(fmtFull.format(fromKey(k)));
}
/** "Novembro de 2026" */
export function monthYear(k: DateKey) {
  return cap(fmtMonthYear.format(fromKey(k)));
}
export function monthShort(k: DateKey) {
  return cap(clean(fmtMonthShort.format(fromKey(k))));
}

/** Hoje / Ontem / Amanhã / "Seg, 24 de nov." */
export function relativeLabel(k: DateKey, today = todayKey()) {
  const d = diffDays(today, k);
  if (d === 0) return 'Hoje';
  if (d === -1) return 'Ontem';
  if (d === 1) return 'Amanhã';
  return `${weekdayShort(k)}, ${dayMonth(k)}`;
}

/** Iniciais dos dias da semana a partir do primeiro dia escolhido. */
export function weekdayInitials(firstDay: number): { index: number; short: string; long: string }[] {
  // 2023-01-01 foi um domingo
  const base = '2023-01-01';
  return Array.from({ length: 7 }, (_, i) => {
    const idx = (firstDay + i) % 7;
    const k = addDays(base, idx);
    return { index: idx, short: weekdayShort(k), long: weekdayLong(k) };
  });
}

export function nowMinutes() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

export function timeToMinutes(t: string) {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function formatDuration(totalSeconds: number, opts: { compact?: boolean } = {}) {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (opts.compact) {
    if (h) return `${h}h${m ? ` ${m}min` : ''}`;
    if (m) return `${m}min${sec ? ` ${sec}s` : ''}`;
    return `${sec}s`;
  }
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}
