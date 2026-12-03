import { Moon, Sun } from 'lucide-react'
import type { ThemePreference } from '../country-notes'
import type { Theme } from '../theme'

type ThemeToggleProps = {
  theme: Theme
  onChange: (theme: ThemePreference) => void
}

export function ThemeToggle({ theme, onChange }: ThemeToggleProps) {
  const label = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'

  return (
    <button
      className="icon-button theme-toggle"
      type="button"
      aria-label={label}
      title={label}
      onClick={() => onChange(theme === 'dark' ? 'light' : 'dark')}
    >
      {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  )
}
