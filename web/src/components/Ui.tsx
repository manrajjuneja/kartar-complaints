import type { ReactNode } from 'react';
import type { ComplaintStatus } from '../types';
import { STATUS_LABELS, STATUS_TONES, initials } from '../services/format';
import { AlertIcon, InboxIcon } from './Icons';

export function Spinner({ dark = false }: { dark?: boolean }) {
  return <span className={dark ? 'spinner spinner--dark' : 'spinner'} aria-hidden="true" />;
}

/**
 * Ownership notice. Lives in one place because it is legal wording: if it ever
 * needs changing it must change everywhere at once.
 */
export function LegalNotice() {
  return (
    <footer className="legal-notice">
      <p className="legal-notice__line">
        &copy; 2026 Kartar Valves Pvt. Ltd. All Rights Reserved.
      </p>
      <p>
        This application and its contents are the proprietary property of Kartar Valves Pvt. Ltd.
        Unauthorized access, use, reproduction, or distribution of any part of this application is
        strictly prohibited.
      </p>
    </footer>
  );
}

export function LoadingBlock({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="empty-state" role="status">
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 10 }}>
        <Spinner dark />
      </div>
      {label}
    </div>
  );
}

export function SkeletonList({ rows = 3 }: { rows?: number }) {
  return (
    <div className="stack" aria-hidden="true">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="skeleton" style={{ height: 86 }} />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  message,
  icon,
  action,
}: {
  title: string;
  message?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-state__icon">{icon || <InboxIcon size={46} />}</div>
      <div className="empty-state__title">{title}</div>
      {message && <p>{message}</p>}
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  );
}

export function Banner({
  tone = 'info',
  title,
  children,
  icon,
  actions,
}: {
  tone?: 'info' | 'warning' | 'danger' | 'success';
  title?: string;
  children?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className={`banner banner--${tone}`}>
      {icon !== null && <div style={{ flexShrink: 0 }}>{icon || <AlertIcon size={20} />}</div>}
      <div style={{ flex: 1 }}>
        {title && <div className="banner__title">{title}</div>}
        {children}
        {actions && <div className="banner__actions">{actions}</div>}
      </div>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Banner
      tone="danger"
      title="Could not load this"
      actions={
        onRetry ? (
          <button type="button" className="button button--secondary button--small" onClick={onRetry}>
            Try again
          </button>
        ) : undefined
      }
    >
      {message}
    </Banner>
  );
}

export function StatusBadge({ status }: { status: ComplaintStatus }) {
  return (
    <span className={`badge badge--dot badge--${STATUS_TONES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}

export function Avatar({
  name,
  small = false,
  muted = false,
}: {
  name?: string | null;
  small?: boolean;
  muted?: boolean;
}) {
  return (
    <span
      className={`avatar${small ? ' avatar--small' : ''}${muted ? ' avatar--muted' : ''}`}
      title={name || undefined}
    >
      {initials(name)}
    </span>
  );
}

export type StatTone = 'default' | 'danger' | 'warning' | 'success' | 'info' | 'violet';

export function StatCard({
  value,
  label,
  hint,
  tone = 'default',
  onClick,
}: {
  value: number | string;
  label: string;
  hint?: string;
  tone?: StatTone;
  onClick?: () => void;
}) {
  const className = `stat${tone === 'default' ? '' : ` stat--${tone}`}${onClick ? '' : ' stat--static'}`;

  const content = (
    <>
      <div className="stat__value">{value}</div>
      <div className="stat__label">{label}</div>
      {hint && <div className="stat__hint">{hint}</div>}
    </>
  );

  if (!onClick) return <div className={className}>{content}</div>;

  return (
    <button type="button" className={className} onClick={onClick}>
      {content}
    </button>
  );
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label className="field__label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {error ? <div className="field__error">{error}</div> : hint ? <div className="field__hint">{hint}</div> : null}
    </div>
  );
}
