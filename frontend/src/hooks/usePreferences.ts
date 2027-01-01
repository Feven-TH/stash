import { useEffect, useSyncExternalStore } from 'react'
const memory = new Map<string, string>()
function subscribe(listener: () => void) {
  window.addEventListener('storage', listener)
  window.addEventListener('stash:preferences', listener)
  return () => {
    window.removeEventListener('storage', listener)
    window.removeEventListener('stash:preferences', listener)
  }
}
export function usePreference<T extends string>(key: string, fallback: T, allowed: readonly T[]) {
  function snapshot(): T {
    let stored: string | null | undefined
    try {
      stored = localStorage.getItem(key)
    } catch {
      stored = memory.get(key)
    }
    return allowed.includes(stored as T) ? (stored as T) : fallback
  }
  const value = useSyncExternalStore(subscribe, snapshot, () => fallback)
  const update = (next: T) => {
    memory.set(key, next)
    try {
      localStorage.setItem(key, next)
    } catch {
      /* Keep the in-memory preference when storage is unavailable. */
    }
    window.dispatchEvent(new Event('stash:preferences'))
  }
  return [value, update] as const
}
export function useTheme() {
  const [theme, setTheme] = usePreference('stash-theme', 'dark', ['dark', 'light'] as const)
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', theme === 'dark' ? '#141A17' : '#F5F6F1')
  }, [theme])
  return { theme, setTheme, toggleTheme: () => setTheme(theme === 'dark' ? 'light' : 'dark') }
}
