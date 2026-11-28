import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

// Cached strictly in JS memory — never stored in localStorage or sessionStorage.
let cachedGoogleAccessToken: string | null = null;

onAuthStateChanged(auth, (firebaseUser) => {
  if (!firebaseUser) {
    cachedGoogleAccessToken = null;
  }
});

function mapGooglePopupError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'La fenêtre de connexion Google a été fermée avant la validation.';
    case 'auth/cancelled-popup-request':
      return 'Une demande de connexion Google est déjà en cours.';
    case 'auth/popup-blocked':
      return 'Votre navigateur a bloqué la fenêtre Google. Veuillez autoriser les pop-ups pour ce site.';
    case 'auth/unauthorized-domain':
      return 'Ce domaine n’est pas encore autorisé pour la connexion Google.';
    case 'auth/account-exists-with-different-credential':
      return 'Un compte existe déjà avec cette adresse email via une autre méthode.';
    default:
      return err instanceof Error ? err.message : 'Erreur lors de la connexion avec Google.';
  }
}

export async function signInWithGooglePopup(): Promise<{ idToken: string; accessToken: string | null }> {
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedGoogleAccessToken = credential?.accessToken ?? null;
    const idToken = await result.user.getIdToken();
    return {
      idToken,
      accessToken: cachedGoogleAccessToken,
    };
  } catch (err) {
    throw new Error(mapGooglePopupError(err));
  }
}

export function getGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}

export async function signOutGoogle(): Promise<void> {
  cachedGoogleAccessToken = null;
  try {
    await signOut(auth);
  } catch {
    // Ignore Firebase sign-out errors if session was already cleared
  }
}
