import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import type { DateKey } from '../lib/dates';

/** Consultas reativas: a UI atualiza sozinha quando o IndexedDB muda. */

export function useItems() {
  return useLiveQuery(
    async () => (await db.items.toArray()).filter((i) => !i.deleted).sort((a, b) => a.order - b.order),
    [],
  );
}

export function useItem(id: string | undefined) {
  return useLiveQuery(async () => (id ? ((await db.items.get(id)) ?? null) : null), [id]);
}

export function useCategories() {
  return useLiveQuery(
    async () => (await db.categories.toArray()).filter((c) => !c.deleted).sort((a, b) => a.order - b.order),
    [],
  );
}

export function useEntriesOn(date: DateKey) {
  return useLiveQuery(
    () =>
      db.entries
        .where('date')
        .equals(date)
        .filter((e) => !e.deleted)
        .toArray(),
    [date],
  );
}

export function useEntriesBetween(from: DateKey, to: DateKey) {
  return useLiveQuery(
    () =>
      db.entries
        .where('date')
        .between(from, to, true, true)
        .filter((e) => !e.deleted)
        .toArray(),
    [from, to],
  );
}

export function useItemEntries(itemId: string | undefined) {
  return useLiveQuery(
    async () =>
      itemId
        ? db.entries
            .where('itemId')
            .equals(itemId)
            .filter((e) => !e.deleted)
            .toArray()
        : [],
    [itemId],
  );
}

export function useAllEntries() {
  return useLiveQuery(() => db.entries.filter((e) => !e.deleted).toArray(), []);
}

export function useDayNote(date: DateKey) {
  return useLiveQuery(async () => {
    const n = await db.notes.get(date);
    return n && !n.deleted ? n : null;
  }, [date]);
}

export function useNotesBetween(from: DateKey, to: DateKey) {
  return useLiveQuery(
    () =>
      db.notes
        .where('id')
        .between(from, to, true, true)
        .filter((n) => !n.deleted)
        .toArray(),
    [from, to],
  );
}
