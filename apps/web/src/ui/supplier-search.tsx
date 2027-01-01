import { useQuery } from '@tanstack/react-query';
import type { Page, SupplierView } from '@tea/shared';
import { useId, useRef, useState } from 'react';
import { api } from '../lib/api.ts';
import { useDebounced } from '../lib/debounce.ts';
import { ErrorNote, inputClass } from './ui.tsx';

export interface FoundSupplier {
  id: string;
  name: string;
  memberNo: string;
}

/** Splits a label around the first match, so the typed part can be shown in bold. */
function parts(label: string, term: string): [string, string, string] {
  const at = term ? label.toLowerCase().indexOf(term.toLowerCase()) : -1;
  if (at === -1) return [label, '', ''];
  return [label.slice(0, at), label.slice(at, at + term.length), label.slice(at + term.length)];
}

function Highlight({ label, term }: { label: string; term: string }) {
  const [before, match, after] = parts(label, term);
  return (
    <>
      {before}
      <mark className="bg-transparent font-bold text-primary">{match}</mark>
      {after}
    </>
  );
}

/**
 * Search-as-you-type picker for suppliers. Suggests from the first letter, the way a
 * social media search does: the list floats over the page instead of replacing it, and
 * the arrow keys and Enter work without touching the mouse.
 */
export function SupplierSearch({
  factoryId,
  label,
  autoFocus = false,
  onChoose,
}: {
  factoryId: string;
  label: string;
  autoFocus?: boolean;
  onChoose: (supplier: FoundSupplier) => void;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const input = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);

  const typed = search.trim();
  const term = useDebounced(typed, 200);
  const found = useQuery({
    queryKey: ['suppliers', 'search', factoryId, term],
    queryFn: () => api.get<Page<SupplierView>>('/suppliers', { factoryId, q: term, limit: 8 }),
    enabled: term.length > 0,
    // Keeps the previous suggestions on screen while the next ones load, so the list
    // does not blink empty between keystrokes.
    placeholderData: (previous) => previous,
    select: (page): FoundSupplier[] => page.items.map((s) => ({ id: s.id, name: s.name, memberNo: s.memberNo ?? '' })),
  });

  const items = typed.length > 0 ? (found.data ?? []) : [];
  const showing = open && typed.length > 0;
  // A stale list from an earlier term would point Enter at the wrong supplier.
  const ready = term === typed && !found.isFetching;

  const take = (supplier: FoundSupplier) => {
    setSearch('');
    setOpen(false);
    setActive(0);
    onChoose(supplier);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (items.length === 0) return;
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((at) => (at + step + items.length) % items.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = items[active] ?? items[0];
      if (chosen && ready) take(chosen);
    } else if (event.key === 'Escape') {
      if (showing) {
        event.preventDefault();
        setOpen(false);
      } else {
        setSearch('');
      }
    }
  };

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor={id} className="mb-1 block font-medium">
        {label}
      </label>
      <input
        id={id}
        ref={input}
        type="text"
        role="combobox"
        autoFocus={autoFocus}
        autoComplete="off"
        aria-expanded={showing}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-describedby={`${id}-hint`}
        aria-activedescendant={showing && items[active] ? `${id}-option-${active}` : undefined}
        className={inputClass}
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      <p id={`${id}-hint`} className="mt-1 text-sm text-muted">
        Type a name or supplier number. Suggestions appear from the first letter.
      </p>
      <ErrorNote error={found.error} />
      {showing && (
        // Generic elements, not a list: the options are driven from the input with
        // aria-activedescendant, which is the ARIA combobox pattern.
        <div
          id={listId}
          role="listbox"
          aria-label="Matching suppliers"
          className="absolute z-20 mt-1 max-h-80 w-full overflow-y-auto rounded-lg border border-line bg-surface shadow-lg"
        >
          {items.map((supplier, index) => (
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- the arrow keys and Enter are handled on the input, as the combobox pattern requires
            <div
              key={supplier.id}
              id={`${id}-option-${index}`}
              role="option"
              // Never reachable by Tab: focus stays in the input and moves with aria-activedescendant.
              tabIndex={-1}
              aria-selected={index === active}
              // Keeps focus in the input, so the list does not close before the click lands.
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => take(supplier)}
              className="cursor-pointer border-b border-line px-3 py-2 last:border-b-0 aria-selected:bg-tint"
            >
              <span className="block">
                <Highlight label={supplier.name} term={typed} />
              </span>
              <span className="block text-sm text-muted">
                <Highlight label={supplier.memberNo} term={typed} />
              </span>
            </div>
          ))}
          {items.length === 0 && (
            <p className="px-3 py-2 text-muted">{found.isFetching ? 'Searching…' : 'No supplier found.'}</p>
          )}
        </div>
      )}
    </div>
  );
}
