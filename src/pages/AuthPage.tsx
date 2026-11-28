import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import { signInWithGooglePopup } from '../lib/firebaseAuth.ts';
import { IVORIAN_CITIES } from '../lib/format.ts';
import type { AppRoute, AuthUser } from '../types/juridixe.ts';

interface AuthPageProps {
  initialMode?: 'login' | 'register' | 'claim-admin';
  navigate: (next: AppRoute) => void;
}

export function AuthPage({ initialMode = 'login', navigate }: AuthPageProps) {
  const { setSession } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'claim-admin'>(initialMode);
  const [adminClaimed, setAdminClaimed] = useState(true);
  const [requiresBootstrapSecret, setRequiresBootstrapSecret] = useState(false);

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Citizen Register fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regCity, setRegCity] = useState<string>(IVORIAN_CITIES[0]);
  const [regPhone, setRegPhone] = useState('');
  const [regAccept, setRegAccept] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Admin Claim fields
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [bootstrapSecret, setBootstrapSecret] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    apiRequest<{ adminClaimed: boolean; requiresBootstrapSecret: boolean }>('/api/auth/bootstrap-status')
      .then((res) => {
        setAdminClaimed(res.adminClaimed);
        setRequiresBootstrapSecret(res.requiresBootstrapSecret);
        if (initialMode === 'claim-admin' && res.adminClaimed) {
          setMode('login');
        }
      })
      .catch(() => {});
  }, [initialMode]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      await setSession(res.token, res.user);
      navigate({ page: 'dashboard' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de connexion.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegisterCitizen(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          role: 'citizen',
          fullName: regName,
          email: regEmail,
          password: regPassword,
          city: regCity,
          phone: regPhone.trim() || undefined,
          acceptTerms: regAccept,
        }),
      });
      await setSession(res.token, res.user);
      navigate({ page: 'dashboard' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de création de compte.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleClaimAdmin(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({
          fullName: adminName,
          email: adminEmail,
          password: adminPassword,
          bootstrapSecret: bootstrapSecret.trim() || undefined,
        }),
      });
      await setSession(res.token, res.user);
      navigate({ page: 'dashboard' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible d’initialiser le compte administrateur.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleAuth() {
    if (mode === 'register' && !regAccept) {
      setError('Veuillez accepter les conditions d’utilisation et la politique de confidentialité.');
      return;
    }
    setGoogleSubmitting(true);
    setError(null);
    try {
      const { idToken } = await signInWithGooglePopup();
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({
          idToken,
          city: mode === 'register' ? regCity : undefined,
          acceptTerms: mode === 'register' ? regAccept : undefined,
        }),
      });
      await setSession(res.token, res.user);
      navigate({ page: 'dashboard' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de la connexion avec Google.');
    } finally {
      setGoogleSubmitting(false);
    }
  }

  return (
    <div className="min-h-[calc(100vh-140px)] flex flex-col justify-center px-4 sm:px-8 py-12 bg-surface">
      <div className="w-full max-w-md mx-auto flex flex-col gap-6">
        <button
          type="button"
          onClick={() => navigate({ page: 'home' })}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-on-surface-variant hover:text-primary self-start cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Retour à l’accueil</span>
        </button>

        <div className="bg-surface-container-lowest border border-on-surface rounded p-8 flex flex-col gap-6">
          <div className="flex flex-col gap-1 text-center">
            <span className="font-label text-xs text-secondary">Espace personnel · Juridixe</span>
            <h1 className="font-display text-3xl sm:text-4xl text-on-surface">
              {mode === 'login'
                ? 'Accéder à votre espace'
                : mode === 'register'
                  ? 'Créer un compte justiciable'
                  : 'Initialiser l’administrateur'}
            </h1>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 border border-outline-variant rounded p-1 bg-surface-container-low gap-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 rounded-sm text-xs font-semibold cursor-pointer ${
                mode === 'login'
                  ? 'bg-surface-container-lowest text-on-surface border border-outline-variant'
                  : 'text-on-surface-variant'
              }`}
            >
              Se connecter
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 rounded-sm text-xs font-semibold cursor-pointer ${
                mode === 'register'
                  ? 'bg-surface-container-lowest text-on-surface border border-outline-variant'
                  : 'text-on-surface-variant'
              }`}
            >
              Créer un compte
            </button>
          </div>

          {error && (
            <div className="p-3 rounded border border-error bg-error-container text-on-error-container text-xs">
              {error}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-on-surface">Adresse email</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="vous@exemple.ci"
                  className="w-full px-3.5 py-2.5 rounded bg-surface border border-outline-variant text-sm focus:border-primary focus:ring-1 focus:ring-primary"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-on-surface">Mot de passe</span>
                <div className="relative flex items-center">
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Votre mot de passe"
                    className="w-full pl-3.5 pr-11 py-2.5 rounded bg-surface border border-outline-variant text-sm focus:border-primary focus:ring-1 focus:ring-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label="Afficher le mot de passe"
                    className="absolute right-3 text-on-surface-variant hover:text-on-surface cursor-pointer"
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <button
                type="submit"
                disabled={submitting || googleSubmitting}
                className="w-full mt-1 px-6 py-3 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Vérification...' : 'Se connecter'}
              </button>

              <div className="flex items-center gap-3 my-1">
                <span className="h-px flex-1 bg-outline-variant" />
                <span className="text-[11px] font-medium uppercase tracking-wider text-on-surface-variant">ou</span>
                <span className="h-px flex-1 bg-outline-variant" />
              </div>

              <button
                type="button"
                onClick={handleGoogleAuth}
                disabled={submitting || googleSubmitting}
                className="w-full px-5 py-2.5 rounded bg-surface-container-lowest border border-outline-variant hover:border-on-surface hover:bg-surface-container-low transition-colors flex items-center justify-center gap-3 text-sm font-medium text-on-surface cursor-pointer disabled:opacity-60"
              >
                <svg
                  className="w-[18px] h-[18px] shrink-0"
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
                <span>{googleSubmitting ? 'Connexion Google en cours...' : 'Continuer avec Google'}</span>
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegisterCitizen} className="flex flex-col gap-4">
              <div className="p-3 rounded bg-surface-container-low border border-outline-variant flex items-center justify-between gap-2 text-xs">
                <span className="text-on-surface-variant">Vous êtes avocat au Barreau ?</span>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'lawyer-onboarding' })}
                  className="font-semibold text-primary hover:underline cursor-pointer shrink-0"
                >
                  Inscription Barreau
                </button>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-on-surface">Nom complet</span>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Kouamé Aya"
                  className="w-full px-3.5 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-on-surface">Adresse email</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="vous@exemple.ci"
                  className="w-full px-3.5 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-on-surface">Ville / Commune</span>
                  <select
                    value={regCity}
                    onChange={(e) => setRegCity(e.target.value)}
                    className="w-full px-3 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                  >
                    {IVORIAN_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-on-surface">Téléphone (optionnel)</span>
                  <input
                    type="tel"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="07 00 00 00 00"
                    className="w-full px-3 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-on-surface">Mot de passe (8+ caractères)</span>
                <div className="relative flex items-center">
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="8 caractères minimum"
                    className="w-full pl-3.5 pr-11 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((prev) => !prev)}
                    aria-label="Afficher le mot de passe"
                    className="absolute right-3 text-on-surface-variant hover:text-on-surface cursor-pointer"
                  >
                    {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </label>

              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={regAccept}
                  onChange={(e) => setRegAccept(e.target.checked)}
                  required
                  className="mt-0.5 rounded-sm border-outline-variant text-primary"
                />
                <span className="text-xs text-on-surface-variant leading-relaxed">
                  J’ai lu et j’accepte les{' '}
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'legal', doc: 'terms' })}
                    className="text-primary underline cursor-pointer"
                  >
                    conditions d’utilisation
                  </button>{' '}
                  et la{' '}
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'legal', doc: 'privacy' })}
                    className="text-primary underline cursor-pointer"
                  >
                    politique de confidentialité
                  </button>
                  .
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting || googleSubmitting}
                className="w-full mt-1 px-6 py-3 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Création...' : 'Créer mon compte'}
              </button>

              <div className="flex items-center gap-3 my-1">
                <span className="h-px flex-1 bg-outline-variant" />
                <span className="text-[11px] font-medium uppercase tracking-wider text-on-surface-variant">ou</span>
                <span className="h-px flex-1 bg-outline-variant" />
              </div>

              <button
                type="button"
                onClick={handleGoogleAuth}
                disabled={submitting || googleSubmitting}
                className="w-full px-5 py-2.5 rounded bg-surface-container-lowest border border-outline-variant hover:border-on-surface hover:bg-surface-container-low transition-colors flex items-center justify-center gap-3 text-sm font-medium text-on-surface cursor-pointer disabled:opacity-60"
              >
                <svg
                  className="w-[18px] h-[18px] shrink-0"
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                  <path fill="none" d="M0 0h48v48H0z" />
                </svg>
                <span>{googleSubmitting ? 'Connexion Google en cours...' : 'Continuer avec Google'}</span>
              </button>
            </form>
          )}

          {mode === 'claim-admin' && !adminClaimed && (
            <form onSubmit={handleClaimAdmin} className="flex flex-col gap-4">
              <p className="text-xs text-on-surface-variant leading-relaxed">
                Aucun administrateur n’est encore configuré. Définissez le premier compte Administrateur (Barreau) pour valider les inscriptions d’avocats et consulter les journaux d’audit.
              </p>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-on-surface">Nom de l’administrateur</span>
                <input
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="Conseil de l’Ordre"
                  className="w-full px-3.5 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-on-surface">Email administrateur</span>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="admin@juridixe.ci"
                  className="w-full px-3.5 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-on-surface">Mot de passe (8+ caractères)</span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                />
              </label>

              {requiresBootstrapSecret && (
                <label className="flex flex-col gap-1">
                  <span className="text-xs font-semibold text-on-surface">Code secret ADMIN_BOOTSTRAP_SECRET</span>
                  <input
                    type="password"
                    required
                    value={bootstrapSecret}
                    onChange={(e) => setBootstrapSecret(e.target.value)}
                    placeholder="Secret configuré sur le serveur"
                    className="w-full px-3.5 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                  />
                </label>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-1 px-6 py-3 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Initialisation...' : 'Initialiser le compte Administrateur'}
              </button>
            </form>
          )}

          {!adminClaimed && mode !== 'claim-admin' && (
            <div className="pt-3 border-t border-outline-variant flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
                <Shield className="w-3.5 h-3.5 text-secondary" />
                Administration Barreau non initialisée
              </span>
              <button
                type="button"
                onClick={() => {
                  setMode('claim-admin');
                  setError(null);
                }}
                className="font-semibold text-primary hover:underline cursor-pointer"
              >
                Initialiser
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
