import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { DayState } from '../domain/schedule';
import {
  type DateKey,
  addDays,
  addMonths,
  dayOfMonth,
  daysInMonth,
  fullDate,
  monthYear,
  startOfMonth,
  startOfWeek,
  weekday,
  weekdayInitials,
  weekdayShort,
} from '../lib/dates';
import { IconButton } from './components';

/* -------------------- Faixa de 7 dias (tela Hoje) ------------------- */

export function DateStrip({
  selected,
  onSelect,
  today,
  firstDay,
  hasDot,
}: {
  selected: DateKey;
  onSelect: (d: DateKey) => void;
  today: DateKey;
  firstDay: number;
  hasDot?: (d: DateKey) => boolean;
}) {
  const start = startOfWeek(selected, firstDay);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  return (
    <div className="date-strip" role="group" aria-label="Escolher dia">
      <IconButton icon={ChevronLeft} label="Semana anterior" className="sm" onClick={() => onSelect(addDays(selected, -7))} />
      {days.map((d) => (
        <button
          key={d}
          type="button"
          className={`day-pill ${d === today ? 'is-today' : ''}`}
          aria-pressed={d === selected}
          aria-label={`${fullDate(d)}${d === today ? ' (hoje)' : ''}`}
          onClick={() => onSelect(d)}
        >
          <span className="wd" aria-hidden="true">
            {weekdayShort(d)}
          </span>
          <span className="dn" aria-hidden="true">
            {dayOfMonth(d)}
          </span>
          {hasDot?.(d) && <span className="pdot" aria-hidden="true" />}
        </button>
      ))}
      <IconButton icon={ChevronRight} label="Próxima semana" className="sm" onClick={() => onSelect(addDays(selected, 7))} />
    </div>
  );
}

/* -------------------------- Calendário mensal ----------------------- */

export interface DayInfo {
  state?: DayState | null;
  color?: string;
  note?: boolean;
  /** texto extra para leitores de tela */
  describe?: string;
  /** 0..1 — intensidade para mapa de calor */
  heat?: number;
}

const STATE_TEXT: Partial<Record<DayState, string>> = {
  done: 'concluído',
  partial: 'parcial',
  skip: 'pulado',
  fail: 'falhou',
  missed: 'não feito',
  pending: 'pendente',
};

export function MonthCalendar({
  month,
  onMonthChange,
  firstDay,
  today,
  selected,
  onSelect,
  info,
}: {
  month: DateKey;
  onMonthChange: (m: DateKey) => void;
  firstDay: number;
  today: DateKey;
  selected?: DateKey | null;
  onSelect?: (d: DateKey) => void;
  info?: (d: DateKey) => DayInfo | undefined;
}) {
  const first = startOfMonth(month);
  const offset = (weekday(first) - firstDay + 7) % 7;
  const n = daysInMonth(first);
  const cells: (DateKey | null)[] = [
    ...Array.from({ length: offset }, () => null),
    ...Array.from({ length: n }, (_, i) => addDays(first, i)),
  ];
  const heads = weekdayInitials(firstDay);

  return (
    <div>
      <div className="cal-head">
        <IconButton icon={ChevronLeft} label="Mês anterior" onClick={() => onMonthChange(addMonths(first, -1))} />
        <h2 aria-live="polite">{monthYear(first)}</h2>
        <IconButton icon={ChevronRight} label="Próximo mês" onClick={() => onMonthChange(addMonths(first, 1))} />
      </div>
      <div className="cal-grid">
        {heads.map((h) => (
          <span key={h.index} className="cal-wd" aria-hidden="true">
            {h.short.charAt(0)}
          </span>
        ))}
        {cells.map((d, i) => {
          if (!d) return <span key={`x${i}`} className="cal-day out" aria-hidden="true" />;
          const inf = info?.(d);
          const st = inf?.state && inf.state !== 'idle' ? inf.state : undefined;
          const desc = [fullDate(d), d === today ? 'hoje' : '', st ? STATE_TEXT[st] : '', inf?.note ? 'com nota' : '', inf?.describe ?? '']
            .filter(Boolean)
            .join(', ');
          const style = { '--c': inf?.color } as CSSProperties;
          const content = (
            <>
              {inf?.heat !== undefined && inf.heat > 0 && (
                <span className="heat" style={{ opacity: 0.18 + inf.heat * 0.82 }} aria-hidden="true" />
              )}
              <span aria-hidden="true">{dayOfMonth(d)}</span>
              {inf?.note && <span className="note-dot" aria-hidden="true" />}
            </>
          );
          return onSelect ? (
            <button
              key={d}
              type="button"
              className={`cal-day ${d === today ? 'today' : ''}`}
              data-state={st}
              style={style}
              aria-pressed={selected ? d === selected : undefined}
              aria-label={desc}
              onClick={() => onSelect(d)}
            >
              {content}
            </button>
          ) : (
            <span key={d} className={`cal-day ${d === today ? 'today' : ''}`} data-state={st} style={style} role="img" aria-label={desc}>
              {content}
            </span>
          );
        })}
      </div>
    </div>
  );
}
