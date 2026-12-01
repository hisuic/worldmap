import { Moon, Sun } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'

type Theme = 'light' | 'dark'

const themeKey = 'worldmap.theme'
const darkPreference = '(prefers-color-scheme: dark)'

function readTheme(): Theme | null {
  try {
    const saved = localStorage.getItem(themeKey)
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // The theme can still be changed for the current session.
  }
  return null
}

export function ThemeToggle() {
  const [preference, setPreference] = useState(readTheme)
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

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    setPreference(next)
    try {
      localStorage.setItem(themeKey, next)
    } catch {
      // Keep the selected theme in state when storage is unavailable.
    }
  }

  return (
    <button className="icon-button theme-toggle" type="button" aria-label={label} title={label} onClick={toggleTheme}>
      {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  )
}
