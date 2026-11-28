import React, { useEffect, useState } from 'react';
import { ArrowLeft, MapPin } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import { formatFcfa, formatRelativeDateFr, getInitials } from '../lib/format.ts';
import type { AppRoute, LawyerProfile, LawyerReview } from '../types/juridixe.ts';

interface LawyerProfilePageProps {
  lawyerId: string;
  navigate: (next: AppRoute) => void;
}

interface RecentAnswerItem {
  id: string;
  content: string;
  createdAt: string;
  questionId: string;
  questionTitle: string;
  domain: string;
}

export function LawyerProfilePage({ lawyerId, navigate }: LawyerProfilePageProps) {
  const { user, hasPermission } = useAuth();
  const [lawyer, setLawyer] = useState<LawyerProfile | null>(null);
  const [recentAnswers, setRecentAnswers] = useState<RecentAnswerItem[]>([]);
  const [reviews, setReviews] = useState<LawyerReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Booking state
  const [mode, setMode] = useState<'cabinet' | 'visio'>('cabinet');
  const [selectedSlot, setSelectedSlot] = useState('');
  const [clientNotes, setClientNotes] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingMessage, setBookingMessage] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);

  // Review state
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewMessage, setReviewMessage] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  async function loadProfile() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        lawyer: LawyerProfile;
        recentAnswers: RecentAnswerItem[];
        reviews: LawyerReview[];
      }>(`/api/lawyers/${lawyerId}`);
      setLawyer(res.lawyer);
      setRecentAnswers(res.recentAnswers);
      setReviews(res.reviews);
      if (res.lawyer.availableSlots.length > 0 && !selectedSlot) {
        setSelectedSlot(res.lawyer.availableSlots[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger cette fiche avocat.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProfile();
  }, [lawyerId]);

  async function handleBookConsultation(e: React.FormEvent) {
    e.preventDefault();
    if (!user) {
      navigate({ page: 'auth', initialMode: 'login' });
      return;
    }
    if (!selectedSlot) {
      setBookingError('Veuillez sélectionner un créneau disponible.');
      return;
    }

    setBookingLoading(true);
    setBookingError(null);
    setBookingMessage(null);
    try {
      await apiRequest('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          lawyerProfileId: lawyerId,
          mode,
          slotLabel: selectedSlot,
          clientNotes: clientNotes.trim() || undefined,
        }),
      });
      setBookingMessage('Rendez-vous enregistré. Votre motif confidentiel a été transmis à votre espace.');
      setClientNotes('');
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Erreur lors de la réservation.');
    } finally {
      setBookingLoading(false);
    }
  }

  async function handleReviewSubmit(e: React.FormEvent) {
    e.preventDefault();
    setReviewError(null);
    setReviewMessage(null);
    try {
      await apiRequest(`/api/lawyers/${lawyerId}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating, comment }),
      });
      setComment('');
      setReviewMessage('Votre avis a été enregistré.');
      await loadProfile();
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Impossible de publier cet avis.');
    }
  }

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12 text-sm text-on-surface-variant">
        Chargement de la fiche du cabinet...
      </div>
    );
  }

  if (error || !lawyer) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-12 flex flex-col gap-4">
        <p className="text-sm text-error">{error ?? 'Cabinet introuvable.'}</p>
        <button
          type="button"
          onClick={() => navigate({ page: 'directory' })}
          className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline cursor-pointer self-start"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Retour à l’annuaire</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col bg-surface">
      {/* Contextual Back Bar */}
      <div className="border-b border-outline-variant bg-surface-container-lowest">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-3 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate({ page: 'directory' })}
            className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Retour à l’annuaire des avocats</span>
          </button>
          <span className="hidden sm:inline font-label text-xs text-on-surface-variant">
            Fiche vérifiée · Barreau {lawyer.barNumber}
          </span>
        </div>
      </div>

      {/* 8/4 Detail Grid */}
      <div className="max-w-7xl mx-auto w-full px-4 sm:px-8 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column */}
        <div className="lg:col-span-8 flex flex-col gap-8">
          {/* Identity Card */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded p-8 flex flex-col gap-6">
            <div className="flex items-start gap-5">
              <div className="w-20 h-20 rounded-full bg-primary text-on-primary flex items-center justify-center font-label text-xl shrink-0">
                {getInitials(lawyer.fullName ?? lawyer.cabinetName)}
              </div>
              <div className="flex flex-col gap-1">
                <p className="font-label text-xs text-secondary">
                  Barreau {lawyer.barNumber} · {lawyer.availableToday ? 'Disponible aujourd’hui' : 'Sur rendez-vous'}
                </p>
                <h1 className="font-display text-3xl sm:text-4xl text-on-surface">{lawyer.fullName}</h1>
                <p className="text-sm text-on-surface-variant">
                  {lawyer.cabinetName} · {lawyer.city}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6 border-t border-outline-variant">
              <div className="flex flex-col gap-0.5">
                <span className="text-lg font-semibold text-primary tabular-nums">
                  {lawyer.yearsExperience} ans
                </span>
                <span className="text-xs text-on-surface-variant">D’exercice</span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-lg font-semibold text-primary tabular-nums">
                  {lawyer.responsesCount ?? 0}
                </span>
                <span className="text-xs text-on-surface-variant">Réponses publiques</span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-lg font-semibold text-primary tabular-nums">
                  {lawyer.averageRating !== null ? `${lawyer.averageRating} / 5` : 'Nouveau'}
                </span>
                <span className="text-xs text-on-surface-variant">
                  {lawyer.reviewsCount ?? 0} avis vérifiés
                </span>
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="text-lg font-semibold text-primary">{lawyer.languages.join(' · ')}</span>
                <span className="text-xs text-on-surface-variant">Langues</span>
              </div>
            </div>
          </section>

          {/* Bio & Specialties */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded p-8 flex flex-col gap-4">
            <span className="font-label text-xs text-secondary">Présentation du cabinet</span>
            <h2 className="text-xl font-bold text-on-surface">Parcours et domaines d’intervention</h2>
            <p className="text-sm sm:text-base text-on-surface-variant leading-relaxed whitespace-pre-line">
              {lawyer.bio}
            </p>
            <div className="flex flex-wrap gap-2 pt-2">
              {lawyer.specialties.map((s) => (
                <span
                  key={s}
                  className="px-3 py-1.5 rounded bg-surface-container-low border border-outline-variant text-xs text-on-surface"
                >
                  {s}
                </span>
              ))}
            </div>
          </section>

          {/* Recent Forum Answers */}
          <section className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-on-surface">Contributions sur le forum</h2>
              <span className="font-label text-xs text-on-surface-variant tabular-nums">
                {recentAnswers.length} affichée(s)
              </span>
            </div>

            {recentAnswers.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {recentAnswers.map((ans) => (
                  <article
                    key={ans.id}
                    className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col justify-between gap-3"
                  >
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs font-label text-on-surface-variant">
                        <span className="text-primary">{ans.domain}</span>
                        <span>{formatRelativeDateFr(ans.createdAt)}</span>
                      </div>
                      <h3 className="text-base font-semibold text-on-surface">{ans.questionTitle}</h3>
                      <p className="text-sm text-on-surface-variant line-clamp-4 leading-relaxed">
                        {ans.content}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="bg-surface-container-lowest border border-outline-variant rounded p-6 text-sm text-on-surface-variant">
                Cet avocat n’a pas encore publié de réponse publique sur le forum.
              </div>
            )}
          </section>

          {/* Reviews */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded p-8 flex flex-col gap-6">
            <div className="flex items-center justify-between border-b border-outline-variant pb-4">
              <h2 className="text-xl font-bold text-on-surface">Avis des justiciables</h2>
              <span className="font-label text-xs text-secondary tabular-nums">
                {lawyer.averageRating !== null ? `${lawyer.averageRating} / 5 · ` : ''}
                {reviews.length} avis
              </span>
            </div>

            {reviews.length > 0 ? (
              <div className="flex flex-col gap-5">
                {reviews.map((rev) => (
                  <div key={rev.id} className="flex flex-col gap-1.5 pb-5 border-b border-outline-variant last:border-b-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-on-surface">
                        {rev.clientName} · {rev.clientCity}
                      </span>
                      <span className="font-label text-xs text-on-surface-variant tabular-nums">
                        {rev.rating}/5 · {formatRelativeDateFr(rev.createdAt)}
                      </span>
                    </div>
                    <p className="text-sm text-on-surface-variant leading-relaxed">{rev.comment}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-on-surface-variant">Aucun avis publié pour le moment.</p>
            )}

            {hasPermission('review:create_own') && (
              <form onSubmit={handleReviewSubmit} className="pt-4 border-t border-outline-variant flex flex-col gap-3">
                <h3 className="text-sm font-semibold text-on-surface">Laisser un avis vérifié</h3>
                <div className="flex items-center gap-3">
                  <label htmlFor="review-rating" className="text-xs text-on-surface-variant">
                    Note :
                  </label>
                  <select
                    id="review-rating"
                    value={rating}
                    onChange={(e) => setRating(Number(e.target.value))}
                    className="px-3 py-1.5 rounded border border-outline-variant bg-surface text-sm"
                  >
                    <option value={5}>5 / 5 — Excellent</option>
                    <option value={4}>4 / 5 — Très bien</option>
                    <option value={3}>3 / 5 — Satisfaisant</option>
                    <option value={2}>2 / 5 — Moyen</option>
                    <option value={1}>1 / 5 — Insuffisant</option>
                  </select>
                </div>
                <textarea
                  rows={3}
                  required
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Partagez votre retour sur la consultation..."
                  className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-sm focus:border-primary focus:ring-1 focus:ring-primary"
                />
                {reviewError && <p className="text-xs text-error">{reviewError}</p>}
                {reviewMessage && <p className="text-xs text-success">{reviewMessage}</p>}
                <button
                  type="submit"
                  className="self-start px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                >
                  Publier mon avis
                </button>
              </form>
            )}
          </section>
        </div>

        {/* Right Column (4 cols): Booking Card */}
        <aside className="lg:col-span-4">
          <form
            onSubmit={handleBookConsultation}
            className="bg-surface-container-lowest border border-on-surface rounded p-6 flex flex-col gap-5"
          >
            <div className="flex flex-col gap-1 border-b border-outline-variant pb-4">
              <span className="font-label text-xs text-secondary">Prendre rendez-vous</span>
              <h2 className="text-lg font-bold text-on-surface">Consultation juridique</h2>
              <p className="text-xs text-on-surface-variant tabular-nums">
                Honoraire d’orientation : {formatFcfa(lawyer.consultationFeeFcfa)} · 30 min
              </p>
            </div>

            {/* Mode Toggle */}
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-xs text-on-surface-variant">Format de consultation</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMode('cabinet')}
                  className={`px-3 py-2 rounded border text-xs font-semibold cursor-pointer ${
                    mode === 'cabinet'
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface text-on-surface border-outline-variant'
                  }`}
                >
                  Au cabinet
                </button>
                <button
                  type="button"
                  onClick={() => setMode('visio')}
                  className={`px-3 py-2 rounded border text-xs font-semibold cursor-pointer ${
                    mode === 'visio'
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface text-on-surface border-outline-variant'
                  }`}
                >
                  Visioconférence
                </button>
              </div>
            </div>

            {/* Slots */}
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-xs text-on-surface-variant">Créneaux disponibles</span>
              <div className="grid grid-cols-2 gap-2">
                {lawyer.availableSlots.map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => setSelectedSlot(slot)}
                    className={`px-3 py-2 rounded border font-label text-xs tabular-nums cursor-pointer ${
                      selectedSlot === slot
                        ? 'bg-secondary-container text-on-secondary-container border-secondary font-semibold'
                        : 'bg-surface text-on-surface border-outline-variant hover:border-on-surface'
                    }`}
                  >
                    {slot}
                  </button>
                ))}
              </div>
            </div>

            {/* Encrypted Notes */}
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-xs text-on-surface-variant">
                Objet confidentiel (optionnel)
              </span>
              <textarea
                rows={3}
                value={clientNotes}
                onChange={(e) => setClientNotes(e.target.value)}
                placeholder="Décrivez brièvement votre situation (visible uniquement par vous et l’avocat)..."
                className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-xs focus:border-primary focus:ring-1 focus:ring-primary"
              />
            </label>

            {bookingError && <p className="text-xs text-error">{bookingError}</p>}
            {bookingMessage && <p className="text-xs text-success">{bookingMessage}</p>}

            <div className="flex flex-col gap-2">
              {user && user.role !== 'citizen' ? (
                <p className="text-xs text-on-surface-variant">
                  La prise de rendez-vous est réservée aux comptes justiciables (citoyen / PME).
                </p>
              ) : (
                <button
                  type="submit"
                  disabled={bookingLoading}
                  className="w-full px-5 py-3 rounded bg-primary text-on-primary border border-primary hover:bg-primary-container transition-colors text-sm font-semibold cursor-pointer disabled:opacity-60"
                >
                  {user
                    ? bookingLoading
                      ? 'Enregistrement...'
                      : 'Confirmer le rendez-vous'
                    : 'Se connecter pour réserver'}
                </button>
              )}

              <button
                type="button"
                onClick={() => navigate({ page: 'forum' })}
                className="w-full px-5 py-2.5 rounded bg-surface-container-lowest text-on-surface border border-on-surface hover:bg-surface-container-low text-sm font-semibold cursor-pointer"
              >
                Poser une question écrite
              </button>
            </div>

            <div className="pt-4 border-t border-outline-variant flex items-start gap-2 text-xs text-on-surface-variant">
              <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
              <span>{lawyer.officeAddress ?? lawyer.city}</span>
            </div>
          </form>
        </aside>
      </div>
    </div>
  );
}
