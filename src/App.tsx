import {
  AlarmClock,
  Bell,
  CalendarDays,
  ChartColumn,
  Check,
  Cloud,
  HardDrive,
  Info,
  ListChecks,
  Lock,
  Palette,
  Repeat,
  Shapes,
  Smartphone,
  Timer,
} from 'lucide-react';
import { type LucideIcon } from 'lucide-react';
import { lazy, type ReactNode, Suspense, useEffect, useState } from 'react';
import { db } from './db/db';
import { toggleDone } from './db/repo';
import { isSuccess } from './domain/schedule';
import { unlockAudio } from './features/feedback';
import { useLocked } from './features/lock';
import { dismissAlarm, useAlarm, useReminderScheduler } from './features/reminders';
import { useTimerWatcher } from './features/timer';
import { todayKey } from './lib/dates';
import { matchRoute, navigate, useRoute } from './lib/router';
import { useSettings } from './lib/settings';
import { BottomNav, Tile, Toasts } from './ui/components';
import { Sheet } from './ui/Sheet';
import { InstallSheet } from './ui/Install';
import { isStandalone } from './features/notify';
import { CategoriesScreen, HabitsScreen, TasksScreen } from './screens/Lists';
import { LockScreen } from './screens/Lock';
import { TodayScreen } from './screens/Today';
import { WelcomeScreen } from './screens/Welcome';

// Telas menos usadas são carregadas sob demanda (app inicial mais leve)
const EditorScreen = lazy(() => import('./screens/Editor').then((m) => ({ default: m.EditorScreen })));
const DetailScreen = lazy(() => import('./screens/Detail').then((m) => ({ default: m.DetailScreen })));
const TimerScreen = lazy(() => import('./screens/Timer').then((m) => ({ default: m.TimerScreen })));
const StatsScreen = lazy(() => import('./screens/Stats').then((m) => ({ default: m.StatsScreen })));
const SettingsScreen = lazy(() => import('./screens/Settings').then((m) => ({ default: m.SettingsScreen })));

export default function App() {
  const settings = useSettings();
  const locked = useLocked();
  const route = useRoute();
  const [menu, setMenu] = useState(false);

  useReminderScheduler();
  useTimerWatcher();

  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  // nova tela começa do topo
  const routePath = route.split('?')[0];
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [routePath]);

  if (locked) return <LockScreen />;
  if (!settings.onboarded) return <WelcomeScreen />;

  const openMenu = () => setMenu(true);
  const [path, query] = route.split('?');
  const params = new URLSearchParams(query ?? '');
  const isTab = ['/today', '/habits', '/tasks', '/categories', '/timer'].some((t) => path === t);

  let screen: ReactNode;
  let m: Record<string, string> | null;
  if (path === '/today' || path === '/' || path === '') screen = <TodayScreen openMenu={openMenu} />;
  else if (path === '/habits') screen = <HabitsScreen openMenu={openMenu} />;
  else if (path === '/tasks') screen = <TasksScreen openMenu={openMenu} />;
  else if (path === '/categories') screen = <CategoriesScreen openMenu={openMenu} />;
  else if (path === '/timer') screen = <TimerScreen openMenu={openMenu} />;
  else if (path === '/stats') screen = <StatsScreen />;
  else if ((m = matchRoute('/settings/:section', path))) screen = <SettingsScreen section={m.section} />;
  else if (path === '/settings') screen = <SettingsScreen />;
  else if ((m = matchRoute('/new/:kind', path)))
    screen = (
      <EditorScreen
        kind={m.kind === 'task' || m.kind === 'event' ? m.kind : 'habit'}
        date={params.get('date') ?? undefined}
      />
    );
  else if ((m = matchRoute('/edit/:id', path))) screen = <EditorScreen id={m.id} />;
  else if ((m = matchRoute('/item/:id', path))) screen = <DetailScreen id={m.id} />;
  else screen = <TodayScreen openMenu={openMenu} />;

  return (
    <div className={`app has-nav ${isTab || path === '' ? '' : 'sub-screen'}`}>
      <a href="#main" className="skip-link" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>
        Pular para o conteúdo
      </a>
      <main id="main" tabIndex={-1} className={`main ${isTab || path === '' ? '' : 'no-nav'}`} style={{ outline: 'none' }}>
        <Suspense fallback={<div style={{ height: '60vh' }} aria-busy="true" />}>{screen}</Suspense>
      </main>
      <BottomNav route={path || '/today'} />
      <Toasts />
      <AlarmOverlay />
      <Drawer open={menu} onClose={() => setMenu(false)} />
    </div>
  );
}

/* ------------------------------ Menu lateral ------------------------------ */

function Drawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [install, setInstall] = useState(false);
  const go = (p: string, replace = false) => {
    onClose();
    navigate(p, { replace });
  };
  const link = (icon: LucideIcon, label: string, to: string, replace = false) => (
    <button type="button" className="drawer-link" onClick={() => go(to, replace)}>
      <Tile icon={icon} color="var(--accent)" size="sm" />
      {label}
    </button>
  );
  return (
    <>
    <Sheet open={open} onClose={onClose} variant="drawer">
      <div className="drawer-head">
        <img src="/icons/icon.svg" width="44" height="44" alt="" />
        <div>
          <h2>Routy</h2>
          <span className="small muted">Hábitos e rotina</span>
        </div>
      </div>
      <nav className="drawer-nav" aria-label="Menu">
        {link(CalendarDays, 'Hoje', '/today', true)}
        {link(Repeat, 'Hábitos', '/habits', true)}
        {link(ListChecks, 'Tarefas', '/tasks', true)}
        {link(Shapes, 'Categorias', '/categories', true)}
        {link(Timer, 'Timer', '/timer', true)}
        {link(ChartColumn, 'Estatísticas', '/stats')}
        <div className="drawer-sep" role="separator" />
        {link(Palette, 'Aparência', '/settings/appearance')}
        {link(Bell, 'Lembretes e sons', '/settings/reminders')}
        {link(Lock, 'Privacidade e bloqueio', '/settings/privacy')}
        {link(HardDrive, 'Backup e dados', '/settings/backup')}
        {link(Cloud, 'Nuvem (Premium)', '/settings/cloud')}
        {link(Info, 'Sobre o Routy', '/settings/about')}
        {!isStandalone() && (
          <button
            type="button"
            className="drawer-link"
            onClick={() => {
              onClose();
              setInstall(true);
            }}
          >
            <Tile icon={Smartphone} color="var(--accent)" size="sm" />
            Instalar o app
          </button>
        )}
      </nav>
    </Sheet>
    <InstallSheet open={install} onClose={() => setInstall(false)} />
    </>
  );
}

/* ------------------------------ Alarme ------------------------------ */

function AlarmOverlay() {
  const alarm = useAlarm();
  if (!alarm) return null;
  return (
    <div className="alarm-overlay" role="alertdialog" aria-modal="true" aria-labelledby="alarm-title">
      <Tile icon={AlarmClock} color="var(--accent)" size="lg" solid />
      <div>
        <p className="muted bold">{alarm.time}</p>
        <h1 id="alarm-title" style={{ fontSize: '1.75rem' }}>
          {alarm.name}
        </h1>
        {alarm.message && <p className="muted mt-8">{alarm.message}</p>}
      </div>
      <div className="stack" style={{ width: '100%', maxWidth: 360 }}>
        <button
          type="button"
          className="btn primary lg block"
          autoFocus
          onClick={async () => {
            const item = await db.items.get(alarm.itemId);
            const date = todayKey();
            if (item) {
              const e = await db.entries.get(`${item.id}_${date}`);
              if (!isSuccess(item, e)) {
                if (item.evaluation === 'boolean') await toggleDone(item, date, e);
                else navigate('/today');
              }
            }
            dismissAlarm();
          }}
        >
          <Check size={22} aria-hidden="true" /> Concluir
        </button>
        <button type="button" className="btn lg block" onClick={dismissAlarm}>
          Dispensar
        </button>
      </div>
    </div>
  );
}
