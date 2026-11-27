import { AlarmClock, Bell, CalendarClock, Clock, Flag, Flame, Repeat } from 'lucide-react';
import type { Category, Entry, Item } from '../db/types';
import {
  type DayState,
  dayState,
  isOverdue,
  progressOf,
  valueLabel,
} from '../domain/schedule';
import { type DateKey, relativeLabel } from '../lib/dates';
import { CheckButton, Tile } from './components';

const STATE_SR: Record<DayState, string> = {
  done: 'concluído',
  partial: 'em andamento',
  skip: 'pulado',
  fail: 'falhou',
  missed: 'não feito',
  pending: 'pendente',
  idle: '',
};

export function ItemRow({
  item,
  entry,
  date,
  today,
  category,
  streak,
  period,
  onOpen,
  onCheck,
}: {
  item: Item;
  entry?: Entry;
  date: DateKey;
  today: DateKey;
  category?: Category;
  streak?: number;
  period?: { done: number; times: number; period: 'week' | 'month' } | null;
  onOpen: () => void;
  onCheck: () => void;
}) {
  const st = dayState(item, entry, date, today);
  const overdue = date === today && isOverdue(item, entry, today);
  const value = valueLabel(item, entry);
  const color = item.color || category?.color || 'slate';
  const done = st === 'done';
  const checkLabel =
    item.evaluation === 'boolean'
      ? `${item.name}: ${done ? 'concluído. Toque para desfazer' : 'marcar como feito'}`
      : `${item.name}: registrar progresso${value ? ` (${value})` : ''}`;

  return (
    <li className={`item-row ${done || st === 'skip' ? 'is-done' : ''}`}>
      <button type="button" className="item-main" onClick={onOpen} aria-label={`${item.name}, ${STATE_SR[st]}. Abrir opções`}>
        <Tile icon={item.icon} color={color} />
        <span className="item-text">
          <span className="item-name">{item.name}</span>
          <span className="item-meta" aria-hidden="true">
            {item.kind === 'event' && <CalendarClock size={14} />}
            {item.kind === 'task' && item.frequency.type !== 'once' && <Repeat size={14} />}
            {item.time && (
              <span className="meta">
                <Clock size={14} />
                {item.time}
              </span>
            )}
            {overdue && (
              <span className="meta overdue">
                <Flag size={14} /> Atrasada · {relativeLabel(item.startDate, today)}
              </span>
            )}
            {value && <span className="meta">{value}</span>}
            {period && (
              <span className="meta">
                {period.done}/{period.times} {period.period === 'week' ? 'na semana' : 'no mês'}
              </span>
            )}
            {!!streak && streak > 1 && (
              <span className="meta streak">
                <Flame size={14} />
                {streak}
              </span>
            )}
            {item.reminders.length > 0 && !done && (
              <span className="meta">
                {item.reminders.some((r) => r.mode === 'alarm') ? <AlarmClock size={14} /> : <Bell size={14} />}
                {item.reminders[0].time}
              </span>
            )}
            {item.priority >= 3 && (
              <span className="meta overdue">
                <Flag size={14} /> Alta
              </span>
            )}
            {!value && !item.time && !overdue && !period && !(streak && streak > 1) && category && (
              <span className="meta">{category.name}</span>
            )}
          </span>
        </span>
      </button>
      <CheckButton
        state={st === 'missed' ? 'pending' : st}
        progress={progressOf(item, entry)}
        color={color}
        label={checkLabel}
        evaluation={item.evaluation}
        onClick={onCheck}
      />
    </li>
  );
}
