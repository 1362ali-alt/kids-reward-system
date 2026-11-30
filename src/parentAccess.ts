const PIN_KEY = 'setareh-parent-pin-v1';
const ITERATIONS = 180_000;
type PinRecord = { salt: string; verifier: string; iterations: number };
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), char => char.charCodeAt(0));

async function deriveVerifier(pin: string, salt: Uint8Array, iterations: number) {
  if (!globalThis.crypto?.subtle) throw new Error('secure-crypto-unavailable');
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, material, 256);
  return toBase64(new Uint8Array(bits));
}

export function hasParentPin() {
  try { return Boolean(localStorage.getItem(PIN_KEY)); } catch { return false; }
}

export async function saveParentPin(pin: string) {
  if (!/^\d{4,6}$/.test(pin)) throw new Error('invalid-pin');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const record: PinRecord = { salt: toBase64(salt), verifier: await deriveVerifier(pin, salt, ITERATIONS), iterations: ITERATIONS };
  localStorage.setItem(PIN_KEY, JSON.stringify(record));
}

export async function verifyParentPin(pin: string) {
  try {
    const record = JSON.parse(localStorage.getItem(PIN_KEY) ?? 'null') as PinRecord | null;
    if (!record || !record.salt || !record.verifier || !Number.isSafeInteger(record.iterations)) return false;
    const actual = await deriveVerifier(pin, fromBase64(record.salt), record.iterations);
    if (actual.length !== record.verifier.length) return false;
    let mismatch = 0;
    for (let index = 0; index < actual.length; index += 1) mismatch |= actual.charCodeAt(index) ^ record.verifier.charCodeAt(index);
    return mismatch === 0;
  } catch { return false; }
}

const ATTEMPTS_KEY = 'setareh-parent-pin-attempts-v1';
const LOCKOUT_MS = 30_000;
export type PinAttempts = { failures: number; blockedUntil: number };
const noAttempts = (): PinAttempts => ({ failures: 0, blockedUntil: 0 });

// This is a local UI deterrent, not encryption or protection from someone
// who can alter the app's storage or inspect the device directly.
export function readPinAttempts(now = Date.now()): PinAttempts {
  try {
    const saved = JSON.parse(localStorage.getItem(ATTEMPTS_KEY) ?? 'null') as PinAttempts | null;
    if (!saved || !Number.isSafeInteger(saved.failures) || saved.failures < 0 || saved.failures > 4 || !Number.isSafeInteger(saved.blockedUntil) || saved.blockedUntil < 0) return noAttempts();
    if (saved.blockedUntil && saved.blockedUntil <= now) return noAttempts();
    return { failures: saved.failures, blockedUntil: saved.blockedUntil };
  } catch { return noAttempts(); }
}

export function recordPinFailure(current: PinAttempts, now = Date.now()): PinAttempts {
  const failures = current.failures + 1;
  const next = failures >= 5 ? { failures: 0, blockedUntil: now + LOCKOUT_MS } : { failures, blockedUntil: 0 };
  try { localStorage.setItem(ATTEMPTS_KEY, JSON.stringify(next)); } catch { /* Retain in-memory state when storage is unavailable. */ }
  return next;
}

export function clearPinAttempts() {
  try { localStorage.removeItem(ATTEMPTS_KEY); } catch { /* The gate also resets its in-memory state. */ }
}
