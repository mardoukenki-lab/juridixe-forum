import { useEffect, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { formatFcfa, getInitials, IVORIAN_CITIES, LEGAL_DOMAINS } from '../lib/format.ts';
import type { AppRoute, LawyerProfile } from '../types/juridixe.ts';

interface DirectoryPageProps {
  initialSearch?: string;
  initialSpecialty?: string;
  navigate: (next: AppRoute) => void;
}

export function DirectoryPage({ initialSearch = '', initialSpecialty = '', navigate }: DirectoryPageProps) {
  const [search, setSearch] = useState(initialSearch);
  const [city, setCity] = useState('all');
  const [selectedSpecialties, setSelectedSpecialties] = useState<string[]>(
    initialSpecialty ? [initialSpecialty] : []
  );
  const [availableOnly, setAvailableOnly] = useState(false);
  const [sort, setSort] = useState('relevance');
  const [lawyers, setLawyers] = useState<LawyerProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSearch(initialSearch);
  }, [initialSearch]);

  useEffect(() => {
    if (initialSpecialty) {
      setSelectedSpecialties([initialSpecialty]);
    }
  }, [initialSpecialty]);

  useEffect(() => {
    let active = true;
    async function fetchLawyers() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (search.trim()) params.set('search', search.trim());
        if (city !== 'all') params.set('city', city);
        if (availableOnly) params.set('availableOnly', 'true');
        params.set('sort', sort);
        const res = await apiRequest<{ lawyers: LawyerProfile[] }>(`/api/lawyers?${params.toString()}`);
        if (!active) return;

        let filtered = res.lawyers;
        if (selectedSpecialties.length > 0) {
          filtered = filtered.filter((l) =>
            selectedSpecialties.some((sel) =>
              l.specialties.some((s) => s.toLowerCase().includes(sel.toLowerCase()))
            )
          );
        }
        setLawyers(filtered);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Erreur de chargement de l’annuaire.');
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchLawyers();
    return () => {
      active = false;
    };
  }, [search, city, availableOnly, sort, selectedSpecialties]);

  function toggleSpecialty(spec: string) {
    setSelectedSpecialties((prev) =>
      prev.includes(spec) ? prev.filter((item) => item !== spec) : [...prev, spec]
    );
  }

  function resetFilters() {
    setSearch('');
    setCity('all');
    setSelectedSpecialties([]);
    setAvailableOnly(false);
    setSort('relevance');
  }

  return (
    <div className="flex flex-col">
      {/* Directory Header */}
      <section className="border-b border-outline-variant bg-surface-container-lowest">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="flex flex-col gap-2 max-w-2xl">
            <span className="font-label text-xs text-secondary">
              Professionnels vérifiés · Barreau de Côte d’Ivoire
            </span>
            <h1 className="font-display text-4xl text-on-surface text-balance">Annuaire des avocats</h1>
            <p className="text-base text-on-surface-variant">
              Identifiez un avocat inscrit au Barreau selon votre domaine juridique, votre commune ou votre ville.
            </p>
          </div>

          <div className="w-full lg:w-96">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-xs text-on-surface-variant">
                Rechercher par nom, cabinet ou spécialité
              </span>
              <div className="relative flex items-center">
                <Search
                  className="w-4 h-4 absolute left-3.5 text-on-surface-variant pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Nom, Foncier, OHADA, Plateau..."
                  className="w-full pl-10 pr-4 py-2.5 rounded bg-surface text-on-surface placeholder:text-on-surface-variant border border-on-surface focus:border-primary focus:ring-1 focus:ring-primary text-sm"
                />
              </div>
            </label>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <section className="bg-surface">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Filter Sidebar */}
          <aside className="lg:col-span-3 bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col gap-6">
            <div className="flex items-center justify-between border-b border-outline-variant pb-3">
              <span className="font-label text-xs text-on-surface">Filtres</span>
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-semibold text-primary hover:underline cursor-pointer"
              >
                Réinitialiser
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="filter-city" className="text-sm font-semibold text-on-surface">
                Ville / Commune
              </label>
              <select
                id="filter-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 rounded bg-surface text-on-surface border border-outline-variant text-sm focus:border-primary focus:ring-1 focus:ring-primary"
              >
                <option value="all">Toutes les villes</option>
                {IVORIAN_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-on-surface">Spécialités</span>
              <div className="flex flex-col gap-2">
                {LEGAL_DOMAINS.map((spec) => (
                  <label key={spec} className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedSpecialties.includes(spec)}
                      onChange={() => toggleSpecialty(spec)}
                      className="rounded-sm border-outline-variant text-primary focus:ring-primary"
                    />
                    <span className="text-xs text-on-surface-variant">{spec}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-4 border-t border-outline-variant">
              <span className="text-sm font-semibold text-on-surface">Disponibilité</span>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={availableOnly}
                  onChange={(e) => setAvailableOnly(e.target.checked)}
                  className="rounded-sm border-outline-variant text-primary focus:ring-primary"
                />
                <span className="text-xs text-on-surface-variant">Disponible aujourd’hui</span>
              </label>
            </div>
          </aside>

          {/* Results Column */}
          <div className="lg:col-span-9 flex flex-col gap-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-outline-variant">
              <span className="font-label text-xs text-on-surface tabular-nums">
                {loading
                  ? 'Chargement de l’annuaire...'
                  : `${lawyers.length} ${lawyers.length > 1 ? 'avocats vérifiés' : 'avocat vérifié'}`}
              </span>

              <div className="flex items-center gap-2">
                <label htmlFor="sort-select" className="font-label text-xs text-on-surface-variant">
                  Trier par :
                </label>
                <select
                  id="sort-select"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface text-xs focus:border-primary focus:ring-1 focus:ring-primary"
                >
                  <option value="relevance">Pertinence</option>
                  <option value="rating">Meilleures notes</option>
                  <option value="responses">Plus de réponses</option>
                </select>
              </div>
            </div>

            {error && (
              <div className="p-4 rounded border border-error bg-error-container text-on-error-container text-sm">
                {error}
              </div>
            )}

            {!loading && lawyers.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
                {lawyers.map((lawyer) => (
                  <article
                    key={lawyer.id}
                    className="h-full bg-surface-container-lowest border border-outline-variant rounded p-6 flex flex-col justify-between gap-5"
                  >
                    <div className="flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-14 h-14 rounded-full bg-primary text-on-primary flex items-center justify-center font-label text-sm shrink-0">
                            {getInitials(lawyer.fullName ?? lawyer.cabinetName)}
                          </div>
                          <div className="min-w-0">
                            <h2 className="text-base font-semibold text-on-surface truncate">
                              {lawyer.fullName}
                            </h2>
                            <p className="text-xs text-on-surface-variant truncate">
                              {lawyer.cabinetName} · {lawyer.city}
                            </p>
                            <p className="font-label text-xs text-secondary pt-0.5">
                              Barreau {lawyer.barNumber}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`font-label text-xs shrink-0 ${
                            lawyer.availableToday ? 'text-success font-semibold' : 'text-on-surface-variant'
                          }`}
                        >
                          {lawyer.availableToday ? 'Disponible' : 'Sur RDV'}
                        </span>
                      </div>

                      <p className="text-sm text-on-surface-variant line-clamp-3 leading-relaxed">
                        {lawyer.bio}
                      </p>

                      <p className="text-xs text-on-surface-variant">
                        {lawyer.specialties.join(' · ')}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-outline-variant flex items-center justify-between gap-2 text-xs">
                      <span className="font-label text-on-surface-variant tabular-nums">
                        {lawyer.responsesCount ?? 0} réponses · {formatFcfa(lawyer.consultationFeeFcfa)}
                      </span>
                      <button
                        type="button"
                        onClick={() => navigate({ page: 'lawyer-profile', lawyerId: lawyer.id })}
                        className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline cursor-pointer shrink-0"
                      >
                        <span>Voir le cabinet</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : !loading ? (
              <div className="bg-surface-container-lowest border border-outline-variant rounded p-10 flex flex-col items-center text-center gap-4">
                <h2 className="text-lg font-semibold text-on-surface">
                  Aucun avocat vérifié ne correspond à ces critères
                </h2>
                <p className="text-sm text-on-surface-variant max-w-md">
                  Modifiez vos filtres ou inscrivez un nouveau cabinet au Barreau pour qu’il soit validé par l’administrateur.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-4 py-2 rounded border border-outline-variant bg-surface text-on-surface text-sm font-semibold cursor-pointer"
                  >
                    Réinitialiser les filtres
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate({ page: 'lawyer-onboarding' })}
                    className="px-4 py-2 rounded bg-primary text-on-primary text-sm font-semibold cursor-pointer"
                  >
                    Inscrire un cabinet
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
