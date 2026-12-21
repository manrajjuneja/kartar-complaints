import type { CatalogItem } from '../types';
import { Field } from './Ui';
import { ProductCatalogFields } from './ProductCatalogFields';

export type ProductLineDraft = {
  key: string;
  productId: string;
  sizeId: string;
  complaintTypeId: string;
  quantity: string;
};

export function emptyProductLine(): ProductLineDraft {
  return {
    key: `line-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    productId: '',
    sizeId: '',
    complaintTypeId: '',
    quantity: '1',
  };
}

export function ProductLinesEditor({
  lines,
  onChange,
  products,
  sizes,
  types,
  fieldError,
  disabled = false,
}: {
  lines: ProductLineDraft[];
  onChange: (lines: ProductLineDraft[]) => void;
  products: CatalogItem[];
  sizes: CatalogItem[];
  types: CatalogItem[];
  fieldError?: { field?: string; message: string } | null;
  disabled?: boolean;
}) {
  function updateLine(index: number, patch: Partial<ProductLineDraft>) {
    onChange(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  function removeLine(index: number) {
    if (lines.length <= 1) return;
    onChange(lines.filter((_, i) => i !== index));
  }

  return (
    <div className="stack" style={{ gap: 16 }}>
      {lines.map((line, index) => (
        <div key={line.key} className="stack" style={{ gap: 12 }}>
          <div className="row row--between" style={{ alignItems: 'center' }}>
            <div className="text-bold">{lines.length > 1 ? `Product ${index + 1}` : 'Product'}</div>
            {lines.length > 1 && (
              <button
                type="button"
                className="button button--secondary"
                disabled={disabled}
                onClick={() => removeLine(index)}
              >
                Remove
              </button>
            )}
          </div>
          <ProductCatalogFields
            products={products}
            sizes={sizes}
            types={types}
            productId={line.productId}
            sizeId={line.sizeId}
            complaintTypeId={line.complaintTypeId}
            onProductChange={(id) => updateLine(index, { productId: id })}
            onSizeChange={(id) => updateLine(index, { sizeId: id })}
            onTypeChange={(id) => updateLine(index, { complaintTypeId: id })}
            fieldError={fieldError}
            disabled={disabled}
            idPrefix={`p${index}-`}
            fieldPrefix={`products[${index}]`}
          />
          {line.productId ? (
            <Field
              label="Quantity"
              htmlFor={`p${index}-quantity`}
              error={
                fieldError?.field === `products[${index}].quantity` ? fieldError.message : undefined
              }
            >
              <input
                id={`p${index}-quantity`}
                className="input"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                required
                disabled={disabled}
                value={line.quantity}
                onChange={(event) => updateLine(index, { quantity: event.target.value })}
              />
            </Field>
          ) : null}
        </div>
      ))}

      <button
        type="button"
        className="button button--secondary"
        disabled={disabled || lines.length >= 20}
        onClick={() => onChange([...lines, emptyProductLine()])}
      >
        Add another product
      </button>
    </div>
  );
}
