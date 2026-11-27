import { db, SYNC_TABLES } from '../db/db';
import { dataEvents } from '../db/repo';
import type { Category, DayNote, Entry, Item } from '../db/types';
import { todayKey } from '../lib/dates';
import { updateSettings } from '../lib/settings';

export interface BackupFile {
  app: 'routy';
  version: 1;
  exportedAt: string;
  items: Item[];
  entries: Entry[];
  categories: Category[];
  notes: DayNote[];
}

function download(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const clean = <T extends { dirty?: unknown; deleted?: boolean }>(rows: T[]) =>
  rows.filter((r) => !r.deleted).map(({ dirty: _d, ...r }) => r as T);

export async function buildBackup(): Promise<BackupFile> {
  const [items, entries, categories, notes] = await Promise.all([
    db.items.toArray(),
    db.entries.toArray(),
    db.categories.toArray(),
    db.notes.toArray(),
  ]);
  return {
    app: 'routy',
    version: 1,
    exportedAt: new Date().toISOString(),
    items: clean(items),
    entries: clean(entries),
    categories: clean(categories),
    notes: clean(notes),
  };
}

export async function exportJSON() {
  const data = await buildBackup();
  download(`routy-backup-${todayKey()}.json`, JSON.stringify(data, null, 2), 'application/json');
  updateSettings({ lastBackupAt: Date.now() });
}

const csvCell = (v: unknown) => {
  const s = v === undefined || v === null ? '' : String(v);
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Planilha com todos os registros (abre no Excel/Google Planilhas). */
export async function exportCSV() {
  const { items, entries, categories } = await buildBackup();
  const itemsById = new Map(items.map((i) => [i.id, i]));
  const catById = new Map(categories.map((c) => [c.id, c.name]));
  const kind = { habit: 'Hábito', task: 'Tarefa', event: 'Evento' } as const;
  const status = { skip: 'Pulado', fail: 'Falhou' } as const;
  const header = ['data', 'item', 'tipo', 'categoria', 'valor', 'unidade', 'situacao', 'nota'];
  const rows = entries
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => {
      const it = itemsById.get(e.itemId);
      const unit = it?.evaluation === 'timer' ? 'segundos' : (it?.goal?.unit ?? '');
      return [
        e.date,
        it?.name ?? '(removido)',
        it ? kind[it.kind] : '',
        it?.categoryId ? (catById.get(it.categoryId) ?? '') : '',
        e.value,
        unit,
        e.status ? status[e.status] : e.value > 0 || e.checks?.length ? 'Feito' : '',
        e.note ?? '',
      ];
    });
  const csv = '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\n');
  download(`routy-registros-${todayKey()}.csv`, csv, 'text/csv;charset=utf-8');
}

export async function importBackup(file: File, mode: 'merge' | 'replace'): Promise<number> {
  const text = await file.text();
  let data: BackupFile;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Arquivo inválido: não é um JSON.');
  }
  if (data?.app !== 'routy' || !Array.isArray(data.items) || !Array.isArray(data.entries)) {
    throw new Error('Este arquivo não é um backup do Routy.');
  }
  const now = Date.now();
  const mark = <T extends object>(rows: T[] | undefined) =>
    (rows ?? []).map((r) => ({ ...r, dirty: 1 as const, updatedAt: (r as { updatedAt?: number }).updatedAt ?? now }));

  const payload = {
    items: mark(data.items),
    entries: mark(data.entries),
    categories: mark(data.categories),
    notes: mark(data.notes),
  };

  await db.transaction('rw', db.items, db.entries, db.categories, db.notes, async () => {
    for (const t of SYNC_TABLES) {
      const table = db.table(t);
      if (mode === 'replace') {
        await table.clear();
        await table.bulkPut(payload[t]);
      } else {
        for (const row of payload[t] as { id: string; updatedAt: number }[]) {
          const cur = await table.get(row.id);
          if (!cur || cur.updatedAt <= row.updatedAt) await table.put(row);
        }
      }
    }
  });
  dataEvents.dispatchEvent(new Event('change'));
  return payload.items.length + payload.entries.length;
}
