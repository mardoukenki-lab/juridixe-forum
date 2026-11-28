import React, { useEffect, useState } from 'react';
import { ArrowRight, Lock, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import { formatRelativeDateFr, getInitials, IVORIAN_CITIES, LEGAL_DOMAINS } from '../lib/format.ts';
import type { AppRoute, ForumQuestion } from '../types/juridixe.ts';

interface ForumPageProps {
  initialDomain?: string;
  initialSearch?: string;
  navigate: (next: AppRoute) => void;
}

export function ForumPage({ initialDomain = 'all', initialSearch = '', navigate }: ForumPageProps) {
  const { user, hasPermission } = useAuth();
  const [domain, setDomain] = useState(initialDomain);
  const [search, setSearch] = useState(initialSearch);
  const [questions, setQuestions] = useState<ForumQuestion[]>([]);
  const [loading, setLoading] = useState(true);

  // Ask question form state
  const [qDomain, setQDomain] = useState<string>(LEGAL_DOMAINS[0]);
  const [qCity, setQCity] = useState<string>(IVORIAN_CITIES[0]);
  const [qTitle, setQTitle] = useState('');
  const [qBody, setQBody] = useState('');
  const [qConfidential, setQConfidential] = useState('');
  const [qAnonymous, setQAnonymous] = useState(true);
  const [qPrivate, setQPrivate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Answer state per question
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);

  // Signalement / suppression
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('donnees_personnelles');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  async function fetchQuestions() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (domain !== 'all') params.set('domain', domain);
      if (search.trim()) params.set('search', search.trim());
      const res = await apiRequest<{ questions: ForumQuestion[] }>(`/api/questions?${params.toString()}`);
      setQuestions(res.questions);
    } catch {
      setQuestions([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchQuestions();
  }, [domain, search, user?.id]);

  async function handleAskQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      navigate({ page: 'auth', initialMode: 'login' });
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    setSubmitMessage(null);
    try {
      await apiRequest('/api/questions', {
        method: 'POST',
        body: JSON.stringify({
          domain: qDomain,
          city: qCity,
          title: qTitle,
          body: qBody,
          confidentialContext: qConfidential.trim() || undefined,
          isAnonymous: qAnonymous,
          isPrivate: qPrivate,
        }),
      });
      setQTitle('');
      setQBody('');
      setQConfidential('');
      setSubmitMessage('Votre question a été enregistrée en base sécurisée.');
      await fetchQuestions();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Erreur lors de la publication.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReport(questionId: string) {
    setActionMessage(null);
    try {
      await apiRequest(`/api/questions/${questionId}/report`, {
        method: 'POST',
        body: JSON.stringify({ reason: reportReason }),
      });
      setReportingId(null);
      setActionMessage('Merci, votre signalement a été transmis à l’équipe de modération.');
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Impossible d’envoyer le signalement.');
    }
  }

  async function handleDeleteQuestion(questionId: string, asAdmin: boolean) {
    setActionMessage(null);
    try {
      await apiRequest(asAdmin ? `/api/admin/questions/${questionId}` : `/api/questions/${questionId}`, {
        method: 'DELETE',
      });
      setConfirmDeleteId(null);
      await fetchQuestions();
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  }

  async function handleSubmitReply(e: React.FormEvent, questionId: string) {
    e.preventDefault();
    setReplyError(null);
    try {
      await apiRequest(`/api/questions/${questionId}/answers`, {
        method: 'POST',
        body: JSON.stringify({ content: replyContent }),
      });
      setReplyingTo(null);
      setReplyContent('');
      await fetchQuestions();
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : 'Impossible de publier la réponse.');
    }
  }

  return (
    <div className="flex flex-col">
      {/* Header & Domain Filters */}
      <section className="border-b border-outline-variant bg-surface-container-lowest">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 flex flex-col gap-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div className="flex flex-col gap-2 max-w-2xl">
              <span className="font-label text-xs text-secondary">Forum juridique · Côte d’Ivoire</span>
              <h1 className="font-display text-4xl text-on-surface text-balance">
                Questions & réponses du Barreau
              </h1>
              <p className="text-base text-on-surface-variant">
                Consultez les échanges juridiques ou soumettez votre situation en toute confidentialité.
              </p>
            </div>

            <div className="w-full lg:w-96">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-xs text-on-surface-variant">Rechercher dans le forum</span>
                <div className="relative flex items-center">
                  <Search
                    className="w-4 h-4 absolute left-3.5 text-on-surface-variant pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Préavis, ACD, SARL, Pension..."
                    className="w-full pl-10 pr-4 py-2.5 rounded bg-surface text-on-surface placeholder:text-on-surface-variant border border-on-surface focus:border-primary focus:ring-1 focus:ring-primary text-sm"
                  />
                </div>
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDomain('all')}
              className={`px-4 py-2 rounded border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                domain === 'all'
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface text-on-surface border-outline-variant hover:border-on-surface'
              }`}
            >
              Tous les domaines
            </button>
            {LEGAL_DOMAINS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDomain(d)}
                className={`px-4 py-2 rounded border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  domain === d
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface text-on-surface border-outline-variant hover:border-on-surface'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Main Grid */}
      <section className="bg-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Threads Column */}
          <div className="lg:col-span-8 flex flex-col gap-5">
            <div className="flex items-center justify-between pb-3 border-b border-outline-variant">
              <span className="font-label text-xs text-on-surface tabular-nums">
                {loading
                  ? 'Chargement...'
                  : `${questions.length} ${questions.length > 1 ? 'questions enregistrées' : 'question enregistrée'}`}
              </span>
              <span className="font-label text-xs text-on-surface-variant">Triées par date</span>
            </div>

            {actionMessage && (
              <p role="status" className="text-xs p-3 rounded border border-outline-variant bg-surface-container-low text-on-surface">
                {actionMessage}
              </p>
            )}

            {!loading && questions.length === 0 ? (
              <div className="bg-surface-container-lowest border border-outline-variant rounded p-8 text-center flex flex-col gap-2">
                <h2 className="text-base font-semibold text-on-surface">
                  Aucune question dans ce domaine pour le moment
                </h2>
                <p className="text-sm text-on-surface-variant">
                  Utilisez le formulaire ci-contre pour soumettre votre première question juridique.
                </p>
              </div>
            ) : (
              questions.map((q) => (
                <article
                  key={q.id}
                  className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-4"
                >
                  <header className="flex flex-wrap items-center justify-between gap-2 text-xs font-label text-on-surface-variant">
                    <span className="text-primary">
                      {q.domain} · {q.city}
                      {q.isPrivate ? ' · Privée' : ''}
                    </span>
                    <span className="tabular-nums">{formatRelativeDateFr(q.createdAt)}</span>
                  </header>

                  <div className="flex flex-col gap-1.5">
                    <h2 className="text-lg font-bold text-on-surface">{q.title}</h2>
                    <p className="text-sm text-on-surface-variant leading-relaxed whitespace-pre-line">
                      {q.body}
                    </p>
                    <p className="text-xs text-on-surface-variant">Par {q.authorDisplay}</p>
                  </div>

                  {q.confidentialContext && (
                    <div className="p-3.5 rounded bg-secondary-container text-on-secondary-container border border-secondary text-xs flex flex-col gap-1">
                      <span className="font-label font-semibold inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        Contexte confidentiel (avocats vérifiés)
                      </span>
                      <p className="leading-relaxed">{q.confidentialContext}</p>
                    </div>
                  )}

                  {/* Verified Lawyer Answers */}
                  {q.answers.length > 0 && (
                    <div className="flex flex-col gap-3">
                      {q.answers.map((ans) => (
                        <div
                          key={ans.id}
                          className="bg-surface-container-low border border-outline-variant rounded p-4 flex items-start gap-3"
                        >
                          <div className="w-9 h-9 rounded-full bg-primary text-on-primary flex items-center justify-center font-label text-xs shrink-0">
                            {getInitials(ans.lawyerName)}
                          </div>
                          <div className="flex flex-col gap-1 flex-1 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-on-surface">
                                {ans.lawyerName} · Barreau {ans.barNumber}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  navigate({ page: 'lawyer-profile', lawyerId: ans.lawyerProfileId })
                                }
                                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer"
                              >
                                <span>Voir le cabinet</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            </div>
                            <p className="text-sm text-on-surface-variant leading-relaxed whitespace-pre-line">
                              {ans.content}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Verified Lawyer Reply Action */}
                  {hasPermission('question:answer') && (
                    <div className="pt-2 border-t border-outline-variant flex flex-col gap-3">
                      {replyingTo === q.id ? (
                        <form onSubmit={(e) => handleSubmitReply(e, q.id)} className="flex flex-col gap-2">
                          <textarea
                            rows={3}
                            required
                            value={replyContent}
                            onChange={(e) => setReplyContent(e.target.value)}
                            placeholder="Rédigez votre éclairage juridique (min. 15 caractères)..."
                            className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-sm focus:border-primary focus:ring-1 focus:ring-primary"
                          />
                          {replyError && <p className="text-xs text-error">{replyError}</p>}
                          <div className="flex items-center gap-2">
                            <button
                              type="submit"
                              className="px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                            >
                              Publier la réponse
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReplyingTo(null);
                                setReplyError(null);
                              }}
                              className="px-4 py-2 rounded border border-outline-variant text-xs font-semibold cursor-pointer"
                            >
                              Annuler
                            </button>
                          </div>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setReplyingTo(q.id);
                            setReplyContent('');
                          }}
                          className="self-start px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer"
                        >
                          Rédiger une réponse du Barreau
                        </button>
                      )}
                    </div>
                  )}

                  {/* Actions : signaler / supprimer */}
                  {user && (
                    <div className="pt-2 border-t border-outline-variant flex flex-wrap items-center gap-3 text-xs">
                      {user.role === 'admin' && typeof q.reportsCount === 'number' && q.reportsCount > 0 && (
                        <span className="font-semibold text-error">
                          {q.reportsCount} signalement{q.reportsCount > 1 ? 's' : ''}
                        </span>
                      )}
                      {q.isOwner ? (
                        confirmDeleteId === q.id ? (
                          <span className="inline-flex flex-wrap items-center gap-2">
                            <span className="text-on-surface-variant">Supprimer définitivement cette question ?</span>
                            <button
                              type="button"
                              onClick={() => handleDeleteQuestion(q.id, false)}
                              className="px-2 py-1 rounded bg-error text-on-error font-semibold cursor-pointer"
                            >
                              Confirmer
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-on-surface-variant hover:underline cursor-pointer"
                            >
                              Annuler
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(q.id)}
                            className="text-error hover:underline cursor-pointer"
                          >
                            Supprimer ma question
                          </button>
                        )
                      ) : (
                        <>
                          {reportingId === q.id ? (
                            <span className="inline-flex flex-wrap items-center gap-2">
                              <select
                                value={reportReason}
                                onChange={(e) => setReportReason(e.target.value)}
                                className="px-2 py-1 rounded bg-surface border border-outline-variant"
                              >
                                <option value="donnees_personnelles">Données personnelles</option>
                                <option value="contenu_illicite">Contenu illicite</option>
                                <option value="diffamation">Propos diffamatoires</option>
                                <option value="spam">Publicité / spam</option>
                                <option value="autre">Autre</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => handleReport(q.id)}
                                className="px-2 py-1 rounded bg-primary text-on-primary font-semibold cursor-pointer"
                              >
                                Envoyer
                              </button>
                              <button
                                type="button"
                                onClick={() => setReportingId(null)}
                                className="text-on-surface-variant hover:underline cursor-pointer"
                              >
                                Annuler
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setReportingId(q.id)}
                              className="text-on-surface-variant hover:underline cursor-pointer"
                            >
                              Signaler
                            </button>
                          )}
                          {user.role === 'admin' &&
                            (confirmDeleteId === q.id ? (
                              <span className="inline-flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteQuestion(q.id, true)}
                                  className="px-2 py-1 rounded bg-error text-on-error font-semibold cursor-pointer"
                                >
                                  Confirmer la suppression
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="text-on-surface-variant hover:underline cursor-pointer"
                                >
                                  Annuler
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(q.id)}
                                className="text-error hover:underline cursor-pointer"
                              >
                                Supprimer (modération)
                              </button>
                            ))}
                        </>
                      )}
                    </div>
                  )}
                </article>
              ))
            )}
          </div>

          {/* Ask Question Form */}
          <aside className="lg:col-span-4">
            <div className="bg-surface-container-lowest border border-on-surface rounded p-6 flex flex-col gap-5">
              <div className="flex flex-col gap-1 border-b border-outline-variant pb-4">
                <span className="font-label text-xs text-secondary">Dépôt sécurisé</span>
                <h2 className="text-lg font-bold text-on-surface">Poser une question juridique</h2>
                <p className="text-xs text-on-surface-variant">
                  Réponse par un avocat vérifié du Barreau.
                </p>
              </div>

              {user && !hasPermission('question:create') ? (
                <p className="text-sm text-on-surface-variant">
                  Seuls les comptes justiciables (citoyen / PME) peuvent déposer une nouvelle question juridique.
                </p>
              ) : (
                <form onSubmit={handleAskQuestion} className="flex flex-col gap-4">
                  <p className="text-xs leading-relaxed p-3 rounded border border-outline-variant bg-surface-container-low text-on-surface-variant">
                    <strong className="text-on-surface">Avant de publier :</strong> n’écrivez ni noms, ni téléphone, ni
                    adresse, ni numéro de dossier. Une question publique est lisible par tout le monde ; « Masquer mon
                    nom » ne cache pas ce que vous écrivez. Les réponses du forum sont des informations générales, pas
                    un conseil juridique personnalisé. Vous pouvez supprimer votre question à tout moment.
                  </p>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-on-surface">Domaine de droit</span>
                    <select
                      value={qDomain}
                      onChange={(e) => setQDomain(e.target.value)}
                      className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-sm"
                    >
                      {LEGAL_DOMAINS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-on-surface">Ville concernée</span>
                    <select
                      value={qCity}
                      onChange={(e) => setQCity(e.target.value)}
                      className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-sm"
                    >
                      {IVORIAN_CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-on-surface">Titre de votre question</span>
                    <input
                      type="text"
                      required
                      minLength={6}
                      value={qTitle}
                      onChange={(e) => setQTitle(e.target.value)}
                      placeholder="Ex. Contestation d’un solde de tout compte"
                      className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-sm"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-on-surface">Exposé de la situation</span>
                    <textarea
                      rows={4}
                      required
                      minLength={15}
                      value={qBody}
                      onChange={(e) => setQBody(e.target.value)}
                      placeholder="Décrivez les faits principaux..."
                      className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-sm"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-on-surface">
                      Précisions confidentielles (optionnel)
                    </span>
                    <textarea
                      rows={2}
                      value={qConfidential}
                      onChange={(e) => setQConfidential(e.target.value)}
                      placeholder="Références, montants ou coordonnées visibles uniquement des avocats vérifiés..."
                      className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-xs"
                    />
                  </label>

                  <div className="flex flex-col gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={qAnonymous}
                        onChange={(e) => setQAnonymous(e.target.checked)}
                        className="rounded-sm border-outline-variant text-primary"
                      />
                      <span className="text-xs text-on-surface-variant">Masquer mon nom publiquement</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={qPrivate}
                        onChange={(e) => setQPrivate(e.target.checked)}
                        className="rounded-sm border-outline-variant text-primary"
                      />
                      <span className="text-xs text-on-surface-variant">
                        Question privée (visible uniquement par vous et les avocats vérifiés)
                      </span>
                    </label>
                  </div>

                  {submitError && <p className="text-xs text-error">{submitError}</p>}
                  {submitMessage && <p className="text-xs text-success">{submitMessage}</p>}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full px-5 py-3 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {user
                      ? submitting
                        ? 'Publication...'
                        : 'Publier ma question'
                      : 'Se connecter pour publier'}
                  </button>
                </form>
              )}
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}
