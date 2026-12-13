import { Navigate, Outlet } from 'react-router-dom';
import type { Role } from '../types';
import { useAuth } from './AuthProvider';

export const roleHome: Record<Role, string> = {
  PLATFORM_ADMIN: '/login',
  GYM_ADMIN: '/admin',
  TRAINER: '/trainer',
  MEMBER: '/member',
};

export function SessionFeedback() {
  const { restoring, restoreError, retryRestore, logout } = useAuth();

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="session-heading">
        <h1 id="session-heading">{restoring ? 'Checking your session' : 'Could not restore your session'}</h1>
        {restoring ? (
          <p role="status">Loading…</p>
        ) : (
          <>
            <p role="alert">{restoreError}</p>
            <div className="actions">
              <button type="button" onClick={retryRestore}>Try again</button>
              <button type="button" className="button-secondary" onClick={logout}>Sign out</button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}

export function RoleGuard({ role }: { role?: Exclude<Role, 'PLATFORM_ADMIN'> }) {
  const { user, restoring, restoreError } = useAuth();

  if (restoring || restoreError) return <SessionFeedback />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={roleHome[user.role]} replace />;
  return <Outlet />;
}
