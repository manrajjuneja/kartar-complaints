import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { ApiError, api } from '../services/api';
import { Field, LegalNotice, Spinner } from '../components/Ui';

/**
 * First-time setup and forgotten-password recovery. Two ways in: the join
 * link (token in the URL) or username + the 6-digit code an administrator
 * read out.
 */
export function JoinPage() {
  const { token } = useParams<{ token?: string }>();
  const navigate = useNavigate();
  const { acceptSession } = useAuth();

  const [preview, setPreview] = useState<{ username: string; fullName: string } | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(Boolean(token));

  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) {
      setLoadingPreview(false);
      return;
    }

    let cancelled = false;
    setLoadingPreview(true);
    api
      .joinPreview(token)
      .then((data) => {
        if (cancelled) return;
        setPreview({ username: data.username, fullName: data.fullName });
        setPreviewError(null);
      })
      .catch((caught) => {
        if (cancelled) return;
        setPreview(null);
        setPreviewError(
          caught instanceof ApiError
            ? caught.message
            : 'This join link is not valid, or it has expired.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;

    if (password !== confirm) {
      setError('The two passwords do not match.');
      return;
    }
    if (password.length < 8) {
      setError('Use at least 8 characters.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const { token: sessionToken, user } = await api.completeJoin(
        token && preview
          ? { token, password }
          : { username: username.trim().toLowerCase(), code: code.replace(/\s/g, ''), password }
      );
      acceptSession(sessionToken, user);
      navigate('/', { replace: true });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Could not set up this account. Check the link or code and try again.'
      );
    } finally {
      setBusy(false);
    }
  }

  const usingLink = Boolean(token && preview);
  const canSubmit = usingLink
    ? Boolean(password && confirm)
    : Boolean(username.trim() && code.replace(/\s/g, '').length === 6 && password && confirm);

  return (
    <div className="auth-screen">
      <div className="auth-brand">
        <img className="auth-brand__logo" src="/icons/icon-192.png" alt="" />
        <div className="auth-brand__name">Kartar Complaints</div>
        <div className="auth-brand__company">Kartar Valves Pvt Ltd</div>
      </div>

      <form className="auth-card" onSubmit={handleSubmit} noValidate>
        <h1 style={{ marginBottom: 4 }}>Set your password</h1>
        <p className="text-small text-muted" style={{ marginBottom: 20 }}>
          {usingLink
            ? `Welcome, ${preview?.fullName}. Choose a password for @${preview?.username}.`
            : 'Enter the username and 6-digit code your administrator gave you, then choose a password.'}
        </p>

        {loadingPreview && (
          <div className="text-center" style={{ marginBottom: 16 }}>
            <Spinner dark />
          </div>
        )}

        {previewError && (
          <div className="banner banner--danger" style={{ marginBottom: 16 }}>
            <div>{previewError}</div>
            <p className="text-small" style={{ marginTop: 8 }}>
              You can still set up with a username and setup code below.
            </p>
          </div>
        )}

        {error && (
          <div className="banner banner--danger" style={{ marginBottom: 16 }}>
            <div>{error}</div>
          </div>
        )}

        {!usingLink && !loadingPreview && (
          <>
            <Field label="Username" htmlFor="join-username">
              <input
                id="join-username"
                className="input"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
              />
            </Field>

            <Field label="Setup code" htmlFor="join-code" hint="The 6-digit number from your administrator.">
              <input
                id="join-code"
                className="input"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/[^\d]/g, '').slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
              />
            </Field>
          </>
        )}

        <Field label="New password" htmlFor="join-password">
          <div style={{ position: 'relative' }}>
            <input
              id="join-password"
              className="input"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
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

        <Field label="Confirm password" htmlFor="join-confirm">
          <input
            id="join-confirm"
            className="input"
            type={showPassword ? 'text' : 'password'}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            autoComplete="new-password"
            required
          />
        </Field>

        <button
          type="submit"
          className="button button--primary button--block"
          disabled={busy || loadingPreview || !canSubmit}
          style={{ marginTop: 6 }}
        >
          {busy ? <Spinner /> : null}
          Save and sign in
        </button>

        <p className="text-small text-muted text-center" style={{ marginTop: 18 }}>
          Already set up? <Link to="/">Sign in</Link>
        </p>
      </form>

      <LegalNotice />
    </div>
  );
}
