import { useMemo } from 'react';
import type { CatalogItem } from '../types';
import { Field } from './Ui';
import { TypeaheadSelect } from './TypeaheadSelect';

function dealerMeta(item: CatalogItem) {
  return [item.station, item.state, item.smName].filter(Boolean).join(' · ');
}

function dealerSearchText(item: CatalogItem) {
  return [item.name, item.station, item.state, item.rsh, item.smName].filter(Boolean).join(' ');
}

/**
 * Filterable dealer picker backed by the KVPL dealers catalog.
 * Complaints still store dealerName as text; this resolves the selected id.
 */
export function DealerTypeahead({
  dealers,
  dealerId,
  onDealerChange,
  fieldError,
  disabled = false,
  orphanName,
}: {
  dealers: CatalogItem[];
  dealerId: string;
  onDealerChange: (id: string) => void;
  fieldError?: { field?: string; message: string } | null;
  disabled?: boolean;
  /** Kept when editing a complaint whose dealer is no longer in the catalog. */
  orphanName?: string;
}) {
  const options = useMemo(() => {
    const mapped = dealers.map((item) => ({
      id: String(item.id),
      label: item.name || '',
      meta: dealerMeta(item),
      searchText: dealerSearchText(item),
    }));
    if (orphanName && !dealerId) {
      mapped.unshift({
        id: '__orphan__',
        label: orphanName,
        meta: 'Not in current catalog',
        searchText: orphanName,
      });
    }
    return mapped;
  }, [dealers, dealerId, orphanName]);

  return (
    <Field
      label="Dealer"
      htmlFor="dealer"
      error={fieldError?.field === 'dealerName' ? fieldError.message : undefined}
    >
      <TypeaheadSelect
        id="dealer"
        options={options}
        value={dealerId || (orphanName ? '__orphan__' : '')}
        onChange={(next) => onDealerChange(next === '__orphan__' ? '' : next)}
        placeholder="Type a dealer name"
        required
        disabled={disabled}
        error={fieldError?.field === 'dealerName'}
        emptyMessage="No dealers loaded."
      />
    </Field>
  );
}

export function resolveDealerName(
  dealers: CatalogItem[],
  dealerId: string,
  orphanName?: string
): string | null {
  if (!dealerId) return orphanName?.trim() || null;
  const match = dealers.find((item) => String(item.id) === dealerId);
  return match?.name?.trim() || null;
}

export function findDealerIdByName(dealers: CatalogItem[], name: string): string {
  const needle = name.trim().toLowerCase();
  if (!needle) return '';
  const exact = dealers.find((item) => (item.name || '').trim().toLowerCase() === needle);
  return exact ? String(exact.id) : '';
}
