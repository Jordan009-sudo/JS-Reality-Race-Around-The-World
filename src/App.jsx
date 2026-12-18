import { useEffect, useState } from 'react'
import './App.css'
import Production from './Production'
import ContestantLogin from './ContestantLogin'
import TeamDashboard from './TeamDashboard'
import RaceMap from './RaceMap'
import { supabase } from './lib/supabase'

const COLOURS = ['#d6b45c', '#4f9cf9', '#ef6b73', '#42c99a', '#a78bfa', '#f59e0b', '#38bdf8', '#fb7185', '#a3e635', '#c084fc', '#2dd4bf', '#f97316']

function App() {
  const [contestants, setContestants] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const base = import.meta.env.BASE_URL || '/'
  const path = window.location.pathname.replace(base, '/')

  const [raceStatus, setRaceStatus] = useState('SETUP')
  const [raceFinishedAt, setRaceFinishedAt] = useState(null)

  useEffect(() => {
    let active = true

    async function loadContestants() {
      const [
        { data: rows, error: teamError },
        { data: members, error: memberError },
        { data: progress, error: progressError },
        { data: wallets, error: walletError },
        { data: settings, error: settingsError }
      ] = await Promise.all([
        supabase.from('race_teams').select('id, team_name, team_colour').order('id'),
        supabase.from('race_team_members').select('team_id, player_slot, display_name, photo_url').order('player_slot'),
        supabase.from('race_team_progress').select('team_id, current_airport_code, is_eliminated, finished_at, eliminated_at, distance_km'),
        supabase.from('race_team_wallets').select('team_id, balance'),
        supabase.from('race_settings').select('race_status, race_finished_at, winner_team_id').eq('id', 1).maybeSingle()
      ])

      if (!active) return

      const loadErrorMessage = teamError || memberError || progressError || walletError || settingsError
      if (loadErrorMessage) {
        setLoadError(loadErrorMessage.message || 'Contestants could not be loaded.')
      } else {
        setLoadError('')
        setContestants((rows || []).map((row, index) => {
          const member = (members || []).find(item => item.team_id === row.id && item.player_slot === 1)
          const state = (progress || []).find(item => item.team_id === row.id)
          const wallet = (wallets || []).find(item => item.team_id === row.id)
          return {
            id: row.id,
            name: member?.display_name?.trim() || row.team_name || `Contestant ${index + 1}`,
            photo: member?.photo_url,
            colour: row.team_colour || COLOURS[index % COLOURS.length],
            eliminated: Boolean(state?.is_eliminated),
            finished: Boolean(state?.finished_at),
            finishedAt: state?.finished_at || null,
            eliminatedAt: state?.eliminated_at || null,
            airport: state?.current_airport_code || 'LHR',
            distanceMiles: Number(state?.distance_km || 0) * 0.621371,
            balance: Number(wallet?.balance || 0)
          }
        }))
        setRaceStatus(settings?.race_status || 'SETUP')
        setRaceFinishedAt(settings?.race_finished_at || null)
      }

      setLoading(false)
    }

    loadContestants()
    // Refresh data without reloading the page, so an open public page
    // switches to the final leaderboard when Production finishes the race.
    const refreshTimer = window.setInterval(loadContestants, 15000)

    return () => {
      active = false
      window.clearInterval(refreshTimer)
    }
  }, [])

  if (path === '/production') return <Production />
  if (path === '/login') return <ContestantLogin />
  if (path === '/team' || path === '/contestant') return <TeamDashboard />

  const activeCount = contestants.filter(item => !item.eliminated).length
  return <div className="app solo-home" id="home">
    <header className="topbar">
      <a className="brand" href="#home"><span className="brand-js">JS</span><span className="brand-reality">REALITY</span></a>
      <nav><a href="#race">The Race</a><a href="#live-map">Live Tracker</a><a href="#contestants">Contestants</a><a href="#rules">Rules</a></nav>
      <a className="login-button" href={`${base}login`}>CONTESTANT LOGIN</a>
    </header>
    <main>
      <section className="hero solo-hero" id="race">
        <div className="hero-content">
          <span className="eyebrow">A JS REALITY ORIGINAL · GLOBAL COMPETITION</span>
          <h1>RACE AROUND<span> THE WORLD</span></h1>
          <p className="hero-description">One world. Up to twelve contestants. Every journey is your own. Fly across the globe, earn money through challenges and race to the finish.</p>
          <div className="hero-buttons"><a href="#live-map" className="primary-button">FOLLOW THE LIVE RACE →</a><a href="#rules" className="secondary-button">DISCOVER THE RULES</a></div>
          <div className="race-stats"><div><strong>{String(contestants.length || 12).padStart(2, '0')}</strong><span>CONTESTANTS</span></div><div><strong>{String(activeCount || 12).padStart(2, '0')}</strong><span>STILL RACING</span></div><div><strong>01</strong><span>ULTIMATE WINNER</span></div></div>
        </div>
        <div className="hero-orbit" aria-hidden="true"><div className="orbit-ring orbit-one"/><div className="orbit-ring orbit-two"/><div className="orbit-globe">🌐</div><span className="orbit-caption">THE WORLD IS YOUR PLAYGROUND</span></div>
      </section>
      <section className="race-info">
        <div className="section-heading"><span>THE ULTIMATE JOURNEY</span><h2>YOUR RACE. YOUR ROUTE. YOUR DESTINY.</h2><p>Travel east from London, make your own decisions and stay ahead of the competition.</p></div>
        <div className="info-cards"><article className="info-card"><span className="card-icon">✈</span><h3>PLAN YOUR FLIGHTS</h3><p>Choose direct flights, manage your own travel budget and decide where to go next.</p></article><article className="info-card"><span className="card-icon">◆</span><h3>EARN YOUR MONEY</h3><p>Take on destination challenges and build the funds you need to keep moving.</p></article><article className="info-card"><span className="card-icon">🏁</span><h3>BEAT THE FIELD</h3><p>Reach checkpoints, avoid elimination and complete the journey before anyone else.</p></article></div>
      </section>
      <RaceMap />
      <section className="teams-section solo-contestants" id="contestants">
        <div className="section-heading"><span>THE COMPETITORS</span><h2>MEET THE CONTESTANTS</h2><p>Every contestant races independently, with their own wallet, flights and progress.</p></div>
        <div className="team-progress"><div><strong>{contestants.length || '—'}</strong><span>REGISTERED</span></div><div><strong>{activeCount}</strong><span>STILL RACING</span></div><div><strong>7</strong><span>MAX CHECKPOINTS</span></div></div>
        {loading && <p className="public-note">Loading contestant line-up…</p>}
        {loadError && <p className="public-note" role="alert">Contestant information is temporarily unavailable.</p>}

        {raceStatus === 'FINISHED' ? (() => {
          const ranked = [...contestants].sort((a, b) => {
            if (a.finished && b.finished) return new Date(a.finishedAt) - new Date(b.finishedAt)
            if (a.finished) return -1
            if (b.finished) return 1
            if (a.eliminated && b.eliminated) return new Date(a.eliminatedAt || 0) - new Date(b.eliminatedAt || 0)
            if (a.eliminated) return 1
            if (b.eliminated) return -1
            return a.id - b.id
          })
          const podium = ranked.filter(person => person.finished).slice(0, 3)
          const remaining = ranked.slice(3)
          const formatDate = value => value
            ? new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
            : '—'
          const formatDistance = value => `${value.toLocaleString('en-GB', { maximumFractionDigits: 1 })} mi`
          const renderPerson = (person, position, isPodium = false) => (
            <article className={`leaderboard-card${isPodium ? ' leaderboard-podium-card' : ''}`} key={person.id}>
              <div className="leaderboard-rank">{position === 1 ? '🥇' : position === 2 ? '🥈' : position === 3 ? '🥉' : `#${position}`}</div>
              {person.photo
                ? <img className="leaderboard-photo" src={person.photo} alt={`${person.name}`} />
                : <div className="leaderboard-avatar" style={{ '--team-colour': person.colour }}>{person.name.slice(0, 1).toUpperCase()}</div>}
              <h3>{person.name}</h3>
              <span className={`leaderboard-status ${person.finished ? 'is-finished' : 'is-eliminated'}`}>
                {person.finished ? 'FINISHED' : person.eliminated ? 'ELIMINATED' : 'DID NOT FINISH'}
              </span>
              <div className="leaderboard-details">
                <div><span>{person.finished ? 'FINISH TIME' : 'ELIMINATION TIME'}</span><strong>{formatDate(person.finishedAt || person.eliminatedAt)}</strong></div>
                <div><span>DISTANCE</span><strong>{formatDistance(person.distanceMiles)}</strong></div>
                <div><span>FINAL BALANCE</span><strong>£{person.balance.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></div>
              </div>
            </article>
          )
          return (
            <div className="final-leaderboard">
              <div className="leaderboard-finished-banner">
                <span>THE JOURNEY IS COMPLETE</span>
                <h3>FINAL RACE RESULTS</h3>
                {raceFinishedAt && <p>Race completed {formatDate(raceFinishedAt)}</p>}
              </div>
              {podium.length > 0 && <div className="leaderboard-podium">{podium.map((person, index) => renderPerson(person, index + 1, true))}</div>}
              {remaining.length > 0 && <div className="leaderboard-rest">
                <h3>FINAL STANDINGS</h3>
                {remaining.map((person, index) => renderPerson(person, podium.length + index + 1))}
              </div>}
              {ranked.length === 0 && <p className="public-note">Final results are not available yet.</p>}
            </div>
          )
        })() : (
          <>
            <div className="teams-grid">{contestants.map((person, index) => <article className="team-card solo-contestant-card" key={person.id} style={{ '--team-colour': person.colour }}><div className="team-card-header"><span className="team-number">RACER {String(index + 1).padStart(2, '0')}</span><span className="team-indicator"/></div>{person.photo ? <img className="solo-contestant-photo" src={person.photo} alt=""/> : <div className="solo-contestant-avatar">{person.name.slice(0, 1).toUpperCase()}</div>}<h3>{person.name}</h3><div className="solo-contestant-location">CURRENT LOCATION <strong>{person.airport}</strong></div><div className="team-player-count">{person.eliminated ? 'ELIMINATED' : person.finished ? 'FINISHED' : 'IN THE RACE'}</div></article>)}</div>
            {!loading && contestants.length === 0 && <p className="public-note">Contestants will be announced by Production.</p>}
          </>
        )}
      </section>
      <section className="rules-section" id="rules"><div className="section-heading"><span>BEFORE YOU DEPART</span><h2>THE RULES OF THE RACE</h2></div><div className="rules-list"><p>✈️ Every contestant travels independently and books their own flights.</p><p>💷 Every contestant has an individual wallet and must manage their own money.</p><p>◆ Complete challenges to earn money for future travel.</p><p>🌍 Visit every compulsory checkpoint in the order set by Production.</p><p>⚠️ Selected checkpoints may trigger single or double eliminations.</p><p>🏆 Complete the full journey and return to London to claim victory.</p></div></section>
      <footer><div className="brand"><span className="brand-js">JS</span><span className="brand-reality">REALITY</span></div><p>RACE AROUND THE WORLD</p><span>© 2026 JS REALITY</span></footer>
    </main>
  </div>
}
export default App
