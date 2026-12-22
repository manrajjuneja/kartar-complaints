import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { ApiError, api } from '../services/api';
import type { ComplaintEvent } from '../types';
import { formatDateTime, rupees } from '../services/format';
import { Banner, ErrorState, Field, SkeletonList, Spinner, StatusBadge } from '../components/Ui';
import { PaperclipIcon } from '../components/Icons';
import { emptyProductLine, ProductLinesEditor, type ProductLineDraft } from '../components/ProductLinesEditor';
import {
  DealerTypeahead,
  findDealerIdByName,
  resolveDealerName,
} from '../components/DealerTypeahead';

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
  const { user } = useAuth();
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

  const products = useAsync(async () => (await api.listCatalog('products')).items, []);
  const sizes = useAsync(async () => (await api.listCatalog('sizes')).items, []);
  const types = useAsync(async () => (await api.listCatalog('complaint-types')).items, []);
  const dealers = useAsync(async () => (await api.listCatalog('dealers')).items, []);

  const [editDealerId, setEditDealerId] = useState('');
  const [editOrphanDealer, setEditOrphanDealer] = useState('');
  const [editCustomer, setEditCustomer] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editInvoice, setEditInvoice] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editProductLines, setEditProductLines] = useState<ProductLineDraft[]>([emptyProductLine()]);
  const [editDetails, setEditDetails] = useState('');
  const [editResolution, setEditResolution] = useState('');
  const [editError, setEditError] = useState<{ field?: string; message: string } | null>(null);

  const complaint = data?.complaint;

  useEffect(() => {
    if (!complaint) return;
    setEditCustomer(complaint.customerName || '');
    setEditPhone(complaint.customerPhone || '');
    setEditInvoice(complaint.originalInvoiceNumber || '');
    setEditCity(complaint.city || '');
    const lines =
      complaint.products?.length > 0
        ? complaint.products.map((line) => ({
            key: `edit-${line.id ?? line.product.id}-${line.size.id}-${line.complaintType.id}`,
            productId: String(line.product.id),
            sizeId: String(line.size.id),
            complaintTypeId: String(line.complaintType.id),
            quantity: String(line.quantity ?? 1),
          }))
        : [
            {
              key: `edit-${complaint.product.id}`,
              productId: String(complaint.product.id),
              sizeId: String(complaint.size.id),
              complaintTypeId: String(complaint.complaintType.id),
              quantity: '1',
            },
          ];
    setEditProductLines(lines);
    setEditDetails(complaint.details);
    setEditResolution(complaint.suggestedResolution || '');
    setEditError(null);
  }, [complaint]);

  useEffect(() => {
    if (!complaint) return;
    const matchedId = findDealerIdByName(dealers.data || [], complaint.dealerName);
    setEditDealerId(matchedId);
    setEditOrphanDealer(matchedId ? '' : complaint.dealerName);
  }, [complaint, dealers.data]);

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
      <div className="card card--padded" style={{ marginBottom: 16 }}>
        <div className="row row--between" style={{ marginBottom: 14, alignItems: 'flex-start' }}>
          <h1 style={{ fontSize: '1.25rem', flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{complaint.title}</h1>
          <StatusBadge status={complaint.status} />
        </div>
        <div className="stack detail-meta text-small">
          {complaint.referenceNumber && (
            <div className="row row--between">
              <span className="text-muted">Reference</span>
              <span className="text-bold" style={{ fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
                {complaint.referenceNumber}
              </span>
            </div>
          )}
          <div className="row row--between"><span className="text-muted">Dealer</span><span className="text-bold">{complaint.dealerName}</span></div>
          {complaint.customerName && (
            <div className="row row--between"><span className="text-muted">Customer</span><span>{complaint.customerName}</span></div>
          )}
          {complaint.originalInvoiceNumber && (
            <div className="row row--between">
              <span className="text-muted">Original invoice</span>
              <span className="text-bold" style={{ overflowWrap: 'anywhere' }}>
                {complaint.originalInvoiceNumber}
              </span>
            </div>
          )}
          {complaint.city && (
            <div className="row row--between"><span className="text-muted">City</span><span>{complaint.city}</span></div>
          )}
          <div className="row row--between"><span className="text-muted">Raised by</span><span className="text-bold">{complaint.createdBy.fullName}</span></div>
          <div className="row row--between"><span className="text-muted">Material</span><span>{complaint.sendingMaterial ? 'Sending' : 'Not sending'}</span></div>
          <div className="row row--between"><span className="text-muted">Open for</span><span>{complaint.daysOpen} day{complaint.daysOpen === 1 ? '' : 's'}</span></div>
          <div className="row row--between"><span className="text-muted">Cost</span><span className="text-bold">{rupees(complaint.costAmount)}</span></div>
        </div>
        <div className="stack detail-meta text-small" style={{ marginTop: 14 }}>
          {(complaint.products?.length
            ? complaint.products
            : [
                {
                  id: null as number | null,
                  product: complaint.product,
                  size: complaint.size,
                  complaintType: complaint.complaintType,
                  quantity: 1,
                },
              ]
          ).map((line, index) => (
            <div key={line.id ?? `${line.product.id}-${index}`} className="stack" style={{ gap: 6 }}>
              {complaint.lineCount > 1 && (
                <div className="text-bold text-small">Product {index + 1}</div>
              )}
              <div className="row row--between">
                <span className="text-muted">Product code</span>
                <span className="text-bold">{line.product.code}</span>
              </div>
              <div className="row row--between">
                <span className="text-muted">Product name</span>
                <span>{line.product.name}</span>
              </div>
              <div className="row row--between">
                <span className="text-muted">Size</span>
                <span>{line.size.label}</span>
              </div>
              <div className="row row--between">
                <span className="text-muted">Type</span>
                <span>{line.complaintType.name}</span>
              </div>
              <div className="row row--between">
                <span className="text-muted">Quantity</span>
                <span className="text-bold">{line.quantity ?? 1}</span>
              </div>
            </div>
          ))}
        </div>
        <p style={{ whiteSpace: 'pre-wrap', marginTop: 16, overflowWrap: 'anywhere' }}>{complaint.details}</p>
        {complaint.suggestedResolution && (
          <p className="text-small" style={{ marginTop: 10, overflowWrap: 'anywhere' }}>
            <span className="text-muted">Suggested: </span>
            {complaint.suggestedResolution}
          </p>
        )}
      </div>

      {actions?.edit && (
        <form
          className="card card--padded stack"
          style={{ marginBottom: 16 }}
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (busy) return;
            setBusy(true);
            setEditError(null);
            void (async () => {
              try {
                const dealerName = resolveDealerName(
                  dealers.data || [],
                  editDealerId,
                  editOrphanDealer
                );
                if (!dealerName) {
                  setEditError({ field: 'dealerName', message: 'Select a dealer from the list.' });
                  setBusy(false);
                  return;
                }
                for (let index = 0; index < editProductLines.length; index += 1) {
                  const line = editProductLines[index];
                  if (!line.productId) {
                    setEditError({
                      field: `products[${index}].productId`,
                      message: 'Select a product code or name.',
                    });
                    setBusy(false);
                    return;
                  }
                  if (!line.sizeId) {
                    setEditError({
                      field: `products[${index}].sizeId`,
                      message: 'Select a size for this product.',
                    });
                    setBusy(false);
                    return;
                  }
                  if (!line.complaintTypeId) {
                    setEditError({
                      field: `products[${index}].complaintTypeId`,
                      message: 'Select a complaint type.',
                    });
                    setBusy(false);
                    return;
                  }
                  const quantity = Number(line.quantity);
                  if (!Number.isInteger(quantity) || quantity < 1) {
                    setEditError({
                      field: `products[${index}].quantity`,
                      message: 'Enter a quantity of 1 or more.',
                    });
                    setBusy(false);
                    return;
                  }
                }
                await api.updateComplaint(complaintId, {
                  dealerName,
                  customerName: editCustomer.trim() || null,
                  customerPhone: editPhone.trim() || null,
                  originalInvoiceNumber: editInvoice.trim() || null,
                  city: editCity.trim() || null,
                  products: editProductLines.map((line) => ({
                    productId: Number(line.productId),
                    sizeId: Number(line.sizeId),
                    complaintTypeId: Number(line.complaintTypeId),
                    quantity: Number(line.quantity),
                  })),
                  details: editDetails.trim(),
                  suggestedResolution: editResolution.trim() || null,
                });
                showToast('Complaint updated.', 'success');
                await reload();
              } catch (caught) {
                if (caught instanceof ApiError) {
                  setEditError({ field: caught.field, message: caught.message });
                  if (!caught.field) showError(caught);
                } else showError(caught);
              } finally {
                setBusy(false);
              }
            })();
          }}
        >
          <h2 className="section-title">Edit complaint</h2>
          {editError && !editError.field && (
            <div className="banner banner--danger">{editError.message}</div>
          )}
          <DealerTypeahead
            dealers={dealers.data || []}
            dealerId={editDealerId}
            onDealerChange={(id) => {
              setEditDealerId(id);
              if (id) setEditOrphanDealer('');
            }}
            fieldError={editError}
            disabled={busy}
            orphanName={editOrphanDealer}
          />
          <Field label="Customer">
            <input className="input" value={editCustomer} onChange={(e) => setEditCustomer(e.target.value)} />
          </Field>
          <Field label="Customer phone">
            <input className="input" inputMode="tel" value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
          </Field>
          <Field
            label="Original invoice number"
            error={editError?.field === 'originalInvoiceNumber' ? editError.message : undefined}
          >
            <input className="input" value={editInvoice} onChange={(e) => setEditInvoice(e.target.value)} />
          </Field>
          <Field label="City">
            <input className="input" value={editCity} onChange={(e) => setEditCity(e.target.value)} />
          </Field>
          <ProductLinesEditor
            lines={editProductLines}
            onChange={setEditProductLines}
            products={products.data || []}
            sizes={sizes.data || []}
            types={types.data || []}
            fieldError={editError}
            disabled={busy}
          />
          <Field label="Details" error={editError?.field === 'details' ? editError.message : undefined}>
            <textarea className="input" rows={4} required value={editDetails} onChange={(e) => setEditDetails(e.target.value)} />
          </Field>
          <Field label="Suggested resolution">
            <textarea className="input" rows={3} value={editResolution} onChange={(e) => setEditResolution(e.target.value)} />
          </Field>
          <button type="submit" className="button button--primary" disabled={busy}>
            {busy ? <Spinner dark /> : 'Save changes'}
          </button>
        </form>
      )}

      <section className="card card--padded" style={{ marginBottom: 16 }}>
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
          <p className="text-small text-muted">
            {complaint?.createdBy?.id === user?.id
              ? 'You raised this complaint. Confirm the proposed solution.'
              : 'Confirm the proposed solution for this Sales Manager complaint.'}
          </p>
        </ActionCard>
      )}

      {actions?.setCost && (
        <ActionCard title="Cost of complaint" busy={busy} onSubmit={() => run(() => api.setCost(complaintId, Number(cost)), 'Cost saved.')}>
          <input className="input" required inputMode="decimal" placeholder="Amount in ₹" value={cost} onChange={(e) => setCost(e.target.value)} />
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
                }),
              'Complaint closed.'
            )
          }
        >
          <textarea className="input" rows={3} placeholder="Closure notes" value={text} onChange={(e) => setText(e.target.value)} />
        </ActionCard>
      )}

      <section className="card card--padded" style={{ marginBottom: 16 }}>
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

      <section className="card card--padded">
        <h2 className="section-title">Activity</h2>
        <div className="stack activity-list">
          {(data.events as ComplaintEvent[]).map((event) => (
            <div key={event.id}>
              <div className="row row--between" style={{ alignItems: 'flex-start' }}>
                <span className="text-bold" style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                  {EVENT_LABELS[event.event] || event.event}
                </span>
                <span className="text-small text-muted" style={{ flexShrink: 0 }}>
                  {formatDateTime(event.createdAt)}
                </span>
              </div>
              <div className="text-small text-muted" style={{ marginTop: 2 }}>{event.actor?.fullName}</div>
              {event.note && (
                <p style={{ whiteSpace: 'pre-wrap', marginTop: 6, overflowWrap: 'anywhere' }}>{event.note}</p>
              )}
            </div>
          ))}
        </div>

        {actions?.comment && (
          <form
            className="stack"
            style={{ marginTop: 18 }}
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
        <button
          type="submit"
          className="button button--primary button--block"
          disabled={busy}
          style={{ marginTop: 14 }}
        >
          {busy ? <Spinner dark /> : title}
        </button>
      </Banner>
    </form>
  );
}
