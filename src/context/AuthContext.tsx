import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getAccessToken, setAccessToken, setOnUnauthorized } from '../lib/api.ts';
import { signOutGoogle } from '../lib/firebaseAuth.ts';
import type { AuthUser, LawyerProfile } from '../types/juridixe.ts';

interface AuthContextValue {
  user: AuthUser | null;
  lawyerProfile: LawyerProfile | null;
  loading: boolean;
  setSession: (token: string, user: AuthUser) => Promise<void>;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [lawyerProfile, setLawyerProfile] = useState<LawyerProfile | null>(null);
  const [loading, setLoading] = useState(false);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setLawyerProfile(null);
  }, []);

  useEffect(() => {
    setOnUnauthorized(clearSession);
    return () => setOnUnauthorized(null);
  }, [clearSession]);

  const refreshProfile = useCallback(async () => {
    if (!getAccessToken()) return;
    setLoading(true);
    try {
      const data = await apiRequest<{ user: AuthUser; lawyerProfile: LawyerProfile | null }>('/api/auth/me');
      setUser(data.user);
      setLawyerProfile(data.lawyerProfile);
    } catch {
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  const setSession = useCallback(
    async (token: string, nextUser: AuthUser) => {
      setAccessToken(token);
      setUser(nextUser);
      await refreshProfile();
    },
    [refreshProfile]
  );

  const logout = useCallback(async () => {
    if (getAccessToken()) {
      try {
        await apiRequest('/api/auth/logout', { method: 'POST' });
      } catch {
        // Ignore network errors during logout revocation
      }
    }
    await signOutGoogle();
    clearSession();
  }, [clearSession]);

  const hasPermission = useCallback(
    (permission: string): boolean => {
      return Boolean(user?.permissions?.includes(permission));
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        lawyerProfile,
        loading,
        setSession,
        refreshProfile,
        logout,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth doit être utilisé à l’intérieur de AuthProvider');
  }
  return ctx;
}
