import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { ApiError } from '../services/api';
import { Field, LegalNotice, Spinner } from '../components/Ui';

export function LoginPage() {
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setError(null);
    try {
      await signIn(username.trim(), password);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Could not sign in. Check your connection and try again.'
      );
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <div className="auth-brand">
        <img className="auth-brand__logo" src="/icons/icon-192.png" alt="" />
        <div className="auth-brand__name">Kartar Complaints</div>
        <div className="auth-brand__company">Kartar Valves Pvt Ltd</div>
      </div>

      <form className="auth-card" onSubmit={handleSubmit} noValidate>
        <h1 style={{ marginBottom: 4 }}>Sign in</h1>
        <p className="text-small text-muted" style={{ marginBottom: 20 }}>
          Use the username you were given and the password you chose when you joined.
        </p>

        {error && (
          <div className="banner banner--danger" style={{ marginBottom: 16 }}>
            <div>{error}</div>
          </div>
        )}

        <Field label="Username" htmlFor="username">
          <input
            id="username"
            className="input"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="text"
            required
          />
        </Field>

        <Field label="Password" htmlFor="password">
          <div style={{ position: 'relative' }}>
            <input
              id="password"
              className="input"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              style={{ paddingRight: 62 }}
              required
            />
            <button
              type="button"
              className="button button--ghost button--small"
              style={{ position: 'absolute', right: 4, top: 5 }}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
        </Field>

        <button
          type="submit"
          className="button button--primary button--block"
          disabled={busy || !username.trim() || !password}
          style={{ marginTop: 6 }}
        >
          {busy ? <Spinner /> : null}
          Sign in
        </button>

        <p className="text-small text-muted text-center" style={{ marginTop: 18 }}>
          New here? Ask an administrator for a join link, or{' '}
          <Link to="/join">enter a setup code</Link>.
          <br />
          Forgotten your password? Ask an administrator for a new code.
        </p>
      </form>

      <LegalNotice />
    </div>
  );
}
