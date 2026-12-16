import ContestantLogin from './ContestantLogin'
import TeamDashboard from './TeamDashboard'
import { useEffect, useState } from 'react'
import './App.css'
import Production from './Production'
import RaceMap from './RaceMap'
import { supabase } from './lib/supabase'

const startingTeams = [
  { id: 1, name: 'TEAM 1', colour: '#e5b94f', players: ['To be announced', 'To be announced'] },
  { id: 2, name: 'TEAM 2', colour: '#3b82f6', players: ['To be announced', 'To be announced'] },
  { id: 3, name: 'TEAM 3', colour: '#ef4444', players: ['To be announced', 'To be announced'] },
  { id: 4, name: 'TEAM 4', colour: '#22c55e', players: ['To be announced', 'To be announced'] },
  { id: 5, name: 'TEAM 5', colour: '#a855f7', players: ['To be announced', 'To be announced'] },
]

function App() {
  const [teams, setTeams] = useState(startingTeams)
  const [loadingTeams, setLoadingTeams] = useState(true)
  const [teamLoadError, setTeamLoadError] = useState('')

  useEffect(() => {
    let active = true
    async function loadTeams() {
      const [{ data: teamRows, error: teamError }, { data: memberRows, error: memberError }] =
        await Promise.all([
          supabase.from('race_teams').select('id, team_name, team_colour').order('id'),
          supabase.from('race_team_members').select('team_id, player_slot, display_name').order('player_slot'),
        ])
      if (!active) return
      if (teamError || memberError) {
        setTeamLoadError(teamError?.message || memberError?.message || 'Could not load teams.')
        setLoadingTeams(false)
        return
      }
      const mappedTeams = (teamRows || []).map(team => ({
        id: team.id,
        name: team.team_name,
        colour: team.team_colour,
        players: [1, 2].map(slot =>
          (memberRows || []).find(row => row.team_id === team.id && row.player_slot === slot)?.display_name?.trim() || 'To be announced'
        ),
      }))
      setTeams(mappedTeams.length ? mappedTeams : startingTeams)
      setLoadingTeams(false)
    }
    loadTeams()
    return () => { active = false }
  }, [])

  const path = window.location.pathname.replace(import.meta.env.BASE_URL, '/')
  if (path === '/production') return <Production />
  if (path === '/login') return <ContestantLogin />
  if (path === '/team') return <TeamDashboard />

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><span className="brand-js">JS</span><span className="brand-reality">REALITY</span></div>
        <nav><a href="#home">Home</a><a href="#race">The Race</a><a href="#live-map">Live Map</a><a href="#teams">Teams</a><a href="#rules">Rules</a></nav>
        <a className="login-button" href="/login">CONTESTANT LOGIN</a>
      </header>
      <main>
        <section className="hero" id="home">
          <div className="hero-content">
            <span className="eyebrow">🌍 A JS REALITY ORIGINAL</span>
            <h1>RACE AROUND<span> THE WORLD</span></h1>
            <p className="hero-description">Five teams. Two players. One incredible journey. Travel across the globe, complete challenges and race your way back to London.</p>
            <div className="hero-buttons"><a href="#live-map" className="primary-button">FOLLOW THE LIVE RACE →</a><a href="#rules" className="secondary-button">HOW TO PLAY</a></div>
            <div className="race-stats"><div><strong>05</strong><span>TEAMS</span></div><div><strong>10</strong><span>CONTESTANTS</span></div><div><strong>01</strong><span>WINNER</span></div></div>
          </div>
          <div className="globe"><div className="globe-inner">🌍</div><div className="globe-label">THE WORLD IS YOUR PLAYGROUND</div></div>
        </section>
        <section className="race-info" id="race">
          <div className="section-heading"><span>THE ULTIMATE JOURNEY</span><h2>THE RACE BEGINS IN LONDON</h2><p>Your destination? Around the world and back again.</p></div>
          <div className="info-cards">
            <article className="info-card"><span className="card-icon">✈️</span><h3>BOOK YOUR FLIGHTS</h3><p>Find real scheduled flights and plan your route across the globe.</p></article>
            <article className="info-card"><span className="card-icon">🧩</span><h3>COMPLETE CHALLENGES</h3><p>Test your knowledge, solve puzzles and earn money for your next journey.</p></article>
            <article className="info-card"><span className="card-icon">🏁</span><h3>REACH THE FINISH</h3><p>Visit both checkpoints, circumnavigate the globe and return to London.</p></article>
          </div>
        </section>
        <RaceMap />
        <section className="teams-section" id="teams">
          <div className="section-heading"><span>MEET THE CONTESTANTS</span><h2>THE FIVE TEAMS</h2><p>Ten contestants. Five teams. One team will make it all the way around the world.</p></div>
          <div className="team-progress"><div><strong>10</strong><span>CONTESTANT PLACES</span></div><div><strong>5</strong><span>TEAMS</span></div><div><strong>—</strong><span>RACE STATUS</span></div></div>
          {loadingTeams && <p className="public-note">Loading team line-ups…</p>}
          {teamLoadError && <p className="public-note" role="alert">Team information could not be loaded. Please refresh later.</p>}
          <div className="teams-grid">
            {teams.map(team => <article className="team-card" key={team.id} style={{ '--team-colour': team.colour }}>
              <div className="team-card-header"><span className="team-number">TEAM {String(team.id).padStart(2, '0')}</span><span className="team-indicator" /></div>
              <h3>{team.name}</h3>
              <div className="team-players">{team.players.map((player, index) => <div className="player-slot" key={index}><label>CONTESTANT {index + 1}</label><div className="public-player-name">{player}</div></div>)}</div>
              <div className="team-player-count">2 CONTESTANT PLACES</div>
            </article>)}
          </div>
          <p className="public-note">Team line-ups will be announced by Production.</p>
        </section>
        <section className="rules-section" id="rules">
          <div className="section-heading"><span>BEFORE YOU DEPART</span><h2>THE RULES OF THE RACE</h2></div>
          <div className="rules-list"><p>✈️ Teams must travel together on every flight.</p><p>💷 Each team has its own shared money balance.</p><p>🧩 Complete challenges to earn money for travel.</p><p>🌍 Visit both checkpoints during the race.</p><p>🏁 Travel around the world and finish back in London.</p><p>🏆 The first eligible team to finish wins.</p></div>
        </section>
        <footer><div className="brand"><span className="brand-js">JS</span><span className="brand-reality">REALITY</span></div><p>RACE AROUND THE WORLD</p><span>© 2026 JS REALITY</span></footer>
      </main>
    </div>
  )
}
export default App
