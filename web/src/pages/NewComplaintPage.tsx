import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync';
import { useToast } from '../hooks/useToast';
import { ApiError, api } from '../services/api';
import { Field, Spinner } from '../components/Ui';
import { ProductCatalogFields } from '../components/ProductCatalogFields';
import { DealerTypeahead, resolveDealerName } from '../components/DealerTypeahead';

export function NewComplaintPage() {
  const navigate = useNavigate();
  const { showToast, showError } = useToast();
  const products = useAsync(async () => (await api.listCatalog('products')).items, []);
  const sizes = useAsync(async () => (await api.listCatalog('sizes')).items, []);
  const types = useAsync(async () => (await api.listCatalog('complaint-types')).items, []);
  const dealers = useAsync(async () => (await api.listCatalog('dealers')).items, []);

  const [sendingMaterial, setSendingMaterial] = useState<'yes' | 'no' | ''>('');
  const [dealerId, setDealerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [city, setCity] = useState('');
  const [productId, setProductId] = useState('');
  const [sizeId, setSizeId] = useState('');
  const [complaintTypeId, setComplaintTypeId] = useState('');
  const [details, setDetails] = useState('');
  const [suggestedResolution, setSuggestedResolution] = useState('');
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<{ field?: string; message: string } | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const dealerName = resolveDealerName(dealers.data || [], dealerId);
    if (!dealerName) {
      setFieldError({ field: 'dealerName', message: 'Select a dealer from the list.' });
      return;
    }
    if (!productId) {
      setFieldError({ field: 'productId', message: 'Select a product code or name.' });
      return;
    }
    if (!sizeId) {
      setFieldError({ field: 'sizeId', message: 'Select a size for this product.' });
      return;
    }
    if (!complaintTypeId) {
      setFieldError({ field: 'complaintTypeId', message: 'Select a complaint type.' });
      return;
    }
    setBusy(true);
    setFieldError(null);
    try {
      const { complaint } = await api.createComplaint({
        sendingMaterial: sendingMaterial === 'yes',
        dealerName,
        customerName: customerName.trim() || null,
        customerPhone: customerPhone.trim() || null,
        city: city.trim() || null,
        productId: Number(productId),
        sizeId: Number(sizeId),
        complaintTypeId: Number(complaintTypeId),
        details: details.trim(),
        suggestedResolution: suggestedResolution.trim() || null,
      });
      showToast('Complaint raised.', 'success');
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
      <Field label="City" htmlFor="city">
        <input id="city" className="input" value={city} onChange={(e) => setCity(e.target.value)} />
      </Field>

      <ProductCatalogFields
        products={products.data || []}
        sizes={sizes.data || []}
        types={types.data || []}
        productId={productId}
        sizeId={sizeId}
        complaintTypeId={complaintTypeId}
        onProductChange={setProductId}
        onSizeChange={setSizeId}
        onTypeChange={setComplaintTypeId}
        fieldError={fieldError}
        disabled={busy}
      />

      <Field label="Details of complaint" htmlFor="details" error={fieldError?.field === 'details' ? fieldError.message : undefined}>
        <textarea id="details" className="input" rows={4} required value={details} onChange={(e) => setDetails(e.target.value)} />
      </Field>
      <Field label="Suggested resolution" htmlFor="resolution">
        <textarea id="resolution" className="input" rows={3} value={suggestedResolution} onChange={(e) => setSuggestedResolution(e.target.value)} />
      </Field>

      <button type="submit" className="button button--primary" disabled={busy}>
        {busy ? <Spinner dark /> : 'Raise complaint'}
      </button>
    </form>
  );
}
