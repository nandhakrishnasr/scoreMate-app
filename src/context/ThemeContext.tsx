import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type SeamThemeMode = 'auto' | 'light' | 'floodlight'
export type SurfaceVariant = 'cream' | 'navy'

const SEAM_THEME_KEY = 'scoremate-seam-theme'

export interface ThemeContextValue {
  /** User preference: Auto (follow system), Light (cream), or Floodlight (navy) */
  mode: SeamThemeMode
  setMode: (mode: SeamThemeMode) => void
  /** Resolved browsing surface based on mode + system preference */
  browsingSurface: SurfaceVariant
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function readSavedMode(): SeamThemeMode {
  try {
    const saved = localStorage.getItem(SEAM_THEME_KEY)
    if (saved === 'auto' || saved === 'light' || saved === 'floodlight') {
      return saved
    }
  } catch {
    // Storage unavailable
  }
  return 'light'
}

function getSystemPrefersDark(): boolean {
  try {
    return Boolean(
      typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: dark)').matches,
    )
  } catch {
    return false
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<SeamThemeMode>(readSavedMode)
  const [systemDark, setSystemDark] = useState<boolean>(getSystemPrefersDark)

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const browsingSurface: SurfaceVariant = useMemo(() => {
    if (mode === 'floodlight') return 'navy'
    if (mode === 'light') return 'cream'
    return systemDark ? 'navy' : 'cream'
  }, [mode, systemDark])

  const setMode = useCallback((next: SeamThemeMode) => {
    setModeState(next)
    try {
      localStorage.setItem(SEAM_THEME_KEY, next)
    } catch {
      // Ignore storage failure
    }
  }, [])

  useEffect(() => {
    if (typeof document === 'undefined') return
    document.documentElement.dataset.surface = browsingSurface
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute('content', browsingSurface === 'navy' ? '#0F1B2D' : '#F6F1E7')
    }
  }, [browsingSurface])

  const value = useMemo<ThemeContextValue>(
    () => ({ mode, setMode, browsingSurface }),
    [mode, setMode, browsingSurface],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useSeamTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) {
    return {
      mode: 'light',
      setMode: () => {},
      browsingSurface: 'cream',
    }
  }
  return ctx
}
