import { useState } from 'react'
import { Check, LogOut, Moon, Sun } from 'lucide-react'
import { Button, FormError } from '../components/ui'
import { useAuth } from '../features/auth/AuthProvider'
import { useTheme } from '../hooks/usePreferences'
import { errorMessage } from '../lib/utils'
export function SettingsPage() {
  const { user, signOut } = useAuth(),
    { theme, setTheme } = useTheme()
  const [error, setError] = useState(''),
    [pending, setPending] = useState(false)
  async function leave() {
    setPending(true)
    setError('')
    try {
      await signOut()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setPending(false)
    }
  }
  return (
    <div className="page settings-page">
      <section className="page-heading">
        <div>
          <p className="eyebrow">MAKE YOURSELF AT HOME</p>
          <h1>Your space. Your way.</h1>
          <p className="page-subtitle">The little details that make Stash feel like you.</p>
        </div>
      </section>
      <section className="settings-card">
        <h2>Appearance</h2>
        <p>A different light for your little corner of the internet.</p>
        <div className="theme-options">
          {(['dark', 'light'] as const).map((value) => (
            <button
              className={`theme-option ${theme === value ? 'active' : ''}`}
              key={value}
              onClick={() => setTheme(value)}
              aria-pressed={theme === value}
            >
              <span className={`theme-swatch swatch-${value}`}>
                <span />
                <span />
                <span />
              </span>
              <span>
                {value === 'dark' ? <Moon size={17} /> : <Sun size={17} />}
                {value === 'dark' ? 'Forest at night' : 'Morning light'}
                {theme === value && <Check size={17} />}
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className="settings-card">
        <h2>Your account</h2>
        <div className="account-details">
          <span className="avatar large-avatar">{user?.name?.[0]?.toUpperCase()}</span>
          <div>
            <strong>{user?.name}</strong>
            <p>{user?.email}</p>
          </div>
        </div>
        <FormError message={error} />
        <Button
          variant="secondary"
          loading={pending}
          onClick={() => {
            void leave()
          }}
        >
          <LogOut size={17} />
          Sign out
        </Button>
      </section>
      <p className="settings-footnote">stash. — A home for your curious mind.</p>
    </div>
  )
}
