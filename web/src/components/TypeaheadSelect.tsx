import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface TypeaheadOption {
  id: string;
  label: string;
  searchText?: string;
  meta?: string;
}

function matchesQuery(option: TypeaheadOption, query: string) {
  const haystack = `${option.searchText || option.label} ${option.meta || ''}`.toLowerCase();
  return query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every((token) => haystack.includes(token));
}

/**
 * Type-to-filter select. Same interaction model as PersonPicker: portalled
 * list, keyboard highlight, clears the value when the typed text no longer
 * matches the selected label.
 */
export function TypeaheadSelect({
  id,
  options,
  value,
  onChange,
  placeholder = 'Type to search',
  disabled = false,
  error = false,
  required = false,
  emptyMessage = 'No matches.',
}: {
  id?: string;
  options: TypeaheadOption[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  disabled?: boolean;
  error?: boolean;
  required?: boolean;
  emptyMessage?: string;
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const listId = `${inputId}-list`;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((option) => option.id === value) || null;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [menu, setMenu] = useState({ top: 0, left: 0, width: 0 });

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return options;
    return options.filter((option) => matchesQuery(option, q));
  }, [options, query]);

  const displayValue = open ? query : selected ? selected.label : '';

  function placeMenu() {
    const rect = inputRef.current?.getBoundingClientRect();
    if (!rect) return;
    const maxHeight = 240;
    const gap = 6;
    const spaceBelow = window.innerHeight - rect.bottom - gap;
    const spaceAbove = rect.top - gap;
    const openUp = spaceBelow < 160 && spaceAbove > spaceBelow;
    const height = Math.min(maxHeight, Math.max(openUp ? spaceAbove : spaceBelow, 120));
    setMenu({
      top: openUp ? Math.max(8, rect.top - gap - height) : rect.bottom + gap,
      left: rect.left,
      width: rect.width,
    });
  }

  useLayoutEffect(() => {
    if (!open) return;
    placeMenu();
  }, [open, query, filtered.length]);

  useEffect(() => {
    if (!open) return undefined;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
      setQuery('');
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setQuery('');
      inputRef.current?.blur();
    };
    const onReposition = () => placeMenu();

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open]);

  useEffect(() => {
    setHighlight(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>('.is-active')?.scrollIntoView({ block: 'nearest' });
  }, [highlight, open]);

  function choose(idValue: string) {
    onChange(idValue);
    setQuery('');
    setOpen(false);
  }

  function selectHighlighted() {
    const option = filtered[highlight];
    if (option) choose(option.id);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!open && (event.key === 'ArrowDown' || event.key === 'Enter')) {
      event.preventDefault();
      setOpen(true);
      return;
    }
    if (!open) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlight((index) => Math.min(index + 1, Math.max(filtered.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlight((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      selectHighlighted();
    }
  }

  const list = open ? (
    <ul
      ref={listRef}
      className="person-picker__list"
      id={listId}
      role="listbox"
      style={{ top: menu.top, left: menu.left, width: menu.width }}
    >
      {filtered.map((option, index) => (
        <li key={option.id}>
          <button
            type="button"
            role="option"
            aria-selected={option.id === value}
            className={`person-picker__option${index === highlight ? ' is-active' : ''}${
              option.id === value ? ' is-selected' : ''
            }`}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setHighlight(index)}
            onClick={() => choose(option.id)}
          >
            <span>
              <span className="person-picker__name">{option.label}</span>
              {option.meta && <span className="person-picker__meta">{option.meta}</span>}
            </span>
          </button>
        </li>
      ))}
      {filtered.length === 0 && (
        <li className="person-picker__empty">
          {query.trim() ? `No matches for “${query.trim()}”.` : emptyMessage}
        </li>
      )}
    </ul>
  ) : null;

  return (
    <div className="person-picker" ref={rootRef}>
      <input
        ref={inputRef}
        id={inputId}
        className={`input${error ? ' input--error' : ''}`}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-required={required || undefined}
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        placeholder={placeholder}
        value={displayValue}
        onChange={(event) => {
          const next = event.target.value;
          setQuery(next);
          setOpen(true);
          if (!selected || next.trim().toLowerCase() !== selected.label.toLowerCase()) {
            onChange('');
          }
        }}
        onFocus={() => {
          setQuery('');
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {list ? createPortal(list, document.body) : null}
    </div>
  );
}
