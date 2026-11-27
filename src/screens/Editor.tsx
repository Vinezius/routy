import {
  Bell,
  BellRing,
  CalendarDays,
  CalendarRange,
  Check,
  Clock,
  Flag,
  Hash,
  ListChecks,
  NotebookPen,
  Plus,
  Repeat,
  Shapes,
  Target,
  Timer,
  ToggleLeft,
  Trash,
  X,
} from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';
import { useCategories, useItem } from '../db/hooks';
import { newItem, saveItem } from '../db/repo';
import type { Evaluation, Frequency, GoalOp, Item, ItemKind, Priority, Reminder } from '../db/types';
import { toast } from '../features/feedback';
import { isIOS, isStandalone, type NotifySupport, notifySupport, requestNotifyPermission } from '../features/notify';
import { enablePush, useCloud } from '../sync/cloud';
import { nowMinutes, relativeLabel, timeToMinutes, todayKey, weekdayInitials } from '../lib/dates';
import { isScheduled } from '../domain/schedule';
import { goBack } from '../lib/router';
import { useSettings } from '../lib/settings';
import { uid } from '../lib/store';
import { Empty, Field, Header, IconButton, Segmented, Stepper, SwitchRow, Tile } from '../ui/components';
import { colorHex } from '../ui/palette';
import { IconColorSheet } from '../ui/sheets';

const KIND_TITLES: Record<ItemKind, [string, string]> = {
  habit: ['Novo hábito', 'Editar hábito'],
  task: ['Nova tarefa', 'Editar tarefa'],
  event: ['Novo evento', 'Editar evento'],
};

export function EditorScreen({ kind, id, date }: { kind?: ItemKind; id?: string; date?: string }) {
  const existing = useItem(id);
  if (id) {
    if (existing === undefined) return null; // carregando
    if (existing === null || existing.deleted)
      return (
        <>
          <Header title="Não encontrado" back="/today" />
          <Empty title="Este item não existe mais" />
        </>
      );
    return <EditorForm key={existing.id} initial={existing} isNew={false} />;
  }
  const k = kind ?? 'habit';
  const start = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayKey();
  return <EditorForm key={k} initial={newItem(k, { startDate: start })} isNew />;
}

const EVALUATIONS: { value: Evaluation; title: string; text: string; icon: typeof ToggleLeft }[] = [
  { value: 'boolean', title: 'Sim ou não', text: 'Fiz ou não fiz hoje', icon: ToggleLeft },
  { value: 'numeric', title: 'Quantidade', text: 'Ex.: 8 copos, 20 páginas', icon: Hash },
  { value: 'timer', title: 'Tempo', text: 'Ex.: 30 min de leitura', icon: Timer },
  { value: 'checklist', title: 'Checklist', text: 'Lista de subitens', icon: ListChecks },
];

type FreqType = Frequency['type'];

const UNIT_SUGGESTIONS = ['copos', 'páginas', 'km', 'passos', 'vezes', 'ml', 'reais', 'exercícios'];

function EditorForm({ initial, isNew }: { initial: Item; isNew: boolean }) {
  const [d, setD] = useState<Item>(initial);
  const [pickIcon, setPickIcon] = useState(false);
  const [hasEnd, setHasEnd] = useState(!!initial.endDate);
  const [notify, setNotify] = useState<NotifySupport>(notifySupport());
  const [pushBusy, setPushBusy] = useState(false);
  const cloud = useCloud();
  const categories = useCategories();
  const { firstDay } = useSettings();
  const set = (p: Partial<Item>) => setD((x) => ({ ...x, ...p }));

  // Ao escolher categoria num item novo, herda ícone/cor (como no HabitNow)
  const chooseCategory = (catId: string | null) => {
    const cat = categories?.find((c) => c.id === catId);
    if (isNew && cat && d.icon === initial.icon && d.color === initial.color) set({ categoryId: catId, icon: cat.icon, color: cat.color });
    else set({ categoryId: catId });
  };

  useEffect(() => {
    if (isNew) document.getElementById('item-name')?.focus({ preventScroll: true });
  }, [isNew]);

  const f = d.frequency;
  const allowedEvals = d.kind === 'habit' ? EVALUATIONS : d.kind === 'task' ? EVALUATIONS.filter((e) => e.value === 'boolean' || e.value === 'checklist') : [];

  const setEval = (evaluation: Evaluation) => {
    const p: Partial<Item> = { evaluation };
    if (evaluation === 'numeric' && (!d.goal || d.evaluation !== 'numeric')) p.goal = { op: 'atLeast', target: 1, unit: '' };
    if (evaluation === 'timer' && (!d.goal || d.evaluation !== 'timer')) p.goal = { op: 'atLeast', target: 30 };
    if (evaluation === 'checklist' && !d.checklist?.length) p.checklist = [{ id: uid(), text: '' }];
    set(p);
  };

  const setFreqType = (t: FreqType) => {
    const today = new Date();
    const map: Record<FreqType, Frequency> = {
      once: { type: 'once' },
      daily: { type: 'daily' },
      weekDays: { type: 'weekDays', days: f.type === 'weekDays' ? f.days : [1, 2, 3, 4, 5] },
      monthDays: { type: 'monthDays', days: f.type === 'monthDays' ? f.days : [today.getDate()] },
      interval: { type: 'interval', every: f.type === 'interval' ? f.every : 2 },
      perPeriod: { type: 'perPeriod', times: f.type === 'perPeriod' ? f.times : 3, period: f.type === 'perPeriod' ? f.period : 'week' },
    };
    set({ frequency: map[t] });
  };

  const toggleIn = (arr: number[], v: number) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v].sort((a, b) => a - b));

  const errors: string[] = [];
  if (!d.name.trim()) errors.push('Dê um nome');
  if (f.type === 'weekDays' && !f.days.length) errors.push('Escolha ao menos um dia da semana');
  if (f.type === 'monthDays' && !f.days.length) errors.push('Escolha ao menos um dia do mês');
  if ((d.evaluation === 'numeric' || d.evaluation === 'timer') && d.goal && d.goal.op !== 'atMost' && d.goal.target <= 0)
    errors.push('A meta precisa ser maior que zero');
  if (d.evaluation === 'checklist' && !(d.checklist ?? []).some((c) => c.text.trim())) errors.push('Adicione itens ao checklist');
  if (hasEnd && d.endDate && d.endDate < d.startDate) errors.push('A data final é antes do início');

  const save = async () => {
    if (errors.length) {
      toast(errors[0]);
      return;
    }
    const clean: Item = {
      ...d,
      name: d.name.trim(),
      description: d.description?.trim(),
      endDate: hasEnd && f.type !== 'once' ? d.endDate || null : null,
      checklist: d.evaluation === 'checklist' ? (d.checklist ?? []).filter((c) => c.text.trim()) : d.checklist,
      reminders: d.reminders.map((r) => ({ ...r, mode: 'notification' as const })),
      goal: d.evaluation === 'numeric' || d.evaluation === 'timer' ? d.goal : undefined,
    };
    await saveItem(clean);
    toast(isNew ? `“${clean.name}” criado` : 'Alterações salvas');
    goBack(d.kind === 'habit' ? '/habits' : d.kind === 'task' ? '/tasks' : '/today');
  };

  const addReminder = async () => {
    const r: Reminder = { id: uid(), time: d.time || suggestedReminderTime(d), mode: 'notification' };
    set({ reminders: [...d.reminders, r] });
    if (notify === 'default') setNotify(await requestNotifyPermission());
  };
  const updReminder = (id: string, p: Partial<Reminder>) =>
    set({ reminders: d.reminders.map((r) => (r.id === id ? { ...r, ...p } : r)) });

  const freqOptions: { value: FreqType; label: string }[] = [
    ...(d.kind !== 'habit' ? [{ value: 'once' as FreqType, label: 'Não repete' }] : []),
    { value: 'daily', label: 'Todo dia' },
    { value: 'weekDays', label: 'Dias da semana' },
    { value: 'perPeriod', label: 'Vezes por semana/mês' },
    { value: 'monthDays', label: 'Dias do mês' },
    { value: 'interval', label: 'A cada X dias' },
  ];

  return (
    <>
      <Header title={KIND_TITLES[d.kind][isNew ? 0 : 1]} back={d.kind === 'habit' ? '/habits' : '/tasks'} />

      <div className="stack">
        {/* Nome, ícone e cor */}
        <div className="form-card">
          <div className="row-flex">
            <button type="button" className="tile-btn" onClick={() => setPickIcon(true)} aria-label="Escolher ícone e cor">
              <Tile icon={d.icon} color={d.color} size="lg" />
            </button>
            <div className="grow">
              <label className="sr-only" htmlFor="item-name">
                Nome
              </label>
              <input
                id="item-name"
                className="input big"
                placeholder={d.kind === 'habit' ? 'Ex.: Beber água' : d.kind === 'task' ? 'Ex.: Pagar conta de luz' : 'Ex.: Consulta no dentista'}
                value={d.name}
                maxLength={80}
                onChange={(e) => set({ name: e.target.value })}
                enterKeyHint="done"
                autoComplete="off"
              />
            </div>
          </div>
          <Field label="Descrição (opcional)" icon={NotebookPen} htmlFor="item-desc">
            <textarea
              id="item-desc"
              className="textarea"
              style={{ minHeight: 64 }}
              value={d.description ?? ''}
              onChange={(e) => set({ description: e.target.value })}
              placeholder="Por que isso é importante para você?"
            />
          </Field>
        </div>

        {/* Categoria */}
        <div className="form-card">
          <span className="label">
            <Shapes size={16} aria-hidden="true" /> Categoria
          </span>
          <div className="chips" role="radiogroup" aria-label="Categoria">
            <button type="button" role="radio" className="chip" aria-checked={!d.categoryId} onClick={() => chooseCategory(null)}>
              Nenhuma
            </button>
            {(categories ?? []).map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                className="chip"
                aria-checked={d.categoryId === c.id}
                onClick={() => chooseCategory(c.id)}
                style={{ '--c': colorHex(c.color) } as CSSProperties}
              >
                <span className="dot" aria-hidden="true" /> {c.name}
              </button>
            ))}
          </div>
        </div>

        {/* Avaliação */}
        {allowedEvals.length > 1 && (
          <div className="form-card">
            <span className="label" id="eval-label">
              <Target size={16} aria-hidden="true" /> Como avaliar o progresso?
            </span>
            <div className="option-grid" role="radiogroup" aria-labelledby="eval-label">
              {allowedEvals.map((e) => {
                const Icon = e.icon;
                return (
                  <button
                    key={e.value}
                    type="button"
                    role="radio"
                    aria-checked={d.evaluation === e.value}
                    className="option-card"
                    onClick={() => setEval(e.value)}
                  >
                    <Icon size={22} aria-hidden="true" />
                    <span>
                      <span className="t">{e.title}</span>
                      <br />
                      <span className="d">{e.text}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            {(d.evaluation === 'numeric' || d.evaluation === 'timer') && d.goal && (
              <>
                <Segmented<GoalOp>
                  label="Tipo de meta"
                  value={d.goal.op}
                  onChange={(op) => set({ goal: { ...d.goal!, op } })}
                  options={[
                    { value: 'atLeast', label: 'Pelo menos' },
                    { value: 'atMost', label: 'No máximo' },
                    { value: 'exactly', label: 'Exatamente' },
                  ]}
                />
                <Field label={d.evaluation === 'timer' ? 'Meta diária (minutos)' : 'Meta diária'} htmlFor="goal-target">
                  <Stepper
                    id="goal-target"
                    label="meta"
                    value={d.goal.target}
                    step={d.evaluation === 'timer' ? 5 : 1}
                    unit={d.evaluation === 'timer' ? 'min' : undefined}
                    onChange={(target) => set({ goal: { ...d.goal!, target } })}
                  />
                </Field>
                {d.evaluation === 'numeric' && (
                  <Field label="Unidade" htmlFor="goal-unit">
                    <input
                      id="goal-unit"
                      className="input"
                      placeholder="Ex.: copos"
                      value={d.goal.unit ?? ''}
                      maxLength={20}
                      onChange={(e) => set({ goal: { ...d.goal!, unit: e.target.value } })}
                    />
                    <div className="chips">
                      {UNIT_SUGGESTIONS.map((u) => (
                        <button key={u} type="button" className="chip" onClick={() => set({ goal: { ...d.goal!, unit: u } })}>
                          {u}
                        </button>
                      ))}
                    </div>
                  </Field>
                )}
              </>
            )}

            {d.evaluation === 'checklist' && (
              <div className="list-editor">
                {(d.checklist ?? []).map((c, i) => (
                  <div className="row-flex" key={c.id}>
                    <input
                      className="input"
                      aria-label={`Item ${i + 1} do checklist`}
                      placeholder={`Item ${i + 1}`}
                      value={c.text}
                      onChange={(e) =>
                        set({ checklist: d.checklist!.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)) })
                      }
                    />
                    <IconButton
                      icon={X}
                      label={`Remover item ${i + 1}`}
                      onClick={() => set({ checklist: d.checklist!.filter((x) => x.id !== c.id) })}
                    />
                  </div>
                ))}
                <button
                  type="button"
                  className="btn soft"
                  onClick={() => set({ checklist: [...(d.checklist ?? []), { id: uid(), text: '' }] })}
                >
                  <Plus size={18} aria-hidden="true" /> Adicionar item
                </button>
                {d.kind === 'habit' && (d.checklist?.length ?? 0) > 1 && (
                  <Field label="Mínimo para contar como feito (0 = todos)" htmlFor="check-min">
                    <Stepper
                      id="check-min"
                      label="mínimo de itens"
                      value={d.checklistMin ?? 0}
                      max={d.checklist?.length ?? 0}
                      onChange={(checklistMin) => set({ checklistMin })}
                    />
                  </Field>
                )}
              </div>
            )}
          </div>
        )}

        {/* Frequência */}
        <div className="form-card">
          <span className="label">
            <Repeat size={16} aria-hidden="true" /> Frequência
          </span>
          <div className="chips wrap" role="radiogroup" aria-label="Frequência">
            {freqOptions.map((o) => (
              <button key={o.value} type="button" role="radio" className="chip" aria-checked={f.type === o.value} onClick={() => setFreqType(o.value)}>
                {o.label}
              </button>
            ))}
          </div>

          {f.type === 'weekDays' && (
            <div className="weekday-picker" role="group" aria-label="Dias da semana">
              {weekdayInitials(firstDay).map((w) => (
                <button
                  key={w.index}
                  type="button"
                  aria-pressed={f.days.includes(w.index)}
                  aria-label={w.long}
                  onClick={() => set({ frequency: { ...f, days: toggleIn(f.days, w.index) } })}
                >
                  {w.short.charAt(0)}
                </button>
              ))}
            </div>
          )}
          {f.type === 'monthDays' && (
            <div className="monthday-picker" role="group" aria-label="Dias do mês">
              {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={f.days.includes(n)}
                  aria-label={`Dia ${n}`}
                  onClick={() => set({ frequency: { ...f, days: toggleIn(f.days, n) } })}
                >
                  {n}
                </button>
              ))}
            </div>
          )}
          {f.type === 'interval' && (
            <Field label="Repetir a cada (dias)" htmlFor="freq-every">
              <Stepper
                id="freq-every"
                label="intervalo em dias"
                value={f.every}
                min={1}
                max={365}
                unit="dias"
                onChange={(every) => set({ frequency: { ...f, every: Math.max(1, Math.round(every)) } })}
              />
            </Field>
          )}
          {f.type === 'perPeriod' && (
            <>
              <Segmented<'week' | 'month'>
                label="Período"
                value={f.period}
                onChange={(period) => set({ frequency: { ...f, period, times: Math.min(f.times, period === 'week' ? 7 : 31) } })}
                options={[
                  { value: 'week', label: 'Por semana' },
                  { value: 'month', label: 'Por mês' },
                ]}
              />
              <Field label="Quantas vezes" htmlFor="freq-times">
                <Stepper
                  id="freq-times"
                  label="vezes por período"
                  value={f.times}
                  min={1}
                  max={f.period === 'week' ? 7 : 31}
                  unit="vezes"
                  onChange={(times) => set({ frequency: { ...f, times: Math.max(1, Math.round(times)) } })}
                />
              </Field>
              <p className="small muted">O item aparece todos os dias até você atingir a meta do período.</p>
            </>
          )}
        </div>

        {/* Datas e horário */}
        <div className="form-card">
          <Field label={f.type === 'once' ? 'Data' : 'Começa em'} icon={CalendarDays} htmlFor="start-date">
            <input
              id="start-date"
              className="input"
              type="date"
              value={d.startDate}
              onChange={(e) => e.target.value && set({ startDate: e.target.value })}
            />
          </Field>
          {f.type !== 'once' && (
            <>
              <SwitchRow
                checked={hasEnd}
                onChange={(v) => {
                  setHasEnd(v);
                  if (v && !d.endDate) set({ endDate: d.startDate });
                }}
                label="Data final"
                description="Encerrar automaticamente em uma data"
                icon={CalendarRange}
              />
              {hasEnd && (
                <Field label="Termina em" htmlFor="end-date">
                  <input
                    id="end-date"
                    className="input"
                    type="date"
                    min={d.startDate}
                    value={d.endDate ?? ''}
                    onChange={(e) => set({ endDate: e.target.value || null })}
                  />
                </Field>
              )}
            </>
          )}
          <Field label={d.kind === 'event' ? 'Horário' : 'Horário (opcional)'} icon={Clock} htmlFor="item-time">
            <div className="row-flex">
              <input
                id="item-time"
                className="input"
                type="time"
                value={d.time ?? ''}
                onChange={(e) => set({ time: e.target.value || null })}
              />
              {d.time && <IconButton icon={X} label="Remover horário" onClick={() => set({ time: null })} />}
            </div>
          </Field>
          {d.kind === 'event' && (
            <Field label="Duração (minutos)" htmlFor="item-duration">
              <Stepper id="item-duration" label="duração" value={d.duration ?? 60} step={15} unit="min" onChange={(duration) => set({ duration })} />
            </Field>
          )}
        </div>

        {/* Lembretes */}
        <div className="form-card">
          <span className="label">
            <Bell size={16} aria-hidden="true" /> Lembretes
          </span>
          {d.reminders.map((r, i) => (
            <div key={r.id} className="reminder-card">
              <div className="row-flex">
                <input
                  className="input grow"
                  type="time"
                  aria-label={`Horário do lembrete ${i + 1}`}
                  value={r.time}
                  onChange={(e) => e.target.value && updReminder(r.id, { time: e.target.value })}
                />
                <IconButton icon={Trash} label={`Remover lembrete ${i + 1}`} onClick={() => set({ reminders: d.reminders.filter((x) => x.id !== r.id) })} />
              </div>
              {/* Modo "alarme" fica oculto por enquanto: no iPhone a web não consegue tocar como despertador. */}
              <span className="tiny muted" aria-live="polite">
                {reminderHint(d, r.time)}
              </span>
            </div>
          ))}
          <button type="button" className="btn soft" onClick={addReminder}>
            <Plus size={18} aria-hidden="true" /> Adicionar lembrete
          </button>
          {d.reminders.length > 0 && cloud.status === 'signedIn' && cloud.plan === 'premium' && !cloud.pushEnabled && (
            <div className="notice small">
              <BellRing size={18} aria-hidden="true" />
              <div className="grow">
                {isIOS() && !isStandalone()
                  ? 'Para receber este aviso com o Routy fechado, instale o app na Tela de Início e ative os lembretes por lá.'
                  : 'Para receber este aviso mesmo com o Routy fechado, ative os lembretes da nuvem neste aparelho.'}
                {!(isIOS() && !isStandalone()) && (
                  <button
                    type="button"
                    className="btn sm primary mt-8"
                    disabled={pushBusy}
                    onClick={async () => {
                      setPushBusy(true);
                      try {
                        await enablePush();
                        setNotify(notifySupport());
                        toast('Prontinho! Vou te lembrar mesmo com o app fechado 🔔');
                      } catch (e) {
                        toast((e as Error).message);
                      } finally {
                        setPushBusy(false);
                      }
                    }}
                  >
                    <BellRing size={16} aria-hidden="true" /> Ativar agora
                  </button>
                )}
              </div>
            </div>
          )}
          {d.reminders.length > 0 && !(cloud.status === 'signedIn' && cloud.plan === 'premium') && (
            <p className="tiny muted">Os avisos aparecem com o Routy aberto ou em uso recente. Com o app fechado, só no Premium.</p>
          )}
          {d.reminders.length > 0 && notify !== 'granted' && !(cloud.plan === 'premium' && !cloud.pushEnabled) && (
            <div className="notice warn small">
              <Bell size={18} aria-hidden="true" />
              <div className="grow">
                {notify === 'needs-install'
                  ? 'No iPhone/iPad, as notificações só funcionam com o Routy instalado: toque em Compartilhar → “Adicionar à Tela de Início”.'
                  : notify === 'denied'
                    ? 'As notificações estão bloqueadas para este site. Libere nas configurações do navegador.'
                    : notify === 'unsupported'
                      ? 'Este navegador não suporta notificações. Os lembretes aparecerão dentro do app.'
                      : 'Permita as notificações para receber os lembretes.'}
                {notify === 'default' && (
                  <button type="button" className="btn sm soft mt-8" onClick={async () => setNotify(await requestNotifyPermission())}>
                    Permitir notificações
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Prioridade */}
        <div className="form-card">
          <span className="label">
            <Flag size={16} aria-hidden="true" /> Prioridade
          </span>
          <Segmented<Priority>
            label="Prioridade"
            value={d.priority}
            onChange={(priority) => set({ priority })}
            options={[
              { value: 0, label: 'Nenhuma' },
              { value: 1, label: 'Baixa' },
              { value: 2, label: 'Média' },
              { value: 3, label: 'Alta' },
            ]}
          />
          <p className="small muted">Itens com prioridade maior aparecem primeiro na lista do dia.</p>
        </div>
      </div>

      <div className="sticky-actions">
        <div>
          <button type="button" className="btn primary lg block" onClick={save} aria-disabled={errors.length > 0}>
            <Check size={22} aria-hidden="true" /> {isNew ? 'Criar' : 'Salvar'}
          </button>
        </div>
      </div>

      <IconColorSheet
        open={pickIcon}
        onClose={() => setPickIcon(false)}
        icon={d.icon}
        color={d.color}
        onChange={(icon, color) => set({ icon, color })}
      />
    </>
  );
}

/** "Hoje, daqui a 2 h 5 min": ajuda a perceber na hora um horário escolhido errado. */
function reminderHint(item: Item, time: string): string {
  const today = todayKey();
  const fmt = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
  if (item.frequency.type === 'once' && item.startDate > today) return `${relativeLabel(item.startDate, today)} às ${time}`;
  if (!isScheduled(item, today)) return `Às ${time}, nos dias programados`;
  const diff = timeToMinutes(time) - nowMinutes();
  if (diff > 0) return `Hoje, daqui a ${fmt(diff)}`;
  if (diff === 0) return 'Agora mesmo';
  return item.frequency.type === 'once' ? 'Esse horário de hoje já passou' : `Hoje já passou · próximo: ${time} no próximo dia programado`;
}

/** Sem horário definido: hoje sugere daqui a ~5 min (arredondado); nos outros casos, 08:00. */
function suggestedReminderTime(item: Item): string {
  if (item.kind === 'habit' || item.startDate !== todayKey()) return '08:00';
  const m = Math.min(23 * 60 + 55, Math.ceil((nowMinutes() + 5) / 5) * 5);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
