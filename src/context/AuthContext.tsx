// App-wide auth state. Checks SecureStore once on launch for a still-
// valid session, and exposes signIn/signOut for the login screen and
// anywhere else (e.g. an account page) that needs to end the session.

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { login as apiLogin, logout as apiLogout, isLoggedIn, confirmMfaCode, IdTokenClaims, LoginResult } from '../api/auth';

interface AuthContextValue {
  isAuthenticated: boolean;
  isLoading: boolean;
  claims: IdTokenClaims | null;
  signIn: (email: string, password: string) => Promise<LoginResult>;
  confirmMfa: (email: string, session: string, code: string) => Promise<LoginResult>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [claims, setClaims] = useState<IdTokenClaims | null>(null);

  useEffect(() => {
    isLoggedIn()
      .then(setIsAuthenticated)
      .finally(() => setIsLoading(false));
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const result = await apiLogin(email, password);
    if (result.status === 'success') {
      setClaims(result.claims ?? null);
      setIsAuthenticated(true);
    }
    return result;
  }, []);

  const confirmMfa = useCallback(async (email: string, session: string, code: string) => {
    const result = await confirmMfaCode(email, session, code);
    if (result.status === 'success') {
      setClaims(result.claims ?? null);
      setIsAuthenticated(true);
    }
    return result;
  }, []);

  const signOut = useCallback(async () => {
    await apiLogout();
    setIsAuthenticated(false);
    setClaims(null);
  }, []);

  return (
    <AuthContext.Provider value={{ isAuthenticated, isLoading, claims, signIn, confirmMfa, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
