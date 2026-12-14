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
}) {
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
        htmlFor="product-code"
        error={fieldError?.field === 'productId' ? fieldError.message : undefined}
      >
        <TypeaheadSelect
          id="product-code"
          options={codeOptions}
          value={productId}
          onChange={selectProduct}
          placeholder="Type a product code"
          required
          disabled={disabled}
          error={fieldError?.field === 'productId'}
          emptyMessage="No product codes loaded."
        />
      </Field>

      <Field label="Product name" htmlFor="product-name">
        <TypeaheadSelect
          id="product-name"
          options={nameOptions}
          value={productId}
          onChange={selectProduct}
          placeholder="Type a product name"
          required
          disabled={disabled}
          error={fieldError?.field === 'productId'}
          emptyMessage="No product names loaded."
        />
      </Field>

      <Field label="Size" htmlFor="size" error={fieldError?.field === 'sizeId' ? fieldError.message : undefined}>
        <TypeaheadSelect
          id="size"
          options={sizeOptions}
          value={sizeId}
          onChange={onSizeChange}
          placeholder={productId ? 'Type a size' : 'Select a product first'}
          required
          disabled={disabled || !productId}
          error={fieldError?.field === 'sizeId'}
          emptyMessage={productId ? 'No sizes linked to this product.' : 'Select a product first.'}
        />
      </Field>

      <Field
        label="Type of complaint"
        htmlFor="type"
        error={fieldError?.field === 'complaintTypeId' ? fieldError.message : undefined}
      >
        <TypeaheadSelect
          id="type"
          options={typeOptions}
          value={complaintTypeId}
          onChange={onTypeChange}
          placeholder="Type a complaint type"
          required
          disabled={disabled}
          error={fieldError?.field === 'complaintTypeId'}
          emptyMessage="No complaint types loaded."
        />
      </Field>
    </>
  );
}
