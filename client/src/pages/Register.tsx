import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { roleHome, SessionFeedback } from '../auth/RoleGuard';

export function Register() {
  const { user, restoring, restoreError } = useAuth();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const invitation = new URLSearchParams(hash.slice(1)).get('invitation') ?? '';
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (restoring || restoreError) return <SessionFeedback />;
  if (user) return <Navigate to={roleHome[user.role]} replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const fields = new FormData(event.currentTarget);
    setError(null);
    setSubmitting(true);

    try {
      await api.auth.register({
        name: String(fields.get('name')).trim(),
        email: String(fields.get('email')).trim(),
        password: String(fields.get('password')),
        invitation: invitation || String(fields.get('invitation')).trim(),
      });
      navigate('/login', { replace: true, state: { registered: true } });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not reach GymBridge. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="register-heading">
        <div className="brand">GymBridge</div>
        <h1 id="register-heading">Create a member account</h1>
        <p>Use the email address your gym used to invite you.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <form className="login-form" onSubmit={submit} aria-busy={submitting}>
          <label htmlFor="name">Name</label>
          <input id="name" name="name" autoComplete="name" maxLength={120} required />
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" maxLength={254} required />
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
          {!invitation && (
            <>
              <label htmlFor="invitation">Invitation code</label>
              <input id="invitation" name="invitation" autoComplete="off" spellCheck={false} maxLength={2048} required />
              <small>Ask your gym for an invitation code or open the link they sent you.</small>
            </>
          )}
          <button type="submit" disabled={submitting}>{submitting ? 'Creating account…' : 'Create account'}</button>
        </form>
        <p className="auth-alternate">Already have an account? <Link to="/login">Sign in</Link></p>
      </section>
    </main>
  );
}
