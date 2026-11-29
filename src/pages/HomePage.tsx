import React, { useEffect, useState } from 'react';
import { ArrowRight, Gavel, Search, ShieldCheck } from 'lucide-react';
import DotGrid from '../components/DotGrid.tsx';
import SplashCursor from '../components/SplashCursor.tsx';
import { apiRequest } from '../lib/api.ts';
import { formatFcfa, formatRelativeDateFr, getInitials, LEGAL_DOMAINS } from '../lib/format.ts';
import type { AppRoute, ForumQuestion, LawyerProfile, PlatformStats } from '../types/juridixe.ts';

interface HomePageProps {
  navigate: (next: AppRoute) => void;
}

export function HomePage({ navigate }: HomePageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [lawyers, setLawyers] = useState<LawyerProfile[]>([]);
  const [questions, setQuestions] = useState<ForumQuestion[]>([]);
  const [stats, setStats] = useState<PlatformStats>({
    verifiedLawyers: 0,
    totalAnswers: 0,
    totalQuestions: 0,
    activeDomains: 0,
  });
  const [loading, setLoading] = useState(true);
  const [heroImgError, setHeroImgError] = useState(false);
  const [aboutImgError, setAboutImgError] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [lawyersRes, questionsRes, statsRes] = await Promise.all([
          apiRequest<{ lawyers: LawyerProfile[] }>('/api/lawyers'),
          apiRequest<{ questions: ForumQuestion[] }>('/api/questions'),
          apiRequest<PlatformStats>('/api/stats'),
        ]);
        if (!active) return;
        setLawyers(lawyersRes.lawyers);
        setQuestions(questionsRes.questions);
        setStats(statsRes);
      } catch {
        // Keep clean empty states on transient error
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const spotlightLawyer = lawyers[0] ?? null;
  const recentQuestions = questions.slice(0, 3);
  const previewLawyers = lawyers.slice(0, 3);

  function handleQuickSearch(e: React.FormEvent) {
    e.preventDefault();
    navigate({ page: 'directory', initialSearch: searchQuery.trim() });
  }

  return (
    <div className="flex flex-col">
      {/* Asymmetric 7/5 Split Hero */}
      <section className="relative overflow-hidden border-b border-outline-variant bg-surface">
        <div aria-hidden="true" className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
          <DotGrid
            baseColor="#C4C6CF"
            activeColor="#022448"
            shape="circle"
            dotSize={4}
            gap={22}
            proximity={140}
            strength={1}
            bounce={0.6}
            tension={0.4}
            returnDuration={0.8}
            shockRadius={320}
            shockStrength={5}
            swell={0.8}
            stretch={0.5}
            glow={0.35}
            fade={0.25}
            opacity={0.42}
            intro={true}
            clickShock={false}
          />
        </div>
        <SplashCursor
          rainbow
          size={1}
          force={1}
          swirl={3}
          trail={1}
          clickSplash
          contained
        />
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left Column (7 cols) */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-6">
            <div className="flex flex-col gap-5">
              <p className="font-label text-xs text-secondary tracking-wider">
                Barreau de Côte d’Ivoire · Espace UEMOA
              </p>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl text-on-surface leading-[1.06] tracking-tight text-balance">
                Vos droits, une réponse d’expert.
              </h1>

              <p className="text-base sm:text-lg text-on-surface-variant leading-relaxed max-w-prose">
                Posez votre question juridique ou prenez rendez-vous avec un avocat vérifié du Barreau de Côte d’Ivoire, dans un espace strictement confidentiel.
              </p>

              {/* Quick Search Bar */}
              <form onSubmit={handleQuickSearch} className="max-w-xl pt-1">
                <label className="flex flex-col gap-2">
                  <span className="font-label text-xs text-on-surface-variant">
                    Recherche rapide — question ou spécialité
                  </span>
                  <div className="relative flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search
                        className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Ex. Licenciement, Vérification ACD, Création SARL..."
                        className="w-full pl-10 pr-4 py-3 rounded bg-surface-container-lowest text-on-surface placeholder:text-on-surface-variant border border-on-surface focus:border-primary focus:ring-1 focus:ring-primary text-sm"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-5 py-3 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Rechercher
                    </button>
                  </div>
                </label>
              </form>

              {/* Dual CTA Row */}
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <button
                  type="button"
                  onClick={() => navigate({ page: 'forum' })}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded bg-primary text-on-primary border border-primary hover:bg-primary-container transition-colors text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Gavel className="w-4 h-4" aria-hidden="true" />
                  <span>Poser une question</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate({ page: 'directory' })}
                  className="inline-flex items-center justify-center px-6 py-3 rounded bg-surface-container-lowest text-on-surface border border-on-surface hover:bg-surface-container-low transition-colors text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Consulter l’annuaire
                </button>
              </div>
            </div>

            {/* Live Database Metrics Row */}
            <div className="grid grid-cols-3 gap-4 pt-6 border-t border-outline-variant">
              <div className="flex flex-col gap-0.5">
                <span className="text-2xl font-bold text-primary tabular-nums">
                  {loading ? '—' : stats.verifiedLawyers}
                </span>
                <span className="text-xs text-on-surface-variant">Avocats vérifiés</span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-2xl font-bold text-primary tabular-nums">
                  {loading ? '—' : stats.totalAnswers}
                </span>
                <span className="text-xs text-on-surface-variant">Réponses publiées</span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-2xl font-bold text-primary tabular-nums">
                  {loading ? '—' : stats.activeDomains}
                </span>
                <span className="text-xs text-on-surface-variant">Domaines actifs</span>
              </div>
            </div>
          </div>

          {/* Right Column (5 cols): Editorial Image + Verified Lawyer Spotlight */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <div className="overflow-hidden rounded border border-outline-variant bg-surface-container-lowest aspect-video">
              {!heroImgError ? (
                <img
                  src="/src/assets/images/hero_legal_cabinet_1795857205507.jpg"
                  alt="Cabinet juridique moderne au Plateau, Abidjan"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-primary text-on-primary text-center gap-2">
                  <ShieldCheck className="w-8 h-8" aria-hidden="true" />
                  <span className="font-display text-2xl">Barreau d’Abidjan · Plateau</span>
                </div>
              )}
            </div>

            {spotlightLawyer ? (
              <article className="bg-surface-container-lowest border border-on-surface rounded p-6 flex flex-col gap-4 flex-1 justify-between">
                <div className="flex items-center justify-between gap-2 border-b border-outline-variant pb-3 text-xs font-label text-on-surface-variant">
                  <span>Avocat vérifié · {spotlightLawyer.city}</span>
                  <span className="text-success font-semibold">
                    {spotlightLawyer.availableToday ? 'Disponible' : 'Sur rendez-vous'}
                  </span>
                </div>

                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-full bg-primary text-on-primary flex items-center justify-center font-label text-base shrink-0">
                    {getInitials(spotlightLawyer.fullName ?? spotlightLawyer.cabinetName)}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold text-on-surface truncate">
                      {spotlightLawyer.fullName}
                    </h2>
                    <p className="text-xs text-on-surface-variant truncate">
                      {spotlightLawyer.cabinetName} · Barreau {spotlightLawyer.barNumber}
                    </p>
                  </div>
                </div>

                <p className="text-sm text-on-surface-variant line-clamp-2 leading-relaxed">
                  {spotlightLawyer.bio}
                </p>

                <div className="pt-3 border-t border-outline-variant flex items-center justify-between text-xs">
                  <span className="font-label text-on-surface tabular-nums">
                    {spotlightLawyer.responsesCount ?? 0} réponses · {formatFcfa(spotlightLawyer.consultationFeeFcfa)}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'lawyer-profile', lawyerId: spotlightLawyer.id })}
                    className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline cursor-pointer"
                  >
                    <span>Voir le cabinet</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </article>
            ) : (
              <div className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col justify-between gap-4 flex-1">
                <div className="flex flex-col gap-1.5">
                  <span className="font-label text-xs text-secondary">ANNUAIRE EN DIRECT</span>
                  <h2 className="text-lg font-semibold text-on-surface">
                    Inscrivez le premier cabinet vérifié
                  </h2>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    Aucune donnée factice n’est affichée : dès qu’un avocat soumet son justificatif du Barreau et qu’un administrateur le valide, sa fiche apparaît ici.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'lawyer-onboarding' })}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline cursor-pointer self-start"
                >
                  <span>Inscrire un cabinet</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Specialties Quick Strip */}
      <section className="border-b border-outline-variant bg-surface-container-low">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <span className="font-label text-xs text-on-surface-variant shrink-0">
            Spécialités juridiques
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {LEGAL_DOMAINS.map((domain) => (
              <button
                key={domain}
                type="button"
                onClick={() => navigate({ page: 'directory', initialSpecialty: domain })}
                className="px-3 py-1.5 rounded bg-surface-container-lowest border border-outline-variant hover:border-primary text-xs text-on-surface transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {domain}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Forum Juridique Section */}
      <section id="forum" className="border-b border-outline-variant bg-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12 lg:py-16 flex flex-col gap-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="flex flex-col gap-2 max-w-2xl">
              <span className="font-label text-xs text-secondary">Forum juridique</span>
              <h2 className="font-display text-3xl sm:text-4xl text-on-surface text-balance">
                Échanges récents avec le Barreau
              </h2>
              <p className="text-sm sm:text-base text-on-surface-variant">
                Questions publiées en base de données par les justiciables et éclairages rédigés par des avocats vérifiés.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate({ page: 'forum' })}
              className="inline-flex items-center justify-center px-5 py-2.5 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
            >
              Accéder au forum
            </button>
          </div>

          {recentQuestions.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              {recentQuestions.map((q) => (
                <article
                  key={q.id}
                  className="h-full bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col justify-between gap-4"
                >
                  <div className="flex flex-col gap-2">
                    <div className="text-xs font-label text-on-surface-variant flex items-center justify-between gap-2">
                      <span className="text-primary truncate">{q.domain}</span>
                      <span className="tabular-nums shrink-0">{formatRelativeDateFr(q.createdAt)}</span>
                    </div>
                    <h3 className="text-base font-semibold text-on-surface leading-snug">{q.title}</h3>
                    <p className="text-sm text-on-surface-variant line-clamp-3 leading-relaxed">{q.body}</p>
                  </div>

                  <div className="pt-4 border-t border-outline-variant flex items-center justify-between gap-2 text-xs">
                    <span className={q.answers.length > 0 ? 'text-success font-semibold' : 'text-on-surface-variant'}>
                      {q.answers.length > 0
                        ? `Répondu par ${q.answers[0].lawyerName}`
                        : 'En attente d’avis du Barreau'}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate({ page: 'forum' })}
                      className="inline-flex items-center gap-1 text-primary font-semibold hover:underline cursor-pointer shrink-0"
                    >
                      <span>Lire</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="bg-surface-container-lowest border border-outline-variant rounded p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <h3 className="text-base font-semibold text-on-surface">Aucune question publiée pour le moment</h3>
                <p className="text-sm text-on-surface-variant">
                  Créez un compte justiciable et publiez la première question juridique du forum.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate({ page: 'forum' })}
                className="px-5 py-2.5 rounded bg-surface text-on-surface border border-on-surface hover:bg-surface-container-low text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Poser une question
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Annuaire Preview Section */}
      <section id="annuaire" className="border-b border-outline-variant bg-surface-container-low">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12 lg:py-16 flex flex-col gap-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="flex flex-col gap-2 max-w-xl">
              <span className="font-label text-xs text-secondary">Professionnels vérifiés</span>
              <h2 className="font-display text-3xl sm:text-4xl text-on-surface text-balance">
                Annuaire des avocats
              </h2>
              <p className="text-sm sm:text-base text-on-surface-variant">
                Chaque cabinet est validé par l’administration après vérification du numéro d’inscription au Barreau.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate({ page: 'directory' })}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline cursor-pointer self-start md:self-auto"
            >
              <span>Voir tout l’annuaire</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {previewLawyers.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              {previewLawyers.map((lawyer) => (
                <article
                  key={lawyer.id}
                  className="h-full bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col justify-between gap-5"
                >
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-full bg-primary text-on-primary flex items-center justify-center font-label text-sm shrink-0">
                        {getInitials(lawyer.fullName ?? lawyer.cabinetName)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-on-surface truncate">{lawyer.fullName}</h3>
                        <p className="text-xs text-on-surface-variant truncate">
                          {lawyer.city} · {lawyer.cabinetName}
                        </p>
                      </div>
                    </div>
                    <p className="text-sm text-on-surface-variant line-clamp-3 leading-relaxed">
                      {lawyer.bio}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-outline-variant flex items-center justify-between gap-2 text-xs">
                    <span className="font-label text-on-surface-variant tabular-nums">
                      {lawyer.responsesCount ?? 0} réponses
                      {lawyer.averageRating !== null ? ` · ${lawyer.averageRating}/5` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate({ page: 'lawyer-profile', lawyerId: lawyer.id })}
                      className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline cursor-pointer"
                    >
                      <span>Consulter</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="bg-surface-container-lowest border border-outline-variant rounded p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex flex-col gap-1">
                <h3 className="text-base font-semibold text-on-surface">Annuaire prêt pour vos premiers avocats</h3>
                <p className="text-sm text-on-surface-variant">
                  Les cabinets apparaîtront ici dès leur validation par le compte administrateur.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate({ page: 'auth', initialMode: 'claim-admin' })}
                className="px-5 py-2.5 rounded bg-surface text-on-surface border border-on-surface hover:bg-surface-container-low text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Espace validation Barreau
              </button>
            </div>
          )}
        </div>
      </section>

      {/* À propos (DayaTech) & Espace Avocat Split */}
      <section id="apropos" className="bg-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Left: DayaTech Vision */}
          <div className="lg:col-span-7 border border-outline-variant bg-surface-container-lowest rounded p-8 flex flex-col justify-between gap-6">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-7 flex flex-col gap-3">
                <span className="font-label text-xs text-secondary">DayaTech Vision · Confiance & Confidentialité</span>
                <h2 className="font-display text-3xl text-on-surface text-balance">
                  Démocratiser l’accès au droit en Côte d’Ivoire
                </h2>
                <p className="text-sm sm:text-base text-on-surface-variant leading-relaxed">
                  Juridixe facilite l’accès au droit en Côte d’Ivoire en garantissant un échange strictement confidentiel entre chaque justiciable et les avocats vérifiés du Barreau.
                </p>
              </div>
              <div className="md:col-span-5 overflow-hidden rounded border border-outline-variant aspect-[4/3]">
                {!aboutImgError ? (
                  <img
                    src="/src/assets/images/about_law_library_1795857205518.jpg"
                    alt="Codes civils et recueils de jurisprudence OHADA"
                    referrerPolicy="no-referrer"
                    onError={() => setAboutImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-surface-container-low flex items-center justify-center p-4 text-xs text-on-surface-variant">
                    Droit Ivoirien · OHADA
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-outline-variant">
              <div>
                <h3 className="text-sm font-semibold text-on-surface mb-1">Avocats vérifiés</h3>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Chaque professionnel inscrit présente son numéro et son attestation du Barreau avant d’exercer.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-on-surface mb-1">Accès cloisonné</h3>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Vos questions privées, rendez-vous et pièces restent visibles uniquement par vous et votre avocat.
                </p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-on-surface mb-1">Secret professionnel</h3>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Vos dossiers, notes confidentielles et pièces justificatives sont protégés à chaque étape.
                </p>
              </div>
            </div>
          </div>

          {/* Right: Vous êtes avocat ? */}
          <div className="lg:col-span-5 relative overflow-hidden bg-primary text-on-primary rounded p-8 flex flex-col justify-between gap-6 border border-primary">
            <div aria-hidden="true" className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
              <DotGrid
                baseColor="#2A4D7A"
                activeColor="#ffffff"
                shape="circle"
                dotSize={5}
                gap={18}
                proximity={140}
                strength={1}
                bounce={0.6}
                tension={0.4}
                returnDuration={0.8}
                shockRadius={320}
                shockStrength={5}
                swell={0.8}
                stretch={0.5}
                glow={0.5}
                fade={0.15}
                opacity={0.55}
                intro={true}
                clickShock={false}
              />
            </div>

            <div className="relative z-10 flex flex-col gap-3">
              <span className="font-label text-xs text-on-primary-container">Espace professionnel</span>
              <h2 className="font-display text-3xl sm:text-4xl text-on-primary text-balance">
                Vous êtes avocat ?
              </h2>
              <p className="text-sm sm:text-base text-on-primary-container leading-relaxed">
                Créez votre fiche cabinet, répondez aux questions qualifiées du forum et gérez vos consultations et dossiers clients en toute confidentialité.
              </p>
            </div>

            <div className="relative z-10 flex flex-col gap-3 pt-4">
              <button
                type="button"
                onClick={() => navigate({ page: 'lawyer-onboarding' })}
                className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded bg-surface-container-lowest text-on-surface hover:bg-surface-container-low transition-colors text-sm font-semibold cursor-pointer"
              >
                <span>Inscrire mon cabinet</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <span className="font-label text-xs text-on-primary-container text-center">
                Validation administrative sur numéro d’inscription au Barreau
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
