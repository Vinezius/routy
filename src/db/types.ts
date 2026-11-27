import type { DateKey } from '../lib/dates';

export type ItemKind = 'habit' | 'task' | 'event';

/** Como o dia é avaliado (igual ao HabitNow). */
export type Evaluation = 'boolean' | 'numeric' | 'timer' | 'checklist';

export type GoalOp = 'atLeast' | 'atMost' | 'exactly';

export interface Goal {
  op: GoalOp;
  /** numérico: quantidade; timer: minutos */
  target: number;
  unit?: string;
}

export type Frequency =
  | { type: 'once' }
  | { type: 'daily' }
  | { type: 'weekDays'; days: number[] } // 0 = domingo
  | { type: 'monthDays'; days: number[] } // 1..31
  | { type: 'interval'; every: number } // a cada N dias
  | { type: 'perPeriod'; times: number; period: 'week' | 'month' }; // N vezes por semana/mês

export interface Reminder {
  id: string;
  /** HH:MM */
  time: string;
  /** alarme = notificação insistente com som até ser dispensada */
  mode: 'notification' | 'alarm';
}

export interface ChecklistItem {
  id: string;
  text: string;
}

/** 0 = nenhuma, 1 = baixa, 2 = média, 3 = alta */
export type Priority = 0 | 1 | 2 | 3;

interface Syncable {
  createdAt: number;
  updatedAt: number;
  /** exclusão lógica: necessária para sincronizar remoções entre aparelhos */
  deleted?: boolean;
  /** 1 = alteração local ainda não enviada à nuvem */
  dirty?: 0 | 1;
}

export interface Item extends Syncable {
  id: string;
  kind: ItemKind;
  name: string;
  description?: string;
  icon: string;
  color: string;
  categoryId: string | null;
  evaluation: Evaluation;
  goal?: Goal;
  checklist?: ChecklistItem[];
  /** mínimo de itens marcados para contar como feito (0 = todos) */
  checklistMin?: number;
  frequency: Frequency;
  startDate: DateKey;
  endDate?: DateKey | null;
  /** HH:MM — horário do evento/tarefa */
  time?: string | null;
  /** minutos (eventos) */
  duration?: number | null;
  reminders: Reminder[];
  priority: Priority;
  archived?: boolean;
  order: number;
}

export type EntryStatus = 'skip' | 'fail';

export interface Entry extends Syncable {
  /** `${itemId}_${date}` */
  id: string;
  itemId: string;
  date: DateKey;
  /** booleano: 1/0 · numérico: quantidade · timer: segundos */
  value: number;
  checks?: string[];
  status?: EntryStatus | null;
  note?: string;
}

export interface Category extends Syncable {
  id: string;
  name: string;
  icon: string;
  color: string;
  order: number;
}

export interface DayNote extends Syncable {
  /** a própria data AAAA-MM-DD */
  id: DateKey;
  text: string;
}

export const KIND_LABEL: Record<ItemKind, string> = {
  habit: 'Hábito',
  task: 'Tarefa',
  event: 'Evento',
};
