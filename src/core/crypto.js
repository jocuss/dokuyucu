/**
 * DOKUYUCU - Kriptografi Katmani (Web Crypto API)
 * PBKDF2-HMAC-SHA256 (310.000 iterasyon) + AES-GCM-256
 */

const PBKDF2_ITERATIONS = 310000;
const VERIFIER_PLAINTEXT = 'DOKUYUCU_VAULT_OK_V1';

function toBase64(bytes) {
  let binary = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.byteLength; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary);
}

function fromBase64(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function generateSalt(length = 16) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return toBase64(bytes);
}

export async function deriveKey(password, saltBase64) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: fromBase64(saltBase64),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptJson(key, payload) {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const enc = new TextEncoder();
  const plaintext = enc.encode(JSON.stringify(payload));
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintext
  );
  return {
    iv: toBase64(iv),
    ciphertext: toBase64(cipherBuffer)
  };
}

export async function decryptJson(key, { iv, ciphertext }) {
  const plainBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(iv) },
    key,
    fromBase64(ciphertext)
  );
  const dec = new TextDecoder();
  return JSON.parse(dec.decode(plainBuffer));
}

export async function createVaultVerifier(password) {
  const salt = generateSalt(16);
  const key = await deriveKey(password, salt);
  const verifier = await encryptJson(key, { check: VERIFIER_PLAINTEXT });
  return { salt, verifier, key };
}

export async function verifyMasterPassword(password, meta) {
  if (!meta || !meta.salt || !meta.verifier) {
    throw new Error('Kasa ust verisi bulunamadi.');
  }
  const key = await deriveKey(password, meta.salt);
  try {
    const res = await decryptJson(key, meta.verifier);
    if (res?.check !== VERIFIER_PLAINTEXT) {
      throw new Error('Dogrulama basarisiz.');
    }
    return key;
  } catch {
    throw new Error('Ana parola hatali.');
  }
}

export function generateStrongPassword({
  length = 16,
  upper = true,
  lower = true,
  numbers = true,
  symbols = true
} = {}) {
  const sets = [];
  if (upper) sets.push('ABCDEFGHJKLMNPQRSTUVWXYZ');
  if (lower) sets.push('abcdefghijkmnopqrstuvwxyz');
  if (numbers) sets.push('23456789');
  if (symbols) sets.push('!@#$%^&*()-_=+[]{}');

  if (sets.length === 0) sets.push('abcdefghijkmnopqrstuvwxyz23456789');
  const all = sets.join('');
  const rand = new Uint32Array(length);
  crypto.getRandomValues(rand);

  const chars = [];
  for (let i = 0; i < sets.length && i < length; i++) {
    chars.push(sets[i][rand[i] % sets[i].length]);
  }
  for (let i = chars.length; i < length; i++) {
    chars.push(all[rand[i] % all.length]);
  }
  // Fisher-Yates shuffle
  const shuffleRand = new Uint32Array(chars.length);
  crypto.getRandomValues(shuffleRand);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = shuffleRand[i] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function evaluatePasswordStrength(pw = '') {
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (pw.length >= 16) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^a-zA-Z0-9]/.test(pw)) score += 1;

  if (score <= 2) return { label: 'Zayıf', level: 'weak', pct: 25 };
  if (score <= 4) return { label: 'Orta', level: 'medium', pct: 60 };
  return { label: 'Güçlü', level: 'strong', pct: 100 };
}
