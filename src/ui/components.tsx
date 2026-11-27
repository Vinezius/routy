import {
  CalendarDays,
  Check,
  ChevronLeft,
  ListChecks,
  type LucideIcon,
  Minus,
  Plus,
  Repeat,
  Shapes,
  SkipForward,
  Timer,
  X,
} from 'lucide-react';
import { type CSSProperties, type KeyboardEvent, type ReactNode, useId, useRef } from 'react';
import type { DayState } from '../domain/schedule';
import { dismissToast, useToasts } from '../features/feedback';
import { goBack, navigate } from '../lib/router';
import { iconFor } from './icons';
import { colorHex } from './palette';

/* ------------------------------ Header ------------------------------ */

export function Header({
  title,
  sub,
  left,
  right,
  back,
}: {
  title: ReactNode;
  sub?: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  /** mostra botão voltar (com fallback) */
  back?: string;
}) {
  return (
    <header className="header">
      {back !== undefined ? (
        <IconButton icon={ChevronLeft} label="Voltar" onClick={() => goBack(back)} />
      ) : (
        left
      )}
      <div className="header-title">
        {typeof title === 'string' ? <h1>{title}</h1> : title}
        {sub && <span className="header-sub">{sub}</span>}
      </div>
      {right}
    </header>
  );
}

export function IconButton({
  icon: Icon,
  label,
  onClick,
  size = 22,
  className = '',
  pressed,
}: {
  icon: LucideIcon;
  label: string;
  onClick?: () => void;
  size?: number;
  className?: string;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      className={`icon-btn ${className}`}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <Icon size={size} aria-hidden="true" />
    </button>
  );
}

/* ------------------------------- Tile ------------------------------- */

export function Tile({
  icon,
  color,
  size = 'md',
  solid,
}: {
  icon: string | LucideIcon;
  color?: string;
  size?: 'sm' | 'md' | 'lg';
  solid?: boolean;
}) {
  const Icon = typeof icon === 'string' ? iconFor(icon) : icon;
  const px = size === 'lg' ? 30 : size === 'sm' ? 18 : 23;
  const c = color?.startsWith('#') || color?.startsWith('var(') ? color : colorHex(color);
  return (
    <span className={`tile ${size} ${solid ? 'solid' : ''}`} style={{ '--c': c } as CSSProperties} aria-hidden="true">
      <Icon size={px} strokeWidth={2.2} />
    </span>
  );
}

/* --------------------------- Botão de check ------------------------- */

export function CheckButton({
  state,
  progress,
  color,
  label,
  onClick,
  evaluation,
}: {
  state: DayState;
  progress: number;
  color: string;
  label: string;
  onClick: () => void;
  evaluation: 'boolean' | 'numeric' | 'timer' | 'checklist';
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const r = 17;
  const circ = 2 * Math.PI * r;
  const done = state === 'done';
  const face =
    state === 'done' ? (
      <Check size={20} strokeWidth={3} />
    ) : state === 'skip' ? (
      <SkipForward size={17} />
    ) : state === 'fail' ? (
      <X size={19} strokeWidth={3} />
    ) : evaluation === 'numeric' && progress === 0 ? (
      <Plus size={19} strokeWidth={2.6} />
    ) : evaluation === 'timer' && progress === 0 ? (
      <Timer size={18} />
    ) : evaluation === 'checklist' && progress === 0 ? (
      <ListChecks size={18} />
    ) : null;

  return (
    <button
      ref={ref}
      type="button"
      className="check"
      data-state={state}
      style={{ '--c': colorHex(color) } as CSSProperties}
      aria-label={label}
      aria-pressed={evaluation === 'boolean' ? done : undefined}
      onClick={() => {
        if (!done) {
          ref.current?.classList.remove('pop');
          void ref.current?.offsetWidth;
          ref.current?.classList.add('pop');
        }
        onClick();
      }}
    >
      <svg className="ring" viewBox="0 0 40 40" aria-hidden="true">
        <circle className="ring-track" cx="20" cy="20" r={r} fill="none" strokeWidth="3.5" />
        {progress > 0 && state !== 'done' && (
          <circle
            className="ring-fill"
            cx="20"
            cy="20"
            r={r}
            fill="none"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - progress)}
          />
        )}
      </svg>
      <span className="check-face" aria-hidden="true">
        {face}
      </span>
    </button>
  );
}

/* ---------------------------- Segmentado ---------------------------- */

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string; icon?: LucideIcon }[];
  onChange: (v: T) => void;
  label: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const n = (i + dir + options.length) % options.length;
    onChange(options[n].value);
    refs.current[n]?.focus();
  };
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o, i) => {
        const Icon = o.icon;
        const checked = o.value === value;
        return (
          <button
            key={String(o.value)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {Icon && <Icon size={17} aria-hidden="true" />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------ Switch ------------------------------ */

export function SwitchRow({
  checked,
  onChange,
  label,
  description,
  icon,
  color,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: ReactNode;
  icon?: LucideIcon;
  color?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="switch-row settings-row">
      {icon && <Tile icon={icon} color={color ?? 'var(--accent)'} size="sm" />}
      <div className="grow">
        <div className="t" id={id}>
          {label}
        </div>
        {description && <div className="d">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        className="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
      />
    </div>
  );
}

/* ------------------------------ Stepper ----------------------------- */

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 1_000_000,
  step = 1,
  label,
  unit,
  id,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label: string;
  unit?: string;
  id?: string;
}) {
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <div className="stepper">
      <IconButton icon={Minus} label={`Diminuir ${label}`} onClick={() => onChange(clamp(+(value - step).toFixed(2)))} />
      <input
        id={id}
        className="input big"
        type="number"
        inputMode="decimal"
        aria-label={label}
        value={Number.isFinite(value) ? value : ''}
        min={min}
        max={max}
        step="any"
        onChange={(e) => onChange(clamp(Number(e.target.value.replace(',', '.')) || 0))}
      />
      {unit && <span className="muted bold">{unit}</span>}
      <IconButton icon={Plus} label={`Aumentar ${label}`} onClick={() => onChange(clamp(+(value + step).toFixed(2)))} />
    </div>
  );
}

/* ------------------------------- Ring ------------------------------- */

export function ProgressRing({
  value,
  size = 72,
  stroke = 8,
  color = 'var(--accent)',
  children,
  label,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: ReactNode;
  label?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="ring-wrap" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          style={{ transition: 'stroke-dashoffset .5s cubic-bezier(.2,.8,.2,1)' }}
        />
      </svg>
      {children && <div className="ring-label">{children}</div>}
    </div>
  );
}

/* ------------------------------- Vazio ------------------------------ */

export function Empty({
  icon = Shapes,
  title,
  text,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  text?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <Tile icon={icon} color="var(--accent)" size="lg" />
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

/* ------------------------------ Toasts ------------------------------ */

export function Toasts() {
  const toasts = useToasts();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div className="toast" key={t.id}>
          <span>{t.text}</span>
          {t.action && (
            <button
              type="button"
              onClick={() => {
                t.action!.run();
                dismissToast(t.id);
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/* --------------------------- Fab e Nav ------------------------------ */

export function Fab({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" className="fab" aria-label={label} title={label} onClick={onClick}>
      <Plus size={30} strokeWidth={2.6} aria-hidden="true" />
    </button>
  );
}

export const TABS = [
  { path: '/today', label: 'Hoje', icon: CalendarDays },
  { path: '/habits', label: 'Hábitos', icon: Repeat },
  { path: '/tasks', label: 'Tarefas', icon: ListChecks },
  { path: '/categories', label: 'Categorias', icon: Shapes },
  { path: '/timer', label: 'Timer', icon: Timer },
] as const;

export function BottomNav({ route }: { route: string }) {
  return (
    <nav className="bottom-nav" aria-label="Navegação principal">
      <div className="nav-brand" aria-hidden="true">
        <img src="/icons/icon.svg" width="40" height="40" alt="" />
      </div>
      {TABS.map((t) => {
        const active = route.startsWith(t.path);
        const Icon = t.icon;
        return (
          <button
            key={t.path}
            type="button"
            className="nav-item"
            aria-current={active ? 'page' : undefined}
            onClick={() => navigate(t.path, { replace: true })}
          >
            <span className="nav-pill">
              <Icon size={22} strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
            </span>
            {t.label}
          </button>
        );
      })}
    </nav>
  );
}

export function Field({ label, icon: Icon, children, htmlFor }: { label: string; icon?: LucideIcon; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="field">
      <label className="label" htmlFor={htmlFor}>
        {Icon && <Icon size={16} aria-hidden="true" />}
        {label}
      </label>
      {children}
    </div>
  );
}
