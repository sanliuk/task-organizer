/** Author credit. Kept in one place so the app and the sign-in screen say the same thing. */
export function Credit() {
  return (
    <span className="app-credit">
      credit: <a href="https://sanliuk.com" target="_blank" rel="noreferrer">sanliuk.com</a>
    </span>
  );
}

type Shortcut = { keys: string[]; label: string };

/** Work anywhere, as long as you aren't typing in a field. */
const GLOBAL_SHORTCUTS: Shortcut[] = [
  { keys: ['N', 'Ctrl+K'], label: 'new task' },
  { keys: ['F'], label: 'search' },
];

/** Act on the task (or macro theme) that holds the focus — click it or Tab to it. */
const SELECTION_SHORTCUTS: Shortcut[] = [
  { keys: ['E'], label: 'edit' },
  { keys: ['M'], label: 'move' },
  { keys: ['Enter'], label: 'done' },
  { keys: ['Del'], label: 'delete' },
  { keys: ['Esc'], label: 'deselect' },
];

const renderShortcut = ({ keys, label }: Shortcut) => (
  <li key={label}>
    {keys.map((key, i) => (
      <span key={key}>{i > 0 && ' / '}<kbd>{key}</kbd></span>
    ))}
    {' '}{label}
  </li>
);

/**
 * The thin bar at the bottom of the app: outside the scrolling areas, so it is always
 * there. The legend is for a physical keyboard, so CSS hides it on touch screens and
 * narrow windows; the credit stays everywhere.
 */
export default function AppFooter() {
  return (
    <footer className="app-footer">
      <ul className="shortcut-legend" aria-label="Keyboard shortcuts">
        {GLOBAL_SHORTCUTS.map(renderShortcut)}
        <li className="shortcut-legend-group" aria-hidden="true">selected:</li>
        {SELECTION_SHORTCUTS.map(renderShortcut)}
      </ul>
      <Credit />
    </footer>
  );
}
