import { useRef, useState, type FormEvent } from 'react';
import { useAsync } from '../hooks/useAsync';
import { useToast } from '../hooks/useToast';
import { api } from '../services/api';
import type { CatalogItem } from '../types';
import { ErrorState, Field, SkeletonList } from '../components/Ui';

type Kind = 'products' | 'sizes' | 'complaint-types' | 'dealers';

function CatalogGroup({ kind, title }: { kind: Kind; title: string }) {
  const { showToast, showError } = useToast();
  const list = useAsync(async () => (await api.listCatalog(kind, true)).items, [kind]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [label, setLabel] = useState('');
  const [state, setState] = useState('');
  const [station, setStation] = useState('');
  const [rsh, setRsh] = useState('');
  const [smName, setSmName] = useState('');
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
            : kind === 'dealers'
              ? { name, state, station, rsh, smName }
              : { name };
      await api.createCatalogItem(kind, body);
      showToast('Added.', 'success');
      setCode('');
      setName('');
      setLabel('');
      setState('');
      setStation('');
      setRsh('');
      setSmName('');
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
    <section className="card card--padded" style={{ marginBottom: 16 }}>
      <h2 className="section-title">{title}</h2>
      <div className="stack" style={{ marginBottom: 12 }}>
        {(list.data || []).map((item) => (
          <div key={item.id} className="row row--between" style={{ alignItems: 'flex-start' }}>
            <span
              className={item.isActive ? '' : 'text-muted'}
              style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', paddingRight: 8 }}
            >
              {item.code
                ? `${item.code} — ${item.name}${
                    item.sizeIds?.length ? ` (${item.sizeIds.length} sizes)` : ''
                  }`
                : kind === 'dealers'
                  ? `${item.name}${
                      item.station || item.state
                        ? ` — ${[item.station, item.state].filter(Boolean).join(', ')}`
                        : ''
                    }`
                  : item.label || item.name}
            </span>
            <button
              type="button"
              className="button button--ghost button--small"
              style={{ flexShrink: 0 }}
              onClick={() => void toggle(item)}
            >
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
        {kind === 'dealers' && (
          <>
            <Field label="Dealer name">
              <input className="input" required value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Station">
              <input className="input" value={station} onChange={(e) => setStation(e.target.value)} />
            </Field>
            <Field label="State">
              <input className="input" value={state} onChange={(e) => setState(e.target.value)} />
            </Field>
            <Field label="RSH">
              <input className="input" value={rsh} onChange={(e) => setRsh(e.target.value)} />
            </Field>
            <Field label="SM name">
              <input className="input" value={smName} onChange={(e) => setSmName(e.target.value)} />
            </Field>
          </>
        )}
        <button type="submit" className="button button--secondary" disabled={busy}>
          Add
        </button>
      </form>
    </section>
  );
}

function ProductCatalogImport({ onImported }: { onImported: () => void }) {
  const { showToast, showError } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function importBundled() {
    setBusy(true);
    try {
      const result = await api.importBundledProductCatalog();
      showToast(
        `Loaded ${result.summary.productCount || result.summary.productsUpserted} products from ${result.source}.`,
        'success'
      );
      onImported();
    } catch (caught) {
      showError(caught);
    } finally {
      setBusy(false);
    }
  }

  async function onFile(file: File) {
    setBusy(true);
    try {
      const result = await api.importProductCatalogExcel(file);
      showToast(
        `Imported ${result.summary.productCount || result.summary.productsUpserted} products from ${result.source}.`,
        'success'
      );
      onImported();
    } catch (caught) {
      showError(caught);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <section className="card card--padded" style={{ marginBottom: 16 }}>
      <h2 className="section-title">KVPL product list</h2>
      <p className="text-muted text-small" style={{ marginBottom: 12 }}>
        Reload the bundled spreadsheet-derived catalog, or upload a newer Excel export. Sizes are
        stripped from product names and linked per product.
      </p>
      <div className="stack">
        <button type="button" className="button button--primary" disabled={busy} onClick={() => void importBundled()}>
          Load bundled KVPL catalog
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void onFile(file);
          }}
        />
        <button
          type="button"
          className="button button--secondary"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          Upload Excel product list
        </button>
      </div>
    </section>
  );
}

function DealerCatalogImport({ onImported }: { onImported: () => void }) {
  const { showToast, showError } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function importBundled() {
    setBusy(true);
    try {
      const result = await api.importBundledDealerCatalog();
      showToast(
        `Loaded ${result.summary.dealerCount || result.summary.dealersUpserted} dealers from ${result.source}.`,
        'success'
      );
      onImported();
    } catch (caught) {
      showError(caught);
    } finally {
      setBusy(false);
    }
  }

  async function onFile(file: File) {
    setBusy(true);
    try {
      const result = await api.importDealerCatalogExcel(file);
      showToast(
        `Imported ${result.summary.dealerCount || result.summary.dealersUpserted} dealers from ${result.source}.`,
        'success'
      );
      onImported();
    } catch (caught) {
      showError(caught);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <section className="card card--padded" style={{ marginBottom: 16 }}>
      <h2 className="section-title">KVPL dealer list</h2>
      <p className="text-muted text-small" style={{ marginBottom: 12 }}>
        Reload the bundled dealer catalog, or upload a newer Excel export. Dealers power the
        typeahead on raise/edit complaint.
      </p>
      <div className="stack">
        <button type="button" className="button button--primary" disabled={busy} onClick={() => void importBundled()}>
          Load bundled KVPL dealers
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void onFile(file);
          }}
        />
        <button
          type="button"
          className="button button--secondary"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          Upload Excel dealer list
        </button>
      </div>
    </section>
  );
}

export function CatalogsPage() {
  const [reloadKey, setReloadKey] = useState(0);
  const bump = () => setReloadKey((value) => value + 1);

  return (
    <>
      <p className="text-muted text-small" style={{ marginBottom: 16 }}>
        These lists drive the raise-complaint form and later product analysis.
      </p>
      <ProductCatalogImport onImported={bump} />
      <DealerCatalogImport onImported={bump} />
      <CatalogGroup key={`products-${reloadKey}`} kind="products" title="Products" />
      <CatalogGroup key={`sizes-${reloadKey}`} kind="sizes" title="Sizes" />
      <CatalogGroup key={`dealers-${reloadKey}`} kind="dealers" title="Dealers" />
      <CatalogGroup key={`types-${reloadKey}`} kind="complaint-types" title="Complaint types" />
    </>
  );
}
