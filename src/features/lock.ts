import { createStore, safeStorage, useStore } from '../lib/store';

/**
 * Bloqueio de tela por PIN (+ biometria do aparelho via WebAuthn, quando disponível).
 * É uma barreira de privacidade local, como no HabitNow — não criptografa os dados.
 */

interface LockConfig {
  enabled: boolean;
  salt: string;
  hash: string;
  biometricId: string | null;
  /** segundos fora do app antes de bloquear de novo */
  autoLockSec: number;
}

const KEY = 'routy.lock';
const DEFAULT: LockConfig = { enabled: false, salt: '', hash: '', biometricId: null, autoLockSec: 60 };

export const lockConfigStore = createStore<LockConfig>(safeStorage.get(KEY, DEFAULT));
lockConfigStore.subscribe(() => safeStorage.set(KEY, lockConfigStore.get()));
export const useLockConfig = () => useStore(lockConfigStore);

export const lockedStore = createStore<boolean>(lockConfigStore.get().enabled);
export const useLocked = () => useStore(lockedStore);

export const cryptoAvailable = () => typeof crypto !== 'undefined' && !!crypto.subtle && window.isSecureContext;

const b64 = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function derive(pin: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: unb64(salt), iterations: 150_000, hash: 'SHA-256' },
    key,
    256,
  );
  return b64(bits);
}

export async function setPin(pin: string) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const hash = await derive(pin, salt);
  lockConfigStore.set((c) => ({ ...c, enabled: true, salt, hash }));
}

export async function verifyPin(pin: string) {
  const c = lockConfigStore.get();
  if (!c.enabled) return true;
  return (await derive(pin, c.salt)) === c.hash;
}

export function disableLock() {
  lockConfigStore.set({ ...DEFAULT, autoLockSec: lockConfigStore.get().autoLockSec });
  lockedStore.set(false);
}

export function setAutoLock(sec: number) {
  lockConfigStore.set((c) => ({ ...c, autoLockSec: sec }));
}

export function unlock() {
  lockedStore.set(false);
}

export function lockNow() {
  if (lockConfigStore.get().enabled) lockedStore.set(true);
}

/* --------------------------- Biometria ------------------------------ */

export async function biometricAvailable(): Promise<boolean> {
  try {
    return (
      cryptoAvailable() &&
      'PublicKeyCredential' in window &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())
    );
  } catch {
    return false;
  }
}

export async function registerBiometric(): Promise<boolean> {
  try {
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: 'Routy' },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'routy', displayName: 'Routy' },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },
          { type: 'public-key', alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'discouraged',
        },
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;
    if (!cred) return false;
    lockConfigStore.set((c) => ({ ...c, biometricId: b64(cred.rawId) }));
    return true;
  } catch {
    return false;
  }
}

export function removeBiometric() {
  lockConfigStore.set((c) => ({ ...c, biometricId: null }));
}

export async function unlockWithBiometric(): Promise<boolean> {
  const id = lockConfigStore.get().biometricId;
  if (!id) return false;
  try {
    const res = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: 'public-key', id: unb64(id) }],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    if (res) {
      unlock();
      return true;
    }
  } catch {
    /* cancelado */
  }
  return false;
}

/* ------------------- Bloqueio automático ao sair -------------------- */

let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  const c = lockConfigStore.get();
  if (!c.enabled) return;
  if (document.visibilityState === 'hidden') hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt >= c.autoLockSec * 1000) lockedStore.set(true);
});
