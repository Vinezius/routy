import MESSAGES from '../../functions/reminder-messages.json';
import type { Item, Reminder } from '../db/types';
import { fmtNum } from '../domain/schedule';

/**
 * Textos amigáveis dos lembretes. As mesmas frases (functions/reminder-messages.json)
 * são usadas pelo push da nuvem, então a experiência é igual com o app aberto ou fechado.
 */
type Template = { title: string; body: string };

function targetText(item: Item) {
  const g = item.goal;
  if (!g) return '';
  const amount = item.evaluation === 'timer' ? `${fmtNum(g.target)} minutos` : `${fmtNum(g.target)}${g.unit ? ' ' + g.unit : ''}`;
  return g.op === 'atMost' ? `no máximo ${amount}` : amount;
}

function pool(item: Item, reminder?: Pick<Reminder, 'mode'>): Template[] {
  const m = MESSAGES as Record<string, Template[]>;
  if (reminder?.mode === 'alarm') return m.alarm;
  if (item.kind === 'event') return m.event;
  if (item.kind === 'task') return item.evaluation === 'checklist' ? m.checklist : m.task;
  return m[item.evaluation] ?? m.habit;
}

export function buildReminderMessage(item: Item, reminder?: Pick<Reminder, 'mode' | 'time'>): Template {
  const list = pool(item, reminder);
  const tpl = list[Math.floor(Math.random() * list.length)] ?? list[0];
  const vars: Record<string, string> = { name: item.name, target: targetText(item), time: item.time || reminder?.time || '' };
  const fill = (s: string) =>
    s
      .replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '')
      .replace(/\s+/g, ' ')
      .trim();
  return { title: fill(tpl.title), body: fill(tpl.body) };
}
