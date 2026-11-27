import { Archive, CalendarClock, ChevronRight, Flame, ListChecks, Menu, Plus, Repeat, Trash } from 'lucide-react';
import { type CSSProperties, useMemo, useState } from 'react';
import { useCategories, useItems } from '../db/hooks';
import { deleteCategory, newCategory, saveCategory, toggleDone } from '../db/repo';
import type { Category, Item } from '../db/types';
import {
  computeStats,
  dayState,
  frequencyLabel,
  goalLabel,
  isSuccess,
  streakUnitLabel,
} from '../domain/schedule';
import { playDone, toast } from '../features/feedback';
import { type DateKey, addDays, diffDays, weekdayShort } from '../lib/dates';
import { navigate } from '../lib/router';
import { useSettings } from '../lib/settings';
import { useToday } from '../lib/useToday';
import { Empty, Fab, Field, Header, IconButton, Segmented, Tile } from '../ui/components';
import { ItemRow } from '../ui/ItemRow';
import { colorHex } from '../ui/palette';
import { DaySheet, IconColorSheet, NewItemSheet } from '../ui/sheets';
import { Sheet } from '../ui/Sheet';
import { entryDateFor, useEntryIndex } from './Today';

/* =============================== Hábitos =============================== */

export function HabitsScreen({ openMenu }: { openMenu: () => void }) {
  const today = useToday();
  const { firstDay } = useSettings();
  const items = useItems();
  const categories = useCategories();
  const index = useEntryIndex();
  const [archived, setArchived] = useState(false);
  const [cat, setCat] = useState<string>('all');

  const habits = (items ?? []).filter((i) => i.kind === 'habit' && !!i.archived === archived);
  const usedCats = (categories ?? []).filter((c) => habits.some((h) => h.categoryId === c.id));
  const shown = habits.filter((h) => cat === 'all' || h.categoryId === cat);
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));

  return (
    <>
      <Header
        left={<IconButton icon={Menu} label="Abrir menu" onClick={openMenu} />}
        title={archived ? 'Hábitos arquivados' : 'Hábitos'}
        sub={`${habits.length} ${habits.length === 1 ? 'hábito' : 'hábitos'}`}
        right={
          <IconButton
            icon={Archive}
            label={archived ? 'Ver hábitos ativos' : 'Ver arquivados'}
            pressed={archived}
            onClick={() => setArchived((a) => !a)}
          />
        }
      />

      {usedCats.length > 1 && (
        <div className="chips" role="group" aria-label="Filtrar por categoria">
          <button type="button" className="chip" aria-pressed={cat === 'all'} onClick={() => setCat('all')}>
            Todas
          </button>
          {usedCats.map((c) => (
            <button
              key={c.id}
              type="button"
              className="chip"
              aria-pressed={cat === c.id}
              onClick={() => setCat(c.id)}
              style={{ '--c': colorHex(c.color) } as CSSProperties}
            >
              <span className="dot" aria-hidden="true" /> {c.name}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        <Empty
          icon={archived ? Archive : Repeat}
          title={archived ? 'Nenhum hábito arquivado' : 'Nenhum hábito ainda'}
          text={archived ? 'Hábitos arquivados ficam guardados aqui com todo o histórico.' : 'Hábitos são atividades que você repete e acompanha com sequências.'}
          action={
            !archived && (
              <button type="button" className="btn primary lg" onClick={() => navigate('/new/habit')}>
                <Plus size={20} aria-hidden="true" /> Novo hábito
              </button>
            )
          }
        />
      ) : (
        <ul className="list mt-8">
          {shown.map((h) => {
            const map = index.get(h.id) ?? new Map();
            const st = computeStats(h, map, today, firstDay);
            const goal = goalLabel(h);
            return (
              <li key={h.id}>
                <button type="button" className="item-row" style={{ width: '100%' }} onClick={() => navigate(`/item/${h.id}`)}>
                  <Tile icon={h.icon} color={h.color} />
                  <span className="item-text" style={{ textAlign: 'left' }}>
                    <span className="item-name" style={{ display: 'block' }}>
                      {h.name}
                    </span>
                    <span className="item-meta">
                      <span>{frequencyLabel(h, firstDay)}</span>
                      {goal && <span>· {goal}</span>}
                    </span>
                    <span className="mini-week" aria-label="Últimos 7 dias">
                      {last7.map((d) => {
                        const s = dayState(h, map.get(d), d, today);
                        return (
                          <i
                            key={d}
                            data-s={s}
                            style={{ '--c': colorHex(h.color) } as CSSProperties}
                            title={`${weekdayShort(d)}: ${s}`}
                          />
                        );
                      })}
                    </span>
                  </span>
                  <span className="meta streak bold" aria-label={`Sequência de ${st.current} ${streakUnitLabel(st.current, st.unit)}`}>
                    <Flame size={18} aria-hidden="true" />
                    {st.current}
                  </span>
                  <ChevronRight size={20} className="muted" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <Fab label="Novo hábito" onClick={() => navigate('/new/habit')} />
    </>
  );
}

/* =============================== Tarefas =============================== */

type TaskTab = 'pending' | 'recurring' | 'done';

export function TasksScreen({ openMenu }: { openMenu: () => void }) {
  const today = useToday();
  const { firstDay } = useSettings();
  const items = useItems();
  const categories = useCategories();
  const index = useEntryIndex();
  const [tab, setTab] = useState<TaskTab>('pending');
  const [newOpen, setNewOpen] = useState(false);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const catById = useMemo(() => new Map((categories ?? []).map((c) => [c.id, c])), [categories]);

  const tasks = (items ?? []).filter((i) => i.kind !== 'habit' && !i.archived);
  const once = tasks.filter((t) => t.frequency.type === 'once');
  const entryOf = (t: Item) => index.get(t.id)?.get(t.startDate);
  const isClosed = (t: Item) => {
    const e = entryOf(t);
    return isSuccess(t, e) || !!e?.status;
  };
  const pending = once.filter((t) => !isClosed(t)).sort((a, b) => (a.startDate + (a.time ?? '')).localeCompare(b.startDate + (b.time ?? '')));
  const done = once
    .filter(isClosed)
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .slice(0, 100);
  const recurring = tasks.filter((t) => t.frequency.type !== 'once');

  const groups: { title: string; items: Item[] }[] = [];
  const push = (title: string, list: Item[]) => list.length && groups.push({ title, items: list });
  push('Atrasadas', pending.filter((t) => t.startDate < today));
  push('Hoje', pending.filter((t) => t.startDate === today));
  push('Amanhã', pending.filter((t) => diffDays(today, t.startDate) === 1));
  push('Próximos 7 dias', pending.filter((t) => diffDays(today, t.startDate) > 1 && diffDays(today, t.startDate) <= 7));
  push('Mais tarde', pending.filter((t) => diffDays(today, t.startDate) > 7));

  const onCheck = async (t: Item) => {
    const e = entryOf(t);
    if (t.evaluation !== 'boolean' && !isSuccess(t, e)) return setSheetId(t.id);
    const was = isSuccess(t, e);
    await toggleDone(t, t.startDate, e);
    if (!was) {
      playDone();
      toast(`“${t.name}” concluída`);
    }
  };

  const row = (t: Item, date: DateKey) => (
    <ItemRow
      key={t.id}
      item={t}
      entry={entryOf(t)}
      date={date}
      today={today}
      category={t.categoryId ? catById.get(t.categoryId) : undefined}
      onOpen={() => setSheetId(t.id)}
      onCheck={() => onCheck(t)}
    />
  );
  const sheetItem = sheetId ? (items?.find((i) => i.id === sheetId) ?? null) : null;

  return (
    <>
      <Header left={<IconButton icon={Menu} label="Abrir menu" onClick={openMenu} />} title="Tarefas" sub={`${pending.length} pendentes`} />
      <Segmented<TaskTab>
        label="Tipo de lista"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'pending', label: 'Pendentes' },
          { value: 'recurring', label: 'Recorrentes' },
          { value: 'done', label: 'Concluídas' },
        ]}
      />

      {tab === 'pending' &&
        (groups.length ? (
          groups.map((g) => (
            <section className="section" key={g.title} aria-label={g.title}>
              <h2 className="section-title">
                {g.title} <span>{g.items.length}</span>
              </h2>
              <ul className="list">{g.items.map((t) => row(t, g.title === 'Atrasadas' ? today : t.startDate))}</ul>
            </section>
          ))
        ) : (
          <Empty
            icon={ListChecks}
            title="Nenhuma tarefa pendente"
            text="Tarefas e eventos com data aparecem aqui, agrupados por quando acontecem."
            action={
              <button type="button" className="btn primary lg" onClick={() => setNewOpen(true)}>
                <Plus size={20} aria-hidden="true" /> Nova tarefa
              </button>
            }
          />
        ))}

      {tab === 'recurring' &&
        (recurring.length ? (
          <ul className="list mt-16">
            {recurring.map((t) => (
              <li key={t.id}>
                <button type="button" className="item-row" style={{ width: '100%' }} onClick={() => navigate(`/item/${t.id}`)}>
                  <Tile icon={t.icon} color={t.color} />
                  <span className="item-text" style={{ textAlign: 'left' }}>
                    <span className="item-name" style={{ display: 'block' }}>
                      {t.name}
                    </span>
                    <span className="item-meta">
                      {t.kind === 'event' ? <CalendarClock size={14} aria-hidden="true" /> : <Repeat size={14} aria-hidden="true" />}
                      {frequencyLabel(t, firstDay)}
                      {t.time ? ` · ${t.time}` : ''}
                    </span>
                  </span>
                  <ChevronRight size={20} className="muted" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <Empty icon={Repeat} title="Nenhuma tarefa recorrente" text="Ao criar uma tarefa, escolha uma frequência para que ela se repita." />
        ))}

      {tab === 'done' &&
        (done.length ? (
          <ul className="list mt-16">{done.map((t) => row(t, t.startDate))}</ul>
        ) : (
          <Empty icon={ListChecks} title="Nada concluído ainda" text="As tarefas que você concluir ficam guardadas aqui." />
        ))}

      <Fab label="Nova tarefa ou evento" onClick={() => setNewOpen(true)} />
      <NewItemSheet open={newOpen} onClose={() => setNewOpen(false)} />
      <DaySheet
        item={sheetItem}
        entry={sheetItem ? entryOf(sheetItem) : undefined}
        date={sheetItem ? entryDateFor(sheetItem, today) : today}
        onClose={() => setSheetId(null)}
      />
    </>
  );
}

/* ============================== Categorias ============================== */

export function CategoriesScreen({ openMenu }: { openMenu: () => void }) {
  const categories = useCategories();
  const items = useItems();
  const [editing, setEditing] = useState<Category | null>(null);

  return (
    <>
      <Header
        left={<IconButton icon={Menu} label="Abrir menu" onClick={openMenu} />}
        title="Categorias"
        sub="Organize seus hábitos e tarefas"
      />
      <ul className="cat-grid" aria-label="Categorias">
        {(categories ?? []).map((c) => {
          const count = (items ?? []).filter((i) => i.categoryId === c.id && !i.archived).length;
          return (
            <li key={c.id}>
              <button type="button" className="cat-card" onClick={() => setEditing(c)}>
                <Tile icon={c.icon} color={c.color} />
                <span className="bold">{c.name}</span>
                <span className="small muted">
                  {count} {count === 1 ? 'item' : 'itens'}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <Fab label="Nova categoria" onClick={() => setEditing(newCategory({ color: 'teal', icon: 'star' }))} />
      <CategorySheet
        category={editing}
        items={(items ?? []).filter((i) => editing && i.categoryId === editing.id)}
        isNew={!!editing && !(categories ?? []).some((c) => c.id === editing.id)}
        onClose={() => setEditing(null)}
      />
    </>
  );
}

function CategorySheet({
  category,
  items,
  isNew,
  onClose,
}: {
  category: Category | null;
  items: Item[];
  isNew: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!category} onClose={onClose} title={isNew ? 'Nova categoria' : 'Editar categoria'}>
      {category && <CategoryForm key={category.id} category={category} items={items} isNew={isNew} onClose={onClose} />}
    </Sheet>
  );
}

function CategoryForm({ category, items, isNew, onClose }: { category: Category; items: Item[]; isNew: boolean; onClose: () => void }) {
  const [draft, setDraft] = useState(category);
  const [pick, setPick] = useState(false);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="stack">
      <div className="row-flex">
        <button type="button" onClick={() => setPick(true)} aria-label="Escolher ícone e cor" className="tile-btn">
          <Tile icon={draft.icon} color={draft.color} size="lg" />
        </button>
        <div className="grow">
          <Field label="Nome" htmlFor="cat-name">
            <input
              id="cat-name"
              className="input"
              value={draft.name}
              maxLength={40}
              placeholder="Ex.: Leitura"
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </Field>
        </div>
      </div>
      {items.length > 0 && (
        <div>
          <div className="label">Nesta categoria</div>
          <div className="chips wrap mt-8">
            {items.map((i) => (
              <button key={i.id} type="button" className="chip" onClick={() => { onClose(); navigate(`/item/${i.id}`); }}>
                {i.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <button
        type="button"
        className="btn primary lg block"
        disabled={!draft.name.trim()}
        onClick={async () => {
          await saveCategory({ ...draft, name: draft.name.trim() });
          toast(isNew ? 'Categoria criada' : 'Categoria salva');
          onClose();
        }}
      >
        Salvar
      </button>
      {!isNew &&
        (confirm ? (
          <div className="notice warn">
            <div className="grow">
              <b>Excluir “{category.name}”?</b>
              <p className="small">Os itens desta categoria continuam existindo, só ficam sem categoria.</p>
              <div className="row-flex mt-8">
                <button type="button" className="btn sm" onClick={() => setConfirm(false)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn sm danger"
                  onClick={async () => {
                    await deleteCategory(category.id);
                    onClose();
                  }}
                >
                  Excluir
                </button>
              </div>
            </div>
          </div>
        ) : (
          <button type="button" className="btn ghost block" style={{ color: 'var(--danger)' }} onClick={() => setConfirm(true)}>
            <Trash size={18} aria-hidden="true" /> Excluir categoria
          </button>
        ))}
      <IconColorSheet
        open={pick}
        onClose={() => setPick(false)}
        icon={draft.icon}
        color={draft.color}
        onChange={(icon, color) => setDraft({ ...draft, icon, color })}
      />
    </div>
  );
}
