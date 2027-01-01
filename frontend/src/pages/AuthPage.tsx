import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Bookmark, Eye, EyeOff, Leaf, Link2, Sparkles } from 'lucide-react'
import { Logo } from '../components/Logo'
import { Button, FormError, IconButton, Spinner } from '../components/ui'
import { useAuth } from '../features/auth/AuthProvider'
import { getAuthClient } from '../lib/auth'
import { config } from '../lib/config'
import { errorMessage } from '../lib/utils'
export function AuthPage({ register = false }: { register?: boolean }) {
  const { user, loading, refresh, expired } = useAuth(),
    navigate = useNavigate(),
    location = useLocation()
  const [pending, setPending] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [showPassword, setShowPassword] = useState(false)
  const from =
    typeof location.state?.from === 'string' &&
    location.state.from.startsWith('/') &&
    !location.state.from.startsWith('//')
      ? location.state.from
      : '/library'
  if (loading) return <Spinner label="Finding your space…" />
  if (user) return <Navigate to={from} replace />
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!config.ready) return
    const values = new FormData(e.currentTarget),
      email = String(values.get('email')),
      password = String(values.get('password'))
    setPending(true)
    setError('')
    setMessage('')
    try {
      const authClient = await getAuthClient()
      const signedIn = register
        ? await authClient.signUp.email({
            email,
            password,
            name: String(values.get('name')).trim(),
          })
        : await authClient.signIn.email({ email, password })
      if (signedIn.error)
        throw new Error(signedIn.error.message || 'Could not sign in. Please try again.')
      const result = await authClient.getSession()
      if (result.error) throw new Error(result.error.message || 'Could not check your session.')
      if (result.data?.user) {
        await refresh()
        navigate(from, { replace: true })
      } else
        setMessage(
          register
            ? 'Your account is created. Check your email for a verification message, then sign in.'
            : 'Check your email to verify your account, then try signing in again.',
        )
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setPending(false)
    }
  }
  return (
    <div className="auth-page">
      <section className="auth-story">
        <Link to="/login" aria-label="Stash">
          <Logo />
        </Link>
        <div className="auth-story-copy">
          <p className="eyebrow">YOUR PERSONAL INTERNET</p>
          <h1>
            The internet is big.
            <br />
            Keep your
            <br />
            <span>favorite bits.</span>
          </h1>
          <p>Good reads. Bright ideas. The things you don’t want to lose in a sea of open tabs.</p>
          <div className="auth-keepsakes" aria-hidden="true">
            <span>
              <Bookmark size={32} />
            </span>
            <span>
              <Link2 size={32} />
            </span>
            <span>
              <Leaf size={32} />
            </span>
          </div>
          <p className="auth-caption">A little less scrolling. A little more keeping.</p>
        </div>
        <span className="auth-story-footer">A home for your curious mind.</span>
      </section>
      <section className="auth-form-section">
        <Link className="auth-mobile-logo" to="/login">
          <Logo />
        </Link>
        <div className="auth-form-wrap">
          <span className="auth-spark">
            <Sparkles size={24} />
          </span>
          <h2>{register ? 'Make yourself at home.' : 'Back for a good find?'}</h2>
          <p>
            {register
              ? 'A little space for everything that interests you.'
              : 'Sign in to your little corner of the internet.'}
          </p>
          {!config.ready ? (
            <div className="configuration-note" role="alert">
              <h3>Your space is almost ready.</h3>
              <p>{config.error}</p>
              <p>
                Set <code>VITE_API_URL</code> and <code>VITE_AUTH_URL</code> in the frontend
                environment, then restart the app.
              </p>
              <p>Only public API and Neon Auth URLs belong here.</p>
            </div>
          ) : (
            <form
              className="form-stack"
              onSubmit={(e) => {
                void submit(e)
              }}
            >
              {expired && !error && (
                <p className="session-notice" role="status">
                  Please sign in to continue to your stash.
                </p>
              )}
              {register && (
                <label>
                  Your name
                  <input
                    name="name"
                    autoComplete="name"
                    required
                    maxLength={200}
                    placeholder="What should we call you?"
                  />
                </label>
              )}
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="you@example.com"
                />
              </label>
              <label>
                Password
                <span className="password-field">
                  <input
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={register ? 'new-password' : 'current-password'}
                    minLength={register ? 8 : undefined}
                    maxLength={128}
                    required
                    placeholder={register ? 'At least 8 characters' : 'Your password'}
                  />
                  <IconButton
                    type="button"
                    label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </IconButton>
                </span>
              </label>
              <FormError message={error} />
              {message && (
                <p className="session-notice" role="status">
                  {message}
                </p>
              )}
              <Button loading={pending} className="auth-submit">
                {register ? 'Create your space' : 'Sign in'}
              </Button>
            </form>
          )}
          <p className="auth-switch">
            {register ? 'Already have a little corner?' : 'New around here?'}{' '}
            <Link to={register ? '/login' : '/register'} state={{ from }}>
              {register ? 'Sign in' : 'Make yourself at home'}
            </Link>
          </p>
        </div>
        <p className="auth-form-footer">Save what matters. Come back when you’re ready.</p>
      </section>
    </div>
  )
}
