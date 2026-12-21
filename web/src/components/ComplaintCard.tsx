import { useNavigate } from 'react-router-dom';
import type { Complaint } from '../types';
import { STATUS_LABELS, rupees, timeAgo } from '../services/format';
import { StatusBadge } from './Ui';
import { PaperclipIcon, UserIcon } from './Icons';

function accentClass(complaint: Complaint): string {
  switch (complaint.status) {
    case 'AWAITING_MATERIAL':
    case 'AWAITING_BO_RSH_CONFIRM':
      return 'task-card--pending';
    case 'AWAITING_OBSERVATIONS':
    case 'OBSERVATIONS':
      return 'task-card--progress';
    case 'AWAITING_CLOSURE':
      return 'task-card--submitted';
    case 'CLOSED':
      return 'task-card--done';
    default:
      return 'task-card--closed';
  }
}

function callToAction(complaint: Complaint): string | null {
  const actions = complaint.actions;
  if (!actions) return null;
  if (actions.confirmMaterial) return 'Confirm material';
  if (actions.recordObservations) return 'Record observations';
  if (actions.recordSolution) return 'Record solution';
  if (actions.confirmAsBackOffice || actions.confirmAsRsh) return 'Confirm to proceed';
  if (actions.close) return 'Close complaint';
  return null;
}

export function ComplaintCard({ complaint }: { complaint: Complaint }) {
  const navigate = useNavigate();
  const cta = callToAction(complaint);

  return (
    <button
      type="button"
      className={`task-card ${accentClass(complaint)}`}
      onClick={() => navigate(`/complaints/${complaint.id}`)}
    >
      <div className="task-card__top">
        <span className="task-card__title">
          {complaint.title}
          {complaint.lineCount > 1 ? ` · +${complaint.lineCount - 1} more` : ''}
        </span>
        <StatusBadge status={complaint.status} />
      </div>

      <div className="task-card__meta">
        {complaint.referenceNumber && (
          <span className="text-bold" style={{ fontVariantNumeric: 'tabular-nums' }}>
            {complaint.referenceNumber}
          </span>
        )}
        <span className="row" style={{ gap: 5 }}>
          <UserIcon size={14} />
          {complaint.dealerName}
        </span>
        <span>{complaint.createdBy.fullName}</span>
        {complaint.costAmount != null && <span>{rupees(complaint.costAmount)}</span>}
        {complaint.attachmentCount > 0 && (
          <span className="row" style={{ gap: 4 }}>
            <PaperclipIcon size={14} />
            {complaint.attachmentCount}
          </span>
        )}
        <span>{timeAgo(complaint.createdAt)}</span>
      </div>

      {cta && <div className="task-card__cta">{cta}</div>}
    </button>
  );
}

export function ComplaintList({
  complaints,
  empty,
}: {
  complaints: Complaint[];
  empty?: string;
}) {
  if (!complaints.length) {
    return <p className="text-muted text-small">{empty || 'Nothing here.'}</p>;
  }
  return (
    <div className="stack">
      {complaints.map((complaint) => (
        <ComplaintCard key={complaint.id} complaint={complaint} />
      ))}
    </div>
  );
}

export { STATUS_LABELS };
