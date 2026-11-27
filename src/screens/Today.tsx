import { CalendarDays, ChartColumn, ChevronDown, Menu, NotebookPen, Plus, Sparkles, Undo2 } from 'lucide-react';
import { type CSSProperties, useMemo, useState } from 'react';
import { useAllEntries, useCategories, useDayNote, useItems, useNotesBetween } from '../db/hooks';
import { toggleDone } from '../db/repo';
import type { Entry, Item } from '../db/types';
import {
  computeStats,
  isOverdue,
  isScheduled,
  isSuccess,
  periodProgress,
} from '../domain/schedule';
import { playDone, vibrate } from '../features/feedback';
import {
  type DateKey,
  addDays,
  endOfMonth,
  fullDate,
  relativeLabel,
  startOfMonth,
  startOfWeek,
} from '../lib/dates';
import { navigate } from '../lib/router';
import { useSettings } from '../lib/settings';
import { useToday } from '../lib/useToday';
import { DateStrip, MonthCalendar } from '../ui/calendar';
import { Empty, Fab, Header, IconButton, ProgressRing } from '../ui/components';
import { InstallCard } from '../ui/Install';
import { GoogleEventsCard } from '../ui/GoogleEvents';
import { ItemRow } from '../ui/ItemRow';
import { DayNoteSheet, DaySheet, NewItemSheet } from '../ui/sheets';
import { Sheet } from '../ui/Sheet';

type Filter = 'all' | 'habit' | 'task' | 'event';

/** Data em que o registro do item é salvo (tarefas únicas usam a própria data). */
export const entryDateFor = (item: Item, date: DateKey) => (item.frequency.type === 'once' ? item.startDate : date);

export function useEntryIndex() {
  const all = useAllEntries();
  return useMemo(() => {
    const idx = new Map<string, Map<DateKey, Entry>>();
    all?.forEach((e) => {
      let m = idx.get(e.itemId);
      if (!m) idx.set(e.itemId, (m = new Map()));
      m.set(e.date, e);
    });
    return idx;
  }, [all]);
}

export function TodayScreen({ openMenu }: { openMenu: () => void }) {
  const today = useToday();
  const [date, setDate] = useState<DateKey>(today);
  const [filter, setFilter] = useState<Filter>('all');
  const [sheetItemId, setSheetItemId] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [calMonth, setCalMonth] = useState(startOfMonth(today));
  const settings = useSettings();
  const items = useItems();
  const categories = useCategories();
  const index = useEntryIndex();
  const note = useDayNote(date);
  const monthNotes = useNotesBetween(startOfMonth(calMonth), endOfMonth(calMonth));

  const catById = useMemo(() => new Map((categories ?? []).map((c) => [c.id, c])), [categories]);
  const entryOf = (item: Item, d: DateKey) => index.get(item.id)?.get(entryDateFor(item, d));

  const dayItems = useMemo(() => {
    if (!items) return [];
    return items.filter(
      (i) =>
        !i.archived &&
        (isScheduled(i, date) || (date === today && isOverdue(i, index.get(i.id)?.get(i.startDate), today))),
    );
  }, [items, date, today, index]);

  const counts = useMemo(
    () => ({
      all: dayItems.length,
      habit: dayItems.filter((i) => i.kind === 'habit').length,
      task: dayItems.filter((i) => i.kind === 'task').length,
      event: dayItems.filter((i) => i.kind === 'event').length,
    }),
    [dayItems],
  );

  const doneOf = (i: Item) => {
    const e = entryOf(i, date);
    return isSuccess(i, e) || !!(e && e.status === 'skip');
  };

  const visible = dayItems
    .filter((i) => filter === 'all' || i.kind === filter)
    .filter((i) => settings.showCompleted || !doneOf(i))
    .sort((a, b) => {
      const da = Number(doneOf(a)),
        dbb = Number(doneOf(b));
      if (da !== dbb) return da - dbb;
      if (a.priority !== b.priority) return b.priority - a.priority;
      if ((a.time ?? '99') !== (b.time ?? '99')) return (a.time ?? '99').localeCompare(b.time ?? '99');
      return a.order - b.order;
    });

  const total = dayItems.length;
  const done = dayItems.filter(doneOf).length;
  const pct = total ? done / total : 0;

  const completeDay = (d: DateKey) => {
    if (!items) return false;
    const its = items.filter((i) => !i.archived && isScheduled(i, d) && i.frequency.type !== 'perPeriod');
    return its.length > 0 && its.every((i) => isSuccess(i, index.get(i.id)?.get(d)));
  };

  const onCheck = async (item: Item) => {
    const d = entryDateFor(item, date);
    const e = index.get(item.id)?.get(d);
    if (item.evaluation === 'boolean' || isSuccess(item, e)) {
      const wasDone = isSuccess(item, e) || !!e?.status;
      await toggleDone(item, d, e);
      if (!wasDone) {
        playDone();
        vibrate(18);
      }
    } else {
      setSheetItemId(item.id);
    }
  };

  const sheetItem = sheetItemId ? (items?.find((i) => i.id === sheetItemId) ?? null) : null;
  const weekStart = startOfWeek(date, settings.firstDay);

  const message =
    total === 0 ? '' : pct === 1 ? 'Dia completo! 🎉' : pct >= 0.5 ? 'Mais da metade, continue!' : done > 0 ? 'Bom começo!' : 'Vamos lá!';

  return (
    <>
      <Header
        left={<IconButton icon={Menu} label="Abrir menu" onClick={openMenu} />}
        title={
          <button
            type="button"
            className="header-title-btn"
            onClick={() => {
              setCalMonth(startOfMonth(date));
              setCalOpen(true);
            }}
            aria-label={`${relativeLabel(date, today)}, ${fullDate(date)}. Abrir calendário`}
          >
            <h1>{relativeLabel(date, today)}</h1>
            <ChevronDown size={20} aria-hidden="true" />
          </button>
        }
        sub={fullDate(date)}
        right={
          <>
            {date !== today && <IconButton icon={Undo2} label="Voltar para hoje" onClick={() => setDate(today)} />}
            <IconButton icon={ChartColumn} label="Estatísticas" onClick={() => navigate('/stats')} />
          </>
        }
      />

      <DateStrip7 date={date} setDate={setDate} today={today} firstDay={settings.firstDay} completeDay={completeDay} key={weekStart} />

      <InstallCard />

      {items && items.length === 0 ? (
        <>
          <Empty
            icon={Sparkles}
            title="Seu dia começa aqui"
            text="Crie seu primeiro hábito, tarefa ou evento. Tudo fica salvo no seu aparelho."
            action={
              <button type="button" className="btn primary lg" onClick={() => setNewOpen(true)}>
                <Plus size={20} aria-hidden="true" /> Criar agora
              </button>
            }
          />
          {/* compromissos do Google aparecem mesmo sem nenhum item no Routy */}
          <GoogleEventsCard date={date} weekStart={weekStart} />
        </>
      ) : (
        <>
          {total > 0 && (
            <div className="card today-summary" aria-live="polite">
              <ProgressRing value={pct} size={58} stroke={7} label={`${Math.round(pct * 100)}% concluído`}>
                <b style={{ fontSize: '0.95rem' }}>{Math.round(pct * 100)}%</b>
              </ProgressRing>
              <div className="grow">
                <div className="bold">
                  {done} de {total} concluídos
                </div>
                <div className="small muted">{message}</div>
              </div>
            </div>
          )}

          {total > 0 && (
            <div className="chips mt-16" role="group" aria-label="Filtrar">
              {(
                [
                  ['all', 'Todos'],
                  ['habit', 'Hábitos'],
                  ['task', 'Tarefas'],
                  ['event', 'Eventos'],
                ] as [Filter, string][]
              )
                .filter(([f]) => f === 'all' || counts[f] > 0)
                .map(([f, label]) => (
                  <button key={f} type="button" className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                    {label} <span className="muted">{counts[f]}</span>
                  </button>
                ))}
            </div>
          )}

          {visible.length > 0 ? (
            <ul className="list mt-8" aria-label={`Itens de ${relativeLabel(date, today)}`}>
              {visible.map((item) => {
                const map = index.get(item.id) ?? new Map();
                const stats = item.kind === 'habit' ? computeStats(item, map, today, settings.firstDay) : null;
                return (
                  <ItemRow
                    key={item.id}
                    item={item}
                    entry={entryOf(item, date)}
                    date={date}
                    today={today}
                    category={item.categoryId ? catById.get(item.categoryId) : undefined}
                    streak={date === today ? stats?.current : undefined}
                    period={periodProgress(item, map, date, settings.firstDay)}
                    onOpen={() => setSheetItemId(item.id)}
                    onCheck={() => onCheck(item)}
                  />
                );
              })}
            </ul>
          ) : (
            total === 0 && (
              <Empty
                icon={CalendarDays}
                title="Nada para este dia"
                text="Aproveite o descanso ou crie algo novo."
                action={
                  <button type="button" className="btn soft" onClick={() => setNewOpen(true)}>
                    <Plus size={18} aria-hidden="true" /> Criar
                  </button>
                }
              />
            )
          )}

          {total > 0 && visible.length === 0 && (
            <p className="center muted mt-16">Tudo feito por aqui. Itens concluídos estão ocultos.</p>
          )}

          <GoogleEventsCard date={date} weekStart={weekStart} />

          <button type="button" className="card settings-row mt-16" onClick={() => setNoteOpen(true)} style={{ width: '100%' }}>
            <span className="tile sm" style={{ '--c': 'var(--warn)' } as CSSProperties} aria-hidden="true">
              <NotebookPen size={18} />
            </span>
            <span className="grow">
              <span className="t">Nota do dia</span>
              <span className="d" style={{ display: 'block', whiteSpace: 'pre-wrap' }}>
                {note?.text ? (note.text.length > 140 ? note.text.slice(0, 140) + '…' : note.text) : 'Toque para escrever como foi o seu dia'}
              </span>
            </span>
          </button>
        </>
      )}

      <Fab label="Criar hábito, tarefa ou evento" onClick={() => setNewOpen(true)} />
      <NewItemSheet open={newOpen} onClose={() => setNewOpen(false)} date={date} />
      <DaySheet
        item={sheetItem}
        entry={sheetItem ? entryOf(sheetItem, date) : undefined}
        date={sheetItem ? entryDateFor(sheetItem, date) : date}
        onClose={() => setSheetItemId(null)}
      />
      <DayNoteSheet open={noteOpen} onClose={() => setNoteOpen(false)} date={date} initial={note?.text ?? ''} />
      <Sheet open={calOpen} onClose={() => setCalOpen(false)} title="Ir para data">
        <MonthCalendar
          month={calMonth}
          onMonthChange={setCalMonth}
          firstDay={settings.firstDay}
          today={today}
          selected={date}
          onSelect={(d) => {
            setDate(d);
            setCalOpen(false);
          }}
          info={(d) => ({
            state: completeDay(d) ? 'done' : null,
            note: monthNotes?.some((n) => n.id === d),
          })}
        />
        <button
          type="button"
          className="btn soft block mt-16"
          onClick={() => {
            setDate(today);
            setCalOpen(false);
          }}
        >
          <Undo2 size={18} aria-hidden="true" /> Ir para hoje
        </button>
      </Sheet>
    </>
  );
}

function DateStrip7(props: {
  date: DateKey;
  setDate: (d: DateKey) => void;
  today: DateKey;
  firstDay: number;
  completeDay: (d: DateKey) => boolean;
}) {
  return (
    <DateStrip
      selected={props.date}
      onSelect={props.setDate}
      today={props.today}
      firstDay={props.firstDay}
      hasDot={(d) => d <= addDays(props.today, 0) && props.completeDay(d)}
    />
  );
}
