import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import type { ComplaintEvent } from '../types';
import { formatDateTime, rupees } from '../services/format';
import { Banner, ErrorState, Field, SkeletonList, Spinner, StatusBadge } from '../components/Ui';
import { PaperclipIcon } from '../components/Icons';

const EVENT_LABELS: Record<string, string> = {
  CREATED: 'Raised',
  EDITED: 'Edited',
  MATERIAL_RECEIVED: 'Material received',
  OBSERVATIONS_RECORDED: 'Observations recorded',
  SOLUTION_RECORDED: 'Solution recorded',
  BO_CONFIRMED: 'Back Office confirmed',
  RSH_CONFIRMED: 'RSH confirmed',
  CLOSED: 'Closed',
  COMMENTED: 'Note',
  COST_UPDATED: 'Cost updated',
  ATTACHMENT_ADDED: 'File added',
  ATTACHMENT_REMOVED: 'File removed',
};

function Stage({ label, done, current, detail }: { label: string; done: boolean; current: boolean; detail?: string | null }) {
  return (
    <div className={`timeline-item ${done ? 'is-done' : ''} ${current ? 'is-current' : ''}`}>
      <div className="text-bold">{label}</div>
      {detail && <div className="text-small text-muted">{detail}</div>}
    </div>
  );
}

export function ComplaintDetailPage() {
  const { id } = useParams();
  const complaintId = Number(id);
  const { showToast, showError } = useToast();
  const { data, loading, error, reload } = useAsync(
    (signal) => api.getComplaint(complaintId, signal),
    [complaintId]
  );

  const [note, setNote] = useState('');
  const [text, setText] = useState('');
  const [improvement, setImprovement] = useState('');
  const [cost, setCost] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const complaint = data?.complaint;

  async function run(action: () => Promise<unknown>, ok: string) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      showToast(ok, 'success');
      setText('');
      setImprovement('');
      setNote('');
      setCost('');
      await reload();
    } catch (caught) {
      showError(caught);
    } finally {
      setBusy(false);
    }
  }

  async function onUpload(file: File) {
    await run(() => api.uploadAttachment(complaintId, file), 'File added.');
  }

  if (loading && !data) return <SkeletonList />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!complaint) return null;

  const actions = complaint.actions;

  return (
    <>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="row row--between" style={{ marginBottom: 10, alignItems: 'flex-start' }}>
          <h1 style={{ fontSize: '1.25rem', flex: 1 }}>{complaint.title}</h1>
          <StatusBadge status={complaint.status} />
        </div>
        <div className="stack stack--tight text-small">
          <div className="row row--between"><span className="text-muted">Dealer</span><span className="text-bold">{complaint.dealerName}</span></div>
          {complaint.customerName && (
            <div className="row row--between"><span className="text-muted">Customer</span><span>{complaint.customerName}</span></div>
          )}
          {complaint.city && (
            <div className="row row--between"><span className="text-muted">City</span><span>{complaint.city}</span></div>
          )}
          <div className="row row--between"><span className="text-muted">Raised by</span><span className="text-bold">{complaint.createdBy.fullName}</span></div>
          <div className="row row--between"><span className="text-muted">Material</span><span>{complaint.sendingMaterial ? 'Sending' : 'Not sending'}</span></div>
          <div className="row row--between"><span className="text-muted">Open for</span><span>{complaint.daysOpen} day{complaint.daysOpen === 1 ? '' : 's'}</span></div>
          <div className="row row--between"><span className="text-muted">Cost</span><span className="text-bold">{rupees(complaint.costAmount)}</span></div>
        </div>
        <p style={{ whiteSpace: 'pre-wrap', marginTop: 14 }}>{complaint.details}</p>
        {complaint.suggestedResolution && (
          <p className="text-small" style={{ marginTop: 8 }}>
            <span className="text-muted">Suggested: </span>
            {complaint.suggestedResolution}
          </p>
        )}
      </div>

      <section className="card" style={{ marginBottom: 16 }}>
        <h2 className="section-title">Pipeline</h2>
        {complaint.sendingMaterial && (
          <Stage
            label="Material received"
            done={Boolean(complaint.materialReceivedAt)}
            current={complaint.status === 'AWAITING_MATERIAL'}
            detail={complaint.materialReceivedBy ? `${complaint.materialReceivedBy.fullName}` : undefined}
          />
        )}
        <Stage
          label="QC observations"
          done={Boolean(complaint.observationsAt)}
          current={complaint.status === 'AWAITING_OBSERVATIONS'}
          detail={complaint.observations}
        />
        <Stage
          label="Solution"
          done={Boolean(complaint.solutionAt)}
          current={complaint.status === 'OBSERVATIONS'}
          detail={complaint.solution}
        />
        <Stage
          label="Back Office + RSH confirm"
          done={Boolean(complaint.boConfirmedAt && complaint.rshConfirmedAt)}
          current={complaint.status === 'AWAITING_BO_RSH_CONFIRM'}
          detail={[
            complaint.boConfirmedAt ? 'Back Office done' : 'Back Office pending',
            complaint.rshConfirmedAt ? 'RSH done' : 'RSH pending',
          ].join(' · ')}
        />
        <Stage
          label="Management closure"
          done={complaint.status === 'CLOSED'}
          current={complaint.status === 'AWAITING_CLOSURE'}
          detail={complaint.closureNotes}
        />
      </section>

      {actions?.confirmMaterial && (
        <ActionCard title="Confirm material received" busy={busy} onSubmit={() => run(() => api.confirmMaterial(complaintId, text || undefined), 'Material confirmed.')}>
          <textarea className="input" rows={3} placeholder="Optional notes" value={text} onChange={(e) => setText(e.target.value)} />
        </ActionCard>
      )}

      {actions?.recordObservations && (
        <ActionCard title="Record QC / RD observations" busy={busy} onSubmit={() => run(() => api.recordObservations(complaintId, text), 'Observations saved.')}>
          <textarea className="input" rows={4} required placeholder="Observations" value={text} onChange={(e) => setText(e.target.value)} />
        </ActionCard>
      )}

      {actions?.recordSolution && (
        <ActionCard title="Record solution" busy={busy} onSubmit={() => run(() => api.recordSolution(complaintId, text, improvement || undefined), 'Solution saved.')}>
          <textarea className="input" rows={4} required placeholder="Solution suggested" value={text} onChange={(e) => setText(e.target.value)} />
          <textarea className="input" rows={3} placeholder="Improvement suggested (optional)" value={improvement} onChange={(e) => setImprovement(e.target.value)} />
        </ActionCard>
      )}

      {actions?.confirmAsBackOffice && (
        <ActionCard title="Back Office confirmation" busy={busy} onSubmit={() => run(() => api.confirmBackOffice(complaintId, note || undefined), 'Confirmed.')}>
          <p className="text-small text-muted">Confirms the QC solution so management can close.</p>
        </ActionCard>
      )}

      {actions?.confirmAsRsh && (
        <ActionCard title="RSH confirmation" busy={busy} onSubmit={() => run(() => api.confirmRsh(complaintId, note || undefined), 'Confirmed.')}>
          <p className="text-small text-muted">You raised this complaint. Confirm the proposed solution.</p>
        </ActionCard>
      )}

      {actions?.close && (
        <ActionCard
          title="Close complaint"
          busy={busy}
          onSubmit={() =>
            run(
              () =>
                api.closeComplaint(complaintId, {
                  notes: text || undefined,
                  costAmount: cost ? Number(cost) : undefined,
                }),
              'Complaint closed.'
            )
          }
        >
          <textarea className="input" rows={3} placeholder="Closure notes" value={text} onChange={(e) => setText(e.target.value)} />
          <input className="input" inputMode="decimal" placeholder="Cost (₹), if not already set" value={cost} onChange={(e) => setCost(e.target.value)} />
        </ActionCard>
      )}

      {actions?.setCost && (
        <ActionCard title="Cost of complaint" busy={busy} onSubmit={() => run(() => api.setCost(complaintId, Number(cost)), 'Cost saved.')}>
          <input className="input" required inputMode="decimal" placeholder="Amount in ₹" value={cost} onChange={(e) => setCost(e.target.value)} />
        </ActionCard>
      )}

      <section className="card" style={{ marginBottom: 16 }}>
        <h2 className="section-title">Files</h2>
        {data.attachments.length === 0 && <p className="text-muted text-small">No files yet.</p>}
        <div className="stack">
          {data.attachments.map((file) => (
            <button
              key={file.id}
              type="button"
              className="row row--between"
              onClick={async () => {
                try {
                  const url = await api.fetchAttachmentUrl(file.id);
                  window.open(url, '_blank');
                } catch (caught) {
                  showError(caught);
                }
              }}
            >
              <span className="row" style={{ gap: 6 }}>
                <PaperclipIcon size={16} />
                {file.originalName}
              </span>
            </button>
          ))}
        </div>
        {actions?.attach && (
          <>
            <input
              ref={fileRef}
              type="file"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onUpload(file);
                event.target.value = '';
              }}
            />
            <button type="button" className="button button--secondary" style={{ marginTop: 12 }} onClick={() => fileRef.current?.click()}>
              Add photo or file
            </button>
          </>
        )}
      </section>

      <section className="card">
        <h2 className="section-title">Activity</h2>
        <div className="stack">
          {(data.events as ComplaintEvent[]).map((event) => (
            <div key={event.id}>
              <div className="row row--between">
                <span className="text-bold">{EVENT_LABELS[event.event] || event.event}</span>
                <span className="text-small text-muted">{formatDateTime(event.createdAt)}</span>
              </div>
              <div className="text-small text-muted">{event.actor?.fullName}</div>
              {event.note && <p style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{event.note}</p>}
            </div>
          ))}
        </div>

        {actions?.comment && (
          <form
            className="stack"
            style={{ marginTop: 14 }}
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              if (!note.trim()) return;
              void run(() => api.commentOnComplaint(complaintId, note.trim()), 'Note added.');
            }}
          >
            <Field label="Add a note">
              <textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <button type="submit" className="button button--secondary" disabled={busy || !note.trim()}>
              {busy ? <Spinner /> : 'Post note'}
            </button>
          </form>
        )}
      </section>
    </>
  );
}

function ActionCard({
  title,
  children,
  busy,
  onSubmit,
}: {
  title: string;
  children?: ReactNode;
  busy: boolean;
  onSubmit: () => void;
}) {
  return (
    <form
      className="card"
      style={{ marginBottom: 16 }}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Banner tone="info" title={title}>
        <div className="stack">{children}</div>
        <button type="submit" className="button button--primary" disabled={busy} style={{ marginTop: 12 }}>
          {busy ? <Spinner dark /> : title}
        </button>
      </Banner>
    </form>
  );
}
