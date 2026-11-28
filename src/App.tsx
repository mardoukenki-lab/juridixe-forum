import { useState } from 'react';
import { Footer } from './components/Footer.tsx';
import { Navbar } from './components/Navbar.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.tsx';
import { AuthPage } from './pages/AuthPage.tsx';
import { ClientDashboardPage } from './pages/ClientDashboardPage.tsx';
import { DirectoryPage } from './pages/DirectoryPage.tsx';
import { ForumPage } from './pages/ForumPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { LawyerDashboardPage } from './pages/LawyerDashboardPage.tsx';
import { LawyerOnboardingPage } from './pages/LawyerOnboardingPage.tsx';
import { LawyerProfilePage } from './pages/LawyerProfilePage.tsx';
import { LegalPage } from './pages/LegalPage.tsx';
import type { AppRoute } from './types/juridixe.ts';

function AppContent() {
  const [route, setRoute] = useState<AppRoute>({ page: 'home' });
  const { user } = useAuth();

  function navigate(next: AppRoute) {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderPage() {
    switch (route.page) {
      case 'home':
        return <HomePage navigate={navigate} />;
      case 'directory':
        return (
          <DirectoryPage
            initialSearch={route.initialSearch}
            initialSpecialty={route.initialSpecialty}
            navigate={navigate}
          />
        );
      case 'lawyer-profile':
        return <LawyerProfilePage lawyerId={route.lawyerId} navigate={navigate} />;
      case 'forum':
        return (
          <ForumPage
            initialDomain={route.initialDomain}
            initialSearch={route.initialSearch}
            navigate={navigate}
          />
        );
      case 'lawyer-onboarding':
        return <LawyerOnboardingPage navigate={navigate} />;
      case 'auth':
        return <AuthPage initialMode={route.initialMode} navigate={navigate} />;
      case 'legal':
        return <LegalPage doc={route.doc} navigate={navigate} />;
      case 'dashboard':
        if (!user) {
          return <AuthPage initialMode="login" navigate={navigate} />;
        }
        if (user.role === 'admin') {
          return <AdminDashboardPage navigate={navigate} />;
        }
        if (user.role === 'lawyer') {
          return <LawyerDashboardPage navigate={navigate} />;
        }
        return <ClientDashboardPage navigate={navigate} />;
      default:
        return <HomePage navigate={navigate} />;
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      <Navbar route={route} navigate={navigate} />
      <main className="flex-1">{renderPage()}</main>
      <Footer navigate={navigate} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
