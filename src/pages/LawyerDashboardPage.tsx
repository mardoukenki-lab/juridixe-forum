import React, { useEffect, useState } from 'react';
import { Lock, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import { formatFcfa, formatRelativeDateFr, LEGAL_DOMAINS } from '../lib/format.ts';
import type {
  Appointment,
  AppRoute,
  Dossier,
  EncryptedDocument,
  ForumQuestion,
} from '../types/juridixe.ts';

interface LawyerDashboardPageProps {
  navigate: (next: AppRoute) => void;
}

export function LawyerDashboardPage({ navigate }: LawyerDashboardPageProps) {
  const { user, lawyerProfile, logout, refreshProfile, hasPermission } = useAuth();
  const [questions, setQuestions] = useState<ForumQuestion[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [dossiers, setDossiers] = useState<Dossier[]>([]);
  const [sharedDocs, setSharedDocs] = useState<EncryptedDocument[]>([]);
  const [loading, setLoading] = useState(true);

  // Forum reply
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);

  // Create dossier
  const [clientEmail, setClientEmail] = useState('');
  const [dossierTitle, setDossierTitle] = useState('');
  const [dossierDomain, setDossierDomain] = useState<string>(LEGAL_DOMAINS[0]);
  const [dossierSummary, setDossierSummary] = useState('');
  const [dossierNotes, setDossierNotes] = useState('');
  const [dossierError, setDossierError] = useState<string | null>(null);
  const [dossierMessage, setDossierMessage] = useState<string | null>(null);

  // Availability toggle
  const [savingAvail, setSavingAvail] = useState(false);

  async function loadWorkspace() {
    setLoading(true);
    try {
      const [qRes, aRes, dRes, docRes] = await Promise.all([
        apiRequest<{ questions: ForumQuestion[] }>('/api/questions'),
        apiRequest<{ appointments: Appointment[] }>('/api/appointments'),
        apiRequest<{ dossiers: Dossier[] }>('/api/dossiers'),
        apiRequest<{ documents: EncryptedDocument[] }>('/api/documents'),
      ]);
      setQuestions(qRes.questions);
      setAppointments(aRes.appointments);
      setDossiers(dRes.dossiers);
      setSharedDocs(docRes.documents);
    } catch {
      // Keep clean empty state
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadWorkspace();
  }, [user?.lawyerVerified]);

  async function handlePublishAnswer(e: React.FormEvent, questionId: string) {
    e.preventDefault();
    setReplyError(null);
    try {
      await apiRequest(`/api/questions/${questionId}/answers`, {
        method: 'POST',
        body: JSON.stringify({ content: replyContent }),
      });
      setReplyingTo(null);
      setReplyContent('');
      await loadWorkspace();
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : 'Erreur lors de la réponse.');
    }
  }

  async function handleAppointmentStatus(id: string, status: 'confirmed' | 'completed' | 'cancelled') {
    try {
      await apiRequest(`/api/appointments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadWorkspace();
    } catch {
      // Ignore
    }
  }

  async function handleCreateDossier(e: React.FormEvent) {
    e.preventDefault();
    setDossierError(null);
    setDossierMessage(null);
    try {
      const res = await apiRequest<{ referenceCode: string }>('/api/dossiers', {
        method: 'POST',
        body: JSON.stringify({
          clientEmail,
          title: dossierTitle,
          domain: dossierDomain,
          summary: dossierSummary,
          privateNotes: dossierNotes.trim() || undefined,
        }),
      });
      setClientEmail('');
      setDossierTitle('');
      setDossierSummary('');
      setDossierNotes('');
      setDossierMessage(`Dossier ${res.referenceCode} ouvert avec succès.`);
      await loadWorkspace();
    } catch (err) {
      setDossierError(err instanceof Error ? err.message : 'Impossible de créer le dossier.');
    }
  }

  async function handleUpdateDossierStatus(id: string, status: Dossier['status']) {
    try {
      await apiRequest(`/api/dossiers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadWorkspace();
    } catch {
      // Ignore
    }
  }

  async function toggleAvailability() {
    if (!lawyerProfile) return;
    setSavingAvail(true);
    try {
      await apiRequest('/api/lawyers/me', {
        method: 'PATCH',
        body: JSON.stringify({ availableToday: !lawyerProfile.availableToday }),
      });
      await refreshProfile();
    } finally {
      setSavingAvail(false);
    }
  }

  if (!user) return null;

  const isVerified = user.lawyerVerified;
  const openQuestions = questions.filter((q) => q.answers.length === 0);

  return (
    <div className="bg-surface">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 flex flex-col gap-10">
        {/* Header */}
        <section className="flex flex-col gap-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex flex-col gap-1">
              <span className="font-label text-xs text-secondary">
                {lawyerProfile?.cabinetName ?? 'Cabinet'} · Barreau {lawyerProfile?.barNumber ?? '—'}
              </span>
              <h1 className="font-display text-4xl text-on-surface">
                Tableau de bord · {user.fullName}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {isVerified && lawyerProfile && (
                <button
                  type="button"
                  disabled={savingAvail}
                  onClick={toggleAvailability}
                  className={`px-4 py-2 rounded border text-xs font-semibold cursor-pointer ${
                    lawyerProfile.availableToday
                      ? 'bg-secondary-container text-on-secondary-container border-secondary'
                      : 'bg-surface-container-lowest text-on-surface border-outline-variant'
                  }`}
                >
                  {lawyerProfile.availableToday ? 'Disponible aujourd’hui' : 'Sur rendez-vous'}
                </button>
              )}

              {isVerified && lawyerProfile && (
                <button
                  type="button"
                  onClick={() => navigate({ page: 'lawyer-profile', lawyerId: lawyerProfile.id })}
                  className="px-4 py-2 rounded border border-on-surface bg-surface-container-lowest text-xs font-semibold text-on-surface cursor-pointer"
                >
                  Ma fiche publique
                </button>
              )}

              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate({ page: 'home' });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-outline-variant bg-surface-container-lowest text-xs font-semibold text-on-surface-variant hover:text-error cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Déconnexion</span>
              </button>
            </div>
          </div>

          {/* RBAC Verification Gate Notice */}
          {!isVerified && (
            <div className="p-6 rounded border border-secondary bg-secondary-container text-on-secondary-container flex flex-col gap-2">
              <span className="font-label text-xs font-semibold">
                Statut Barreau :{' '}
                {lawyerProfile?.verificationStatus === 'rejected'
                  ? 'Demande refusée'
                  : 'En attente de validation administrative'}
              </span>
              <p className="text-sm leading-relaxed">
                {lawyerProfile?.verificationStatus === 'rejected'
                  ? `Motif : ${lawyerProfile.rejectionReason ?? 'Justificatif non conforme'}.`
                  : 'Par mesure de sécurité, vous ne pouvez pas encore répondre aux questions publiques, consulter les informations confidentielles ou ouvrir des dossiers clients tant qu’un administrateur n’a pas validé votre attestation du Barreau.'}
              </p>
            </div>
          )}

          {/* Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-1">
              <span className="font-label text-xs text-on-surface-variant">Questions en attente</span>
              <span className="font-display text-3xl text-primary tabular-nums">{openQuestions.length}</span>
              <span className="text-xs text-on-surface-variant">Forum juridique</span>
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-1">
              <span className="font-label text-xs text-on-surface-variant">Rendez-vous assignés</span>
              <span className="font-display text-3xl text-primary tabular-nums">{appointments.length}</span>
              <span className="text-xs text-on-surface-variant">Consultations clients</span>
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-1">
              <span className="font-label text-xs text-on-surface-variant">Dossiers actifs</span>
              <span className="font-display text-3xl text-primary tabular-nums">{dossiers.length}</span>
              <span className="text-xs text-on-surface-variant">Suivi des dossiers</span>
            </div>
          </div>
        </section>

        {/* 8/4 Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column */}
          <div className="lg:col-span-8 flex flex-col gap-8">
            {/* Forum Questions */}
            <section className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-5">
              <div className="flex items-center justify-between border-b border-outline-variant pb-4">
                <h2 className="text-xl font-bold text-on-surface">Questions du forum à traiter</h2>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'forum' })}
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  Ouvrir le forum
                </button>
              </div>

              {loading ? (
                <p className="text-sm text-on-surface-variant">Chargement...</p>
              ) : questions.length === 0 ? (
                <p className="text-sm text-on-surface-variant">Aucune question publiée pour le moment.</p>
              ) : (
                <div className="flex flex-col gap-4">
                  {questions.slice(0, 6).map((q) => (
                    <article key={q.id} className="border border-outline-variant rounded p-5 bg-surface flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs font-label text-on-surface-variant">
                        <span className="text-primary">
                          {q.domain} · {q.city}
                          {q.isPrivate ? ' · Privée' : ''}
                        </span>
                        <span>{formatRelativeDateFr(q.createdAt)}</span>
                      </div>
                      <h3 className="text-base font-semibold text-on-surface">{q.title}</h3>
                      <p className="text-sm text-on-surface-variant leading-relaxed">{q.body}</p>
                      {q.confidentialContext && (
                        <p className="text-xs text-secondary font-label">
                          Contexte confidentiel : {q.confidentialContext}
                        </p>
                      )}

                      {hasPermission('question:answer') && (
                        <div className="pt-2">
                          {replyingTo === q.id ? (
                            <form onSubmit={(e) => handlePublishAnswer(e, q.id)} className="flex flex-col gap-2">
                              <textarea
                                rows={3}
                                required
                                minLength={15}
                                value={replyContent}
                                onChange={(e) => setReplyContent(e.target.value)}
                                placeholder="Votre avis juridique..."
                                className="w-full px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-sm"
                              />
                              {replyError && <p className="text-xs text-error">{replyError}</p>}
                              <div className="flex items-center gap-2">
                                <button
                                  type="submit"
                                  className="px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                                >
                                  Publier sur le forum
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setReplyingTo(null)}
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
                              className="px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                            >
                              Rédiger une réponse
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Dossiers Clients */}
            <section className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-5">
              <div className="flex items-center justify-between border-b border-outline-variant pb-4">
                <h2 className="text-xl font-bold text-on-surface">Dossiers clients assignés</h2>
                <span className="font-label text-xs text-on-surface-variant tabular-nums">
                  {dossiers.length} dossier(s)
                </span>
              </div>

              {dossiers.length === 0 ? (
                <p className="text-sm text-on-surface-variant">
                  Aucun dossier ouvert. Utilisez le formulaire ci-dessous pour ouvrir un nouveau dossier client.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {dossiers.map((dos) => (
                    <div key={dos.id} className="border border-outline-variant rounded p-5 bg-surface flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-label text-xs text-primary">
                            {dos.referenceCode} · {dos.domain}
                          </span>
                          <h3 className="text-base font-semibold text-on-surface">{dos.title}</h3>
                          <p className="text-xs text-on-surface-variant">
                            Client : {dos.clientName} ({dos.clientEmail})
                          </p>
                        </div>

                        {hasPermission('dossier:manage_assigned') && (
                          <select
                            value={dos.status}
                            onChange={(e) =>
                              handleUpdateDossierStatus(dos.id, e.target.value as Dossier['status'])
                            }
                            aria-label="Statut du dossier"
                            className="px-3 py-1.5 rounded border border-outline-variant bg-surface-container-lowest text-xs"
                          >
                            <option value="open">Ouvert</option>
                            <option value="in_progress">En cours</option>
                            <option value="hearing_scheduled">Audience fixée</option>
                            <option value="closed">Clôturé</option>
                          </select>
                        )}
                      </div>

                      {dos.summary && (
                        <p className="text-sm text-on-surface-variant leading-relaxed">
                          Résumé partagé : {dos.summary}
                        </p>
                      )}
                      {dos.privateNotes && (
                        <p className="text-xs text-secondary font-label">
                          Notes internes cabinet : {dos.privateNotes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {hasPermission('dossier:create_assigned') && (
                <form onSubmit={handleCreateDossier} className="pt-5 border-t border-outline-variant flex flex-col gap-3">
                  <h3 className="text-sm font-semibold text-on-surface">
                    Ouvrir un nouveau dossier client
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="email"
                      required
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      placeholder="Email du compte client inscrit"
                      className="px-3 py-2 rounded bg-surface border border-outline-variant text-xs"
                    />
                    <select
                      value={dossierDomain}
                      onChange={(e) => setDossierDomain(e.target.value)}
                      className="px-3 py-2 rounded bg-surface border border-outline-variant text-xs"
                    >
                      {LEGAL_DOMAINS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    required
                    value={dossierTitle}
                    onChange={(e) => setDossierTitle(e.target.value)}
                    placeholder="Intitulé du dossier (ex. Rupture contrat CDI)"
                    className="px-3 py-2 rounded bg-surface border border-outline-variant text-xs"
                  />
                  <textarea
                    rows={2}
                    required
                    value={dossierSummary}
                    onChange={(e) => setDossierSummary(e.target.value)}
                    placeholder="Synthèse partagée avec le client..."
                    className="px-3 py-2 rounded bg-surface border border-outline-variant text-xs"
                  />
                  <textarea
                    rows={2}
                    value={dossierNotes}
                    onChange={(e) => setDossierNotes(e.target.value)}
                    placeholder="Notes stratégiques internes au cabinet (strictement privées)..."
                    className="px-3 py-2 rounded bg-surface border border-outline-variant text-xs"
                  />
                  {dossierError && <p className="text-xs text-error">{dossierError}</p>}
                  {dossierMessage && <p className="text-xs text-success">{dossierMessage}</p>}
                  <button
                    type="submit"
                    className="self-start px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                  >
                    Créer le dossier
                  </button>
                </form>
              )}
            </section>
          </div>

          {/* Right Column: Agenda & Shared Encrypted Documents */}
          <aside className="lg:col-span-4 flex flex-col gap-6">
            <section className="bg-surface-container-lowest border border-on-surface rounded p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between border-b border-outline-variant pb-3">
                <h2 className="text-lg font-bold text-on-surface">Agenda du cabinet</h2>
                <span className="font-label text-xs text-secondary tabular-nums">
                  {appointments.length} RDV
                </span>
              </div>

              {appointments.length === 0 ? (
                <p className="text-xs text-on-surface-variant">Aucun rendez-vous planifié.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {appointments.map((appt) => (
                    <div key={appt.id} className="p-4 rounded bg-surface border border-outline-variant flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs font-label">
                        <span className="text-primary tabular-nums">{appt.slotLabel}</span>
                        <span className="tabular-nums text-on-surface-variant">{formatFcfa(appt.feeFcfa)}</span>
                      </div>
                      <p className="text-sm font-semibold text-on-surface">{appt.clientName}</p>
                      <p className="text-xs text-on-surface-variant">
                        {appt.mode === 'visio' ? 'Visioconférence' : 'Au cabinet'} · Statut : {appt.status}
                      </p>
                      {appt.clientNotes && (
                        <p className="text-xs text-on-surface-variant leading-relaxed">
                          Motif : {appt.clientNotes}
                        </p>
                      )}
                      {hasPermission('appointment:manage_assigned') && appt.status === 'pending' && (
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleAppointmentStatus(appt.id, 'confirmed')}
                            className="px-3 py-1 rounded bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                          >
                            Confirmer
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAppointmentStatus(appt.id, 'cancelled')}
                            className="px-3 py-1 rounded border border-outline-variant text-xs font-semibold cursor-pointer"
                          >
                            Refuser
                          </button>
                        </div>
                      )}
                      {hasPermission('appointment:manage_assigned') && appt.status === 'confirmed' && (
                        <button
                          type="button"
                          onClick={() => handleAppointmentStatus(appt.id, 'completed')}
                          className="self-start px-3 py-1 rounded border border-primary text-primary text-xs font-semibold cursor-pointer"
                        >
                          Marquer terminé
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Shared Encrypted Documents */}
            <section className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-4">
              <div className="flex items-center gap-2 border-b border-outline-variant pb-3">
                <Lock className="w-4 h-4 text-secondary" aria-hidden="true" />
                <h2 className="text-lg font-bold text-on-surface">Pièces partagées</h2>
              </div>

              {sharedDocs.length === 0 ? (
                <p className="text-xs text-on-surface-variant">
                  Aucune pièce confidentielle partagée par vos clients.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {sharedDocs.map((doc) => (
                    <div key={doc.id} className="p-3.5 rounded bg-surface border border-outline-variant flex flex-col gap-1">
                      <p className="text-sm font-semibold text-on-surface">{doc.title}</p>
                      <p className="font-label text-xs text-on-surface-variant">
                        De {doc.ownerName} · {doc.category}
                      </p>
                      <p className="text-xs text-on-surface-variant leading-relaxed">{doc.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
