import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';

interface FirebaseConfig {
  projectId: string;
  apiKey?: string;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

export interface VerifiedGoogleIdentity {
  googleSub: string;
  email: string;
  fullName: string;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let certCache: CertCache | null = null;

function loadFirebaseProjectId(): string {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    throw new Error('Configuration Firebase absente sur le serveur.');
  }
  const raw = fs.readFileSync(configPath, 'utf8');
  const parsed = JSON.parse(raw) as FirebaseConfig;
  if (!parsed.projectId || typeof parsed.projectId !== 'string') {
    throw new Error('Identifiant de projet Firebase invalide.');
  }
  return parsed.projectId;
}

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAtMs > now) {
    return certCache.certs;
  }

  const response = await fetch(GOOGLE_CERTS_URL);
  if (!response.ok) {
    throw new Error('Impossible de récupérer les clés publiques Google.');
  }

  const certs = (await response.json()) as Record<string, string>;
  const cacheControl = response.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSeconds = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;

  certCache = {
    certs,
    expiresAtMs: now + Math.max(60, maxAgeSeconds) * 1000,
  };
  return certs;
}

/**
 * Cryptographically verifies a Firebase Auth ID token issued via Google Sign-In
 * against Google's official RS256 public certificates and our project's audience/issuer.
 */
export async function verifyGoogleFirebaseIdToken(idToken: string): Promise<VerifiedGoogleIdentity> {
  const projectId = loadFirebaseProjectId();

  const decodedComplete = jwt.decode(idToken, { complete: true });
  if (!decodedComplete || typeof decodedComplete === 'string') {
    throw new Error('Jeton Google invalide.');
  }

  const kid = decodedComplete.header?.kid;
  if (!kid || typeof kid !== 'string') {
    throw new Error('En-tête de clé Google manquant.');
  }

  let certs = await getFirebasePublicCerts();
  let certPem = certs[kid];
  if (!certPem) {
    // Force refresh once in case Google rotated keys
    certCache = null;
    certs = await getFirebasePublicCerts();
    certPem = certs[kid];
  }

  if (!certPem) {
    throw new Error('Clé de signature Google introuvable.');
  }

  const payload = jwt.verify(idToken, certPem, {
    algorithms: ['RS256'],
    audience: projectId,
    issuer: `https://securetoken.google.com/${projectId}`,
  }) as jwt.JwtPayload & {
    email?: unknown;
    email_verified?: unknown;
    name?: unknown;
    firebase?: {
      sign_in_provider?: unknown;
      identities?: {
        'google.com'?: unknown[];
      };
    };
  };

  if (payload.firebase?.sign_in_provider !== 'google.com') {
    throw new Error('Le jeton ne provient pas du fournisseur Google.');
  }

  if (payload.email_verified !== true || typeof payload.email !== 'string' || !payload.email.includes('@')) {
    throw new Error('Adresse email Google non vérifiée.');
  }

  const googleIds = payload.firebase?.identities?.['google.com'];
  const googleSub =
    Array.isArray(googleIds) && typeof googleIds[0] === 'string' && googleIds[0].trim().length > 0
      ? googleIds[0].trim()
      : typeof payload.sub === 'string' && payload.sub.trim().length > 0
        ? payload.sub.trim()
        : '';

  if (!googleSub) {
    throw new Error('Identifiant Google introuvable dans le jeton.');
  }

  const normalizedEmail = payload.email.trim().toLowerCase();
  const fallbackName = normalizedEmail.split('@')[0] || 'Utilisateur Juridixe';
  const fullName =
    typeof payload.name === 'string' && payload.name.trim().length >= 2
      ? payload.name.trim().slice(0, 120)
      : fallbackName;

  return {
    googleSub,
    email: normalizedEmail,
    fullName,
  };
}
