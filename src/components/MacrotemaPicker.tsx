import React from 'react';
import { Macrotema, Project } from '../types';

interface MacrotemaPickerProps {
  macrotemi: Macrotema[];
  projects: Project[];
  /** Id of the selected macro theme, '' when there is nothing to pick. */
  value: string;
  onChange: (macrotemaId: string) => void;
  /** Enter with the list closed means "I'm done" — the form decides what that is. */
  onSubmit?: () => void;
  /** For a modal whose only job is this choice: land the cursor here. */
  autoFocus?: boolean;
  id: string;
  placeholder?: string;
}

/**
 * A destination picker you can type into.
 *
 * A native <select> cannot hold a text field, so a separate filter input above it
 * fought with the menu: clicking the filter closed the list. Here the search box
 * IS the field, and the list below is filtered as you type — they can't close
 * each other because they are the same control.
 *
 * Keyboard: ↑/↓ move, Enter picks the highlighted entry (and only then does Enter
 * go back to meaning "save"), Esc closes the list without closing the modal
 * around it.
 */
const MacrotemaPicker: React.FC<MacrotemaPickerProps> = ({
  macrotemi, projects, value, onChange, onSubmit, autoFocus, id, placeholder,
}) => {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [activeIndex, setActiveIndex] = React.useState(0);
  const listRef = React.useRef<HTMLUListElement | null>(null);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  // Deferred like the quick add's own focus: the modal focuses its container on
  // mount, and an immediate focus here would be taken straight back.
  React.useEffect(() => {
    if (!autoFocus) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, [autoFocus]);

  const labelOf = (m: Macrotema): string => {
    const p = projects.find(pr => pr.id === m.project_id);
    return `${p ? p.title : 'Unassigned'} › ${m.title}`;
  };

  const selected = macrotemi.find(m => m.id === value) || null;

  // Matching on the whole label, so you can type either the project or the
  // macro theme and get there.
  const matches = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return macrotemi;
    return macrotemi.filter(m => labelOf(m).toLowerCase().includes(q));
  }, [macrotemi, projects, query]);

  // Typing puts the highlight on the first result: that's what makes "three
  // letters and Enter" land where you meant.
  React.useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // Opening, though, highlights what is already selected — otherwise focusing the
  // field and pressing Enter would quietly move the task somewhere else.
  React.useEffect(() => {
    if (!open) return;
    const i = matches.findIndex(m => m.id === value);
    setActiveIndex(i >= 0 ? i : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Keep the highlighted row in view when moving with the arrows.
  React.useEffect(() => {
    if (!open) return;
    const el = listRef.current?.children[activeIndex] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const closeAndReset = () => {
    setOpen(false);
    setQuery('');
  };

  const pick = (macrotemaId: string) => {
    onChange(macrotemaId);
    closeAndReset();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      if (!matches.length) return;
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex(i => (i + delta + matches.length) % matches.length);
      return;
    }

    if (e.key === 'Enter') {
      // With the list open Enter belongs to the list. Only once it's closed does
      // it mean "save the task" — otherwise picking a destination would submit.
      if (open) {
        e.preventDefault();
        const match = matches[activeIndex];
        if (match) pick(match.id);
        return;
      }
      e.preventDefault();
      onSubmit?.();
      return;
    }

    if (e.key === 'Escape' && open) {
      // The modal closes on Escape too: stop here, or picking a destination
      // would throw away the whole task.
      e.preventDefault();
      e.stopPropagation();
      closeAndReset();
    }
  };

  const listId = `${id}-list`;

  return (
    <div className="combobox">
      <input
        id={id}
        name="macrotema"
        type="text"
        ref={inputRef}
        className="form-input combobox-input"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && matches[activeIndex] ? `${id}-opt-${matches[activeIndex].id}` : undefined}
        autoComplete="off"
        // Open, the field empties out to make room for what you type — so the
        // current destination moves into the placeholder rather than vanishing.
        placeholder={
          !macrotemi.length ? 'No macro theme available'
            : open && selected ? labelOf(selected)
            : (placeholder || 'Search a macro theme...')
        }
        value={open ? query : (selected ? labelOf(selected) : '')}
        onChange={e => { setQuery(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={closeAndReset}
        onKeyDown={onKeyDown}
      />

      {open && (
        <ul className="combobox-list" id={listId} role="listbox" ref={listRef}>
          {matches.length === 0 ? (
            <li className="combobox-empty">No macro theme matches "{query.trim()}"</li>
          ) : (
            matches.map((m, i) => (
              <li
                key={m.id}
                id={`${id}-opt-${m.id}`}
                role="option"
                aria-selected={m.id === value}
                className={`combobox-option${i === activeIndex ? ' active' : ''}${m.id === value ? ' selected' : ''}`}
                // Down, not click: mousedown fires before blur, and blur would
                // close the list out from under the click.
                onMouseDown={e => { e.preventDefault(); pick(m.id); }}
                onMouseEnter={() => setActiveIndex(i)}
              >
                {labelOf(m)}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
};

export default MacrotemaPicker;
