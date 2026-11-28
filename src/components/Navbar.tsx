import { useAuth } from '../context/AuthContext.tsx';
import type { AppRoute } from '../types/juridixe.ts';

interface NavbarProps {
  route: AppRoute;
  navigate: (next: AppRoute) => void;
}

export function Navbar({ route, navigate }: NavbarProps) {
  const { user } = useAuth();

  const linkClass = (active: boolean) =>
    `whitespace-nowrap shrink-0 text-sm font-semibold transition-colors duration-150 ${
      active
        ? 'text-primary underline underline-offset-8 decoration-2'
        : 'text-on-surface-variant hover:text-primary hover:underline underline-offset-8'
    }`;

  return (
    <header className="border-b border-outline-variant bg-surface-container-lowest sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-4 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => navigate({ page: 'home' })}
          className="font-display text-3xl text-primary tracking-tight whitespace-nowrap shrink-0 cursor-pointer text-left"
        >
          JURIDIXE.
        </button>

        {/* Zone 2: Navigation Links */}
        <nav aria-label="Navigation principale" className="hidden md:flex items-center gap-7">
          <button
            type="button"
            onClick={() => navigate({ page: 'home' })}
            className={`${linkClass(route.page === 'home')} cursor-pointer`}
          >
            Accueil
          </button>
          <button
            type="button"
            onClick={() => navigate({ page: 'forum' })}
            className={`${linkClass(route.page === 'forum')} cursor-pointer`}
          >
            Forum
          </button>
          <button
            type="button"
            onClick={() => navigate({ page: 'directory' })}
            className={`${linkClass(route.page === 'directory' || route.page === 'lawyer-profile')} cursor-pointer`}
          >
            Annuaire
          </button>
          <button
            type="button"
            onClick={() => navigate({ page: 'lawyer-onboarding' })}
            className={`${linkClass(route.page === 'lawyer-onboarding')} cursor-pointer`}
          >
            Vous êtes avocat ?
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() => navigate({ page: 'dashboard' })}
              className="inline-flex items-center justify-center px-5 py-2 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user.role === 'admin'
                ? 'Administration'
                : user.role === 'lawyer'
                  ? 'Espace avocat'
                  : 'Mon espace'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate({ page: 'auth', initialMode: 'login' })}
              className="inline-flex items-center justify-center px-5 py-2 rounded bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Connexion
            </button>
          )}
        </div>
      </div>

      {/* Mobile Secondary Navigation Strip */}
      <nav
        aria-label="Navigation mobile"
        className="md:hidden border-t border-outline-variant px-4 py-2 flex items-center justify-between gap-4 overflow-x-auto"
      >
        <button
          type="button"
          onClick={() => navigate({ page: 'home' })}
          className={`${linkClass(route.page === 'home')} text-xs cursor-pointer`}
        >
          Accueil
        </button>
        <button
          type="button"
          onClick={() => navigate({ page: 'forum' })}
          className={`${linkClass(route.page === 'forum')} text-xs cursor-pointer`}
        >
          Forum
        </button>
        <button
          type="button"
          onClick={() => navigate({ page: 'directory' })}
          className={`${linkClass(route.page === 'directory' || route.page === 'lawyer-profile')} text-xs cursor-pointer`}
        >
          Annuaire
        </button>
        <button
          type="button"
          onClick={() => navigate({ page: 'lawyer-onboarding' })}
          className={`${linkClass(route.page === 'lawyer-onboarding')} text-xs cursor-pointer`}
        >
          Avocats
        </button>
      </nav>
    </header>
  );
}
