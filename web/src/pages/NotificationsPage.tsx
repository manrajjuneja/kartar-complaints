import { useNavigate } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import type { AppNotification } from '../types';
import { timeAgo } from '../services/format';
import { EmptyState, ErrorState, SkeletonList } from '../components/Ui';
import { BellIcon } from '../components/Icons';

function toneFor(type: string): string {
  if (type.includes('REOPENED') || type.includes('DECLINED') || type.includes('CANCELLED')) return 'red';
  if (type.includes('SUBMITTED') || type.includes('REQUESTED')) return 'amber';
  if (type.includes('CONFIRMED')) return 'green';
  return 'blue';
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const { showError } = useToast();
  const { data, loading, error, reload } = useAsync(() => api.listNotifications());

  async function open(notification: AppNotification) {
    if (!notification.readAt) {
      void api.markNotificationRead(notification.id).catch(() => undefined);
    }
    navigate(notification.url || '/');
  }

  async function markAllRead() {
    try {
      await api.markAllNotificationsRead();
      reload();
    } catch (caught) {
      showError(caught);
    }
  }

  if (loading && !data) return <SkeletonList rows={5} />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  if (data.notifications.length === 0) {
    return (
      <div className="card">
        <EmptyState
          icon={<BellIcon size={46} />}
          title="No notifications yet"
          message="You will be told here when a task is assigned to you, sent back, or confirmed."
        />
      </div>
    );
  }

  return (
    <>
      {data.unreadCount > 0 && (
        <div className="row row--between" style={{ marginBottom: 12 }}>
          <span className="text-small text-muted">{data.unreadCount} unread</span>
          <button type="button" className="button button--ghost button--small" onClick={markAllRead}>
            Mark all as read
          </button>
        </div>
      )}

      <div className="card">
        {data.notifications.map((notification) => (
          <button
            key={notification.id}
            type="button"
            className="person-row"
            style={{
              alignItems: 'flex-start',
              background: notification.readAt ? undefined : 'var(--blue-100)',
            }}
            onClick={() => void open(notification)}
          >
            <span
              className={`badge badge--dot badge--${toneFor(notification.type)}`}
              style={{ marginTop: 2, padding: 4 }}
              aria-hidden="true"
            />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="person-row__name">{notification.title}</span>
              <span className="person-row__meta" style={{ whiteSpace: 'normal' }}>
                {notification.body}
              </span>
              <span className="text-small text-muted" style={{ display: 'block', marginTop: 4 }}>
                {timeAgo(notification.createdAt)}
              </span>
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
