import { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

function currentTheme() {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function ThemeToggle() {
  const [theme, setTheme] = useState(currentTheme);

  function change(value) {
    // Radix sends '' when the active item is clicked again; keep one option selected.
    if (!value) return;
    document.documentElement.classList.toggle('dark', value === 'dark');
    try { localStorage.setItem('theme', value); } catch { /* storage unavailable */ }
    setTheme(value);
  }

  return (
    <ToggleGroup type="single" value={theme} onValueChange={change} aria-label="Color theme">
      <ToggleGroupItem value="light" aria-label="Light theme" title="Light">
        <Sun aria-hidden="true" />
      </ToggleGroupItem>
      <ToggleGroupItem value="dark" aria-label="Dark theme" title="Dark">
        <Moon aria-hidden="true" />
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
