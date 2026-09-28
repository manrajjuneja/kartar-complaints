import { useState, type FormEvent } from 'react';
import { useAsync } from '../hooks/useAsync';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import type { CatalogItem } from '../types';
import { ErrorState, Field, SkeletonList } from '../components/Ui';

type Kind = 'products' | 'sizes' | 'complaint-types';

function CatalogGroup({ kind, title }: { kind: Kind; title: string }) {
  const { showToast, showError } = useToast();
  const list = useAsync(async () => (await api.listCatalog(kind, true)).items, [kind]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const body =
        kind === 'products'
          ? { code, name }
          : kind === 'sizes'
            ? { label }
            : { name };
      await api.createCatalogItem(kind, body);
      showToast('Added.', 'success');
      setCode('');
      setName('');
      setLabel('');
      await list.reload();
    } catch (caught) {
      showError(caught);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(item: CatalogItem) {
    try {
      await api.updateCatalogItem(kind, item.id, { isActive: !item.isActive });
      await list.reload();
    } catch (caught) {
      showError(caught);
    }
  }

  if (list.loading && !list.data) return <SkeletonList rows={3} />;
  if (list.error) return <ErrorState message={list.error} onRetry={list.reload} />;

  return (
    <section className="card" style={{ marginBottom: 16 }}>
      <h2 className="section-title">{title}</h2>
      <div className="stack" style={{ marginBottom: 12 }}>
        {(list.data || []).map((item) => (
          <div key={item.id} className="row row--between">
            <span className={item.isActive ? '' : 'text-muted'}>
              {item.code ? `${item.code} — ${item.name}` : item.label || item.name}
            </span>
            <button type="button" className="button button--ghost button--small" onClick={() => void toggle(item)}>
              {item.isActive ? 'Hide' : 'Show'}
            </button>
          </div>
        ))}
      </div>
      <form className="stack" onSubmit={add}>
        {kind === 'products' && (
          <>
            <Field label="Code">
              <input className="input" required value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
            <Field label="Name">
              <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          </>
        )}
        {kind === 'sizes' && (
          <Field label="Size">
            <input className="input" required value={label} onChange={(e) => setLabel(e.target.value)} />
          </Field>
        )}
        {kind === 'complaint-types' && (
          <Field label="Type">
            <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}
        <button type="submit" className="button button--secondary" disabled={busy}>
          Add
        </button>
      </form>
    </section>
  );
}

export function CatalogsPage() {
  return (
    <>
      <p className="text-muted text-small" style={{ marginBottom: 16 }}>
        These lists drive the raise-complaint form and later product analysis.
      </p>
      <CatalogGroup kind="products" title="Products" />
      <CatalogGroup kind="sizes" title="Sizes" />
      <CatalogGroup kind="complaint-types" title="Complaint types" />
    </>
  );
}
