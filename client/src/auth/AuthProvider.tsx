import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { api, ApiError, getToken, setToken, subscribeToToken } from '../api/client';
import type { User } from '../types';

interface AuthState {
  user: User | null;
  restoring: boolean;
  restoreError: string | null;
  notice: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  retryRestore: () => void;
}

export const AuthCtx = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const auth = useContext(AuthCtx);
  if (!auth) throw new Error('useAuth requires AuthProvider.');
  return auth;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const token = useSyncExternalStore(subscribeToToken, getToken);
  const [session, setSession] = useState<{ token: string; user: User } | null>(null);
  const [failure, setFailure] = useState<{ token: string; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const user = token && session?.token === token ? session.user : null;
  const restoreError = token && failure?.token === token ? failure.message : null;
  const restoring = Boolean(token && !user && !restoreError);

  const logout = useCallback(() => {
    setToken(null);
    setSession(null);
    setFailure(null);
  }, []);

  const acceptSession = useCallback((sessionToken: string, currentUser: User) => {
    if (currentUser.role === 'PLATFORM_ADMIN') {
      logout();
      setNotice('The platform admin workspace is unavailable in this release. You have been signed out.');
      return;
    }
    setSession({ token: sessionToken, user: currentUser });
    setToken(sessionToken);
  }, [logout]);

  useEffect(() => {
    if (!token) {
      setSession(null);
      setFailure(null);
      return;
    }
    if (!restoring) return;

    const controller = new AbortController();
    void api.auth.me(controller.signal).then(
      ({ user: currentUser }) => {
        if (!controller.signal.aborted && getToken() === token) acceptSession(token, currentUser);
      },
      (error: unknown) => {
        if (controller.signal.aborted || getToken() !== token) return;
        const message = error instanceof ApiError ? error.message : 'Could not reach GymBridge.';
        setFailure({ token, message });
      },
    );
    return () => controller.abort();
  }, [acceptSession, restoring, token]);

  async function login(email: string, password: string): Promise<void> {
    setNotice(null);
    const { token: sessionToken, user: currentUser } = await api.auth.login({ email, password });
    acceptSession(sessionToken, currentUser);
  }

  return (
    <AuthCtx.Provider value={{
      user, restoring, restoreError, notice, login, logout, retryRestore: () => setFailure(null),
    }}>
      {children}
    </AuthCtx.Provider>
  );
}
