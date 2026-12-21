import { useMemo } from 'react';
import type { CatalogItem } from '../types';
import { Field } from './Ui';
import { TypeaheadSelect } from './TypeaheadSelect';

export function ProductCatalogFields({
  products,
  sizes,
  types,
  productId,
  sizeId,
  complaintTypeId,
  onProductChange,
  onSizeChange,
  onTypeChange,
  fieldError,
  disabled = false,
  idPrefix = '',
  fieldPrefix = '',
}: {
  products: CatalogItem[];
  sizes: CatalogItem[];
  types: CatalogItem[];
  productId: string;
  sizeId: string;
  complaintTypeId: string;
  onProductChange: (id: string) => void;
  onSizeChange: (id: string) => void;
  onTypeChange: (id: string) => void;
  fieldError?: { field?: string; message: string } | null;
  disabled?: boolean;
  idPrefix?: string;
  /** When set, field errors like products[0].productId are matched. */
  fieldPrefix?: string;
}) {
  const productField = fieldPrefix ? `${fieldPrefix}.productId` : 'productId';
  const sizeField = fieldPrefix ? `${fieldPrefix}.sizeId` : 'sizeId';
  const typeField = fieldPrefix ? `${fieldPrefix}.complaintTypeId` : 'complaintTypeId';
  const codeId = `${idPrefix}product-code`;
  const nameId = `${idPrefix}product-name`;
  const sizeHtmlId = `${idPrefix}size`;
  const typeId = `${idPrefix}type`;
  const selectedProduct = products.find((item) => String(item.id) === productId) || null;

  const sizeOptions = useMemo(() => {
    const allowed = new Set(selectedProduct?.sizeIds || []);
    return sizes
      .filter((item) => allowed.has(item.id))
      .map((item) => ({
        id: String(item.id),
        label: item.label || '',
        searchText: item.label || '',
      }));
  }, [sizes, selectedProduct]);

  const codeOptions = useMemo(
    () =>
      products.map((item) => ({
        id: String(item.id),
        label: item.code || '',
        searchText: `${item.code || ''} ${item.name || ''}`,
        meta: item.name,
      })),
    [products]
  );

  const nameOptions = useMemo(
    () =>
      products.map((item) => ({
        id: String(item.id),
        label: item.name || '',
        searchText: `${item.name || ''} ${item.code || ''}`,
        meta: item.code,
      })),
    [products]
  );

  const typeOptions = useMemo(
    () =>
      types.map((item) => ({
        id: String(item.id),
        label: item.name || '',
        searchText: item.name || '',
      })),
    [types]
  );

  function selectProduct(nextId: string) {
    onProductChange(nextId);
    if (!nextId) {
      onSizeChange('');
      return;
    }
    const next = products.find((item) => String(item.id) === nextId);
    const allowed = new Set(next?.sizeIds || []);
    if (sizeId && !allowed.has(Number(sizeId))) {
      onSizeChange('');
    }
  }

  return (
    <>
      <Field
        label="Product code"
        htmlFor={codeId}
        error={fieldError?.field === productField ? fieldError.message : undefined}
      >
        <TypeaheadSelect
          id={codeId}
          options={codeOptions}
          value={productId}
          onChange={selectProduct}
          placeholder="Type a product code"
          required
          disabled={disabled}
          error={fieldError?.field === productField}
          emptyMessage="No product codes loaded."
        />
      </Field>

      <Field label="Product name" htmlFor={nameId}>
        <TypeaheadSelect
          id={nameId}
          options={nameOptions}
          value={productId}
          onChange={selectProduct}
          placeholder="Type a product name"
          required
          disabled={disabled}
          error={fieldError?.field === productField}
          emptyMessage="No product names loaded."
        />
      </Field>

      <Field label="Size" htmlFor={sizeHtmlId} error={fieldError?.field === sizeField ? fieldError.message : undefined}>
        <TypeaheadSelect
          id={sizeHtmlId}
          options={sizeOptions}
          value={sizeId}
          onChange={onSizeChange}
          placeholder={productId ? 'Type a size' : 'Select a product first'}
          required
          disabled={disabled || !productId}
          error={fieldError?.field === sizeField}
          emptyMessage={productId ? 'No sizes linked to this product.' : 'Select a product first.'}
        />
      </Field>

      <Field
        label="Type of complaint"
        htmlFor={typeId}
        error={fieldError?.field === typeField ? fieldError.message : undefined}
      >
        <TypeaheadSelect
          id={typeId}
          options={typeOptions}
          value={complaintTypeId}
          onChange={onTypeChange}
          placeholder="Type a complaint type"
          required
          disabled={disabled}
          error={fieldError?.field === typeField}
          emptyMessage="No complaint types loaded."
        />
      </Field>
    </>
  );
}
