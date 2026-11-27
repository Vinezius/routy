import {
  CalendarPlus,
  CalendarClock,
  Check,
  ChevronRight,
  Eraser,
  ListChecks,
  NotebookPen,
  Pencil,
  Repeat,
  SkipForward,
  SquareCheckBig,
  Target,
  Timer,
  X,
} from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';
import { resetEntry, saveDayNote, setEntryNote, setStatus, toggleDone, upsertEntry } from '../db/repo';
import type { Entry, Item, ItemKind } from '../db/types';
import { fmtNum, goalLabel, goalTarget, isSuccess } from '../domain/schedule';
import { playDone, toast } from '../features/feedback';
import { configure, setMode } from '../features/timer';
import { type DateKey, fullDate, relativeLabel, todayKey } from '../lib/dates';
import { navigate } from '../lib/router';
import { Field, Stepper, Tile } from './components';
import { ITEM_ICONS } from './icons';
import { COLORS, colorHex } from './palette';
import { Sheet } from './Sheet';
import { AddToCalendarSheet, canAddToCalendar } from './AddToCalendar';

/* ----------------------- O que você quer criar? ---------------------- */

const KINDS: { kind: ItemKind; title: string; text: string; icon: typeof Repeat; color: string }[] = [
  {
    kind: 'habit',
    title: 'Hábito',
    text: 'Algo que você quer repetir e acompanhar com sequências e estatísticas.',
    icon: Repeat,
    color: 'teal',
  },
  {
    kind: 'task',
    title: 'Tarefa',
    text: 'Uma atividade única ou recorrente, sem acompanhamento de sequências.',
    icon: SquareCheckBig,
    color: 'indigo',
  },
  {
    kind: 'event',
    title: 'Evento',
    text: 'Um compromisso com data e horário, como consulta ou reunião.',
    icon: CalendarClock,
    color: 'blue',
  },
];

export function NewItemSheet({ open, onClose, date }: { open: boolean; onClose: () => void; date?: DateKey }) {
  return (
    <Sheet open={open} onClose={onClose} title="Criar novo">
      <div className="stack">
        {KINDS.map((k) => (
          <button
            key={k.kind}
            type="button"
            className="option-card"
            onClick={() => {
              onClose();
              navigate(`/new/${k.kind}${date && date !== todayKey() ? `?date=${date}` : ''}`);
            }}
          >
            <Tile icon={k.icon} color={k.color} />
            <span className="grow">
              <span className="t">{k.title}</span>
              <br />
              <span className="d">{k.text}</span>
            </span>
            <ChevronRight size={20} aria-hidden="true" className="muted" />
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/* ------------------------ Ações do item no dia ----------------------- */

export function DaySheet({
  item,
  entry,
  date,
  onClose,
}: {
  item: Item | null;
  entry?: Entry;
  date: DateKey;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!item} onClose={onClose} title={item?.name ?? ''}>
      {item && <DaySheetBody item={item} entry={entry} date={date} onClose={onClose} />}
    </Sheet>
  );
}

function DaySheetBody({ item, entry, date, onClose }: { item: Item; entry?: Entry; date: DateKey; onClose: () => void }) {
  const [calOpen, setCalOpen] = useState(false);
  const live = entry && !entry.deleted ? entry : undefined;
  const isTimer = item.evaluation === 'timer';
  const [value, setValue] = useState<number>(live ? (isTimer ? Math.round(live.value / 60) : live.value) : 0);
  const [note, setNote] = useState(live?.note ?? '');
  const success = isSuccess(item, live);
  const goal = goalLabel(item);

  useEffect(() => {
    setValue(live ? (isTimer ? Math.round(live.value / 60) : live.value) : 0);
    // sincroniza só quando o valor salvo muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live?.value]);

  const saveValue = async () => {
    const stored = isTimer ? value * 60 : value;
    const next = await upsertEntry(item, date, { value: stored, status: null, note: note.trim() || undefined });
    if (isSuccess(item, next)) playDone();
    onClose();
  };

  const saveNoteOnly = async () => {
    if ((live?.note ?? '') !== note.trim()) await setEntryNote(item, date, note);
  };

  const quick = item.evaluation === 'numeric' ? [1, 5, 10] : [5, 15, 30];

  return (
    <div className="stack">
      <div className="row-flex">
        <Tile icon={item.icon} color={item.color} />
        <div className="grow">
          <div className="bold">{relativeLabel(date)}</div>
          <div className="small muted">
            {fullDate(date)}
            {goal ? ` · ${goal}` : ''}
          </div>
        </div>
      </div>

      {item.evaluation === 'boolean' && (
        <button
          type="button"
          className={`btn lg block ${success ? 'soft' : 'primary'}`}
          onClick={async () => {
            await saveNoteOnly();
            await toggleDone(item, date, live);
            if (!success) playDone();
            onClose();
          }}
        >
          {success ? <Eraser size={20} aria-hidden="true" /> : <Check size={22} aria-hidden="true" />}
          {success ? 'Desmarcar' : 'Marcar como feito'}
        </button>
      )}

      {(item.evaluation === 'numeric' || isTimer) && (
        <div className="form-card" style={{ boxShadow: 'none', background: 'var(--surface-2)' }}>
          <Field label={isTimer ? 'Tempo (minutos)' : `Quantidade${item.goal?.unit ? ` (${item.goal.unit})` : ''}`} htmlFor="day-value">
            <Stepper
              id="day-value"
              value={value}
              onChange={setValue}
              label={isTimer ? 'minutos' : 'quantidade'}
              unit={isTimer ? 'min' : item.goal?.unit}
            />
          </Field>
          <div className="chips wrap" role="group" aria-label="Adicionar rápido">
            {quick.map((q) => (
              <button key={q} type="button" className="chip" onClick={() => setValue((v) => +(v + q).toFixed(2))}>
                +{q}
                {isTimer ? ' min' : ''}
              </button>
            ))}
            {item.goal && item.goal.op !== 'atMost' && (
              <button
                type="button"
                className="chip"
                onClick={() => setValue(isTimer ? goalTarget(item) / 60 : goalTarget(item))}
              >
                <Target size={16} aria-hidden="true" /> Meta ({fmtNum(item.goal.target)})
              </button>
            )}
          </div>
          <div className="row-flex">
            {isTimer && (
              <button
                type="button"
                className="btn soft grow"
                onClick={() => {
                  setMode('countdown');
                  configure({ linkedItemId: item.id, countdownSec: Math.max(60, (item.goal?.target ?? 25) * 60) });
                  onClose();
                  navigate('/timer');
                }}
              >
                <Timer size={18} aria-hidden="true" /> Abrir timer
              </button>
            )}
            <button type="button" className="btn primary grow" onClick={saveValue}>
              <Check size={20} aria-hidden="true" /> Salvar
            </button>
          </div>
        </div>
      )}

      {item.evaluation === 'checklist' && (
        <div className="settings-group" role="group" aria-label="Checklist">
          {(item.checklist ?? []).map((c) => {
            const on = live?.checks?.includes(c.id) ?? false;
            return (
              <button
                key={c.id}
                type="button"
                role="checkbox"
                aria-checked={on}
                className="settings-row"
                onClick={async () => {
                  const cur = new Set(live?.checks ?? []);
                  if (on) cur.delete(c.id);
                  else cur.add(c.id);
                  const next = await upsertEntry(item, date, { checks: [...cur], status: null });
                  if (!success && isSuccess(item, next)) playDone();
                }}
              >
                <span
                  className="tile sm"
                  style={{ '--c': on ? colorHex(item.color) : 'var(--muted-icon)' } as CSSProperties}
                  aria-hidden="true"
                >
                  {on ? <Check size={18} strokeWidth={3} /> : <ListChecks size={16} />}
                </span>
                <span className="t grow" style={{ textDecoration: on ? 'line-through' : undefined }}>
                  {c.text}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="chips wrap" role="group" aria-label="Outras ações">
        <button
          type="button"
          className="chip"
          aria-pressed={live?.status === 'skip'}
          onClick={async () => {
            await setStatus(item, date, live?.status === 'skip' ? null : 'skip');
            toast(live?.status === 'skip' ? 'Dia reativado' : 'Dia pulado: a sequência não quebra');
            onClose();
          }}
        >
          <SkipForward size={16} aria-hidden="true" /> Pular dia
        </button>
        <button
          type="button"
          className="chip"
          aria-pressed={live?.status === 'fail'}
          onClick={async () => {
            await setStatus(item, date, live?.status === 'fail' ? null : 'fail');
            onClose();
          }}
        >
          <X size={16} aria-hidden="true" /> Não consegui
        </button>
        {live && (live.value > 0 || live.status || live.checks?.length) ? (
          <button
            type="button"
            className="chip"
            onClick={async () => {
              await resetEntry(item, date);
              onClose();
            }}
          >
            <Eraser size={16} aria-hidden="true" /> Limpar dia
          </button>
        ) : null}
        {canAddToCalendar(item) && (
          <button type="button" className="chip" onClick={() => setCalOpen(true)}>
            <CalendarPlus size={16} aria-hidden="true" /> Adicionar à agenda
          </button>
        )}
      </div>
      <AddToCalendarSheet item={calOpen ? item : null} onClose={() => setCalOpen(false)} />

      <Field label="Nota do dia" icon={NotebookPen} htmlFor="entry-note">
        <textarea
          id="entry-note"
          className="textarea"
          placeholder="Como foi? (opcional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={saveNoteOnly}
        />
      </Field>

      <div className="row-flex">
        <button
          type="button"
          className="btn grow"
          onClick={async () => {
            await saveNoteOnly();
            onClose();
            navigate(`/edit/${item.id}`);
          }}
        >
          <Pencil size={18} aria-hidden="true" /> Editar
        </button>
        <button
          type="button"
          className="btn soft grow"
          onClick={async () => {
            await saveNoteOnly();
            onClose();
            navigate(`/item/${item.id}`);
          }}
        >
          Detalhes <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/* ---------------------------- Nota do dia ---------------------------- */

export function DayNoteSheet({
  open,
  onClose,
  date,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  date: DateKey;
  initial: string;
}) {
  const [text, setText] = useState(initial);
  useEffect(() => setText(initial), [initial, open]);
  return (
    <Sheet open={open} onClose={onClose} title={`Nota · ${relativeLabel(date)}`}>
      <div className="stack">
        <label className="sr-only" htmlFor="day-note">
          Nota do dia
        </label>
        <textarea
          id="day-note"
          className="textarea"
          style={{ minHeight: 180 }}
          placeholder="Escreva algo sobre o seu dia…"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          type="button"
          className="btn primary lg block"
          onClick={async () => {
            await saveDayNote(date, text);
            onClose();
          }}
        >
          <Check size={20} aria-hidden="true" /> Salvar nota
        </button>
      </div>
    </Sheet>
  );
}

/* ------------------------- Ícone e cor ------------------------------- */

export function IconColorSheet({
  open,
  onClose,
  icon,
  color,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  icon: string;
  color: string;
  onChange: (icon: string, color: string) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Ícone e cor">
      <div className="stack">
        <div className="color-grid" role="group" aria-label="Cor">
          {COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              style={{ '--c': c.hex } as CSSProperties}
              aria-pressed={c.id === color}
              aria-label={c.label}
              title={c.label}
              onClick={() => onChange(icon, c.id)}
            >
              {c.id === color && <Check size={20} strokeWidth={3} aria-hidden="true" />}
            </button>
          ))}
        </div>
        <div className="icon-grid mt-8" role="group" aria-label="Ícone">
          {Object.entries(ITEM_ICONS).map(([key, Icon]) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === icon}
              aria-label={`Ícone ${key}`}
              onClick={() => onChange(key, color)}
              style={key === icon ? { background: colorHex(color) } : undefined}
            >
              <Icon size={24} aria-hidden="true" />
            </button>
          ))}
        </div>
        <button type="button" className="btn primary lg block mt-8" onClick={onClose}>
          Pronto
        </button>
      </div>
    </Sheet>
  );
}
