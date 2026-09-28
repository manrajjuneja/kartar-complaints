import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { ApiError } from '../services/api';
import { Field, LegalNotice, Spinner } from '../components/Ui';

/**
 * Shown as a full screen with no way past it when the account is still on the
 * temporary password an administrator handed over, and from the account screen
 * when somebody chooses to change theirs.
 */
export function ChangePasswordPage({ forced = false }: { forced?: boolean }) {
  const { user, changePassword, signOut } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;

    if (newPassword !== confirmPassword) {
      setError('The two new passwords do not match.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await changePassword(currentPassword, newPassword);
      showToast('Your password has been changed.', 'success');
      if (!forced) navigate('/profile');
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'Could not change your password.');
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <form onSubmit={handleSubmit} noValidate>
      {error && (
        <div className="banner banner--danger" style={{ marginBottom: 16 }}>
          <div>{error}</div>
        </div>
      )}

      <Field label={forced ? 'Temporary password' : 'Current password'} htmlFor="current">
        <input
          id="current"
          className="input"
          type="password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          autoComplete="current-password"
          required
        />
      </Field>

      <Field label="New password" htmlFor="new">
        <input
          id="new"
          className="input"
          type="password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          autoComplete="new-password"
          required
        />
      </Field>

      <Field
        label="Repeat the new password"
        htmlFor="confirm"
        error={mismatch ? 'These do not match.' : null}
      >
        <input
          id="confirm"
          className={`input${mismatch ? ' input--error' : ''}`}
          type="password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          autoComplete="new-password"
          required
        />
      </Field>

      <button
        type="submit"
        className="button button--primary button--block"
        disabled={busy || !currentPassword || !newPassword || mismatch}
      >
        {busy ? <Spinner /> : null}
        Save new password
      </button>
    </form>
  );

  if (!forced) {
    return (
      <div className="card card--padded">
        <h2 style={{ marginBottom: 14 }}>Change your password</h2>
        {form}
      </div>
    );
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <h1 style={{ marginBottom: 4 }}>Choose your password</h1>
        <p className="text-small text-muted" style={{ marginBottom: 20 }}>
          Welcome{user ? `, ${user.fullName}` : ''}. Before you start, please replace the temporary
          password you were given with one only you know.
        </p>

        {form}

        <button
          type="button"
          className="button button--ghost button--block"
          style={{ marginTop: 12 }}
          onClick={() => void signOut()}
        >
          Sign out instead
        </button>
      </div>

      <LegalNotice />
    </div>
  );
}
