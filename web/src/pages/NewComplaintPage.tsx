import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync';
import { useToast } from '../hooks/useToast';
import { ApiError, api } from '../services/api';
import { Field, Spinner } from '../components/Ui';
import { PaperclipIcon } from '../components/Icons';
import { emptyProductLine, ProductLinesEditor, type ProductLineDraft } from '../components/ProductLinesEditor';
import { DealerTypeahead, resolveDealerName } from '../components/DealerTypeahead';

type PendingFile = { key: string; file: File };

function pendingKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

export function NewComplaintPage() {
  const navigate = useNavigate();
  const { showToast, showError } = useToast();
  const products = useAsync(async () => (await api.listCatalog('products')).items, []);
  const sizes = useAsync(async () => (await api.listCatalog('sizes')).items, []);
  const types = useAsync(async () => (await api.listCatalog('complaint-types')).items, []);
  const dealers = useAsync(async () => (await api.listCatalog('dealers')).items, []);
  const fileRef = useRef<HTMLInputElement>(null);

  const [sendingMaterial, setSendingMaterial] = useState<'yes' | 'no' | ''>('');
  const [dealerId, setDealerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [originalInvoiceNumber, setOriginalInvoiceNumber] = useState('');
  const [city, setCity] = useState('');
  const [productLines, setProductLines] = useState<ProductLineDraft[]>([emptyProductLine()]);
  const [details, setDetails] = useState('');
  const [suggestedResolution, setSuggestedResolution] = useState('');
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<{ field?: string; message: string } | null>(null);

  function addPendingFiles(files: FileList | File[]) {
    const incoming = Array.from(files);
    if (incoming.length === 0) return;
    setPendingFiles((current) => {
      const seen = new Set(current.map((item) => item.key));
      const next = [...current];
      for (const file of incoming) {
        const key = pendingKey(file);
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ key, file });
      }
      return next;
    });
  }

  function removePendingFile(key: string) {
    setPendingFiles((current) => current.filter((item) => item.key !== key));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const dealerName = resolveDealerName(dealers.data || [], dealerId);
    if (!dealerName) {
      setFieldError({ field: 'dealerName', message: 'Select a dealer from the list.' });
      return;
    }
    for (let index = 0; index < productLines.length; index += 1) {
      const line = productLines[index];
      if (!line.productId) {
        setFieldError({ field: `products[${index}].productId`, message: 'Select a product code or name.' });
        return;
      }
      if (!line.sizeId) {
        setFieldError({ field: `products[${index}].sizeId`, message: 'Select a size for this product.' });
        return;
      }
      if (!line.complaintTypeId) {
        setFieldError({
          field: `products[${index}].complaintTypeId`,
          message: 'Select a complaint type.',
        });
        return;
      }
      const quantity = Number(line.quantity);
      if (!Number.isInteger(quantity) || quantity < 1) {
        setFieldError({
          field: `products[${index}].quantity`,
          message: 'Enter a quantity of 1 or more.',
        });
        return;
      }
    }
    setBusy(true);
    setFieldError(null);
    try {
      const { complaint } = await api.createComplaint({
        sendingMaterial: sendingMaterial === 'yes',
        dealerName,
        customerName: customerName.trim() || null,
        customerPhone: customerPhone.trim() || null,
        originalInvoiceNumber: originalInvoiceNumber.trim() || null,
        city: city.trim() || null,
        products: productLines.map((line) => ({
          productId: Number(line.productId),
          sizeId: Number(line.sizeId),
          complaintTypeId: Number(line.complaintTypeId),
          quantity: Number(line.quantity),
        })),
        details: details.trim(),
        suggestedResolution: suggestedResolution.trim() || null,
      });

      let uploadFailures = 0;
      for (const item of pendingFiles) {
        try {
          await api.uploadAttachment(complaint.id, item.file);
        } catch {
          uploadFailures += 1;
        }
      }

      if (uploadFailures === 0) {
        showToast(
          pendingFiles.length > 0 ? 'Complaint raised with files.' : 'Complaint raised.',
          'success'
        );
      } else if (uploadFailures === pendingFiles.length) {
        showToast('Complaint raised, but files could not be uploaded. Add them on the complaint page.', 'error');
      } else {
        showToast('Complaint raised, but some files could not be uploaded. Add the rest on the complaint page.', 'error');
      }
      navigate(`/complaints/${complaint.id}`);
    } catch (caught) {
      if (caught instanceof ApiError) {
        setFieldError({ field: caught.field, message: caught.message });
        if (!caught.field) showError(caught);
      } else showError(caught);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={handleSubmit}>
      {fieldError && !fieldError.field && (
        <div className="banner banner--danger">{fieldError.message}</div>
      )}

      <Field label="Sending material?" htmlFor="sending" error={fieldError?.field === 'sendingMaterial' ? fieldError.message : undefined}>
        <select
          id="sending"
          className="input"
          required
          value={sendingMaterial}
          onChange={(event) => setSendingMaterial(event.target.value as 'yes' | 'no' | '')}
        >
          <option value="">Select</option>
          <option value="yes">Yes — material is coming</option>
          <option value="no">No — QC can start observations</option>
        </select>
      </Field>

      <DealerTypeahead
        dealers={dealers.data || []}
        dealerId={dealerId}
        onDealerChange={setDealerId}
        fieldError={fieldError}
        disabled={busy}
      />
      <Field label="Customer" htmlFor="customer">
        <input id="customer" className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
      </Field>
      <Field label="Customer phone" htmlFor="phone">
        <input id="phone" className="input" inputMode="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
      </Field>
      <Field
        label="Original invoice number"
        htmlFor="invoice"
        error={fieldError?.field === 'originalInvoiceNumber' ? fieldError.message : undefined}
      >
        <input
          id="invoice"
          className="input"
          value={originalInvoiceNumber}
          onChange={(e) => setOriginalInvoiceNumber(e.target.value)}
        />
      </Field>
      <Field label="City" htmlFor="city">
        <input id="city" className="input" value={city} onChange={(e) => setCity(e.target.value)} />
      </Field>

      <ProductLinesEditor
        lines={productLines}
        onChange={setProductLines}
        products={products.data || []}
        sizes={sizes.data || []}
        types={types.data || []}
        fieldError={fieldError}
        disabled={busy}
      />

      <Field label="Details of complaint" htmlFor="details" error={fieldError?.field === 'details' ? fieldError.message : undefined}>
        <textarea id="details" className="input" rows={4} required value={details} onChange={(e) => setDetails(e.target.value)} />
      </Field>
      <Field label="Suggested resolution" htmlFor="resolution">
        <textarea id="resolution" className="input" rows={3} value={suggestedResolution} onChange={(e) => setSuggestedResolution(e.target.value)} />
      </Field>

      <section className="stack" style={{ gap: 8 }}>
        <div className="text-bold">Files</div>
        {pendingFiles.length === 0 ? (
          <p className="text-muted text-small">Optional. Photos or files are uploaded after the complaint is raised.</p>
        ) : (
          <div className="stack">
            {pendingFiles.map((item) => (
              <div key={item.key} className="row row--between" style={{ gap: 8 }}>
                <span className="row" style={{ gap: 6, minWidth: 0 }}>
                  <PaperclipIcon size={16} />
                  <span style={{ overflowWrap: 'anywhere' }}>{item.file.name}</span>
                </span>
                <button
                  type="button"
                  className="button button--secondary"
                  disabled={busy}
                  onClick={() => removePendingFile(item.key)}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          hidden
          multiple
          onChange={(event) => {
            const files = event.target.files;
            if (files?.length) addPendingFiles(files);
            event.target.value = '';
          }}
        />
        <button
          type="button"
          className="button button--secondary"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          Add photo or file
        </button>
      </section>

      <button type="submit" className="button button--primary" disabled={busy}>
        {busy ? <Spinner dark /> : 'Raise complaint'}
      </button>
    </form>
  );
}
