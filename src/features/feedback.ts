import { settingsStore } from '../lib/settings';
import { createStore, uid, useStore } from '../lib/store';

/* ------------------------------- Som -------------------------------- */
// Sons sintetizados (sem arquivos) — funcionam offline e no Safari após o 1º toque.

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Chamar no primeiro toque do usuário para liberar áudio no iOS. */
export function unlockAudio() {
  const a = audio();
  if (!a) return;
  const b = a.createBuffer(1, 1, 22050);
  const s = a.createBufferSource();
  s.buffer = b;
  s.connect(a.destination);
  s.start(0);
}

function tone(freq: number, start: number, dur: number, gain = 0.18) {
  const a = audio();
  if (!a) return;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, a.currentTime + start);
  g.gain.exponentialRampToValueAtTime(gain, a.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + dur);
  o.connect(g).connect(a.destination);
  o.start(a.currentTime + start);
  o.stop(a.currentTime + start + dur + 0.05);
}

export function playDone() {
  if (!settingsStore.get().sound) return;
  tone(660, 0, 0.12, 0.12);
  tone(880, 0.09, 0.18, 0.12);
}

export function playChime() {
  if (!settingsStore.get().sound) return;
  tone(784, 0, 0.25);
  tone(988, 0.22, 0.25);
  tone(1175, 0.44, 0.4);
}

let alarmTimer: ReturnType<typeof setInterval> | null = null;
export function startAlarmSound() {
  stopAlarmSound();
  const ring = () => {
    tone(880, 0, 0.18, 0.25);
    tone(880, 0.25, 0.18, 0.25);
    tone(1046, 0.5, 0.3, 0.25);
    vibrate([200, 100, 200]);
  };
  ring();
  alarmTimer = setInterval(ring, 1600);
}
export function stopAlarmSound() {
  if (alarmTimer) clearInterval(alarmTimer);
  alarmTimer = null;
}

export function vibrate(pattern: number | number[]) {
  if (!settingsStore.get().vibration) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* iOS não suporta */
  }
}

/* ------------------------------ Toasts ------------------------------ */

export interface Toast {
  id: string;
  text: string;
  action?: { label: string; run: () => void };
}

export const toastStore = createStore<Toast[]>([]);
export const useToasts = () => useStore(toastStore);

export function toast(text: string, action?: Toast['action'], ms = 3200) {
  const t: Toast = { id: uid(), text, action };
  toastStore.set((list) => [...list.slice(-2), t]);
  setTimeout(() => dismissToast(t.id), action ? ms + 2000 : ms);
}

export function dismissToast(id: string) {
  toastStore.set((list) => list.filter((t) => t.id !== id));
}
