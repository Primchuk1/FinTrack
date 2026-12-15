import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import './App.css'

type User = { id: string; firstName: string; lastName: string; email: string }
class ApiError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}
async function authRequest(path: string, body?: object): Promise<User | null> {
  const response = await fetch('/api/auth/' + path, {
    method: body ? 'POST' : 'GET', credentials: 'include',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  })
  if (response.status === 204) return null
  const result = await response.json()
  if (!response.ok) throw new ApiError(result.errors?.map((e: { field: string; message: string }) => e.field + ': ' + e.message).join('. ') || result.message || 'Request failed', response.status)
  return result.data
}

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [connectionError, setConnectionError] = useState(false)
  async function restoreSession() {
    setLoading(true); setError(''); setConnectionError(false)
    try { setUser(await authRequest('me')) }
    catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) {
        setError('Unable to connect to FinTrack. Please try again.'); setConnectionError(true)
      }
    } finally { setLoading(false) }
  }
  useEffect(() => {
    let active = true
    authRequest('me').then(result => { if (active) setUser(result) }).catch(err => {
      if (active && !(err instanceof ApiError && err.status === 401)) {
        setError('Unable to connect to FinTrack. Please try again.')
        setConnectionError(true)
      }
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError('')
    const form = new FormData(event.currentTarget)
    const body = Object.fromEntries(form.entries())
    try { setUser(await authRequest(mode, body)) }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to sign in') }
    finally { setBusy(false) }
  }
  async function logout() {
    setBusy(true); setError('')
    try { await authRequest('logout', {}); setUser(null) }
    catch { setError('Unable to sign out. Please try again.') }
    finally { setBusy(false) }
  }
  return (
    <main className="shell">
      <header><a className="brand" href="/">FinTrack<span> / Personal finance</span></a></header>
      {loading ? <section className="card" role="status">Opening your workspace…</section> :
        connectionError ? <section className="card"><h1>Let’s reconnect.</h1><p role="alert">{error}</p><button onClick={() => void restoreSession()}>Try again</button></section> :
        user ? <section className="card welcome">
          <span className="eyebrow">YOUR WORKSPACE</span><h1>Welcome, {user.firstName}.</h1>
          <p>You’re signed in as <strong>{user.email}</strong>.</p>
          <div className="empty-state"><h2>A fresh start for your finances.</h2><p>Your account is ready. Account and transaction tracking are coming next.</p></div>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="secondary" disabled={busy} onClick={() => void logout()}>{busy ? 'Signing out…' : 'Sign out'}</button>
        </section> :
        <div className="auth-layout">
          <section className="intro"><span className="eyebrow">MAKE ROOM FOR WHAT MATTERS</span><h1>Your money.<br />A clearer picture.</h1><p>A little clarity today.<br />More confidence for tomorrow.</p><div className="intro-line" /></section>
          <section className="card">
            <span className="eyebrow">LET’S GET STARTED</span>
            <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
            <p>{mode === 'login' ? 'Sign in to your FinTrack workspace.' : 'Take the first step toward financial clarity.'}</p>
            <form onSubmit={submit} key={mode}>
              <fieldset disabled={busy}>
                {mode === 'register' && <div className="name-row"><label>First name<input name="firstName" autoComplete="given-name" required maxLength={100} /></label><label>Last name<input name="lastName" autoComplete="family-name" required maxLength={100} /></label></div>}
                <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={255} placeholder="you@example.com" /></label>
                <label>Password<input name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'register' ? 8 : 1} aria-describedby={mode === 'register' ? 'password-help' : undefined} /></label>
                {mode === 'register' && <small id="password-help">Use at least 8 characters (up to 72 bytes).</small>}
                {error && <p className="error" role="alert">{error}</p>}
                <button type="submit">{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
              </fieldset>
            </form>
            <p className="switch">{mode === 'login' ? 'New to FinTrack?' : 'Already have an account?'} <button className="text-button" disabled={busy} onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError('') }}>{mode === 'login' ? 'Create an account' : 'Sign in'}</button></p>
          </section>
        </div>}
      <footer>A clearer view of your everyday finances.</footer>
    </main>
  )
}
export default App
