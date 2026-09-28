import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Person } from '../types';
import { Avatar } from './Ui';

function matchesQuery(person: Person, query: string) {
  const haystack = `${person.fullName} ${person.username} ${person.departmentName || ''}`.toLowerCase();
  return query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every((token) => haystack.includes(token));
}

/**
 * Type-to-filter person list. A plain <select> is unusable once the company
 * has more than a screenful of names. The menu is portalled so it is not
 * clipped by a modal's overflow.
 */
export function PersonPicker({
  id,
  people,
  value,
  onChange,
  placeholder = 'Type a name',
  currentUserId,
  allowEmpty = false,
  emptyLabel = 'Anyone',
  disabled = false,
  error = false,
  required = false,
}: {
  id?: string;
  people: Person[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  currentUserId?: number;
  allowEmpty?: boolean;
  emptyLabel?: string;
  disabled?: boolean;
  error?: boolean;
  required?: boolean;
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const listId = `${inputId}-list`;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = people.find((person) => String(person.id) === value) || null;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [menu, setMenu] = useState({ top: 0, left: 0, width: 0 });

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return people;
    return people.filter((person) => matchesQuery(person, q));
  }, [people, query]);

  const displayValue = open ? query : selected ? selected.fullName : '';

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

  const showEmpty = allowEmpty && !query.trim();
  const itemCount = filtered.length + (showEmpty ? 1 : 0);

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
    if (showEmpty && highlight === 0) {
      choose('');
      return;
    }
    const person = filtered[showEmpty ? highlight - 1 : highlight];
    if (person) choose(String(person.id));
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
      setHighlight((index) => Math.min(index + 1, Math.max(itemCount - 1, 0)));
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
      {showEmpty && (
        <li>
          <button
            type="button"
            role="option"
            aria-selected={value === ''}
            className={`person-picker__option${highlight === 0 ? ' is-active' : ''}${
              value === '' ? ' is-selected' : ''
            }`}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setHighlight(0)}
            onClick={() => choose('')}
          >
            {emptyLabel}
          </button>
        </li>
      )}
      {filtered.map((person, index) => {
        const optionIndex = showEmpty ? index + 1 : index;
        return (
          <li key={person.id}>
            <button
              type="button"
              role="option"
              aria-selected={String(person.id) === value}
              className={`person-picker__option${optionIndex === highlight ? ' is-active' : ''}${
                String(person.id) === value ? ' is-selected' : ''
              }`}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setHighlight(optionIndex)}
              onClick={() => choose(String(person.id))}
            >
              <Avatar name={person.fullName} small />
              <span>
                <span className="person-picker__name">
                  {person.fullName}
                  {currentUserId === person.id ? ' (me)' : ''}
                </span>
                {person.departmentName && (
                  <span className="person-picker__meta">{person.departmentName}</span>
                )}
              </span>
            </button>
          </li>
        );
      })}
      {filtered.length === 0 && (
        <li className="person-picker__empty">
          {query.trim() ? `No one matches “${query.trim()}”.` : 'No people to choose from.'}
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
          if (!selected || next.trim().toLowerCase() !== selected.fullName.toLowerCase()) {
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
