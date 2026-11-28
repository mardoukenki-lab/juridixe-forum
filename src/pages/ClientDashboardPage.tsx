import React, { useEffect, useState } from 'react';
import { Lock, LogOut, Trash2, Video } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import { formatFcfa, formatRelativeDateFr, getInitials } from '../lib/format.ts';
import type {
  Appointment,
  AppRoute,
  Dossier,
  EncryptedDocument,
  ForumQuestion,
  LawyerProfile,
} from '../types/juridixe.ts';

interface ClientDashboardPageProps {
  navigate: (next: AppRoute) => void;
}

export function ClientDashboardPage({ navigate }: ClientDashboardPageProps) {
  const { user, logout } = useAuth();
  const [questions, setQuestions] = useState<ForumQuestion[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [dossiers, setDossiers] = useState<Dossier[]>([]);
  const [documents, setDocuments] = useState<EncryptedDocument[]>([]);
  const [lawyers, setLawyers] = useState<LawyerProfile[]>([]);
  const [loading, setLoading] = useState(true);

  // Encrypted document vault form
  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState('Contrat');
  const [docContent, setDocContent] = useState('');
  const [docShareLawyerId, setDocShareLawyerId] = useState('');
  const [docError, setDocError] = useState<string | null>(null);
  const [docSuccess, setDocSuccess] = useState<string | null>(null);

  async function loadDashboard() {
    setLoading(true);
    try {
      const [qRes, aRes, dRes, docRes, lRes] = await Promise.all([
        apiRequest<{ questions: ForumQuestion[] }>('/api/questions?mine=true'),
        apiRequest<{ appointments: Appointment[] }>('/api/appointments'),
        apiRequest<{ dossiers: Dossier[] }>('/api/dossiers'),
        apiRequest<{ documents: EncryptedDocument[] }>('/api/documents'),
        apiRequest<{ lawyers: LawyerProfile[] }>('/api/lawyers'),
      ]);
      setQuestions(qRes.questions);
      setAppointments(aRes.appointments);
      setDossiers(dRes.dossiers);
      setDocuments(docRes.documents);
      setLawyers(lRes.lawyers);
    } catch {
      // Keep clean state
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handleCancelAppointment(id: string) {
    try {
      await apiRequest(`/api/appointments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'cancelled' }),
      });
      await loadDashboard();
    } catch {
      // Ignore
    }
  }

  async function handleStoreDocument(e: React.FormEvent) {
    e.preventDefault();
    setDocError(null);
    setDocSuccess(null);
    try {
      await apiRequest('/api/documents', {
        method: 'POST',
        body: JSON.stringify({
          title: docTitle,
          category: docCategory,
          content: docContent,
          sharedWithLawyerProfileId: docShareLawyerId || undefined,
        }),
      });
      setDocTitle('');
      setDocContent('');
      setDocShareLawyerId('');
      setDocSuccess('Pièce confidentielle enregistrée dans votre coffre.');
      await loadDashboard();
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Erreur d’enregistrement.');
    }
  }

  async function handleDeleteDocument(id: string) {
    try {
      await apiRequest(`/api/documents/${id}`, { method: 'DELETE' });
      await loadDashboard();
    } catch {
      // Ignore
    }
  }

  if (!user) return null;

  const activeAppointments = appointments.filter((a) => a.status !== 'cancelled');

  return (
    <div className="bg-surface">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 flex flex-col gap-10">
        {/* Welcome Header */}
        <section className="flex flex-col gap-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex flex-col gap-1">
              <span className="font-label text-xs text-secondary">
                Espace justiciable isolé · {user.city}
              </span>
              <h1 className="font-display text-4xl text-on-surface">Bonjour, {user.fullName}</h1>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => navigate({ page: 'directory' })}
                className="px-4 py-2 rounded bg-surface-container-lowest border border-on-surface text-xs font-semibold text-on-surface hover:bg-surface-container-low cursor-pointer"
              >
                Trouver un avocat
              </button>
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-1">
              <span className="font-label text-xs text-on-surface-variant">Mes questions</span>
              <span className="font-display text-3xl text-primary tabular-nums">{questions.length}</span>
              <span className="text-xs text-on-surface-variant">
                {questions.filter((q) => q.answers.length > 0).length} avec réponse(s)
              </span>
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-1">
              <span className="font-label text-xs text-on-surface-variant">Consultations</span>
              <span className="font-display text-3xl text-primary tabular-nums">
                {activeAppointments.length}
              </span>
              <span className="text-xs text-on-surface-variant">Rendez-vous actifs</span>
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-1">
              <span className="font-label text-xs text-on-surface-variant">Coffre confidentiel</span>
              <span className="font-display text-3xl text-primary tabular-nums">{documents.length}</span>
              <span className="text-xs text-on-surface-variant">Pièces protégées</span>
            </div>
          </div>
        </section>

        {/* Main 8/4 Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column */}
          <div className="lg:col-span-8 flex flex-col gap-8">
            {/* My Questions */}
            <section className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-5">
              <div className="flex items-center justify-between border-b border-outline-variant pb-4">
                <h2 className="text-xl font-bold text-on-surface">Mes questions juridiques</h2>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'forum' })}
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  Poser une question
                </button>
              </div>

              {loading ? (
                <p className="text-sm text-on-surface-variant">Chargement...</p>
              ) : questions.length === 0 ? (
                <p className="text-sm text-on-surface-variant">
                  Vous n’avez pas encore posé de question sur le forum.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {questions.map((q) => (
                    <article
                      key={q.id}
                      className="border border-outline-variant rounded p-5 flex flex-col gap-2 bg-surface"
                    >
                      <div className="flex items-center justify-between text-xs font-label text-on-surface-variant">
                        <span className="text-primary">
                          {q.domain} · {q.city}
                          {q.isPrivate ? ' · Privée' : ''}
                        </span>
                        <span className={q.answers.length > 0 ? 'text-success font-semibold' : ''}>
                          {q.answers.length > 0 ? `${q.answers.length} réponse(s)` : 'En attente'}
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-on-surface">{q.title}</h3>
                      {q.confidentialContext && (
                        <p className="text-xs text-secondary font-label">
                          Contexte confidentiel : {q.confidentialContext}
                        </p>
                      )}
                      {q.answers.length > 0 && (
                        <p className="text-xs text-success pt-1">
                          Dernier avis par {q.answers[0].lawyerName} : {q.answers[0].content}
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* My Consultations */}
            <section className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-5">
              <div className="flex items-center justify-between border-b border-outline-variant pb-4">
                <h2 className="text-xl font-bold text-on-surface">Mes consultations</h2>
                <span className="font-label text-xs text-on-surface-variant tabular-nums">
                  {appointments.length} total
                </span>
              </div>

              {appointments.length === 0 ? (
                <p className="text-sm text-on-surface-variant">
                  Aucun rendez-vous réservé. Parcourez l’annuaire pour planifier une consultation.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {appointments.map((appt) => (
                    <div
                      key={appt.id}
                      className="border border-outline-variant rounded p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-surface"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-11 h-11 rounded-full bg-primary text-on-primary flex items-center justify-center font-label text-xs shrink-0">
                          {getInitials(appt.lawyerName)}
                        </div>
                        <div className="flex flex-col gap-1">
                          <h3 className="text-sm font-semibold text-on-surface">
                            {appt.lawyerName} · {appt.cabinetName}
                          </h3>
                          <p className="text-xs text-on-surface-variant tabular-nums">
                            {appt.slotLabel} · {appt.mode === 'visio' ? 'Visioconférence' : 'Au cabinet'} ·{' '}
                            {formatFcfa(appt.feeFcfa)}
                          </p>
                          <p className="font-label text-xs text-secondary">Statut : {appt.status}</p>
                          {appt.clientNotes && (
                            <p className="text-xs text-on-surface-variant">
                              Motif confidentiel : {appt.clientNotes}
                            </p>
                          )}
                          {appt.meetingLink && appt.status === 'confirmed' && (
                            <span className="inline-flex items-center gap-1 text-xs text-primary font-semibold">
                              <Video className="w-3.5 h-3.5" />
                              <span>Salle : {appt.meetingLink}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {(appt.status === 'pending' || appt.status === 'confirmed') && (
                        <button
                          type="button"
                          onClick={() => handleCancelAppointment(appt.id)}
                          className="px-3 py-1.5 rounded border border-outline-variant text-xs font-semibold text-on-surface hover:border-error hover:text-error cursor-pointer self-start sm:self-center"
                        >
                          Annuler
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* My Dossiers */}
            <section className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-5">
              <h2 className="text-xl font-bold text-on-surface border-b border-outline-variant pb-4">
                Dossiers suivis avec mon avocat
              </h2>
              {dossiers.length === 0 ? (
                <p className="text-sm text-on-surface-variant">
                  Aucun dossier ouvert par un avocat pour le moment.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {dossiers.map((dos) => (
                    <div key={dos.id} className="border border-outline-variant rounded p-5 bg-surface flex flex-col gap-2">
                      <div className="flex items-center justify-between text-xs font-label">
                        <span className="text-primary">
                          {dos.referenceCode} · {dos.domain}
                        </span>
                        <span className="text-secondary">{dos.status}</span>
                      </div>
                      <h3 className="text-base font-semibold text-on-surface">{dos.title}</h3>
                      <p className="text-xs text-on-surface-variant">
                        Avocat : {dos.lawyerName} ({dos.cabinetName})
                      </p>
                      {dos.summary && (
                        <p className="text-sm text-on-surface-variant leading-relaxed pt-1">
                          {dos.summary}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Encrypted Vault */}
          <aside className="lg:col-span-4 flex flex-col gap-6">
            <section className="bg-surface-container-lowest border border-on-surface rounded p-6 flex flex-col gap-5">
              <div className="flex flex-col gap-1 border-b border-outline-variant pb-3">
                <span className="font-label text-xs text-secondary inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  Espace privé
                </span>
                <h2 className="text-lg font-bold text-on-surface">Pièces justificatives confidentielles</h2>
              </div>

              <div className="flex flex-col gap-3">
                {documents.length === 0 ? (
                  <p className="text-xs text-on-surface-variant">
                    Aucune pièce enregistrée dans votre coffre.
                  </p>
                ) : (
                  documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="p-3.5 rounded bg-surface border border-outline-variant flex flex-col gap-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-on-surface truncate">{doc.title}</p>
                          <p className="font-label text-xs text-on-surface-variant tabular-nums">
                            {doc.category} · {doc.byteSize} octets · {formatRelativeDateFr(doc.createdAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteDocument(doc.id)}
                          aria-label="Supprimer la pièce"
                          className="text-on-surface-variant hover:text-error cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-xs text-on-surface-variant leading-relaxed">{doc.content}</p>
                      {doc.sharedLawyerName && (
                        <p className="text-xs text-success">Partagée avec {doc.sharedLawyerName}</p>
                      )}
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleStoreDocument} className="pt-4 border-t border-outline-variant flex flex-col gap-3">
                <h3 className="text-xs font-semibold text-on-surface">Ajouter une pièce confidentielle</h3>
                <input
                  type="text"
                  required
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="Titre (ex. Contrat de bail plateau)"
                  className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-xs"
                />
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-xs"
                >
                  <option value="Contrat">Contrat</option>
                  <option value="Foncier / ACD">Foncier / ACD</option>
                  <option value="Identité / État civil">Identité / État civil</option>
                  <option value="Procédure / Mise en demeure">Procédure / Mise en demeure</option>
                </select>
                <textarea
                  rows={3}
                  required
                  value={docContent}
                  onChange={(e) => setDocContent(e.target.value)}
                  placeholder="Contenu ou références sensibles..."
                  className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-xs"
                />
                <select
                  value={docShareLawyerId}
                  onChange={(e) => setDocShareLawyerId(e.target.value)}
                  className="w-full px-3 py-2 rounded bg-surface border border-outline-variant text-xs"
                >
                  <option value="">Strictement privé (moi uniquement)</option>
                  {lawyers.map((l) => (
                    <option key={l.id} value={l.id}>
                      Partager avec {l.fullName}
                    </option>
                  ))}
                </select>

                {docError && <p className="text-xs text-error">{docError}</p>}
                {docSuccess && <p className="text-xs text-success">{docSuccess}</p>}

                <button
                  type="submit"
                  className="w-full px-4 py-2.5 rounded bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container cursor-pointer"
                >
                  Enregistrer dans le coffre
                </button>
              </form>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
