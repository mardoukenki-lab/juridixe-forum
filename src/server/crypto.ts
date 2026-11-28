import crypto from 'node:crypto';

const AES_ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const PAYLOAD_PREFIX = 'enc:v1';

// In-memory fallback keys when env vars are not yet configured in Secrets.
// Never hardcoded, never written to disk.
const EPHEMERAL_AES_KEY = crypto.randomBytes(32);
const EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString('hex');

/**
 * Vérifie au démarrage que les secrets requis sont présents en production.
 * Évite le repli silencieux sur des clés éphémères (perte de données / sessions).
 */
export function assertProductionSecrets(adminAlreadyClaimed: boolean): void {
  if (process.env.NODE_ENV !== 'production') return;

  const problems: string[] = [];
  const jwt = process.env.JWT_SECRET?.trim() ?? '';
  const aes = process.env.AES_ENCRYPTION_KEY?.trim() ?? '';
  const boot = process.env.ADMIN_BOOTSTRAP_SECRET?.trim() ?? '';

  if (jwt.length < 32) problems.push('JWT_SECRET manquant ou trop court (32 caractères minimum, 64 hex recommandés)');
  if (!/^[0-9a-fA-F]{64}$/.test(aes)) problems.push('AES_ENCRYPTION_KEY doit contenir exactement 64 caractères hexadécimaux');
  if (!adminAlreadyClaimed && boot.length < 16) {
    problems.push('ADMIN_BOOTSTRAP_SECRET requis (16 caractères minimum) tant que l’administrateur n’est pas créé');
  }

  if (problems.length > 0) {
    throw new Error('Configuration de sécurité invalide :\n - ' + problems.join('\n - '));
  }
}

export function isAesEnvConfigured(): boolean {
  return Boolean(process.env.AES_ENCRYPTION_KEY && process.env.AES_ENCRYPTION_KEY.trim().length > 0);
}

export function isJwtEnvConfigured(): boolean {
  return Boolean(process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16);
}

export function getJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  return EPHEMERAL_JWT_SECRET;
}

function getAesKey(): Buffer {
  const raw = process.env.AES_ENCRYPTION_KEY?.trim();
  if (!raw) {
    return EPHEMERAL_AES_KEY;
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function encryptAES256(plaintext: string | null | undefined): string | null {
  if (plaintext === null || plaintext === undefined) return null;
  const trimmed = String(plaintext);
  if (trimmed.length === 0) return null;

  const key = getAesKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(AES_ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  const encrypted = Buffer.concat([cipher.update(trimmed, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    PAYLOAD_PREFIX,
    iv.toString('base64'),
    authTag.toString('base64'),
    encrypted.toString('base64'),
  ].join(':');
}

export function decryptAES256(payload: string | null | undefined): string | null {
  if (!payload) return null;
  if (!payload.startsWith(`${PAYLOAD_PREFIX}:`)) {
    return null;
  }

  const parts = payload.split(':');
  // Format: enc:v1:<iv>:<tag>:<ciphertext> -> 5 parts
  if (parts.length !== 5) {
    return null;
  }

  const [, , ivB64, tagB64, dataB64] = parts;
  try {
    const key = getAesKey();
    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(tagB64, 'base64');
    const ciphertext = Buffer.from(dataB64, 'base64');

    const decipher = crypto.createDecipheriv(AES_ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_LENGTH,
    });
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '[Données chiffrées AES-256 inaccessibles avec la clé active]';
  }
}

// --- Hachage des mots de passe (scrypt, paramètres OWASP : N=2^17, r=8, p=1) ---
const SCRYPT_LOG_N = 17;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 256 * 1024 * 1024; // N=2^17, r=8 nécessite ~128 MiB
const LEGACY_N = 16384;
const NEW_PREFIX = 'scrypt$';

// Limite le nombre de hachages simultanés (~128 MiB chacun) pour protéger la mémoire du conteneur.
const MAX_CONCURRENT_HASHES = 2;
let activeHashes = 0;
const waiters: Array<() => void> = [];

async function acquireSlot(): Promise<void> {
  if (activeHashes < MAX_CONCURRENT_HASHES) {
    activeHashes++;
    return;
  }
  await new Promise<void>((resolve) => waiters.push(resolve));
  activeHashes++;
}

function releaseSlot(): void {
  activeHashes--;
  waiters.shift()?.();
}

function scryptAsync(password: string, salt: string, N: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      SCRYPT_KEYLEN,
      { N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM },
      (err, key) => (err ? reject(err) : resolve(key))
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  await acquireSlot();
  try {
    const salt = crypto.randomBytes(16).toString('hex');
    const key = await scryptAsync(password, salt, 2 ** SCRYPT_LOG_N);
    return `${NEW_PREFIX}${SCRYPT_LOG_N}$${salt}$${key.toString('hex')}`;
  } finally {
    releaseSlot();
  }
}

export async function verifyPassword(
  password: string,
  storedHash: string
): Promise<{ valid: boolean; needsRehash: boolean }> {
  let N: number;
  let salt: string;
  let keyHex: string;
  let legacy = false;

  if (storedHash.startsWith(NEW_PREFIX)) {
    const parts = storedHash.split('$'); // scrypt$<logN>$<salt>$<hex>
    if (parts.length !== 4) return { valid: false, needsRehash: false };
    const logN = Number(parts[1]);
    if (!Number.isInteger(logN) || logN < 14 || logN > 20) return { valid: false, needsRehash: false };
    N = 2 ** logN;
    salt = parts[2];
    keyHex = parts[3];
  } else {
    // Ancien format "salt:hex" (N=16384)
    const parts = storedHash.split(':');
    if (parts.length !== 2) return { valid: false, needsRehash: false };
    N = LEGACY_N;
    salt = parts[0];
    keyHex = parts[1];
    legacy = true;
  }

  const expected = Buffer.from(keyHex, 'hex');
  await acquireSlot();
  try {
    const derived = await scryptAsync(password, salt, N);
    if (derived.length !== expected.length) return { valid: false, needsRehash: false };
    const valid = crypto.timingSafeEqual(derived, expected);
    return { valid, needsRehash: valid && (legacy || N < 2 ** SCRYPT_LOG_N) };
  } finally {
    releaseSlot();
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}
