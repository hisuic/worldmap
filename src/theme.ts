import { useEffect, useLayoutEffect, useState } from 'react'
import type { ThemePreference } from './country-notes'

export type Theme = 'light' | 'dark'

const darkPreference = '(prefers-color-scheme: dark)'

// Applies the chosen theme, or the device's theme until one is chosen.
export function useTheme(preference: ThemePreference): Theme {
  const [systemDark, setSystemDark] = useState(() => matchMedia(darkPreference).matches)
  const theme = preference ?? (systemDark ? 'dark' : 'light')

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

  return theme
}
