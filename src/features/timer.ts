import { useEffect, useState } from 'react';
import { db } from '../db/db';
import { addTime } from '../db/repo';
import { formatDuration, todayKey } from '../lib/dates';
import { settingsStore } from '../lib/settings';
import { createStore, safeStorage, uid, useStore } from '../lib/store';
import { cancelTimerPush, scheduleTimerPush, type TimerPushEvent } from '../sync/cloud';
import { playChime, playDone, toast, vibrate } from './feedback';
import { showSystemNotification } from './notify';

export type TimerMode = 'stopwatch' | 'countdown' | 'intervals';

export interface TimerState {
  mode: TimerMode;
  running: boolean;
  /** quando foi retomado pela última vez (ms epoch) */
  startedAt: number | null;
  /** tempo acumulado antes do último "play" (ms) */
  elapsedBefore: number;
  countdownSec: number;
  workSec: number;
  restSec: number;
  rounds: number;
  linkedItemId: string | null;
  finished: boolean;
  laps: number[];
  /** fase anunciada por último (para tocar som só na transição) */
  lastPhaseKey: string | null;
  /** id do agendamento na nuvem (avisos com o app fechado) */
  pushRunId?: string | null;
  /** avisos deste timer estão agendados na nuvem */
  pushScheduled?: boolean;
}

const KEY = 'routy.timer';
const DEFAULT: TimerState = {
  mode: 'countdown',
  running: false,
  startedAt: null,
  elapsedBefore: 0,
  countdownSec: 25 * 60,
  workSec: 25 * 60,
  restSec: 5 * 60,
  rounds: 4,
  linkedItemId: null,
  finished: false,
  laps: [],
  lastPhaseKey: null,
  pushRunId: null,
  pushScheduled: false,
};

export const timerStore = createStore<TimerState>(safeStorage.get(KEY, DEFAULT));
timerStore.subscribe(() => safeStorage.set(KEY, timerStore.get()));
export const useTimer = () => useStore(timerStore);

const patch = (p: Partial<TimerState>) => timerStore.set((s) => ({ ...s, ...p }));

export function elapsedMs(s: TimerState, now = Date.now()) {
  return s.elapsedBefore + (s.running && s.startedAt ? now - s.startedAt : 0);
}

export function intervalsTotalSec(s: TimerState) {
  return s.rounds * s.workSec + Math.max(0, s.rounds - 1) * s.restSec;
}

export interface IntervalPhase {
  round: number;
  phase: 'work' | 'rest';
  remainingSec: number;
  phaseSec: number;
  done: boolean;
  workDoneSec: number;
}

export function intervalPhase(s: TimerState, elapsedSec: number): IntervalPhase {
  let t = elapsedSec;
  let workDone = 0;
  for (let r = 1; r <= s.rounds; r++) {
    if (t < s.workSec) {
      return { round: r, phase: 'work', remainingSec: s.workSec - t, phaseSec: s.workSec, done: false, workDoneSec: workDone + t };
    }
    t -= s.workSec;
    workDone += s.workSec;
    if (r === s.rounds) break;
    if (t < s.restSec) {
      return { round: r, phase: 'rest', remainingSec: s.restSec - t, phaseSec: s.restSec, done: false, workDoneSec: workDone };
    }
    t -= s.restSec;
  }
  return { round: s.rounds, phase: 'work', remainingSec: 0, phaseSec: s.workSec, done: true, workDoneSec: workDone };
}

/* ------------------------------ Ações ------------------------------- */

export function setMode(mode: TimerMode) {
  resetTimer();
  patch({ mode });
}
export function configure(p: Partial<Pick<TimerState, 'countdownSec' | 'workSec' | 'restSec' | 'rounds' | 'linkedItemId'>>) {
  patch(p);
}
export function startTimer() {
  const s = timerStore.get();
  if (s.running) return;
  if (s.finished) resetTimer();
  const runId = uid();
  patch({ running: true, startedAt: Date.now(), finished: false, pushRunId: runId, pushScheduled: false });
  void scheduleTimerPush(runId, timerEvents(timerStore.get())).then((ok) => {
    if (ok && timerStore.get().pushRunId === runId) patch({ pushScheduled: true });
  });
}
function cancelPush() {
  const id = timerStore.get().pushRunId;
  if (id) void cancelTimerPush(id);
  patch({ pushRunId: null, pushScheduled: false });
}
export function pauseTimer() {
  const s = timerStore.get();
  if (!s.running) return;
  cancelPush();
  patch({ running: false, elapsedBefore: elapsedMs(s), startedAt: null });
}
export function resetTimer() {
  cancelPush();
  patch({ running: false, startedAt: null, elapsedBefore: 0, finished: false, laps: [], lastPhaseKey: null });
}

/* -------------------- Avisos do timer (textos amigáveis) ------------------- */

const short = (sec: number) => formatDuration(sec, { compact: true });

export function timerEndMessage(s: TimerState): { title: string; body: string } {
  if (s.mode === 'intervals') return { title: '🎉 Intervalos concluídos!', body: 'Mandou bem! Agora é hora de descansar de verdade.' };
  return {
    title: '⏰ Tempo esgotado!',
    body: s.linkedItemId ? 'Toque para abrir o Routy e registrar o tempo no seu hábito.' : `Seu timer de ${short(s.countdownSec)} terminou. Bom trabalho! 🎉`,
  };
}

/** Todos os avisos que ainda vão acontecer neste timer, em horário absoluto. */
export function timerEvents(s: TimerState, now = Date.now()): TimerPushEvent[] {
  const start = now - elapsedMs(s, now);
  const out: TimerPushEvent[] = [];
  if (s.mode === 'countdown') {
    out.push({ at: start + s.countdownSec * 1000, ...timerEndMessage(s), alarm: true });
  } else if (s.mode === 'intervals') {
    let t = start;
    for (let r = 1; r <= s.rounds; r++) {
      t += s.workSec * 1000;
      if (r === s.rounds) {
        out.push({ at: t, ...timerEndMessage(s), alarm: true });
        break;
      }
      out.push({ at: t, title: '☕ Hora do descanso', body: `Rodada ${r} concluída. Respira um pouquinho 😌` });
      t += s.restSec * 1000;
      out.push({ at: t, title: `🎯 Rodada ${r + 1} de ${s.rounds}: foco!`, body: 'Bora, você consegue! 💪' });
    }
  }
  return out.filter((e) => e.at > now).slice(0, 40);
}
export function lap() {
  const s = timerStore.get();
  patch({ laps: [...s.laps, elapsedMs(s)] });
}

/** Segundos "produtivos" que podem ir para o hábito vinculado. */
export function loggableSeconds(s: TimerState) {
  const el = elapsedMs(s) / 1000;
  if (s.mode === 'stopwatch') return el;
  if (s.mode === 'countdown') return Math.min(el, s.countdownSec);
  return intervalPhase(s, el).workDoneSec;
}

export async function logToLinkedItem(): Promise<boolean> {
  const s = timerStore.get();
  if (!s.linkedItemId) return false;
  const item = await db.items.get(s.linkedItemId);
  const secs = Math.round(loggableSeconds(s));
  if (!item || item.deleted || secs < 1) return false;
  await addTime(item, todayKey(), secs);
  toast(`+${formatDuration(secs, { compact: true })} em “${item.name}”`);
  return true;
}

/* -------------------- Observador global (sons/fim) ------------------- */

function finish(label: string) {
  const s = timerStore.get();
  const total = s.mode === 'countdown' ? s.countdownSec * 1000 : intervalsTotalSec(s) * 1000;
  const msg = timerEndMessage(s);
  // o aviso da nuvem (se houver) usa a mesma tag: o sistema mostra um só
  patch({ running: false, startedAt: null, elapsedBefore: total, finished: true, pushRunId: null, pushScheduled: false });
  playChime();
  vibrate([300, 120, 300, 120, 300]);
  void showSystemNotification(msg.title, { body: msg.body, tag: 'routy-timer', url: '/#/timer' });
  toast(label);
  if (s.linkedItemId) void logToLinkedItem();
}

/** Montado uma vez no App: verifica o timer mesmo fora da tela do Timer. */
export function useTimerWatcher() {
  const s = useTimer();
  useEffect(() => {
    if (!s.running) return;
    const check = () => {
      const st = timerStore.get();
      if (!st.running) return;
      const el = elapsedMs(st) / 1000;
      if (st.mode === 'countdown' && el >= st.countdownSec) finish('Tempo esgotado!');
      if (st.mode === 'intervals') {
        const p = intervalPhase(st, el);
        if (p.done) return finish('Intervalos concluídos!');
        const key = `${p.round}-${p.phase}`;
        if (st.lastPhaseKey && st.lastPhaseKey !== key) {
          playDone();
          vibrate(200);
          toast(p.phase === 'rest' ? 'Descanso' : `Rodada ${p.round}: foco`);
        }
        if (st.lastPhaseKey !== key) patch({ lastPhaseKey: key });
      }
    };
    check();
    const id = setInterval(check, 500);
    return () => clearInterval(id);
  }, [s.running, s.mode]);

  // Mantém a tela acesa enquanto o timer corre (opcional)
  useEffect(() => {
    if (!s.running || !settingsStore.get().keepAwakeTimer) return;
    type WakeLock = { release(): Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<WakeLock> } };
    if (!nav.wakeLock) return;
    let lock: WakeLock | null = null;
    const acquire = () => {
      if (document.visibilityState === 'visible')
        nav.wakeLock!.request('screen').then((l) => (lock = l)).catch(() => undefined);
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release().catch(() => undefined);
    };
  }, [s.running]);
}

/** Re-renderiza a cada fração de segundo enquanto o timer corre. */
export function useTick(active: boolean, ms = 250) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [active, ms]);
}
