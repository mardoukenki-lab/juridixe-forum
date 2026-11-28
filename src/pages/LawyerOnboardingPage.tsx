import React, { useState } from 'react';
import { CalendarDays, CheckCircle2, MessageSquareText, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import { IVORIAN_CITIES, LEGAL_DOMAINS } from '../lib/format.ts';
import type { AppRoute, AuthUser } from '../types/juridixe.ts';

interface LawyerOnboardingPageProps {
  navigate: (next: AppRoute) => void;
}

export function LawyerOnboardingPage({ navigate }: LawyerOnboardingPageProps) {
  const { user, setSession } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [barNumber, setBarNumber] = useState('');
  const [cabinetName, setCabinetName] = useState('');
  const [city, setCity] = useState<string>(IVORIAN_CITIES[0]);
  const [selectedSpecialties, setSelectedSpecialties] = useState<string[]>([LEGAL_DOMAINS[0]]);
  const [yearsExperience, setYearsExperience] = useState(5);
  const [consultationFeeFcfa, setConsultationFeeFcfa] = useState(25000);
  const [officeAddress, setOfficeAddress] = useState('');
  const [barDocumentRef, setBarDocumentRef] = useState('');
  const [bio, setBio] = useState('');
  const [accept, setAccept] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleSpecialty(spec: string) {
    setSelectedSpecialties((prev) =>
      prev.includes(spec) ? (prev.length > 1 ? prev.filter((s) => s !== spec) : prev) : [...prev, spec]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          role: 'lawyer',
          fullName,
          email,
          password,
          city,
          phone: phone.trim() || undefined,
          acceptTerms: accept,
          lawyerDetails: {
            barNumber,
            cabinetName,
            specialties: selectedSpecialties,
            languages: ['Français'],
            yearsExperience,
            consultationFeeFcfa,
            bio,
            officeAddress,
            barDocumentRef,
          },
        }),
      });
      await setSession(res.token, res.user);
      navigate({ page: 'dashboard' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’inscription du cabinet.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col">
      <section className="border-b border-outline-variant bg-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Column (6 cols) */}
          <div className="lg:col-span-6 flex flex-col gap-6">
            <span className="font-label text-xs text-secondary">
              Espace professionnel · Barreau de Côte d’Ivoire & UEMOA
            </span>

            <h1 className="font-display text-4xl sm:text-5xl text-on-surface leading-[1.08] text-balance">
              Développez votre cabinet avec des dossiers qualifiés.
            </h1>

            <p className="text-base sm:text-lg text-on-surface-variant leading-relaxed max-w-prose">
              Rejoignez le réseau d’avocats vérifiés sur Juridixe : éclairez les citoyens sur le forum juridique, publiez votre fiche cabinet et gérez vos dossiers en toute confidentialité.
            </p>

            <div className="flex flex-col gap-5 pt-4 border-t border-outline-variant">
              <div className="flex items-start gap-4">
                <ShieldCheck className="w-6 h-6 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex flex-col gap-1">
                  <h2 className="text-base font-semibold text-on-surface">
                    Fiche cabinet certifiée Barreau
                  </h2>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    Votre numéro d’inscription et votre justificatif sont vérifiés par l’administration avant l’activation de votre espace avocat.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <MessageSquareText className="w-6 h-6 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex flex-col gap-1">
                  <h2 className="text-base font-semibold text-on-surface">
                    Questions ciblées et échanges confidentiels
                  </h2>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    Accédez aux questions juridiques et aux pièces partagées par vos clients avec isolation stricte par rôle.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <CalendarDays className="w-6 h-6 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex flex-col gap-1">
                  <h2 className="text-base font-semibold text-on-surface">
                    Agenda et honoraires maîtrisés
                  </h2>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    Définissez librement vos honoraires de consultation (en FCFA), vos créneaux et votre disponibilité au cabinet ou en visioconférence.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column (6 cols): Onboarding Form */}
          <div className="lg:col-span-6">
            <div className="bg-surface-container-lowest border border-on-surface rounded p-8 flex flex-col gap-6">
              <div className="flex flex-col gap-1 border-b border-outline-variant pb-4">
                <span className="font-label text-xs text-secondary">Inscription Barreau</span>
                <h2 className="text-2xl font-bold text-on-surface">Créer votre fiche avocat</h2>
              </div>

              {user ? (
                <div className="flex flex-col gap-4">
                  <div className="flex items-center gap-2 text-primary font-semibold text-sm">
                    <CheckCircle2 className="w-5 h-5" />
                    <span>Vous êtes connecté en tant que {user.fullName} ({user.role}).</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'dashboard' })}
                    className="px-5 py-3 rounded bg-primary text-on-primary text-sm font-semibold cursor-pointer self-start"
                  >
                    Accéder à mon tableau de bord
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-on-surface">Nom complet</span>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Me Kouassi Konan"
                        className="w-full px-3 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-on-surface">Email professionnel</span>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="contact@cabinet.ci"
                        className="w-full px-3 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-on-surface">Mot de passe (8+ car.)</span>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-on-surface">Téléphone professionnel</span>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="01 01 68 25 35"
                        className="w-full px-3 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-on-surface">N° d’inscription au Barreau</span>
                      <input
                        type="text"
                        required
                        value={barNumber}
                        onChange={(e) => setBarNumber(e.target.value)}
                        placeholder="CI-0418"
                        className="w-full px-3 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-on-surface">Nom du cabinet</span>
                      <input
                        type="text"
                        required
                        value={cabinetName}
                        onChange={(e) => setCabinetName(e.target.value)}
                        placeholder="Cabinet Konan & Associés"
                        className="w-full px-3 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-on-surface">Ville / Commune</span>
                      <select
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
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
                      <span className="text-xs font-semibold text-on-surface">Années d’exercice</span>
                      <input
                        type="number"
                        min={0}
                        max={65}
                        required
                        value={yearsExperience}
                        onChange={(e) => setYearsExperience(Number(e.target.value))}
                        className="w-full px-3 py-2.5 rounded bg-surface border border-outline-variant text-sm tabular-nums"
                      />
                    </label>

                    <label className="flex flex-col gap-1">
                      <span className="text-xs font-semibold text-on-surface">Consultation (FCFA)</span>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        required
                        value={consultationFeeFcfa}
                        onChange={(e) => setConsultationFeeFcfa(Number(e.target.value))}
                        className="w-full px-3 py-2.5 rounded bg-surface border border-outline-variant text-sm tabular-nums"
                      />
                    </label>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-on-surface">Spécialités principales</span>
                    <div className="flex flex-wrap gap-2">
                      {LEGAL_DOMAINS.map((spec) => {
                        const active = selectedSpecialties.includes(spec);
                        return (
                          <button
                            key={spec}
                            type="button"
                            onClick={() => toggleSpecialty(spec)}
                            className={`px-3 py-1.5 rounded border text-xs cursor-pointer ${
                              active
                                ? 'bg-primary text-on-primary border-primary font-semibold'
                                : 'bg-surface text-on-surface border-outline-variant'
                            }`}
                          >
                            {spec}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-on-surface">
                      Adresse du cabinet
                    </span>
                    <input
                      type="text"
                      required
                      value={officeAddress}
                      onChange={(e) => setOfficeAddress(e.target.value)}
                      placeholder="Immeuble Les Harmonies, Bd Roume, Plateau"
                      className="w-full px-3 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-on-surface">
                      Référence attestation Barreau
                    </span>
                    <input
                      type="text"
                      required
                      value={barDocumentRef}
                      onChange={(e) => setBarDocumentRef(e.target.value)}
                      placeholder="Attestation Ordre des Avocats n°..."
                      className="w-full px-3 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-on-surface">Présentation du cabinet</span>
                    <textarea
                      rows={3}
                      required
                      minLength={10}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Présentez votre parcours devant les juridictions..."
                      className="w-full px-3 py-2.5 rounded bg-surface border border-outline-variant text-sm"
                    />
                  </label>

                  <label className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={accept}
                      onChange={(e) => setAccept(e.target.checked)}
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
                      . Je certifie que les informations et justificatifs fournis sont exacts.
                    </span>
                  </label>

                  {error && <p className="text-xs text-error">{error}</p>}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full mt-1 px-6 py-3 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Enregistrement sécurisé...' : 'Soumettre ma demande d’inscription'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
