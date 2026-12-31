import { useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

const modes = { system: 'Theo hệ thống', light: 'Sáng', dark: 'Tối' };
type Mode = keyof typeof modes;
const key = 'dashboard.theme';
let mode: Mode = 'system';
try {
  const stored = localStorage.getItem(key);
  if (stored && Object.hasOwn(modes, stored)) mode = stored as Mode;
} catch {
  // Storage can be disabled in private browsing.
}
document.documentElement.dataset.theme = mode;

export function ThemePicker() {
  const [value, setValue] = useState(mode);
  const Icon = { system: Monitor, light: Sun, dark: Moon }[value];
  function choose(next: Mode) {
    mode = next;
    document.documentElement.dataset.theme = next;
    setValue(next);
    try {
      localStorage.setItem(key, next);
    } catch {
      // Keep the selection for this page even if storage is unavailable.
    }
  }
  return (
    <label className="theme-picker">
      <Icon size={17} aria-hidden="true" />
      <select aria-label="Giao diện" value={value} onChange={(e) => choose(e.target.value as Mode)}>
        {Object.entries(modes).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
