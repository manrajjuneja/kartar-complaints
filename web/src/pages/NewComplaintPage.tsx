import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAsync } from '../hooks/useAsync';
import { useToast } from '../hooks/useToast';
import { ApiError, api } from '../services/api';
import { Field, Spinner } from '../components/Ui';

export function NewComplaintPage() {
  const navigate = useNavigate();
  const { showToast, showError } = useToast();
  const products = useAsync(async () => (await api.listCatalog('products')).items, []);
  const sizes = useAsync(async () => (await api.listCatalog('sizes')).items, []);
  const types = useAsync(async () => (await api.listCatalog('complaint-types')).items, []);

  const [sendingMaterial, setSendingMaterial] = useState<'yes' | 'no' | ''>('');
  const [dealerName, setDealerName] = useState('');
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
    setBusy(true);
    setFieldError(null);
    try {
      const { complaint } = await api.createComplaint({
        sendingMaterial: sendingMaterial === 'yes',
        dealerName: dealerName.trim(),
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

      <Field label="Dealer" htmlFor="dealer" error={fieldError?.field === 'dealerName' ? fieldError.message : undefined}>
        <input id="dealer" className="input" required value={dealerName} onChange={(e) => setDealerName(e.target.value)} />
      </Field>
      <Field label="Customer" htmlFor="customer">
        <input id="customer" className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
      </Field>
      <Field label="Customer phone" htmlFor="phone">
        <input id="phone" className="input" inputMode="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} />
      </Field>
      <Field label="City" htmlFor="city">
        <input id="city" className="input" value={city} onChange={(e) => setCity(e.target.value)} />
      </Field>

      <Field label="Product" htmlFor="product" error={fieldError?.field === 'productId' ? fieldError.message : undefined}>
        <select id="product" className="input" required value={productId} onChange={(e) => setProductId(e.target.value)}>
          <option value="">Select product</option>
          {(products.data || []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.code} — {item.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Size" htmlFor="size" error={fieldError?.field === 'sizeId' ? fieldError.message : undefined}>
        <select id="size" className="input" required value={sizeId} onChange={(e) => setSizeId(e.target.value)}>
          <option value="">Select size</option>
          {(sizes.data || []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Type of complaint" htmlFor="type" error={fieldError?.field === 'complaintTypeId' ? fieldError.message : undefined}>
        <select id="type" className="input" required value={complaintTypeId} onChange={(e) => setComplaintTypeId(e.target.value)}>
          <option value="">Select type</option>
          {(types.data || []).map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </Field>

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
