import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, refreshSession, setUnauthorizedHandler, tokenStore } from "./api";
import type { Role, User } from "./types";

interface AuthState {
  user: User | null;
  loading: boolean;
  /** Set when the session couldn't be checked on page load (server down, rate limited). */
  restoreError: unknown;
  restore: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  logout: () => void;
  hasRole: (...roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const [restoreError, setRestoreError] = useState<unknown>(null);

  const clear = useCallback(() => {
    tokenStore.clear();
    setUser(null);
  }, []);

  const logout = useCallback(() => {
    api.post("/auth/logout").catch(() => {}); // revoke the refresh token server-side
    clear();
  }, [clear]);

  const restore = useCallback(async () => {
    setLoading(true);
    setRestoreError(null);
    try {
      setUser((await refreshSession())?.user ?? null);
    } catch (e) {
      setRestoreError(e);
    } finally {
      setLoading(false);
    }
  }, []);

  // On page load, restore the session from the httpOnly refresh cookie.
  useEffect(() => {
    setUnauthorizedHandler(clear);
    restore();
  }, [clear, restore]);

  const login = async (email: string, password: string) => {
    const res = await api.post<{ access_token: string; user: User }>("/auth/login", { email, password });
    tokenStore.set(res.access_token);
    setUser(res.user);
    setRestoreError(null);
    return res.user;
  };

  const hasRole = (...roles: Role[]) => !!user && roles.includes(user.role);

  return (
    <AuthContext.Provider value={{ user, loading, restoreError, restore, login, logout, hasRole }}>{children}</AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
