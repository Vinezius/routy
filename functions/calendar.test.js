import assert from 'node:assert/strict';
import { test } from 'node:test';
import { effectiveTime, eventTimes, buildIcs, googleCalendarUrl, googleEventResource, isCalendarEligible, rrule, tzOffsetMinutes } from './shared/calendar.js';

const TZ = 'America/Sao_Paulo';
const base = { id: 'abc123', name: 'Dentista', kind: 'event', startDate: '2026-11-28', time: '15:30', duration: 60, frequency: { type: 'once' }, reminders: [] };

test('fuso de São Paulo é UTC-3', () => {
  assert.equal(tzOffsetMinutes(TZ, '2026-11-28'), -180);
});

test('quais itens vão para a agenda', () => {
  assert.equal(isCalendarEligible(base), true);
  assert.equal(isCalendarEligible({ ...base, kind: 'task', time: null }), true); // dia inteiro
  assert.equal(isCalendarEligible({ ...base, kind: 'habit', time: null }), false); // hábito sem horário
  assert.equal(isCalendarEligible({ ...base, kind: 'habit' }), true);
  assert.equal(isCalendarEligible({ ...base, frequency: { type: 'perPeriod', times: 3, period: 'week' } }), false);
  assert.equal(isCalendarEligible({ ...base, deleted: true }), false);
  assert.equal(isCalendarEligible({ ...base, archived: true }), false);
});

test('repetições viram RRULE', () => {
  assert.equal(rrule({ ...base, frequency: { type: 'daily' } }, TZ), 'FREQ=DAILY');
  assert.equal(rrule({ ...base, frequency: { type: 'weekDays', days: [5, 1, 3] } }, TZ), 'FREQ=WEEKLY;BYDAY=MO,WE,FR');
  assert.equal(rrule({ ...base, frequency: { type: 'monthDays', days: [15, 1] } }, TZ), 'FREQ=MONTHLY;BYMONTHDAY=1,15');
  assert.equal(rrule({ ...base, frequency: { type: 'interval', every: 3 } }, TZ), 'FREQ=DAILY;INTERVAL=3');
  assert.equal(rrule(base, TZ), null);
  // termina às 23:59:59 de 31/12 em São Paulo = 02:59:59 UTC do dia seguinte
  assert.equal(rrule({ ...base, frequency: { type: 'daily' }, endDate: '2026-12-31' }, TZ), 'FREQ=DAILY;UNTIL=20270101T025959Z');
  assert.equal(rrule({ ...base, time: null, frequency: { type: 'daily' }, endDate: '2026-12-31' }, TZ), 'FREQ=DAILY;UNTIL=20261231');
});

test('arquivo ICS válido', () => {
  const ics = buildIcs([base, { ...base, id: 'x2', name: 'Pagar luz, água; gás', kind: 'task', time: null }, { ...base, id: 'h', kind: 'habit', time: null }], { tz: TZ, now: Date.UTC(2026, 10, 27) });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 2); // hábito sem horário fica de fora
  assert.match(ics, /DTSTART;TZID=America\/Sao_Paulo:20261128T153000\r\n/);
  assert.match(ics, /DTEND;TZID=America\/Sao_Paulo:20261128T163000\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261128\r\nDTEND;VALUE=DATE:20261129/);
  assert.match(ics, /SUMMARY:Pagar luz\\, água\\; gás/);
  assert.doesNotMatch(ics, /VALARM/); // o Routy já avisa: sem alarmes duplicados
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, 'linha longa: ' + line);
});

test('link do Google Agenda', () => {
  const url = new URL(googleCalendarUrl({ ...base, frequency: { type: 'weekDays', days: [2, 4] } }, { tz: TZ }));
  assert.equal(url.hostname, 'calendar.google.com');
  assert.equal(url.searchParams.get('text'), 'Dentista');
  assert.equal(url.searchParams.get('dates'), '20261128T153000/20261128T163000');
  assert.equal(url.searchParams.get('ctz'), TZ);
  assert.equal(url.searchParams.get('recur'), 'RRULE:FREQ=WEEKLY;BYDAY=TU,TH');
});

test('evento da API do Google Calendar', () => {
  const ev = googleEventResource({ ...base, kind: 'task', time: '23:45' }, { tz: TZ });
  assert.deepEqual(ev.start, { dateTime: '2026-11-28T23:45:00', timeZone: TZ });
  assert.deepEqual(ev.end, { dateTime: '2026-11-29T00:15:00', timeZone: TZ }); // atravessa a meia-noite
  assert.deepEqual(ev.reminders, { useDefault: false, overrides: [] });
  assert.equal(ev.extendedProperties.private.routyId, 'abc123');
});

test('tarefa sem horário usa o horário do lembrete', () => {
  const task = { ...base, kind: 'task', time: null, reminders: [{ id: 'a', time: '17:35' }, { id: 'b', time: '15:22' }] };
  assert.equal(effectiveTime(task), '15:22');
  assert.deepEqual(eventTimes(task), { allDay: false, startDate: '2026-11-28', startTime: '15:22', endDate: '2026-11-28', endTime: '15:52' });
  assert.equal(effectiveTime({ ...task, reminders: [] }), null); // sem nada: dia inteiro
  assert.equal(effectiveTime({ ...task, kind: 'habit' }), null); // hábito precisa de horário próprio
  assert.equal(eventTimes({ ...task, time: '09:00' }).startTime, '09:00'); // horário do item tem prioridade
});
