import { useEffect, useState } from 'react'
import { useSettings } from '../settings'

// Shruti has one theme, "Paper", in a light and a night version.
// Colours live in styles.css (:root and [data-theme='paper-night']).
export const THEMES = {
  light: { id: 'paper', label: 'Paper', statusBar: '#f3f1ec' },
  dark: { id: 'paper-night', label: 'Paper Night', statusBar: '#151412' },
}

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

export function useSystemDark() {
  const [dark, setDark] = useState(() => darkQuery().matches)
  useEffect(() => {
    const q = darkQuery()
    const onChange = (e) => setDark(e.matches)
    q.addEventListener('change', onChange)
    return () => q.removeEventListener('change', onChange)
  }, [])
  return dark
}

export function isDarkMode(themeMode, systemDark) {
  return themeMode === 'dark' || (themeMode === 'auto' && systemDark)
}

// Applies the current theme to <html> and the phone's status bar colour.
export function useApplyTheme() {
  const { themeMode } = useSettings()
  const systemDark = useSystemDark()
  const dark = isDarkMode(themeMode, systemDark)
  useEffect(() => {
    const t = dark ? THEMES.dark : THEMES.light
    const root = document.documentElement
    root.dataset.theme = t.id
    root.style.colorScheme = dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.statusBar)
  }, [dark])
  return dark
}
