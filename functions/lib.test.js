import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildMessage, entryDate, isClosed, isScheduled, localNow, reminderRepeat } from './lib.js';

test('hora local em São Paulo (UTC-3)', () => {
  const r = localNow(new Date('2026-11-28T11:00:00Z'), 'America/Sao_Paulo');
  assert.deepEqual(r, { date: '2026-11-28', time: '08:00' });
});

test('virada do dia no fuso local', () => {
  const r = localNow(new Date('2026-11-28T02:30:00Z'), 'America/Sao_Paulo');
  assert.deepEqual(r, { date: '2026-11-27', time: '23:30' });
});

test('fuso inválido cai para São Paulo', () => {
  assert.equal(localNow(new Date('2026-11-28T11:00:00Z'), 'Lua/Base').time, '08:00');
});

test('agenda: dias da semana, intervalo, mês e única', () => {
  const base = { startDate: '2026-11-01' };
  // 2026-11-27 é sexta (5)
  assert.equal(isScheduled({ ...base, frequency: { type: 'weekDays', days: [1, 2, 3, 4, 5] } }, '2026-11-27'), true);
  assert.equal(isScheduled({ ...base, frequency: { type: 'weekDays', days: [0, 6] } }, '2026-11-27'), false);
  assert.equal(isScheduled({ ...base, frequency: { type: 'interval', every: 2 } }, '2026-11-03'), true);
  assert.equal(isScheduled({ ...base, frequency: { type: 'interval', every: 2 } }, '2026-11-04'), false);
  assert.equal(isScheduled({ ...base, frequency: { type: 'monthDays', days: [31] } }, '2026-11-30'), true);
  assert.equal(isScheduled({ ...base, frequency: { type: 'once' } }, '2026-11-01'), true);
  assert.equal(isScheduled({ ...base, frequency: { type: 'once' } }, '2026-11-02'), false);
  assert.equal(isScheduled({ ...base, endDate: '2026-11-10', frequency: { type: 'daily' } }, '2026-11-11'), false);
});

test('dia resolvido não recebe lembrete', () => {
  const water = { evaluation: 'numeric', goal: { op: 'atLeast', target: 8, unit: 'copos' } };
  assert.equal(isClosed(water, { value: 5 }), false);
  assert.equal(isClosed(water, { value: 8 }), true);
  assert.equal(isClosed({ evaluation: 'boolean' }, { value: 1 }), true);
  assert.equal(isClosed({ evaluation: 'boolean' }, { value: 0, status: 'skip' }), true);
  assert.equal(isClosed({ evaluation: 'boolean' }, { value: 1, deleted: true }), false);
});

test('tarefa única usa a data dela', () => {
  assert.equal(entryDate({ frequency: { type: 'once' }, startDate: '2026-11-20' }, '2026-11-27'), '2026-11-20');
  assert.equal(entryDate({ frequency: { type: 'daily' }, startDate: '2026-11-20' }, '2026-11-27'), '2026-11-27');
});

test('mensagens amigáveis preenchem nome e meta', () => {
  const m = buildMessage(
    { name: 'Beber água', kind: 'habit', evaluation: 'numeric', goal: { op: 'atLeast', target: 8, unit: 'copos' } },
    { mode: 'notification', time: '10:00' },
    () => 0,
  );
  assert.equal(m.title, 'Beber água: bora? 💪');
  assert.equal(m.body, 'A meta de hoje é 8 copos. Cada pouquinho conta!');
  const alarm = buildMessage({ name: 'Remédio', kind: 'habit', evaluation: 'boolean' }, { mode: 'alarm' }, () => 0);
  assert.equal(alarm.title, '⏰ Remédio');
  const ev = buildMessage({ name: 'Dentista', kind: 'event', evaluation: 'boolean', time: '15:30' }, { mode: 'notification' }, () => 0);
  assert.equal(ev.title, '📅 Dentista às 15:30');
  for (const v of [() => 0, () => 0.5, () => 0.99]) {
    const t = buildMessage({ name: 'Ler', kind: 'habit', evaluation: 'timer', goal: { op: 'atLeast', target: 20 } }, {}, v);
    assert.doesNotMatch(t.title + t.body, /\{|\}/);
  }
});

test('alarme insiste 3 vezes; aviso comum só 1', () => {
  const alarm = { time: '15:35', mode: 'alarm' };
  assert.equal(reminderRepeat(alarm, '15:34'), -1);
  assert.equal(reminderRepeat(alarm, '15:35'), 0);
  assert.equal(reminderRepeat(alarm, '15:36'), 1);
  assert.equal(reminderRepeat(alarm, '15:37'), 2);
  assert.equal(reminderRepeat(alarm, '15:38'), -1);
  assert.equal(reminderRepeat({ time: '23:59', mode: 'alarm' }, '00:01'), 2);
  const note = { time: '15:35', mode: 'notification' };
  assert.equal(reminderRepeat(note, '15:35'), 0);
  assert.equal(reminderRepeat(note, '15:36'), -1);
  const again = buildMessage({ name: 'Remédio', kind: 'habit', evaluation: 'boolean' }, alarm, () => 0, 1);
  assert.equal(again.title, '⏰ Ainda dá tempo: Remédio');
  const last = buildMessage({ name: 'Remédio', kind: 'habit', evaluation: 'boolean' }, alarm, () => 0, 2);
  assert.equal(last.title, '⏰ Remédio, última chamada!');
});
