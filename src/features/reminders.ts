import { useEffect } from 'react';
import { useEntriesOn, useItems } from '../db/hooks';
import type { Item, Reminder } from '../db/types';
import { isScheduled, isSuccess } from '../domain/schedule';
import { timeToMinutes } from '../lib/dates';
import { useSettings } from '../lib/settings';
import { createStore, safeStorage, useStore } from '../lib/store';
import { useToday } from '../lib/useToday';
import { playChime, startAlarmSound, stopAlarmSound, toast, vibrate } from './feedback';
import { setAppBadge, showSystemNotification } from './notify';
import { buildReminderMessage } from './reminderMessages';

/**
 * Lembretes locais: disparam enquanto o Routy está aberto (ou em segundo plano recente).
 * Com o app totalmente fechado, só push do servidor (FCM) funciona — ver docs/FIREBASE.md.
 */

export interface ActiveAlarm {
  itemId: string;
  name: string;
  time: string;
  message?: string;
}
export const alarmStore = createStore<ActiveAlarm | null>(null);
export const useAlarm = () => useStore(alarmStore);

export function dismissAlarm() {
  stopAlarmSound();
  alarmStore.set(null);
}

const FIRED_KEY = 'routy.fired';
function firedSet(today: string): Set<string> {
  const raw = safeStorage.get<{ date: string; keys: string[] }>(FIRED_KEY, { date: today, keys: [] });
  return new Set(raw.date === today ? raw.keys : []);
}
function markFired(today: string, key: string) {
  const s = firedSet(today);
  s.add(key);
  safeStorage.set(FIRED_KEY, { date: today, keys: [...s] });
}

export function useReminderScheduler() {
  const items = useItems();
  const today = useToday();
  const entries = useEntriesOn(today);
  const { remindersEnabled } = useSettings();

  useEffect(() => {
    if (!items || !entries) return;
    const byItem = new Map(entries.map((e) => [e.itemId, e]));

    // contador no ícone do app = pendências de hoje
    const pending = items.filter(
      (i) => !i.archived && isScheduled(i, today) && !isSuccess(i, byItem.get(i.id)) && !byItem.get(i.id)?.status,
    ).length;
    setAppBadge(pending);

    if (!remindersEnabled) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const fired = firedSet(today);
    const now = new Date();
    const nowMs = now.getHours() * 3600000 + now.getMinutes() * 60000 + now.getSeconds() * 1000;

    for (const item of items) {
      if (item.archived || !item.reminders?.length || !isScheduled(item, today)) continue;
      const e = byItem.get(item.id);
      if (isSuccess(item, e) || e?.status) continue;
      for (const r of item.reminders) {
        const key = `${item.id}_${r.id}`;
        if (fired.has(key)) continue;
        const delay = timeToMinutes(r.time) * 60000 - nowMs;
        if (delay < -120000) continue; // passou há mais de 2 min
        timers.push(setTimeout(() => fire(item, r, today, key), Math.max(0, delay)));
      }
    }
    return () => timers.forEach(clearTimeout);
  }, [items, entries, today, remindersEnabled]);
}

function fire(item: Item, r: Reminder, today: string, key: string) {
  markFired(today, key);
  const { title, body } = buildReminderMessage(item, r);
  // mesma "tag" do push da nuvem: se os dois chegarem, o sistema mostra um só
  void showSystemNotification(title, {
    body,
    tag: key,
    requireInteraction: r.mode === 'alarm',
    url: `/#/today`,
  });
  if (r.mode === 'alarm') {
    alarmStore.set({ itemId: item.id, name: item.name, time: r.time, message: body });
    startAlarmSound();
  } else {
    playChime();
    vibrate([120, 60, 120]);
    toast(title);
  }
}
