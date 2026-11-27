import { Flag, Hourglass, Link2, Menu, Pause, Play, Repeat, RotateCcw, Save, Timer as TimerIcon } from 'lucide-react';
import { useItems } from '../db/hooks';
import {
  configure,
  elapsedMs,
  intervalPhase,
  intervalsTotalSec,
  lap,
  loggableSeconds,
  logToLinkedItem,
  pauseTimer,
  resetTimer,
  setMode,
  startTimer,
  type TimerMode,
  useTick,
  useTimer,
} from '../features/timer';
import { unlockAudio } from '../features/feedback';
import { formatDuration } from '../lib/dates';
import { useCloud } from '../sync/cloud';
import { Field, Header, IconButton, Segmented, Stepper } from '../ui/components';

/** em segundos */
const COUNTDOWN_PRESETS = [30, 60, 5 * 60, 10 * 60, 15 * 60, 25 * 60, 30 * 60, 45 * 60, 60 * 60];
const presetLabel = (sec: number) => (sec < 60 ? `${sec} s` : `${sec / 60} min`);
const INTERVAL_PRESETS = [
  { label: 'Pomodoro 25/5', work: 25 * 60, rest: 5 * 60, rounds: 4 },
  { label: 'Foco 50/10', work: 50 * 60, rest: 10 * 60, rounds: 3 },
  { label: 'HIIT 30s/15s', work: 30, rest: 15, rounds: 8 },
];

export function TimerScreen({ openMenu }: { openMenu: () => void }) {
  const s = useTimer();
  const cloud = useCloud();
  useTick(s.running, 200);
  const items = useItems();
  const linkable = (items ?? []).filter((i) => !i.archived && i.evaluation === 'timer');
  const linked = linkable.find((i) => i.id === s.linkedItemId);

  const el = elapsedMs(s) / 1000;
  const idle = !s.running && el === 0;
  let display = 0;
  let progress = 0;
  let phaseText = '';
  let rest = false;

  if (s.mode === 'stopwatch') {
    display = el;
    progress = (el % 60) / 60;
    phaseText = s.running ? 'Cronometrando' : el ? 'Pausado' : 'Pronto';
  } else if (s.mode === 'countdown') {
    display = Math.max(0, s.countdownSec - el);
    progress = s.countdownSec ? Math.min(1, el / s.countdownSec) : 0;
    phaseText = s.finished ? 'Concluído' : s.running ? 'Em andamento' : el ? 'Pausado' : formatDuration(s.countdownSec, { compact: true });
  } else {
    const p = intervalPhase(s, el);
    display = p.remainingSec;
    progress = p.phaseSec ? 1 - p.remainingSec / p.phaseSec : 0;
    rest = p.phase === 'rest';
    phaseText = p.done ? 'Concluído' : `Rodada ${p.round}/${s.rounds} · ${rest ? 'Descanso' : 'Foco'}`;
  }

  const R = 46;
  const C = 2 * Math.PI * R;
  const logSecs = Math.round(loggableSeconds(s));

  return (
    <>
      <Header left={<IconButton icon={Menu} label="Abrir menu" onClick={openMenu} />} title="Timer" />
      <Segmented<TimerMode>
        label="Modo do timer"
        value={s.mode}
        onChange={setMode}
        options={[
          { value: 'stopwatch', label: 'Cronômetro', icon: TimerIcon },
          { value: 'countdown', label: 'Regressivo', icon: Hourglass },
          { value: 'intervals', label: 'Intervalos', icon: Repeat },
        ]}
      />

      <div className="timer-face" role="timer" aria-live="off" aria-label={`${formatDuration(display)}, ${phaseText}`}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle className="track" cx="50" cy="50" r={R} fill="none" strokeWidth="5" />
          <circle
            className={`fill ${rest ? 'rest' : ''}`}
            cx="50"
            cy="50"
            r={R}
            fill="none"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - progress)}
          />
        </svg>
        <div>
          <div className="timer-time">{formatDuration(display)}</div>
          <div className="timer-phase">{phaseText}</div>
          {linked && (
            <div className="timer-phase small" style={{ marginTop: 4 }}>
              <Link2 size={14} aria-hidden="true" /> {linked.name}
            </div>
          )}
        </div>
      </div>

      <div className="timer-controls">
        <button type="button" className="timer-side-btn" aria-label="Zerar" title="Zerar" onClick={resetTimer} disabled={idle}>
          <RotateCcw size={24} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="timer-main-btn"
          aria-label={s.running ? 'Pausar' : 'Iniciar'}
          onClick={() => {
            unlockAudio();
            if (s.running) pauseTimer();
            else startTimer();
          }}
        >
          {s.running ? <Pause size={36} fill="currentColor" aria-hidden="true" /> : <Play size={36} fill="currentColor" aria-hidden="true" />}
        </button>
        {s.mode === 'stopwatch' ? (
          <button type="button" className="timer-side-btn" aria-label="Marcar volta" title="Volta" onClick={lap} disabled={!s.running}>
            <Flag size={24} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            className="timer-side-btn"
            aria-label="Salvar tempo no hábito"
            title="Salvar no hábito"
            disabled={!linked || logSecs < 1 || s.running}
            onClick={async () => {
              if (await logToLinkedItem()) resetTimer();
            }}
          >
            <Save size={24} aria-hidden="true" />
          </button>
        )}
      </div>

      {s.mode !== 'stopwatch' && (
        <p className="tiny muted center" style={{ margin: '0 8px 8px' }} aria-live="polite">
          {s.running && s.pushScheduled
            ? '🔔 Aviso agendado: chega na hora certa mesmo com o app fechado.'
            : cloud.user && cloud.plan === 'premium' && cloud.pushEnabled
              ? 'Ao iniciar, o aviso do fim fica agendado na nuvem.'
              : cloud.user && cloud.plan === 'premium'
                ? 'Para ser avisado com o app fechado, ative “Lembretes com o app fechado” em Configurações.'
                : 'Deixe o Routy aberto para ouvir o fim do timer.'}
        </p>
      )}

      {s.mode === 'stopwatch' && linked && !s.running && el > 0 && (
        <button
          type="button"
          className="btn primary block"
          onClick={async () => {
            if (await logToLinkedItem()) resetTimer();
          }}
        >
          <Save size={18} aria-hidden="true" /> Salvar {formatDuration(logSecs, { compact: true })} em “{linked.name}”
        </button>
      )}

      {s.mode === 'stopwatch' && s.laps.length > 0 && (
        <section className="section card" aria-label="Voltas">
          <ol className="stack" style={{ margin: 0, paddingLeft: 20 }}>
            {s.laps.map((l, i) => (
              <li key={i} className="row-flex">
                <span className="grow bold">Volta {i + 1}</span>
                <span className="muted" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  +{formatDuration((l - (s.laps[i - 1] ?? 0)) / 1000)}
                </span>
                <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatDuration(l / 1000)}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {s.mode === 'countdown' && idle && (
        <section className="section form-card" aria-label="Configurar contagem regressiva">
          <div className="presets" role="group" aria-label="Atalhos de tempo">
            {COUNTDOWN_PRESETS.map((sec) => (
              <button key={sec} type="button" className="chip" aria-pressed={s.countdownSec === sec} onClick={() => configure({ countdownSec: sec })}>
                {presetLabel(sec)}
              </button>
            ))}
          </div>
          <Field label="Minutos" htmlFor="cd-min">
            <Stepper
              id="cd-min"
              label="minutos"
              value={Math.floor(s.countdownSec / 60)}
              min={0}
              max={600}
              onChange={(m) => configure({ countdownSec: Math.max(1, Math.round(m) * 60 + (s.countdownSec % 60)) })}
            />
          </Field>
          <Field label="Segundos" htmlFor="cd-sec">
            <Stepper
              id="cd-sec"
              label="segundos"
              value={s.countdownSec % 60}
              min={0}
              max={59}
              step={5}
              onChange={(sec) => configure({ countdownSec: Math.max(1, Math.floor(s.countdownSec / 60) * 60 + Math.round(sec)) })}
            />
          </Field>
        </section>
      )}

      {s.mode === 'intervals' && idle && (
        <section className="section form-card" aria-label="Configurar intervalos">
          <div className="presets" role="group" aria-label="Modelos">
            {INTERVAL_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="chip"
                aria-pressed={s.workSec === p.work && s.restSec === p.rest && s.rounds === p.rounds}
                onClick={() => configure({ workSec: p.work, restSec: p.rest, rounds: p.rounds })}
              >
                {p.label}
              </button>
            ))}
          </div>
          <Field label="Foco (segundos)" htmlFor="iv-work">
            <Stepper id="iv-work" label="segundos de foco" value={s.workSec} min={5} step={s.workSec >= 120 ? 60 : 5} onChange={(v) => configure({ workSec: Math.max(5, Math.round(v)) })} />
          </Field>
          <Field label="Descanso (segundos)" htmlFor="iv-rest">
            <Stepper id="iv-rest" label="segundos de descanso" value={s.restSec} min={0} step={s.restSec >= 120 ? 60 : 5} onChange={(v) => configure({ restSec: Math.max(0, Math.round(v)) })} />
          </Field>
          <Field label="Rodadas" htmlFor="iv-rounds">
            <Stepper id="iv-rounds" label="rodadas" value={s.rounds} min={1} max={50} onChange={(v) => configure({ rounds: Math.max(1, Math.round(v)) })} />
          </Field>
          <p className="small muted">
            Total: {formatDuration(intervalsTotalSec(s), { compact: true })} · {formatDuration(s.workSec, { compact: true })} de foco e{' '}
            {formatDuration(s.restSec, { compact: true })} de descanso
          </p>
        </section>
      )}

      <section className="section form-card" aria-label="Vincular a um hábito">
        <Field label="Somar o tempo em um hábito" icon={Link2} htmlFor="timer-link">
          <select
            id="timer-link"
            className="select"
            value={s.linkedItemId ?? ''}
            onChange={(e) => configure({ linkedItemId: e.target.value || null })}
          >
            <option value="">Nenhum</option>
            {linkable.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
        </Field>
        <p className="small muted">
          {linkable.length
            ? 'Ao terminar, o tempo é registrado no dia de hoje do hábito escolhido.'
            : 'Crie um hábito do tipo “Tempo” para registrar automaticamente o que você cronometrar.'}
        </p>
      </section>
    </>
  );
}
