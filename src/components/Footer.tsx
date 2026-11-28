import type { AppRoute } from '../types/juridixe.ts';

interface FooterProps {
  navigate: (next: AppRoute) => void;
}

export function Footer({ navigate }: FooterProps) {
  return (
    <footer className="border-t border-outline-variant bg-surface-container-lowest">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 grid grid-cols-1 md:grid-cols-12 gap-8">
        <div className="md:col-span-5 flex flex-col gap-2">
          <span className="font-display text-3xl text-primary tracking-tight">JURIDIXE.</span>
          <p className="text-sm text-on-surface-variant max-w-sm leading-relaxed">
            Plateforme juridique de Côte d’Ivoire reliant justiciables et avocats inscrits au Barreau. Édité par DayaTech, Abidjan.
          </p>
        </div>

        <div className="md:col-span-4 flex flex-col gap-2">
          <span className="font-label text-xs text-on-surface tracking-wider">NAVIGATION</span>
          <button
            type="button"
            onClick={() => navigate({ page: 'forum' })}
            className="text-left text-sm text-on-surface-variant hover:text-primary cursor-pointer"
          >
            Forum juridique
          </button>
          <button
            type="button"
            onClick={() => navigate({ page: 'directory' })}
            className="text-left text-sm text-on-surface-variant hover:text-primary cursor-pointer"
          >
            Annuaire des avocats
          </button>
          <button
            type="button"
            onClick={() => navigate({ page: 'lawyer-onboarding' })}
            className="text-left text-sm text-on-surface-variant hover:text-primary cursor-pointer"
          >
            Inscription Barreau
          </button>
        </div>

        <div className="md:col-span-3 flex flex-col gap-2">
          <span className="font-label text-xs text-on-surface tracking-wider">CONTACT ABIDJAN</span>
          <span className="text-sm text-on-surface-variant">Plateau, Abidjan · Côte d’Ivoire</span>
          <span className="text-sm text-on-surface tabular-nums">01 01 68 25 35</span>
        </div>
      </div>

      <div className="border-t border-outline-variant">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-on-surface-variant">
          <span>© 2026 Juridixe · Tous droits réservés</span>
          <nav className="flex flex-wrap items-center gap-x-4 gap-y-1" aria-label="Informations légales">
            <button type="button" onClick={() => navigate({ page: 'legal', doc: 'terms' })} className="hover:text-primary cursor-pointer">
              Conditions d’utilisation
            </button>
            <button type="button" onClick={() => navigate({ page: 'legal', doc: 'privacy' })} className="hover:text-primary cursor-pointer">
              Confidentialité
            </button>
            <button type="button" onClick={() => navigate({ page: 'legal', doc: 'notice' })} className="hover:text-primary cursor-pointer">
              Mentions légales
            </button>
          </nav>
        </div>
      </div>
    </footer>
  );
}
