import { CalendarCheck, Flame, Menu, Percent, Sparkles, Star, Trophy } from 'lucide-react';
import { type CSSProperties, useMemo, useState } from 'react';
import { useItems } from '../db/hooks';
import type { Item } from '../db/types';
import { computeStats, isScheduled, isSuccess, streakUnitLabel } from '../domain/schedule';
import { type DateKey, addDays, dayMonth, fullDate, startOfWeek, weekdayShort } from '../lib/dates';
import { navigate } from '../lib/router';
import { useSettings } from '../lib/settings';
import { useToday } from '../lib/useToday';
import { Empty, Header, IconButton, Segmented, Tile } from '../ui/components';
import { colorHex } from '../ui/palette';
import { useEntryIndex } from './Today';

type Range = 7 | 30;

export function StatsScreen({ openMenu }: { openMenu: () => void }) {
  const today = useToday();
  const { firstDay } = useSettings();
  const items = useItems();
  const index = useEntryIndex();
  const [range, setRange] = useState<Range>(7);

  const tracked = useMemo(
    () => (items ?? []).filter((i) => !i.archived && i.frequency.type !== 'once' && i.frequency.type !== 'perPeriod'),
    [items],
  );
  const habits = (items ?? []).filter((i) => i.kind === 'habit' && !i.archived);

  const dayRate = (d: DateKey) => {
    const due = tracked.filter((i) => isScheduled(i, d));
    if (!due.length) return null;
    const ok = due.filter((i) => {
      const e = index.get(i.id)?.get(d);
      return isSuccess(i, e) || e?.status === 'skip';
    }).length;
    return ok / due.length;
  };

  const days = Array.from({ length: range }, (_, i) => addDays(today, i - range + 1));
  const rates = days.map((d) => ({ d, r: dayRate(d) }));
  const valid = rates.filter((x) => x.r !== null) as { d: DateKey; r: number }[];
  const avg = valid.length ? valid.reduce((a, b) => a + b.r, 0) / valid.length : 0;
  const perfect = valid.filter((x) => x.r === 1).length;

  const stats = habits
    .map((h) => ({ h, s: computeStats(h, index.get(h.id) ?? new Map(), today, firstDay) }))
    .sort((a, b) => b.s.current - a.s.current || b.s.score - a.s.score);
  const totalDone = stats.reduce((a, b) => a + b.s.total, 0);
  const bestEver = stats.reduce<{ h: Item; n: number } | null>((acc, x) => (!acc || x.s.best > acc.n ? { h: x.h, n: x.s.best } : acc), null);

  // mapa de calor das últimas 16 semanas
  const heatStart = startOfWeek(addDays(today, -7 * 15), firstDay);
  const heat = Array.from({ length: 16 * 7 }, (_, i) => addDays(heatStart, i));

  if (items && items.length === 0) {
    return (
      <>
        <Header title="Estatísticas" left={<IconButton icon={Menu} label="Abrir menu" onClick={openMenu} />} />
        <Empty icon={Sparkles} title="Sem dados ainda" text="Crie hábitos e marque seus dias para ver sua evolução aqui." />
      </>
    );
  }

  return (
    <>
      <Header title="Estatísticas" left={<IconButton icon={Menu} label="Abrir menu" onClick={openMenu} />} />
      <Segmented<Range>
        label="Período"
        value={range}
        onChange={setRange}
        options={[
          { value: 7, label: 'Últimos 7 dias' },
          { value: 30, label: 'Últimos 30 dias' },
        ]}
      />

      <div className="stat-grid four mt-16">
        <div className="stat">
          <span className="l">
            <Percent size={16} aria-hidden="true" /> Taxa de conclusão
          </span>
          <span className="v">{Math.round(avg * 100)}%</span>
        </div>
        <div className="stat">
          <span className="l">
            <Star size={16} color="#c79a1a" aria-hidden="true" /> Dias perfeitos
          </span>
          <span className="v">{perfect}</span>
        </div>
        <div className="stat">
          <span className="l">
            <CalendarCheck size={16} aria-hidden="true" /> Total concluído
          </span>
          <span className="v">{totalDone}</span>
        </div>
        <div className="stat">
          <span className="l">
            <Trophy size={16} color="#c79a1a" aria-hidden="true" /> Recorde
          </span>
          <span className="v">{bestEver?.n ?? 0}</span>
          {bestEver && bestEver.n > 0 && <span className="tiny muted">{bestEver.h.name}</span>}
        </div>
      </div>

      <section className="section card" aria-label="Conclusão por dia">
        <h2 className="section-title" style={{ margin: 0 }}>
          Conclusão por dia
        </h2>
        <div
          className="bars"
          role="img"
          aria-label={valid.map((x) => `${dayMonth(x.d)}: ${Math.round(x.r * 100)}%`).join('; ') || 'Sem dados'}
          style={{ gap: range === 30 ? 2 : 6 }}
        >
          {rates.map(({ d, r }) => (
            <div className="bar" key={d}>
              {range === 7 && <span className="bv">{r === null ? '' : `${Math.round(r * 100)}%`}</span>}
              <span className={`col ${r ? '' : 'zero'}`} style={{ height: `${(r ?? 0) * 100}%`, borderRadius: range === 30 ? 4 : undefined }} />
              <span className="bl">{range === 7 ? weekdayShort(d) : Number(d.slice(8)) % 5 === 0 ? Number(d.slice(8)) : ''}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="section card" aria-label="Mapa de constância">
        <h2 className="section-title" style={{ margin: 0 }}>
          Constância · 16 semanas
        </h2>
        <div className="heatmap mt-8" role="img" aria-label="Mapa de calor da taxa de conclusão diária nas últimas 16 semanas">
          {heat.map((d) => {
            const r = d > today ? null : dayRate(d);
            return (
              <i
                key={d}
                title={`${fullDate(d)}: ${r === null ? 'sem itens' : Math.round(r * 100) + '%'}`}
                style={r ? { background: `color-mix(in srgb, var(--accent) ${Math.round(20 + r * 80)}%, var(--surface-2))` } : undefined}
              />
            );
          })}
        </div>
        <div className="cal-legend" aria-hidden="true">
          <span>Menos</span>
          {[0.15, 0.4, 0.7, 1].map((r) => (
            <i key={r} style={{ background: `color-mix(in srgb, var(--accent) ${Math.round(20 + r * 80)}%, var(--surface-2))` }} />
          ))}
          <span>Mais</span>
        </div>
      </section>

      {stats.length > 0 && (
        <section className="section" aria-label="Sequências por hábito">
          <h2 className="section-title">Sequências</h2>
          <ul className="list">
            {stats.map(({ h, s }) => (
              <li key={h.id}>
                <button type="button" className="item-row" style={{ width: '100%' }} onClick={() => navigate(`/item/${h.id}`)}>
                  <Tile icon={h.icon} color={h.color} />
                  <span className="item-text" style={{ textAlign: 'left' }}>
                    <span className="item-name" style={{ display: 'block' }}>
                      {h.name}
                    </span>
                    <span className="progress-line mt-8" aria-label={`Força ${Math.round(s.score * 100)}%`}>
                      <i style={{ width: `${Math.round(s.score * 100)}%`, background: colorHex(h.color) } as CSSProperties} />
                    </span>
                  </span>
                  <span className="meta streak bold" style={{ flexDirection: 'column', gap: 0, minWidth: 48 }}>
                    <span className="row-flex" style={{ gap: 4 }}>
                      <Flame size={18} aria-hidden="true" />
                      {s.current}
                    </span>
                    <span className="tiny muted">{streakUnitLabel(s.current, s.unit)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
