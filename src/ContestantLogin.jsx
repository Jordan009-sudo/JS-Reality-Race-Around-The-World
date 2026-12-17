import { useState } from 'react'
import './App.css'
import './Contestant.css'
import { supabase } from './lib/supabase'

function ContestantLogin() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleLogin(event) {
    event.preventDefault()

    setLoading(true)
    setError('')

    const cleanUsername = username.trim().toLowerCase()

    if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) {
      setError('Please enter a valid username.')
      setLoading(false)
      return
    }

    const internalEmail =
      `${cleanUsername}@contestants.jsreality.invalid`

    const { error: loginError } =
      await supabase.auth.signInWithPassword({
        email: internalEmail,
        password,
      })

    setLoading(false)

    if (loginError) {
      setError('Incorrect username or password.')
      return
    }

    window.location.href = `${import.meta.env.BASE_URL}contestant`
  }

  return (
    <div className="contestant-page">
      <div className="contestant-login-card">
        <div className="brand">
          <span className="brand-js">JS</span>
          <span className="brand-reality">REALITY</span>
        </div>

        <span className="contestant-eyebrow">
          RACE AROUND THE WORLD
        </span>

        <h1>CONTESTANT LOGIN</h1>

        <p>Sign in to access your personal race dashboard.</p>

        <form onSubmit={handleLogin}>
          <label htmlFor="contestant-username">USERNAME</label>

          <input
            id="contestant-username"
            type="text"
            autoComplete="username"
            required
            minLength={3}
            maxLength={20}
            value={username}
            onChange={event => setUsername(event.target.value)}
            placeholder="Enter your username"
          />

          <label htmlFor="contestant-password">PASSWORD</label>

          <input
            id="contestant-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={event => setPassword(event.target.value)}
            placeholder="Enter your password"
          />

          {error && (
            <p className="contestant-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" disabled={loading}>
            {loading ? 'SIGNING IN...' : 'SIGN IN'}
          </button>
        </form>

        <a href="/" className="contestant-back">
          BACK TO THE RACE
        </a>
      </div>
    </div>
  )
}

export default ContestantLogin