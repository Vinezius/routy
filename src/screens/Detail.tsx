import {
  Archive,
  CalendarPlus,
  ArchiveArrowUp,
  CalendarCheck,
  Copy,
  Flame,
  Gauge,
  NotebookPen,
  Pencil,
  Percent,
  Trash,
  Trophy,
} from 'lucide-react';
import { type CSSProperties, useMemo, useState } from 'react';
import { useCategories, useItem, useItemEntries } from '../db/hooks';
import { deleteItem, duplicateItem, setArchived } from '../db/repo';
import { KIND_LABEL } from '../db/types';
import {
  computeStats,
  dayState,
  entriesToMap,
  fmtNum,
  frequencyLabel,
  goalLabel,
  isSuccess,
  streakUnitLabel,
} from '../domain/schedule';
import { toast } from '../features/feedback';
import {
  type DateKey,
  addDays,
  dayMonth,
  fullDate,

  relativeLabel,
  startOfMonth,
  startOfWeek,
} from '../lib/dates';
import { goBack, navigate } from '../lib/router';
import { useSettings } from '../lib/settings';
import { useToday } from '../lib/useToday';
import { MonthCalendar } from '../ui/calendar';
import { Empty, Header, IconButton, ProgressRing, Tile } from '../ui/components';
import { colorHex } from '../ui/palette';
import { DaySheet } from '../ui/sheets';
import { TapButton } from '../ui/TapButton';
import { AddToCalendarSheet, canAddToCalendar } from '../ui/AddToCalendar';

export function DetailScreen({ id }: { id: string }) {
  const item = useItem(id);
  const entries = useItemEntries(id);
  const categories = useCategories();
  const today = useToday();
  const { firstDay } = useSettings();
  const [month, setMonth] = useState(startOfMonth(today));
  const [dayOpen, setDayOpen] = useState<DateKey | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [calOpen, setCalOpen] = useState(false);

  const map = useMemo(() => entriesToMap(entries), [entries]);
  if (item === undefined) return null;
  if (!item || item.deleted)
    return (
      <>
        <Header title="Item" back="/today" />
        <Empty title="Este item não existe mais" />
      </>
    );

  const stats = computeStats(item, map, today, firstDay);
  const cat = categories?.find((c) => c.id === item.categoryId);
  const color = colorHex(item.color);
  const goal = goalLabel(item);
  const isHabit = item.kind === 'habit';

  // 12 semanas de conclusões
  const weekStart = startOfWeek(today, firstDay);
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const s = addDays(weekStart, (i - 11) * 7);
    let n = 0;
    for (let k = 0; k < 7; k++) if (isSuccess(item, map.get(addDays(s, k)))) n++;
    return { s, n };
  });
  const maxWeek = Math.max(1, ...weeks.map((w) => w.n));

  // valores dos últimos 14 dias (quantidade/tempo)
  const showValues = item.evaluation === 'numeric' || item.evaluation === 'timer';
  const days14 = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13)).map((d) => {
    const e = map.get(d);
    const v = e ? (item.evaluation === 'timer' ? e.value / 60 : e.value) : 0;
    return { d, v };
  });
  const maxVal = Math.max(item.goal?.target ?? 1, ...days14.map((x) => x.v), 1);

  const notes = (entries ?? [])
    .filter((e) => e.note)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 12);

  return (
    <>
      <Header
        title={item.name}
        sub={KIND_LABEL[item.kind] + (item.archived ? ' · arquivado' : '')}
        back={isHabit ? '/habits' : '/tasks'}
        right={<IconButton icon={Pencil} label="Editar" onClick={() => navigate(`/edit/${item.id}`)} />}
      />

      <div className="card row-flex" style={{ alignItems: 'flex-start' }}>
        <Tile icon={item.icon} color={item.color} size="lg" />
        <div className="grow">
          <h2>{item.name}</h2>
          <p className="small muted">
            {[cat?.name, frequencyLabel(item, firstDay), goal, item.time].filter(Boolean).join(' · ')}
          </p>
          {item.description && <p className="small mt-8" style={{ whiteSpace: 'pre-wrap' }}>{item.description}</p>}
        </div>
      </div>

      {isHabit && (
        <section className="section" aria-label="Estatísticas">
          <div className="stat-grid four">
            <div className="stat">
              <span className="l">
                <Flame size={16} color="#d9732b" aria-hidden="true" /> Sequência atual
              </span>
              <span className="v">
                {stats.current} <span className="small muted">{streakUnitLabel(stats.current, stats.unit)}</span>
              </span>
            </div>
            <div className="stat">
              <span className="l">
                <Trophy size={16} color="#c79a1a" aria-hidden="true" /> Melhor sequência
              </span>
              <span className="v">
                {stats.best} <span className="small muted">{streakUnitLabel(stats.best, stats.unit)}</span>
              </span>
            </div>
            <div className="stat">
              <span className="l">
                <CalendarCheck size={16} aria-hidden="true" /> Total concluído
              </span>
              <span className="v">{stats.total}</span>
            </div>
            <div className="stat">
              <span className="l">
                <Percent size={16} aria-hidden="true" /> {stats.unit === 'day' ? 'Últimos 30 dias' : 'Últimos períodos'}
              </span>
              <span className="v">{Math.round(stats.rate * 100)}%</span>
            </div>
          </div>
          <div className="card row-flex mt-8">
            <ProgressRing value={stats.score} size={76} stroke={9} color={color} label={`Força do hábito ${Math.round(stats.score * 100)}%`}>
              <b>{Math.round(stats.score * 100)}%</b>
            </ProgressRing>
            <div className="grow">
              <div className="bold row-flex" style={{ gap: 6 }}>
                <Gauge size={18} aria-hidden="true" /> Força do hábito
              </div>
              <p className="small muted">
                Cresce a cada dia cumprido e cai devagar quando você falha. Um dia pulado não conta contra você.
              </p>
            </div>
          </div>
        </section>
      )}

      <section className="section card" aria-label="Calendário">
        <MonthCalendar
          month={month}
          onMonthChange={setMonth}
          firstDay={firstDay}
          today={today}
          onSelect={(d) => setDayOpen(d)}
          info={(d) => {
            const e = map.get(d);
            return { state: dayState(item, e, d, today), color, note: !!e?.note };
          }}
        />
        <div className="cal-legend" aria-hidden="true">
          <span>
            <i style={{ background: color }} /> Feito
          </span>
          <span>
            <i style={{ background: `color-mix(in srgb, ${color} 28%, var(--surface))` }} /> Parcial
          </span>
          <span>
            <i style={{ background: 'var(--surface-2)' }} /> Pulado/pendente
          </span>
          <span>
            <i style={{ background: 'var(--danger)', borderRadius: '50%', width: 8, height: 8 }} /> Não feito
          </span>
        </div>
      </section>

      {isHabit && (
        <section className="section card" aria-label="Conclusões por semana">
          <h2 className="section-title" style={{ margin: 0 }}>
            Conclusões por semana
          </h2>
          <div className="bars" role="img" aria-label={`Últimas 12 semanas: ${weeks.map((w) => w.n).join(', ')}`}>
            {weeks.map((w, i) => (
              <div className="bar" key={w.s} style={{ '--c': color } as CSSProperties}>
                <span className="bv">{w.n || ''}</span>
                <span className={`col ${w.n ? '' : 'zero'}`} style={{ height: `${(w.n / maxWeek) * 100}%` }} />
                <span className="bl">{i % 3 === 2 ? `${Number(w.s.slice(8))}/${Number(w.s.slice(5, 7))}` : ' '}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {showValues && (
        <section className="section card" aria-label="Últimos 14 dias">
          <h2 className="section-title" style={{ margin: 0 }}>
            {item.evaluation === 'timer' ? 'Minutos' : item.goal?.unit || 'Quantidade'} · últimos 14 dias
          </h2>
          <div className="bars" role="img" aria-label={days14.map((x) => `${dayMonth(x.d)}: ${fmtNum(Math.round(x.v))}`).join('; ')}>
            {days14.map((x) => (
              <div className="bar" key={x.d} style={{ '--c': color } as CSSProperties}>
                <span className="bv">{x.v ? fmtNum(Math.round(x.v)) : ''}</span>
                <span className={`col ${x.v ? '' : 'zero'}`} style={{ height: `${(x.v / maxVal) * 100}%` }} />
                <span className="bl">{Number(x.d.slice(8))}</span>
              </div>
            ))}
          </div>
          <p className="tiny muted">
            {dayMonth(days14[0].d)} a {dayMonth(today)} · meta: {goal}
          </p>
        </section>
      )}

      {notes.length > 0 && (
        <section className="section" aria-label="Notas">
          <h2 className="section-title">
            <span className="row-flex" style={{ gap: 6 }}>
              <NotebookPen size={16} aria-hidden="true" /> Notas
            </span>
          </h2>
          <ul className="list">
            {notes.map((n) => (
              <li key={n.id} className="card">
                <div className="small bold muted">{relativeLabel(n.date, today)} · {fullDate(n.date)}</div>
                <p style={{ whiteSpace: 'pre-wrap' }}>{n.note}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="section settings-group" aria-label="Ações">
        {canAddToCalendar(item) && (
          <TapButton className="settings-row" onTap={() => setCalOpen(true)}>
            <Tile icon={CalendarPlus} color="blue" size="sm" />
            <span className="grow">
              <span className="t">Adicionar à agenda</span>
              <span className="d" style={{ display: 'block' }}>
                Google Agenda, iPhone ou Outlook
              </span>
            </span>
          </TapButton>
        )}
        <TapButton
          className="settings-row"
          onTap={async () => {
            await setArchived(item.id, !item.archived);
            toast(item.archived ? 'Restaurado' : 'Arquivado: o histórico continua salvo');
          }}
        >
          <Tile icon={item.archived ? ArchiveArrowUp : Archive} color="slate" size="sm" />
          <span className="grow">
            <span className="t">{item.archived ? 'Desarquivar' : 'Arquivar'}</span>
            <span className="d" style={{ display: 'block' }}>
              {item.archived ? 'Volta a aparecer nos seus dias' : 'Some das listas, mas mantém o histórico'}
            </span>
          </span>
        </TapButton>
        <TapButton
          className="settings-row"
          onTap={async () => {
            const copy = await duplicateItem(item);
            toast('Cópia criada');
            navigate(`/edit/${copy.id}`, { replace: true });
          }}
        >
          <Tile icon={Copy} color="blue" size="sm" />
          <span className="t grow">Duplicar</span>
        </TapButton>
        {confirmDelete ? (
          <div className="settings-row" role="alert">
            <Tile icon={Trash} color="red" size="sm" />
            <span className="grow">
              <span className="t">Excluir “{item.name}” e todo o histórico?</span>
              <span className="d" style={{ display: 'block' }}>
                Isso não pode ser desfeito. Prefira arquivar se quiser guardar o histórico.
              </span>
              <span className="row-flex mt-8">
                <TapButton className="btn sm" onTap={() => setConfirmDelete(false)}>
                  Cancelar
                </TapButton>
                <TapButton
                  className="btn sm danger"
                  onTap={async () => {
                    await deleteItem(item.id);
                    toast('Excluído');
                    goBack(isHabit ? '/habits' : '/tasks');
                  }}
                >
                  Excluir
                </TapButton>
              </span>
            </span>
          </div>
        ) : (
          <TapButton className="settings-row" onTap={() => setConfirmDelete(true)}>
            <Tile icon={Trash} color="red" size="sm" />
            <span className="t grow" style={{ color: 'var(--danger)' }}>
              Excluir
            </span>
          </TapButton>
        )}
      </section>

      <AddToCalendarSheet item={calOpen ? item : null} onClose={() => setCalOpen(false)} />
      <DaySheet item={dayOpen ? item : null} entry={dayOpen ? map.get(dayOpen) : undefined} date={dayOpen ?? today} onClose={() => setDayOpen(null)} />
    </>
  );
}
