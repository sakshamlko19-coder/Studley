import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, LockKeyhole, Mail, Sparkles } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'

export type AuthView = 'sign-in' | 'sign-up' | 'forgot-password' | 'reset-password'

type AuthScreenProps = {
  client: SupabaseClient
  view: AuthView
  sessionError: string
  onViewChange: (view: AuthView) => void
  onPasswordUpdated: () => void
}

export default function AuthScreen({
  client,
  view,
  sessionError,
  onViewChange,
  onPasswordUpdated,
}: AuthScreenProps) {
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  const title = view === 'sign-up'
    ? 'Create your study space'
    : view === 'forgot-password'
      ? 'Reset your password'
      : view === 'reset-password'
        ? 'Choose a new password'
        : 'Welcome back'

  function changeView(nextView: AuthView) {
    setMessage('')
    setErrorMessage('')
    setPassword('')
    setConfirmPassword('')
    onViewChange(nextView)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setMessage('')
    setErrorMessage('')

    try {
      if (view === 'sign-up') {
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: displayName.trim() },
            emailRedirectTo: window.location.origin,
          },
        })
        if (error) throw error
        if (!data.session) {
          setMessage('Your account is ready. Check your email to confirm your address, then sign in.')
        } else {
          setMessage('Account created. Welcome to Studley AI.')
        }
      } else if (view === 'forgot-password') {
        const { error } = await client.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin,
        })
        if (error) throw error
        setMessage('If an account exists for that email, a password reset link is on its way.')
      } else if (view === 'reset-password') {
        if (password.length < 8) throw new Error('Use at least 8 characters for your new password.')
        if (password !== confirmPassword) throw new Error('The passwords do not match.')
        const { error } = await client.auth.updateUser({ password })
        if (error) throw error
        onPasswordUpdated()
      } else {
        const { error } = await client.auth.signInWithPassword({ email, password })
        if (error) throw error
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Authentication could not be completed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-shell" data-theme="light">
      <div className="auth-decoration auth-decoration-one" aria-hidden="true" />
      <div className="auth-decoration auth-decoration-two" aria-hidden="true" />
      <section className="auth-card" aria-labelledby="auth-title">
        <a className="auth-brand" href="/" aria-label="Studley AI home">
          <span className="auth-brand-icon"><Sparkles size={20} /></span>
          <span>studley<span>.</span><small>AI</small></span>
        </a>
        <div className="auth-mark"><BookOpen size={22} /></div>
        <p className="auth-eyebrow">LEARNING, REIMAGINED</p>
        <h1 id="auth-title">{title}</h1>
        <p className="auth-intro">
          {view === 'sign-up'
            ? 'A thoughtful space for everything you are learning.'
            : view === 'forgot-password'
              ? 'Enter your email and we will send a secure reset link.'
              : view === 'reset-password'
                ? 'Choose a strong password to secure your account.'
                : 'Sign in to pick up where your curiosity left off.'}
        </p>

        <form className="auth-form" onSubmit={handleSubmit}>
          {view === 'sign-up' && (
            <label>
              Your name
              <input autoComplete="name" maxLength={80} required value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="How should we address you?" />
            </label>
          )}
          {view !== 'reset-password' && (
            <label>
              Email address
              <span className="auth-input-wrap"><Mail size={15} /><input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></span>
            </label>
          )}
          {view !== 'forgot-password' && (
            <label>
              {view === 'reset-password' ? 'New password' : 'Password'}
              <span className="auth-input-wrap"><LockKeyhole size={15} /><input type="password" autoComplete={view === 'reset-password' || view === 'sign-up' ? 'new-password' : 'current-password'} minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" /></span>
            </label>
          )}
          {view === 'reset-password' && (
            <label>
              Confirm new password
              <span className="auth-input-wrap"><LockKeyhole size={15} /><input type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter your password again" /></span>
            </label>
          )}

          {sessionError && <p className="auth-feedback auth-feedback-error" role="alert">{sessionError}</p>}
          {message && <p className="auth-feedback" role="status">{message}</p>}
          {errorMessage && <p className="auth-feedback auth-feedback-error" role="alert">{errorMessage}</p>}

          <button className="auth-primary" type="submit" disabled={loading}>
            {loading ? 'Please wait…' : view === 'sign-up' ? 'Create account' : view === 'forgot-password' ? 'Send reset link' : view === 'reset-password' ? 'Update password' : 'Sign in'}
            {!loading && <ArrowRight size={16} />}
          </button>
        </form>

        <div className="auth-links">
          {view === 'sign-in' && (
            <>
              <button onClick={() => changeView('forgot-password')}>Forgot password?</button>
              <p>New to Studley AI? <button onClick={() => changeView('sign-up')}>Create an account</button></p>
            </>
          )}
          {view === 'sign-up' && <p>Already have an account? <button onClick={() => changeView('sign-in')}>Sign in</button></p>}
          {(view === 'forgot-password' || view === 'reset-password') && <button onClick={() => changeView('sign-in')}><ArrowLeft size={14} /> Back to sign in</button>}
        </div>
        <p className="auth-security"><LockKeyhole size={12} /> Your account is secured by Supabase Auth.</p>
      </section>
    </main>
  )
}
