import Dexie, { type Table } from 'dexie';
import type { Category, DayNote, Entry, Item } from './types';

/**
 * Banco local (IndexedDB). É a fonte da verdade do Routy: tudo funciona offline.
 * A nuvem (Firebase) apenas espelha estas tabelas para usuários Premium.
 */
export class RoutyDB extends Dexie {
  items!: Table<Item, string>;
  entries!: Table<Entry, string>;
  categories!: Table<Category, string>;
  notes!: Table<DayNote, string>;

  constructor() {
    super('routy');
    this.version(1).stores({
      items: 'id, kind, categoryId, updatedAt, dirty',
      entries: 'id, itemId, date, updatedAt, dirty',
      categories: 'id, updatedAt, dirty',
      notes: 'id, updatedAt, dirty',
    });
  }
}

export const db = new RoutyDB();

export const SYNC_TABLES = ['items', 'entries', 'categories', 'notes'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];

/** Pede ao navegador para não apagar os dados (importante no Safari/iOS). */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch {
    /* sem suporte */
  }
  return false;
}
