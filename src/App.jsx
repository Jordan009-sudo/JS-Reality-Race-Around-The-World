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

  useEffect(() => {
    let active = true
    async function loadContestants() {
      const [{ data: rows, error: teamError }, { data: members, error: memberError }, { data: progress }] = await Promise.all([
        supabase.from('race_teams').select('id, team_name, team_colour').order('id'),
        supabase.from('race_team_members').select('team_id, player_slot, display_name, photo_url').order('player_slot'),
        supabase.from('race_team_progress').select('team_id, current_airport_code, is_eliminated, finished_at')
      ])
      if (!active) return
      if (teamError || memberError) {
        setLoadError(teamError?.message || memberError?.message || 'Contestants could not be loaded.')
      } else {
        setContestants((rows || []).map((row, index) => {
          const member = (members || []).find(item => item.team_id === row.id && item.player_slot === 1)
          const state = (progress || []).find(item => item.team_id === row.id)
          return { id: row.id, name: member?.display_name?.trim() || row.team_name || `Contestant ${index + 1}`, photo: member?.photo_url, colour: row.team_colour || COLOURS[index % COLOURS.length], eliminated: Boolean(state?.is_eliminated), finished: Boolean(state?.finished_at), airport: state?.current_airport_code || 'LHR' }
        }))
      }
      setLoading(false)
    }
    loadContestants()
    return () => { active = false }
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
        <div className="team-progress"><div><strong>{contestants.length || '—'}</strong><span>REGISTERED</span></div><div><strong>{activeCount || '—'}</strong><span>STILL RACING</span></div><div><strong>7</strong><span>MAX CHECKPOINTS</span></div></div>
        {loading && <p className="public-note">Loading contestant line-up…</p>}{loadError && <p className="public-note" role="alert">Contestant information is temporarily unavailable.</p>}
        <div className="teams-grid">{contestants.map((person, index) => <article className="team-card solo-contestant-card" key={person.id} style={{ '--team-colour': person.colour }}><div className="team-card-header"><span className="team-number">RACER {String(index + 1).padStart(2, '0')}</span><span className="team-indicator"/></div>{person.photo ? <img className="solo-contestant-photo" src={person.photo} alt=""/> : <div className="solo-contestant-avatar">{person.name.slice(0, 1).toUpperCase()}</div>}<h3>{person.name}</h3><div className="solo-contestant-location">CURRENT LOCATION <strong>{person.airport}</strong></div><div className="team-player-count">{person.eliminated ? 'ELIMINATED' : person.finished ? 'FINISHED' : 'IN THE RACE'}</div></article>)}</div>
        {!loading && contestants.length === 0 && <p className="public-note">Contestants will be announced by Production.</p>}
      </section>
      <section className="rules-section" id="rules"><div className="section-heading"><span>BEFORE YOU DEPART</span><h2>THE RULES OF THE RACE</h2></div><div className="rules-list"><p>✈️ Every contestant travels independently and books their own flights.</p><p>💷 Every contestant has an individual wallet and must manage their own money.</p><p>◆ Complete challenges to earn money for future travel.</p><p>🌍 Visit every compulsory checkpoint in the order set by Production.</p><p>⚠️ Selected checkpoints may trigger single or double eliminations.</p><p>🏆 Complete the full journey and return to London to claim victory.</p></div></section>
      <footer><div className="brand"><span className="brand-js">JS</span><span className="brand-reality">REALITY</span></div><p>RACE AROUND THE WORLD</p><span>© 2026 JS REALITY</span></footer>
    </main>
  </div>
}
export default App
