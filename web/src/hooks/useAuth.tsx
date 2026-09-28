import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, getToken, onAuthFailure, setToken } from '../services/api';
import { registerPushIfPermitted } from '../services/pushRegistration';
import type { CurrentUser } from '../types';

interface AuthContextValue {
  user: CurrentUser | null;
  loading: boolean;
  signIn: (username: string, password: string) => Promise<CurrentUser>;
  acceptSession: (token: string, user: CurrentUser) => void;
  signOut: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Removes this device's push subscription so a shared phone stops receiving the previous person's tasks. */
async function detachPushSubscription(): Promise<string | undefined> {
  try {
    if (!('serviceWorker' in navigator)) return undefined;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return undefined;
    const { endpoint } = subscription;
    await subscription.unsubscribe();
    return endpoint;
  } catch {
    return undefined;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function restoreSession() {
      if (!getToken()) {
        setLoading(false);
        return;
      }
      try {
        const { user: current } = await api.me();
        if (!cancelled) setUser(current);
      } catch {
        setToken(null);
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, []);

  // Any request that discovers an expired token drops us back to the login
  // screen, rather than leaving a half-working app on screen.
  useEffect(() => onAuthFailure(() => setUser(null)), []);

  const signIn = useCallback(async (username: string, password: string) => {
    const { token, user: current } = await api.login(username, password);
    setToken(token);
    setUser(current);
    // Signing out detached this device; put it back if they had already agreed.
    // Deliberately not awaited, so a slow push service cannot delay the app.
    void registerPushIfPermitted();
    return current;
  }, []);

  const acceptSession = useCallback((token: string, current: CurrentUser) => {
    setToken(token);
    setUser(current);
    void registerPushIfPermitted();
  }, []);

  const signOut = useCallback(async () => {
    const endpoint = await detachPushSubscription();
    try {
      await api.logout(endpoint);
    } catch {
      /* signing out locally matters more than telling the server */
    }
    setToken(null);
    setUser(null);
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const { token, user: current } = await api.changePassword(currentPassword, newPassword);
    setToken(token);
    setUser(current);
    void registerPushIfPermitted();
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const { user: current } = await api.me();
      setUser(current);
    } catch {
      /* the auth failure listener handles a dead session */
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, signIn, acceptSession, signOut, changePassword, refreshUser }),
    [user, loading, signIn, acceptSession, signOut, changePassword, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside an AuthProvider');
  return context;
}
