import { createStore, safeStorage, useStore } from './store';

export type ThemeMode = 'system' | 'light' | 'dark';
export type Accent = 'teal' | 'indigo' | 'blue' | 'purple' | 'rose' | 'coral';

export interface Settings {
  onboarded: boolean;
  theme: ThemeMode;
  accent: Accent;
  /** 0 = domingo, 1 = segunda */
  firstDay: 0 | 1;
  showCompleted: boolean;
  /** mostra os compromissos do Google Agenda na tela Hoje */
  showGoogleEvents: boolean;
  remindersEnabled: boolean;
  sound: boolean;
  vibration: boolean;
  keepAwakeTimer: boolean;
  lastBackupAt: number | null;
  backupReminderDays: number;
}

const KEY = 'routy.settings';

export const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  theme: 'system',
  accent: 'teal',
  firstDay: 0,
  showCompleted: true,
  showGoogleEvents: true,
  remindersEnabled: true,
  sound: true,
  vibration: true,
  keepAwakeTimer: true,
  lastBackupAt: null,
  backupReminderDays: 14,
};

export const settingsStore = createStore<Settings>(safeStorage.get(KEY, DEFAULT_SETTINGS));

settingsStore.subscribe(() => {
  safeStorage.set(KEY, settingsStore.get());
  applyTheme();
});

export function updateSettings(patch: Partial<Settings>) {
  settingsStore.set((s) => ({ ...s, ...patch }));
}

export function useSettings() {
  return useStore(settingsStore);
}

export const ACCENTS: { id: Accent; label: string; color: string }[] = [
  { id: 'teal', label: 'Verde-água', color: '#1A7D6B' },
  { id: 'indigo', label: 'Índigo', color: '#5552D9' },
  { id: 'blue', label: 'Azul', color: '#2F6FD0' },
  { id: 'purple', label: 'Roxo', color: '#7E4FD0' },
  { id: 'rose', label: 'Rosa', color: '#C23E7A' },
  { id: 'coral', label: 'Coral', color: '#C2453C' },
];

const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

export function isDarkActive() {
  const { theme } = settingsStore.get();
  return theme === 'dark' || (theme === 'system' && !!media?.matches);
}

export function applyTheme() {
  const root = document.documentElement;
  const dark = isDarkActive();
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.accent = settingsStore.get().accent;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#121315' : '#F6F5F2');
}

media?.addEventListener?.('change', applyTheme);
