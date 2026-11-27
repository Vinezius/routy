import { Delete, FingerprintPattern, Lock } from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { biometricAvailable, unlock, unlockWithBiometric, useLockConfig, verifyPin } from '../features/lock';
import { vibrate } from '../features/feedback';

export const PIN_LENGTH = 4;

/** Teclado numérico grande e confortável (usado no bloqueio e na criação do PIN). */
export function PinPad({
  title,
  subtitle,
  onComplete,
  extra,
  errorKey,
}: {
  title: string;
  subtitle?: string;
  onComplete: (pin: string) => void;
  extra?: ReactNode;
  /** muda quando o PIN está errado (sacode os pontos) */
  errorKey?: number;
}) {
  const [pin, setPin] = useState('');
  const [shake, setShake] = useState(false);

  useEffect(() => {
    if (!errorKey) return;
    setShake(true);
    setPin('');
    vibrate([60, 40, 60]);
    const t = setTimeout(() => setShake(false), 450);
    return () => clearTimeout(t);
  }, [errorKey]);

  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;
  const press = (d: string) => setPin((p) => (p.length >= PIN_LENGTH ? p : p + d));

  useEffect(() => {
    if (pin.length !== PIN_LENGTH) return;
    const t = setTimeout(() => completeRef.current(pin), 90);
    return () => clearTimeout(t);
  }, [pin]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <>
      <h1 className="center">{title}</h1>
      {subtitle && <p className="muted center">{subtitle}</p>}
      <div className={`pin-dots ${shake ? 'shake' : ''}`} role="status" aria-label={`${pin.length} de ${PIN_LENGTH} dígitos`}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <i key={i} className={i < pin.length ? 'on' : ''} />
        ))}
      </div>
      <div className="keypad" role="group" aria-label="Teclado numérico">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <div>{extra}</div>
        <button type="button" onClick={() => press('0')}>
          0
        </button>
        <button type="button" className="plain" aria-label="Apagar" onClick={() => setPin((p) => p.slice(0, -1))}>
          <Delete size={26} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

export function LockScreen() {
  const cfg = useLockConfig();
  const [err, setErr] = useState(0);
  const [bio, setBio] = useState(false);

  useEffect(() => {
    void biometricAvailable().then((ok) => {
      setBio(ok && !!cfg.biometricId);
      if (ok && cfg.biometricId) void unlockWithBiometric();
    });
  }, [cfg.biometricId]);

  return (
    <div className="lock" role="dialog" aria-modal="true" aria-label="Routy bloqueado">
      <span className="tile lg solid" style={{ '--c': 'var(--accent)' } as CSSProperties} aria-hidden="true">
        <Lock size={30} />
      </span>
      <PinPad
        title="Digite seu PIN"
        subtitle="O Routy está protegido"
        errorKey={err}
        onComplete={async (pin) => {
          if (await verifyPin(pin)) unlock();
          else setErr((n) => n + 1);
        }}
        extra={
          bio ? (
            <button type="button" className="plain" aria-label="Desbloquear com biometria" onClick={() => void unlockWithBiometric()}>
              <FingerprintPattern size={30} aria-hidden="true" />
            </button>
          ) : null
        }
      />
    </div>
  );
}
