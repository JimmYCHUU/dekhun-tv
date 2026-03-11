'use client';

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { api } from '@/lib/api';
import type { User, LoginResponse } from '@/lib/types';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  // Restore session from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem('dekhun_user');
      const token = localStorage.getItem('dekhun_access_token');
      if (stored && token) {
        setUser(JSON.parse(stored) as User);
        api.setToken(token);
      }
    } catch {
      // corrupt storage — clear it
      api.clearToken();
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Redirect unauthenticated users away from admin pages (except login)
  useEffect(() => {
    if (isLoading) return;
    const isLoginPage = pathname === '/admin/login';
    const isAdminPage = pathname.startsWith('/admin');

    if (isAdminPage && !isLoginPage && !user) {
      router.replace('/admin/login');
    }
    if (isLoginPage && user) {
      router.replace('/admin/dashboard');
    }
  }, [user, isLoading, pathname, router]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.post<LoginResponse>('/auth/login', {
        email,
        password,
      });
      const { accessToken, refreshToken, user: loggedInUser } = res.data;
      api.setToken(accessToken);
      localStorage.setItem('dekhun_refresh_token', refreshToken);
      localStorage.setItem('dekhun_user', JSON.stringify(loggedInUser));
      setUser(loggedInUser);
      router.push('/admin/dashboard');
    },
    [router],
  );

  const logout = useCallback(() => {
    api.clearToken();
    setUser(null);
    router.push('/admin/login');
  }, [router]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        logout,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
