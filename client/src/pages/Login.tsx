import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { roleHome, SessionFeedback } from '../auth/RoleGuard';

export function Login() {
  const { user, login, notice, restoring, restoreError } = useAuth();
  const { state } = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (restoring || restoreError) return <SessionFeedback />;
  if (user) return <Navigate to={roleHome[user.role]} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      await login(email.trim(), password);
      setPassword('');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not reach GymBridge. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="login-heading">
        <div className="brand">GymBridge</div>
        <h1 id="login-heading">Sign in</h1>
        {notice && <p className="notice" role="status">{notice}</p>}
        {state?.registered === true && (
          <p className="notice" role="status">Account created. Sign in to continue.</p>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <form className="login-form" onSubmit={submit} aria-busy={submitting}>
          <label htmlFor="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          <button type="submit" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <p className="auth-alternate">New member? <Link to="/register">Create a member account</Link></p>
      </section>
    </main>
  );
}
