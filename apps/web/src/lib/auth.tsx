import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { UserProfile } from '@mysanta/shared';
import {
  apiRequest,
  ApiClientError,
  getAccessToken,
  getRefreshToken,
  setAccessToken,
  setRefreshToken,
} from './api';

const USER_CACHE_KEY = 'mysanta_user';

function readCachedUser(): UserProfile | null {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(user: UserProfile | null) {
  try {
    if (user) {
      localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_CACHE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  login: (email: string, password: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const hasStoredToken = Boolean(getAccessToken() || getRefreshToken());
  const initialCached = hasStoredToken ? readCachedUser() : null;

  const [user, setUser] = useState<UserProfile | null>(initialCached);
  const [loading, setLoading] = useState<boolean>(hasStoredToken && !initialCached);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: UserProfile }>('/api/auth/me');
      setUser(data.user);
      writeCachedUser(data.user);
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
        setUser(null);
        writeCachedUser(null);
        setAccessToken(null);
        setRefreshToken(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (getAccessToken() || getRefreshToken()) {
      void refreshUser();
    } else {
      writeCachedUser(null);
      setLoading(false);
    }
  }, [refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await apiRequest<{
      accessToken: string;
      refreshToken?: string;
      user: UserProfile;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAccessToken(data.accessToken);
    if (data.refreshToken) {
      setRefreshToken(data.refreshToken);
    }
    setUser(data.user);
    writeCachedUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } finally {
      setAccessToken(null);
      setRefreshToken(null);
      writeCachedUser(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, refreshUser, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
