import { Link, useNavigate } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync';
import { useAuth } from '../hooks/useAuth';
import { api } from '../services/api';
import { ComplaintList } from '../components/ComplaintCard';
import { NotificationNudge } from '../components/NotificationSetup';
import { EmptyState, ErrorState, SkeletonList, StatCard } from '../components/Ui';
import { PlusIcon } from '../components/Icons';

export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsync((signal) => api.myDashboard(signal));

  if (loading && !data) {
    return (
      <>
        <div className="stat-grid" style={{ marginBottom: 20 }}>
          <div className="skeleton" style={{ height: 92 }} />
          <div className="skeleton" style={{ height: 92 }} />
        </div>
        <SkeletonList />
      </>
    );
  }

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return null;

  const { summary, actionItems, myOpen, missingCost } = data;
  const nothing = summary.needsMe === 0 && myOpen.length === 0;

  return (
    <>
      <NotificationNudge />

      <div className="stat-grid" style={{ marginBottom: 22 }}>
        <StatCard
          value={summary.needsMe}
          label="Waiting on you"
          tone={summary.needsMe > 0 ? 'info' : 'default'}
          onClick={() => navigate('/complaints?scope=NEEDS_MY_ACTION')}
        />
        <StatCard
          value={summary.openTotal}
          label="Open complaints"
          hint={summary.missingCost > 0 ? `${summary.missingCost} missing cost` : undefined}
          tone={summary.openTotal > 0 ? 'info' : 'success'}
          onClick={() => navigate('/complaints?openOnly=true')}
        />
      </div>

      {user?.canCreateComplaints && (
        <div className="page-actions" style={{ marginBottom: 18 }}>
          <Link to="/complaints/new" className="button button--primary">
            <PlusIcon /> Raise a complaint
          </Link>
        </div>
      )}

      {nothing ? (
        <EmptyState title="Nothing waiting" message="Open complaints will land here when they need you." />
      ) : (
        <>
          {actionItems.length > 0 && (
            <section style={{ marginBottom: 22 }}>
              <h2 className="section-title">Needs you</h2>
              <ComplaintList complaints={actionItems} />
            </section>
          )}
          {myOpen.length > 0 && (
            <section style={{ marginBottom: 22 }}>
              <h2 className="section-title">My open complaints</h2>
              <ComplaintList complaints={myOpen} />
            </section>
          )}
          {missingCost.length > 0 && (user?.isBackOffice || user?.isManagement) && (
            <section>
              <h2 className="section-title">Cost not entered</h2>
              <ComplaintList complaints={missingCost} />
            </section>
          )}
        </>
      )}
    </>
  );
}
