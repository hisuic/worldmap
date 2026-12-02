import { Moon, Sun } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import type { ThemePreference } from '../country-notes'

const darkPreference = '(prefers-color-scheme: dark)'

type ThemeToggleProps = {
  preference: ThemePreference
  onChange: (theme: ThemePreference) => void
}

export function ThemeToggle({ preference, onChange }: ThemeToggleProps) {
  const [systemDark, setSystemDark] = useState(() => matchMedia(darkPreference).matches)
  const theme = preference ?? (systemDark ? 'dark' : 'light')
  const label = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'

  useEffect(() => {
    const media = matchMedia(darkPreference)
    const update = () => setSystemDark(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#111111' : '#ffffff')
  }, [theme])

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
