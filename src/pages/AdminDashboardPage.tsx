import { useEffect, useState } from 'react';
import { Check, LogOut, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { apiRequest } from '../lib/api.ts';
import { formatRelativeDateFr } from '../lib/format.ts';
import type { AppRoute, AuditLogEntry, UserRole } from '../types/juridixe.ts';

interface AdminDashboardPageProps {
  navigate: (next: AppRoute) => void;
}

interface AdminLawyerItem {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  isActive: boolean;
  barNumber: string;
  cabinetName: string;
  city: string;
  specialties: string[];
  yearsExperience: number;
  consultationFeeFcfa: number;
  officeAddress: string | null;
  barDocumentRef: string | null;
  verificationStatus: 'pending' | 'verified' | 'rejected';
  rejectionReason: string | null;
  createdAt: string;
}

interface AdminUserItem {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  city: string;
  isActive: boolean;
  createdAt: string;
}

export function AdminDashboardPage({ navigate }: AdminDashboardPageProps) {
  const { user, logout } = useAuth();
  const [lawyers, setLawyers] = useState<AdminLawyerItem[]>([]);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);

  async function loadAdminData() {
    setLoading(true);
    try {
      const overview = await apiRequest<{
        lawyers: AdminLawyerItem[];
        users: AdminUserItem[];
        auditLogs: AuditLogEntry[];
      }>('/api/admin/overview');
      setLawyers(overview.lawyers);
      setUsers(overview.users);
      setAuditLogs(overview.auditLogs);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Erreur d’accès administration.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAdminData();
  }, []);

  async function handleVerifyLawyer(id: string, status: 'verified' | 'rejected') {
    setActionError(null);
    try {
      await apiRequest(`/api/admin/lawyers/${id}/verify`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          rejectionReason: status === 'rejected' ? 'Justificatif Barreau incomplet' : undefined,
        }),
      });
      await loadAdminData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action refusée.');
    }
  }

  async function handleToggleUser(id: string, currentActive: boolean) {
    setActionError(null);
    try {
      await apiRequest(`/api/admin/users/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !currentActive }),
      });
      await loadAdminData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Impossible de modifier cet utilisateur.');
    }
  }

  if (!user || user.role !== 'admin') return null;

  const pendingLawyers = lawyers.filter((l) => l.verificationStatus === 'pending');

  return (
    <div className="bg-surface">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 flex flex-col gap-10">
        {/* Header */}
        <section className="flex flex-col gap-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex flex-col gap-1">
              <span className="font-label text-xs text-secondary">
                Conseil de l’Ordre du Barreau · {user.email}
              </span>
              <h1 className="font-display text-4xl text-on-surface">
                Administration du Barreau
              </h1>
            </div>

            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate({ page: 'home' });
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-outline-variant bg-surface-container-lowest text-xs font-semibold text-on-surface-variant hover:text-error cursor-pointer self-start sm:self-auto"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Déconnexion</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-1">
              <span className="font-label text-xs text-on-surface-variant">Inscriptions en attente</span>
              <span className="font-display text-3xl text-primary tabular-nums">{pendingLawyers.length}</span>
              <span className="text-xs text-on-surface-variant">Validation Barreau requise</span>
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-1">
              <span className="font-label text-xs text-on-surface-variant">Comptes enregistrés</span>
              <span className="font-display text-3xl text-primary tabular-nums">{users.length}</span>
              <span className="text-xs text-on-surface-variant">Citoyens, avocats & admin</span>
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-1">
              <span className="font-label text-xs text-on-surface-variant">Événements d’audit</span>
              <span className="font-display text-3xl text-primary tabular-nums">{auditLogs.length}</span>
              <span className="text-xs text-on-surface-variant">Journal de conformité</span>
            </div>
          </div>
        </section>

        {actionError && (
          <div className="p-4 rounded border border-error bg-error-container text-on-error-container text-xs">
            {actionError}
          </div>
        )}

        {/* Barreau Verification Queue */}
        <section className="bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-5">
          <div className="flex items-center justify-between border-b border-outline-variant pb-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-primary" />
              <h2 className="text-xl font-bold text-on-surface">
                Vérification des avocats (Barreau de Côte d’Ivoire)
              </h2>
            </div>
            <span className="font-label text-xs text-on-surface-variant tabular-nums">
              {lawyers.length} dossier(s)
            </span>
          </div>

          {loading ? (
            <p className="text-sm text-on-surface-variant">Chargement...</p>
          ) : lawyers.length === 0 ? (
            <p className="text-sm text-on-surface-variant">
              Aucune inscription d’avocat soumise pour le moment.
            </p>
          ) : (
            <div className="flex flex-col gap-4">
              {lawyers.map((l) => (
                <article
                  key={l.id}
                  className="border border-outline-variant rounded p-5 bg-surface flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-label">
                      <span className="text-primary">Barreau {l.barNumber}</span>
                      <span>·</span>
                      <span
                        className={
                          l.verificationStatus === 'verified'
                            ? 'text-success font-semibold'
                            : l.verificationStatus === 'rejected'
                              ? 'text-error font-semibold'
                              : 'text-secondary font-semibold'
                        }
                      >
                        {l.verificationStatus}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-on-surface">
                      {l.fullName} — {l.cabinetName} ({l.city})
                    </h3>
                    <p className="text-xs text-on-surface-variant">
                      {l.email} · {l.specialties.join(', ')}
                    </p>
                    <p className="text-xs text-on-surface-variant">
                      Justificatif Barreau : {l.barDocumentRef ?? '—'} · Adresse :{' '}
                      {l.officeAddress ?? '—'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {l.verificationStatus !== 'verified' && (
                      <button
                        type="button"
                        onClick={() => handleVerifyLawyer(l.id, 'verified')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary text-xs font-semibold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Valider Barreau</span>
                      </button>
                    )}
                    {l.verificationStatus !== 'rejected' && (
                      <button
                        type="button"
                        onClick={() => handleVerifyLawyer(l.id, 'rejected')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-outline-variant text-xs font-semibold text-on-surface hover:border-error hover:text-error cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Refuser</span>
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Users & Audit Logs Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Users Table */}
          <section className="lg:col-span-6 bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-4">
            <h2 className="text-lg font-bold text-on-surface border-b border-outline-variant pb-3">
              Gestion des rôles et comptes
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-outline-variant font-label text-on-surface-variant">
                    <th className="py-2 pr-3">Utilisateur</th>
                    <th className="py-2 px-3">Rôle</th>
                    <th className="py-2 px-3">État</th>
                    <th className="py-2 pl-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-on-surface">{u.fullName}</p>
                        <p className="text-on-surface-variant">{u.email}</p>
                      </td>
                      <td className="py-3 px-3 font-label">{u.role}</td>
                      <td className="py-3 px-3">
                        <span className={u.isActive ? 'text-success font-semibold' : 'text-error font-semibold'}>
                          {u.isActive ? 'Actif' : 'Suspendu'}
                        </span>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        {u.id !== user.id && (
                          <button
                            type="button"
                            onClick={() => handleToggleUser(u.id, u.isActive)}
                            className="font-semibold text-primary hover:underline cursor-pointer"
                          >
                            {u.isActive ? 'Suspendre' : 'Réactiver'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Security Audit Logs */}
          <section className="lg:col-span-6 bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-4">
            <h2 className="text-lg font-bold text-on-surface border-b border-outline-variant pb-3">
              Journal d’audit de sécurité
            </h2>
            <div className="flex flex-col gap-2 max-h-96 overflow-y-auto">
              {auditLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded bg-surface border border-outline-variant text-xs flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between font-label">
                    <span className={log.outcome === 'DENIED' ? 'text-error font-semibold' : 'text-primary'}>
                      {log.action} ({log.outcome})
                    </span>
                    <span className="text-on-surface-variant tabular-nums">
                      {formatRelativeDateFr(log.createdAt)}
                    </span>
                  </div>
                  <p className="text-on-surface-variant">
                    Rôle : {log.actorRole ?? 'public'} · {log.resource}
                    {log.detail ? ` · ${log.detail}` : ''}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
