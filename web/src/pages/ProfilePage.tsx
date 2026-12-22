import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { NotificationSetupCard } from '../components/NotificationSetup';
import { ChangePasswordPage } from './ChangePasswordPage';
import { Avatar } from '../components/Ui';
import { ChartIcon, ChevronRightIcon, LogoutIcon, RepeatIcon, UsersIcon } from '../components/Icons';
import { platformLabel } from '../services/platform';

export function ProfilePage() {
  const { user, signOut } = useAuth();
  const [changingPassword, setChangingPassword] = useState(false);

  if (!user) return null;

  const roleLabel = user.isSuperAdmin
    ? 'Super administrator'
    : user.isAdmin
      ? 'Administrator'
      : user.isSm
        ? 'Sales Manager'
        : user.isRsh
          ? 'RSH'
          : 'Team member';

  return (
    <div className="stack stack--loose">
      <div className="card card--padded">
        <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
          <Avatar name={user.fullName} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="text-bold" style={{ overflowWrap: 'anywhere' }}>{user.fullName}</div>
            <div className="text-small text-muted" style={{ marginTop: 2 }}>
              {roleLabel}
              {user.departmentName ? ` \u00b7 ${user.departmentName}` : ''}
            </div>
            {user.isSm && user.reportsToName ? (
              <div className="text-small text-muted" style={{ marginTop: 2 }}>
                Reports to {user.reportsToName}
              </div>
            ) : null}
            <div className="text-small text-muted" style={{ marginTop: 2 }}>@{user.username}</div>
          </div>
        </div>
      </div>

      <NotificationSetupCard />

      {user.isAdmin && (
        <div className="card">
          <div className="card__header">
            <span className="card__title">Administration</span>
          </div>

          {user.isSuperAdmin && (
            <Link className="person-row" to="/admin">
              <ChartIcon size={20} />
              <span style={{ flex: 1 }}>
                <span className="person-row__name">Dashboard and reports</span>
                <span className="person-row__meta">Person-wise progress, delays, exports</span>
              </span>
              <ChevronRightIcon size={18} />
            </Link>
          )}

          <Link className="person-row" to="/admin/recurring">
            <RepeatIcon size={20} />
            <span style={{ flex: 1 }}>
              <span className="person-row__name">Repeating tasks</span>
              <span className="person-row__meta">Work that is created automatically</span>
            </span>
            <ChevronRightIcon size={18} />
          </Link>

          {user.isSuperAdmin && (
            <Link className="person-row" to="/admin/people">
              <UsersIcon size={20} />
              <span style={{ flex: 1 }}>
                <span className="person-row__name">People</span>
                <span className="person-row__meta">Add staff, reset passwords, departments</span>
              </span>
              <ChevronRightIcon size={18} />
            </Link>
          )}
        </div>
      )}

      {changingPassword ? (
        <div>
          <ChangePasswordPage />
          <button
            type="button"
            className="button button--ghost button--block"
            style={{ marginTop: 10 }}
            onClick={() => setChangingPassword(false)}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="button button--secondary button--block"
          onClick={() => setChangingPassword(true)}
        >
          Change my password
        </button>
      )}

      <button
        type="button"
        className="button button--secondary button--block"
        onClick={() => void signOut()}
      >
        <LogoutIcon size={18} /> Sign out
      </button>

      <p className="text-small text-muted text-center">
        Kartar Complaints &middot; {platformLabel()}
      </p>
    </div>
  );
}
