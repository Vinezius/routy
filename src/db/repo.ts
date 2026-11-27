import { db } from './db';
import { defaultCategories } from './defaults';
import type { Category, Entry, EntryStatus, Item, ItemKind } from './types';
import { isSuccess } from '../domain/schedule';
import { type DateKey, todayKey } from '../lib/dates';
import { uid } from '../lib/store';

/** Disparado a cada alteração local (a sincronização escuta isso). */
export const dataEvents = new EventTarget();
function changed() {
  dataEvents.dispatchEvent(new Event('change'));
}

function stamp<T extends { updatedAt: number }>(obj: T): T {
  return { ...obj, updatedAt: Date.now(), dirty: 1 as const };
}

export async function ensureSeed() {
  const count = await db.categories.count();
  if (count === 0) await db.categories.bulkPut(defaultCategories());
}

/** O modo "alarme" saiu de cena por enquanto: lembretes antigos viram notificação. */
export async function migrateAlarmsToNotifications() {
  const items = await db.items.filter((i) => !!i.reminders?.some((r) => r.mode === 'alarm')).toArray();
  if (!items.length) return;
  await db.items.bulkPut(
    items.map((i) => stamp({ ...i, reminders: i.reminders.map((r) => ({ ...r, mode: 'notification' as const })) })),
  );
  changed();
}

/* ------------------------------ Itens ------------------------------ */

export function newItem(kind: ItemKind, patch: Partial<Item> = {}): Item {
  const now = Date.now();
  return {
    id: uid(),
    kind,
    name: '',
    description: '',
    icon: kind === 'event' ? 'clock' : kind === 'task' ? 'target' : 'star',
    color: kind === 'event' ? 'blue' : kind === 'task' ? 'indigo' : 'teal',
    categoryId: null,
    evaluation: 'boolean',
    frequency: kind === 'habit' ? { type: 'daily' } : { type: 'once' },
    startDate: todayKey(),
    endDate: null,
    time: null,
    duration: kind === 'event' ? 60 : null,
    reminders: [],
    priority: 0,
    order: now,
    createdAt: now,
    updatedAt: now,
    ...patch,
  };
}

export async function saveItem(item: Item) {
  await db.items.put(stamp({ ...item, deleted: false }));
  changed();
}

export async function setArchived(id: string, archived: boolean) {
  const it = await db.items.get(id);
  if (!it) return;
  await db.items.put(stamp({ ...it, archived }));
  changed();
}

export async function deleteItem(id: string) {
  await db.transaction('rw', db.items, db.entries, async () => {
    const it = await db.items.get(id);
    if (it) await db.items.put(stamp({ ...it, deleted: true }));
    const es = await db.entries.where('itemId').equals(id).toArray();
    await db.entries.bulkPut(es.map((e) => stamp({ ...e, deleted: true })));
  });
  changed();
}

export async function duplicateItem(item: Item) {
  const copy = newItem(item.kind, {
    ...item,
    id: uid(),
    name: `${item.name} (cópia)`,
    createdAt: Date.now(),
    order: Date.now(),
  });
  await saveItem(copy);
  return copy;
}

/* ----------------------------- Registros ---------------------------- */

const entryId = (itemId: string, date: DateKey) => `${itemId}_${date}`;

export async function upsertEntry(item: Item, date: DateKey, patch: Partial<Entry>) {
  const id = entryId(item.id, date);
  const prev = await db.entries.get(id);
  const now = Date.now();
  const base: Entry =
    prev && !prev.deleted
      ? prev
      : { id, itemId: item.id, date, value: 0, createdAt: now, updatedAt: now, note: prev?.note };
  const next = stamp({ ...base, ...patch, deleted: false });
  await db.entries.put(next);
  changed();
  return next;
}

/** Zera o progresso do dia (mantém a nota, se houver). */
export async function resetEntry(item: Item, date: DateKey) {
  const prev = await db.entries.get(entryId(item.id, date));
  if (!prev || prev.deleted) return;
  if (prev.note) await db.entries.put(stamp({ ...prev, value: 0, checks: [], status: null }));
  else await db.entries.put(stamp({ ...prev, value: 0, checks: [], status: null, deleted: true }));
  changed();
}

/** Toque no botão de check (sim/não). Para outros tipos, completa a meta direto. */
export async function toggleDone(item: Item, date: DateKey, entry?: Entry) {
  if (isSuccess(item, entry) || (entry && !entry.deleted && entry.status)) return resetEntry(item, date);
  switch (item.evaluation) {
    case 'boolean':
      return upsertEntry(item, date, { value: 1, status: null });
    case 'checklist':
      return upsertEntry(item, date, { checks: item.checklist?.map((c) => c.id) ?? [], status: null });
    case 'numeric':
      return upsertEntry(item, date, { value: item.goal?.op === 'atMost' ? 0 : (item.goal?.target ?? 1), status: null });
    case 'timer':
      return upsertEntry(item, date, {
        value: item.goal?.op === 'atMost' ? 0 : (item.goal?.target ?? 1) * 60,
        status: null,
      });
  }
}

export async function setStatus(item: Item, date: DateKey, status: EntryStatus | null) {
  return upsertEntry(item, date, status ? { status, value: 0, checks: [] } : { status: null });
}

export async function setEntryNote(item: Item, date: DateKey, note: string) {
  const id = entryId(item.id, date);
  const prev = await db.entries.get(id);
  if (!note.trim() && (!prev || prev.deleted)) return;
  return upsertEntry(item, date, { note: note.trim() });
}

export async function addTime(item: Item, date: DateKey, seconds: number) {
  const prev = await db.entries.get(entryId(item.id, date));
  const base = prev && !prev.deleted ? prev.value : 0;
  return upsertEntry(item, date, { value: base + Math.round(seconds), status: null });
}

/* ---------------------------- Categorias ---------------------------- */

export async function saveCategory(cat: Category) {
  await db.categories.put(stamp({ ...cat, deleted: false }));
  changed();
}

export function newCategory(patch: Partial<Category> = {}): Category {
  const now = Date.now();
  return { id: uid(), name: '', icon: 'shapes', color: 'teal', order: now, createdAt: now, updatedAt: now, ...patch };
}

export async function deleteCategory(id: string) {
  await db.transaction('rw', db.categories, db.items, async () => {
    const c = await db.categories.get(id);
    if (c) await db.categories.put(stamp({ ...c, deleted: true }));
    const items = await db.items.where('categoryId').equals(id).toArray();
    await db.items.bulkPut(items.map((i) => stamp({ ...i, categoryId: null })));
  });
  changed();
}

/* --------------------------- Notas do dia --------------------------- */

export async function saveDayNote(date: DateKey, text: string) {
  const prev = await db.notes.get(date);
  const now = Date.now();
  if (!text.trim()) {
    if (prev && !prev.deleted) await db.notes.put(stamp({ ...prev, text: '', deleted: true }));
  } else {
    await db.notes.put(
      stamp({ id: date, text: text.trim(), createdAt: prev?.createdAt ?? now, updatedAt: now, deleted: false }),
    );
  }
  changed();
}

/* ------------------------------ Geral ------------------------------- */

export async function wipeAllData() {
  await db.transaction('rw', db.items, db.entries, db.categories, db.notes, async () => {
    await Promise.all([db.items.clear(), db.entries.clear(), db.categories.clear(), db.notes.clear()]);
  });
  await ensureSeed();
  changed();
}
