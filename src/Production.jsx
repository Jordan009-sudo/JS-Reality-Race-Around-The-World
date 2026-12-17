import { useEffect, useState } from 'react'
import './App.css'
import './Production.css'
import { supabase } from './lib/supabase'

const startingTeams = [
  { id: 1, name: 'Contestant 1', colour: '#e5b94f', players: [''] },
  { id: 2, name: 'Contestant 2', colour: '#3b82f6', players: [''] },
  { id: 3, name: 'Contestant 3', colour: '#ef4444', players: [''] },
  { id: 4, name: 'Contestant 4', colour: '#22c55e', players: [''] },
  { id: 5, name: 'Contestant 5', colour: '#a855f7', players: [''] },
]

const panelStyle = {
  maxWidth: '520px',
  margin: '32px auto',
  padding: '30px',
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(214,180,92,0.35)',
  borderRadius: '16px',
}

const inputStyle = {
  display: 'block',
  width: '100%',
  boxSizing: 'border-box',
  margin: '8px 0 18px',
  padding: '13px 14px',
  borderRadius: '8px',
  border: '1px solid rgba(214,180,92,0.4)',
  background: '#11151d',
  color: '#fff',
}

const buttonStyle = {
  padding: '13px 20px',
  border: 0,
  borderRadius: '8px',
  background: '#d6b45c',
  color: '#111',
  fontWeight: 800,
  cursor: 'pointer',
}

function Production() {
  const [session, setSession] = useState(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loginError, setLoginError] = useState('')
  const [accessDenied, setAccessDenied] = useState(false)

  const [loadingData, setLoadingData] = useState(false)
  const [saving, setSaving] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [message, setMessage] = useState('')

  const [teams, setTeams] = useState(startingTeams)
  const [playerPhotos, setPlayerPhotos] = useState({})
  const [uploadingPhoto, setUploadingPhoto] = useState(null)
  const [raceStatus, setRaceStatus] = useState('SETUP')
  const [airports, setAirports] = useState([])
  const [checkpoints, setCheckpoints] = useState([])
  const [eliminationAirports, setEliminationAirports] = useState([])
  const [eliminationCounts, setEliminationCounts] = useState({})

  const [accountTeam, setAccountTeam] = useState('1')
  const [accountUsername, setAccountUsername] = useState('')
  const [accountPassword, setAccountPassword] = useState('')
  const [accountLoading, setAccountLoading] = useState(false)
  const [accountMessage, setAccountMessage] = useState('')

  useEffect(() => {
    let alive = true

    supabase.auth.getSession().then(({ data, error }) => {
      if (!alive) return

      if (error) setLoginError(error.message)

      setSession(data?.session || null)
      setCheckingSession(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (alive) {
          setSession(nextSession)
          setAccessDenied(false)
          setLoginError('')
        }
      }
    )

    return () => {
      alive = false
      listener.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!session?.user) return

    let alive = true

    async function loadData() {
      setLoadingData(true)
      setMessage('')
      setAccessDenied(false)

      const { data: membership, error: membershipError } =
        await supabase
          .from('race_production_users')
          .select('user_id, role')
          .eq('user_id', session.user.id)
          .maybeSingle()

      if (!alive) return

      if (
        membershipError ||
        !membership ||
        membership.role !== 'production'
      ) {
        setAccessDenied(true)
        setLoadingData(false)
        return
      }

      const [
        { data: teamRows, error: teamError },
        { data: memberRows, error: memberError },
        { data: settings, error: settingsError },
        { data: airportRows, error: airportError },
        { data: checkpointRows, error: checkpointError },
      ] = await Promise.all([
        supabase
          .from('race_teams')
          .select('id, team_name, team_colour')
          .order('id'),

        supabase
          .from('race_team_members')
          .select('team_id, player_slot, display_name, photo_url'),

        supabase
          .from('race_settings')
          .select('id, race_status, checkpoint_one, checkpoint_two')
          .eq('id', 1)
          .single(),

        supabase
          .from('race_airports')
          .select('airport_code, airport_name, city, country, is_active')
          .eq('is_active', true)
          .order('city'),

        supabase
          .from('race_checkpoints')
          .select('checkpoint_order, airport_code, is_elimination, elimination_count')
          .order('checkpoint_order'),
      ])

      if (!alive) return

      if (teamError || memberError || settingsError || airportError || checkpointError) {
        setMessage(
          teamError?.message ||
          memberError?.message ||
          settingsError?.message ||
          airportError?.message ||
          checkpointError?.message ||
          'Could not load Production data.'
        )
        setLoadingData(false)
        return
      }

      const loadedTeams = (teamRows || []).map(team => ({
        id: team.id,
        name: team.team_name,
        colour: team.team_colour,
        players: [1].map(slot =>
          (memberRows || []).find(
            row =>
              row.team_id === team.id &&
              row.player_slot === slot
          )?.display_name || ''
        ),
      }))

      setTeams(loadedTeams)
      if (loadedTeams.length) setAccountTeam(String(loadedTeams[0].id))
      setPlayerPhotos(
        Object.fromEntries(
          (memberRows || []).map(row => [
            `${row.team_id}-${row.player_slot}`,
            row.photo_url || ''
          ])
        )
      )
      setRaceStatus(settings.race_status)
      setAirports(airportRows || [])
      setCheckpoints((checkpointRows || []).map(row => row.airport_code))
      setEliminationAirports((checkpointRows || []).filter(row => row.is_elimination).map(row => row.airport_code))
      setEliminationCounts(Object.fromEntries((checkpointRows || []).map(row => [row.airport_code, Number(row.elimination_count || 1)])))
      setLoadingData(false)
    }

    loadData()

    return () => {
      alive = false
    }
  }, [session])

  async function handleLogin(event) {
    event.preventDefault()
    setLoginError('')
    setMessage('')

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    if (error) setLoginError(error.message)
  }

  async function handleLogout() {
    await supabase.auth.signOut()
    setTeams([])
    setMessage('')
    setAccessDenied(false)
  }

  async function handleResetRace() {
    const confirmed = window.confirm(
      'RESET THE RACE? This will erase all flight bookings, transactions, challenge attempts and checkpoint progress. Every contestant will return to Heathrow with £100. Contestant accounts, airports, routes and challenge configurations will be kept.'
    )

    if (!confirmed) return

    const confirmationText = window.prompt(
      'To confirm the reset, type RESET in capital letters:'
    )

    if (confirmationText !== 'RESET') {
      setMessage('Race reset cancelled. No changes were made.')
      return
    }

    setResetting(true)
    setMessage('')

    const { data, error } = await supabase.rpc('reset_race')

    setResetting(false)

    if (error) {
      setMessage(`Race reset failed: ${error.message}`)
      return
    }

    if (data?.success === false) {
      setMessage(data.message || 'Race reset failed.')
      return
    }

    setRaceStatus('SETUP')
    setCheckpoints([])
    setEliminationAirports([])
    setMessage(data?.message || 'Race reset successfully. All contestants have £100 and are back at Heathrow.')
  }

  async function addContestant() {
    if (teams.length >= 12) return
    if (!['SETUP', 'READY'].includes(raceStatus)) {
      setMessage('Contestants can only be added during Setup or Ready.')
      return
    }
    const nextNumber = teams.length + 1
    const { data, error } = await supabase.rpc('create_race_contestant', {
      p_display_name: `Contestant ${nextNumber}`,
      p_team_colour: ['#d6b45c', '#4f9cf9', '#ef6b73', '#42c99a', '#a78bfa', '#f59e0b', '#38bdf8', '#fb7185', '#a3e635', '#c084fc', '#2dd4bf', '#f97316'][teams.length],
    })
    if (error || data?.success === false) {
      setMessage(error?.message || data?.message || 'Could not add contestant.')
      return
    }
    setMessage(`Contestant ${nextNumber} added. Refreshing Production…`)
    window.location.reload()
  }

  async function removeContestant(team) {
    if (!window.confirm(`Remove ${team.players?.[0]?.trim() || `Contestant ${team.id}`} from this race? Their account and historical records will be retained, but the entry will be deactivated.`)) return
    const { data, error } = await supabase.rpc('deactivate_race_contestant', { p_team_id: team.id })
    if (error || data?.success === false) {
      setMessage(error?.message || data?.message || 'Could not remove contestant.')
      return
    }
    setMessage(`${team.players?.[0]?.trim() || `Contestant ${team.id}`} removed from the active line-up.`)
    window.location.reload()
  }

  async function createContestantAccount(event) {
    event.preventDefault()

    setAccountLoading(true)
    setAccountMessage('')

    const { data, error } = await supabase.functions.invoke(
      'create-contestant',
      {
        body: {
          team_id: Number(accountTeam),
          player_slot: 1,
          username: accountUsername.trim().toLowerCase(),
          password: accountPassword,
        },
      }
    )

    setAccountLoading(false)

    if (error || data?.error) {
      setAccountMessage(
        data?.error || error?.message || 'Account creation failed.'
      )
      return
    }

    setAccountMessage(data.message)

    setAccountUsername('')
    setAccountPassword('')

    const { data: refreshedMembers } = await supabase
      .from('race_team_members')
      .select('team_id, player_slot, display_name')

    if (refreshedMembers) {
      setTeams(current =>
        current.map(team => ({
          ...team,
          players: [1].map(slot =>
            refreshedMembers.find(
              member =>
                member.team_id === team.id &&
                member.player_slot === slot
            )?.display_name || ''
          ),
        }))
      )
    }
  }

  async function uploadPlayerPhoto(teamId, playerSlot, file) {
    if (!file) return

    const extensions = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    }
    const extension = extensions[file.type]

    if (!extension) {
      setMessage('Please choose a JPG, PNG or WebP image.')
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      setMessage('Photo must be 5 MB or smaller.')
      return
    }

    const photoKey = `${teamId}-${playerSlot}`
    setUploadingPhoto(photoKey)
    setMessage('')

    try {
      const filePath = `team-${teamId}/player-${playerSlot}.${extension}`
      const { error: uploadError } = await supabase.storage
        .from('race-player-photos')
        .upload(filePath, file, {
          upsert: true,
          contentType: file.type,
          cacheControl: '3600',
        })

      if (uploadError) throw uploadError

      const { data: publicData } = supabase.storage
        .from('race-player-photos')
        .getPublicUrl(filePath)
      const photoUrl = publicData.publicUrl

      const { error: updateError } = await supabase
        .from('race_team_members')
        .update({ photo_url: photoUrl })
        .eq('team_id', teamId)
        .eq('player_slot', playerSlot)

      if (updateError) throw updateError

      setPlayerPhotos(current => ({
        ...current,
        [photoKey]: `${photoUrl}?t=${Date.now()}`,
      }))
      setMessage('Contestant photo uploaded successfully.')
    } catch (error) {
      setMessage(`Photo upload failed: ${error.message}`)
    } finally {
      setUploadingPhoto(null)
    }
  }

  function updatePlayer(teamId, playerIndex, value) {
    setTeams(current =>
      current.map(team =>
        team.id === teamId
          ? {
              ...team,
              players: team.players.map((player, index) =>
                index === playerIndex ? value : player
              ),
            }
          : team
      )
    )
  }

  function addCheckpoint() {
    if (checkpoints.length >= 7) return
    const used = new Set(checkpoints)
    const nextAirport = airports.find(airport => !used.has(airport.airport_code))
    if (!nextAirport) return
    setCheckpoints(current => [...current, nextAirport.airport_code])
  }

  function updateCheckpoint(index, airportCode) {
    const previousAirport = checkpoints[index]
    setCheckpoints(current =>
      current.map((code, currentIndex) =>
        currentIndex === index ? airportCode : code
      )
    )
    setEliminationAirports(current =>
      current.map(code => code === previousAirport ? airportCode : code)
    )
  }

  function removeCheckpoint(index) {
    const removedAirport = checkpoints[index]
    setCheckpoints(current => current.filter((_, currentIndex) => currentIndex !== index))
    setEliminationAirports(current => current.filter(code => code !== removedAirport))
  }

  function toggleEliminationCheckpoint(airportCode) {
    setEliminationAirports(current => {
      if (current.includes(airportCode)) {
        return current.filter(code => code !== airportCode)
      }
      if (current.length >= 7) {
        setMessage('You can select a maximum of 7 elimination checkpoints.')
        return current
      }
      setMessage('')
      return [...current, airportCode]
    })
  }

  function moveCheckpoint(index, direction) {
    setCheckpoints(current => {
      const next = [...current]
      const target = index + direction
      if (target < 0 || target >= next.length) return current
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  async function saveAllChanges() {
    setSaving(true)
    setMessage('')

    for (const team of teams) {
      const { error: teamError } = await supabase
        .from('race_teams')
        .update({
          team_name: team.players[0]?.trim() || `Contestant ${team.id}`,
          team_colour: team.colour,
          updated_at: new Date().toISOString(),
        })
        .eq('id', team.id)

      if (teamError) {
        setMessage(`Could not save contestant ${team.id}: ${teamError.message}`)
        setSaving(false)
        return
      }

      for (let index = 0; index < 1; index += 1) {
        const { error: playerError } = await supabase
          .from('race_team_members')
          .update({
            display_name: team.players[index].trim() || null,
            updated_at: new Date().toISOString(),
          })
          .eq('team_id', team.id)
          .eq('player_slot', index + 1)

        if (playerError) {
          setMessage(
            `Could not save contestant ${team.id}: ${playerError.message}`
          )
          setSaving(false)
          return
        }
      }
    }

    if (checkpoints.length < 1 || checkpoints.length > 7) {
      setMessage('Please select between 1 and 7 compulsory checkpoints before saving.')
      setSaving(false)
      return
    }

    if (new Set(checkpoints).size !== checkpoints.length) {
      setMessage('Each checkpoint must use a different airport.')
      setSaving(false)
      return
    }

    if (raceStatus === 'SETUP' || raceStatus === 'READY') {
      const { data: checkpointSave, error: checkpointSaveError } = await supabase.rpc(
        'save_race_checkpoints',
        { p_airport_codes: checkpoints }
      )

      if (checkpointSaveError || checkpointSave?.success === false) {
        setMessage(`Contestants saved, but checkpoints could not be saved: ${checkpointSaveError?.message || checkpointSave?.message || 'Unknown error'}`)
        setSaving(false)
        return
      }

      const eliminationOrders = checkpoints
        .map((airportCode, index) => eliminationAirports.includes(airportCode) ? index + 1 : null)
        .filter(order => order !== null)

      const { data: eliminationSave, error: eliminationSaveError } = await supabase.rpc(
        'save_race_checkpoint_eliminations',
        { p_elimination_orders: eliminationOrders }
      )

      if (eliminationSaveError || eliminationSave?.success === false) {
        setMessage(`Checkpoints saved, but elimination settings could not be saved: ${eliminationSaveError?.message || eliminationSave?.message || 'Unknown error'}`)
        setSaving(false)
        return
      }

      const eliminationCountValues = checkpoints.map(airportCode =>
        eliminationAirports.includes(airportCode) ? Number(eliminationCounts[airportCode] || 1) : 0
      )
      const { error: countSaveError } = await supabase.rpc(
        'save_race_checkpoint_elimination_counts',
        { p_elimination_counts: eliminationCountValues }
      )
      if (countSaveError) {
        setMessage(`Checkpoint settings were saved, but elimination types failed: ${countSaveError.message}`)
        setSaving(false)
        return
      }

    }

    const { error: settingsError } = await supabase
      .from('race_settings')
      .update({
        race_status: raceStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1)

    setMessage(
      settingsError
        ? `Contestants saved, but race settings failed: ${settingsError.message}`
        : 'Contestants, race settings and checkpoints have been saved successfully.'
    )

    setSaving(false)
  }

  const assignedPlayers = teams.reduce(
    (total, team) =>
      total + team.players.filter(player => player.trim()).length,
    0
  )

  return (
    <div className="app production-page">
      <header className="topbar">
        <div className="brand">
          <span className="brand-js">JS</span>
          <span className="brand-reality">REALITY</span>
        </div>
        <a className="login-button" href="/">
          BACK TO PUBLIC SITE
        </a>
      </header>

      <main className="production-main">
        <div className="production-title">
          <span className="eyebrow">PRIVATE GAME MANAGEMENT</span>
          <h1>PRODUCTION <span>CONTROL</span></h1>
          <p>Manage individual contestants, checkpoints and race operations from this page.</p>
        </div>

        {checkingSession ? (
          <section className="production-panel">
            <p>Checking Production login…</p>
          </section>
        ) : !session ? (
          <section className="production-panel" style={panelStyle}>
            <span className="production-label">AUTHORISED ACCESS ONLY</span>
            <h2>Production login</h2>
            <p>Sign in with your authorised Production account.</p>

            <form onSubmit={handleLogin}>
              <label className="field-label" htmlFor="production-email">
                EMAIL ADDRESS
              </label>
              <input
                id="production-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={event => setEmail(event.target.value)}
                style={inputStyle}
              />

              <label className="field-label" htmlFor="production-password">
                PASSWORD
              </label>
              <input
                id="production-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={event => setPassword(event.target.value)}
                style={inputStyle}
              />

              <button type="submit" style={buttonStyle}>
                SIGN IN
              </button>
            </form>

            {loginError && (
              <p role="alert" style={{ color: '#ff8b8b' }}>
                {loginError}
              </p>
            )}
          </section>
        ) : accessDenied ? (
          <section className="production-panel" style={panelStyle}>
            <h2>Production access not assigned</h2>
            <p>
              This account is signed in, but it has not been added to the
              race Production team.
            </p>
            <p>
              An administrator must add this account to the
              race_production_users table.
            </p>
            <button
              type="button"
              onClick={handleLogout}
              style={buttonStyle}
            >
              SIGN OUT
            </button>
          </section>
        ) : loadingData ? (
          <section className="production-panel">
            <p>Loading saved Production settings…</p>
          </section>
        ) : (
          <>
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '12px',
                flexWrap: 'wrap',
                marginBottom: '18px',
              }}
            >
              <button
                type="button"
                onClick={saveAllChanges}
                disabled={saving}
                style={buttonStyle}
              >
                {saving ? 'SAVING…' : 'SAVE ALL CHANGES'}
              </button>

              <button
                type="button"
                onClick={handleResetRace}
                disabled={resetting || raceStatus === 'LIVE' || raceStatus === 'PAUSED'}
                title={
                  raceStatus === 'LIVE' || raceStatus === 'PAUSED'
                    ? 'The race must not be LIVE or PAUSED to reset.'
                    : 'Reset race progress and give every contestant £100.'
                }
                style={{
                  ...buttonStyle,
                  background: '#a83232',
                  color: '#fff',
                  opacity:
                    resetting || raceStatus === 'LIVE' || raceStatus === 'PAUSED'
                      ? 0.55
                      : 1,
                  cursor:
                    resetting || raceStatus === 'LIVE' || raceStatus === 'PAUSED'
                      ? 'not-allowed'
                      : 'pointer',
                }}
              >
                {resetting ? 'RESETTING…' : 'RESET RACE'}
              </button>

              <button
                type="button"
                onClick={handleLogout}
                style={{ ...buttonStyle, background: '#333', color: '#fff' }}
              >
                SIGN OUT
              </button>
            </div>

            {message && (
              <div
                className="development-notice"
                role="status"
                style={{ marginBottom: '18px' }}
              >
                {message}
              </div>
            )}

            <section className="production-panel">
              <div className="production-panel-heading">
                <div>
                  <span className="production-label">RACE OVERVIEW</span>
                  <h2>Race status</h2>
                </div>
                <strong className={`status-pill status-${raceStatus.toLowerCase()}`}>
                  {raceStatus}
                </strong>
              </div>

              <label className="field-label" htmlFor="race-status">
                Change race status
              </label>

              <select
                id="race-status"
                value={raceStatus}
                onChange={event => setRaceStatus(event.target.value)}
              >
                <option value="SETUP">Setup</option>
                <option value="READY">Ready</option>
                <option value="LIVE">Live</option>
                <option value="PAUSED">Paused</option>
                <option value="FINISHED">Finished</option>
              </select>

              <div className="production-summary">
                <div>
                  <strong>{assignedPlayers}/12</strong>
                  <span>ACTIVE CONTESTANTS</span>
                </div>
                <div>
                  <strong>{teams.length}</strong>
                  <span>RACERS REGISTERED</span>
                </div>
              </div>
            </section>

            <section className="production-panel">
              <div className="production-panel-heading">
                <div>
                  <span className="production-label">CONTESTANT MANAGEMENT</span>
                  <h2>Manage contestant profiles</h2>
                </div>
              </div>

              <p>Manage between 5 and 12 individual contestants. Every contestant races independently with their own account, wallet, flights and progress.</p>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 18, flexWrap: 'wrap' }}>
                <strong>{teams.length}/12 ACTIVE CONTESTANTS</strong>
                <button type="button" onClick={addContestant} disabled={teams.length >= 12 || !['SETUP', 'READY'].includes(raceStatus)} style={buttonStyle}>+ ADD CONTESTANT</button>
              </div>
              <div className="production-teams-grid">
                {teams.map(team => (
                  <article
                    className="production-team-card"
                    key={team.id}
                    style={{ '--team-colour': team.colour }}
                  >
                    {team.players.map((player, index) => {
                      const playerSlot = index + 1
                      const photoKey = `${team.id}-${playerSlot}`
                      const photoUrl = playerPhotos[photoKey]

                      return (
                        <div className="production-player-field" key={index}>
                          <label
                            className="field-label"
                            htmlFor={`team-${team.id}-player-${index}`}
                          >
                            CONTESTANT NAME
                          </label>

                          <input
                            id={`team-${team.id}-player-${index}`}
                            value={player}
                            placeholder={`Enter contestant ${team.id} name`}
                            onChange={event =>
                              updatePlayer(team.id, index, event.target.value)
                            }
                          />

                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', margin: '8px 0 18px' }}>
                            {photoUrl ? (
                              <img
                                src={photoUrl}
                                alt={`${player || `Contestant ${playerSlot}`} photo`}
                                style={{ width: '76px', height: '76px', objectFit: 'cover', borderRadius: '10px', border: '1px solid rgba(214,180,92,0.55)' }}
                              />
                            ) : (
                              <div style={{ width: '76px', height: '76px', display: 'grid', placeItems: 'center', borderRadius: '10px', border: '1px dashed rgba(214,180,92,0.45)', color: '#aaa', fontSize: '11px', textAlign: 'center' }}>
                                NO PHOTO
                              </div>
                            )}
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <label className="field-label" htmlFor={`photo-${team.id}-${playerSlot}`}>
                                CONTESTANT PHOTO
                              </label>
                              <input
                                id={`photo-${team.id}-${playerSlot}`}
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                disabled={uploadingPhoto === photoKey}
                                onChange={event => {
                                  const file = event.target.files?.[0]
                                  uploadPlayerPhoto(team.id, playerSlot, file)
                                  event.target.value = ''
                                }}
                                style={{ display: 'block', width: '100%', color: '#fff', fontSize: '12px' }}
                              />
                              <small style={{ display: 'block', marginTop: '6px', opacity: 0.7 }}>
                                JPG, PNG or WebP · Maximum 5 MB
                              </small>
                              {uploadingPhoto === photoKey && <small>UPLOADING PHOTO…</small>}
                            </div>
                          </div>
                        </div>
                      )
                    })}

                    <p className="assigned-count">Individual racer · own account, wallet and progress</p>
                    <button type="button" onClick={() => removeContestant(team)} disabled={teams.length <= 5 || !['SETUP', 'READY'].includes(raceStatus)} style={{ ...buttonStyle, background: '#8f3434', color: '#fff', marginTop: 8 }}>REMOVE CONTESTANT</button>
                  </article>
                ))}
              </div>
            </section>

            <section className="production-panel">
              <div className="production-panel-heading">
                <div>
                  <span className="production-label">ROUTE SETTINGS</span>
                  <h2>Compulsory race checkpoints</h2>
                </div>
                <strong>{checkpoints.length}/7 SELECTED</strong>
              </div>

              <p>
                Choose between 1 and 7 airports. Each contestant must visit every checkpoint
                in order before returning to London Heathrow. Mark any selected checkpoint
                for a single or double elimination.
              </p>
              <p style={{ color: '#d6b45c', marginTop: '8px' }}>
                Selected elimination checkpoints: {eliminationAirports.length}/7
              </p>

              {raceStatus === 'LIVE' || raceStatus === 'PAUSED' || raceStatus === 'FINISHED' ? (
                <p role="status" style={{ color: '#d6b45c' }}>
                  Checkpoints are locked because the race is {raceStatus.toLowerCase()}.
                </p>
              ) : (
                <>
                  {checkpoints.map((airportCode, index) => {
                    const selectedAirport = airports.find(airport => airport.airport_code === airportCode)
                    return (
                      <div
                        key={`${index}-${airportCode}`}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'minmax(0, 1fr) auto',
                          gap: '12px',
                          alignItems: 'end',
                          marginBottom: '14px',
                          padding: '14px',
                          border: '1px solid rgba(214,180,92,0.25)',
                          borderRadius: '10px',
                        }}
                      >
                        <div>
                          <label className="field-label" htmlFor={`race-checkpoint-${index}`}>
                            CHECKPOINT {index + 1} — COMPULSORY
                          </label>
                          <select
                            id={`race-checkpoint-${index}`}
                            value={airportCode}
                            onChange={event => updateCheckpoint(index, event.target.value)}
                            style={{ width: '100%' }}
                          >
                            {airports.map(airport => (
                              <option
                                key={airport.airport_code}
                                value={airport.airport_code}
                                disabled={checkpoints.some((code, otherIndex) => code === airport.airport_code && otherIndex !== index)}
                              >
                                {airport.city}, {airport.country} — {airport.airport_name} ({airport.airport_code})
                              </option>
                            ))}
                          </select>
                          {selectedAirport && (
                            <small style={{ display: 'block', marginTop: '6px', opacity: 0.75 }}>
                              {selectedAirport.airport_code} · {selectedAirport.airport_name}
                            </small>
                          )}
                          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '12px' }}>
                            <input
                              type="checkbox"
                              checked={eliminationAirports.includes(airportCode)}
                              onChange={() => toggleEliminationCheckpoint(airportCode)}
                              disabled={
                                (raceStatus !== 'SETUP' && raceStatus !== 'READY') ||
                                (!eliminationAirports.includes(airportCode) && eliminationAirports.length >= 7)
                              }
                            />
                            <span>ELIMINATION CHECKPOINT</span>
                          </label>
                          {eliminationAirports.includes(airportCode) && (
                            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '10px' }}>
                              <span>ELIMINATION TYPE</span>
                              <select
                                value={eliminationCounts[airportCode] || 1}
                                onChange={event => setEliminationCounts(current => ({ ...current, [airportCode]: Number(event.target.value) }))}
                                style={{ maxWidth: '180px' }}
                              >
                                <option value="1">Single elimination</option>
                                <option value="2">Double elimination</option>
                              </select>
                            </label>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          <button type="button" onClick={() => moveCheckpoint(index, -1)} disabled={index === 0} aria-label="Move checkpoint up">↑</button>
                          <button type="button" onClick={() => moveCheckpoint(index, 1)} disabled={index === checkpoints.length - 1} aria-label="Move checkpoint down">↓</button>
                          <button type="button" onClick={() => removeCheckpoint(index)} disabled={checkpoints.length <= 1} aria-label="Remove checkpoint">REMOVE</button>
                        </div>
                      </div>
                    )
                  })}

                  <button
                    type="button"
                    onClick={addCheckpoint}
                    disabled={checkpoints.length >= 7 || checkpoints.length >= airports.length}
                    style={buttonStyle}
                  >
                    + ADD CHECKPOINT
                  </button>
                </>
              )}
              <p style={{ marginTop: '14px', opacity: 0.75 }}>
                Checkpoint changes are saved when you select SAVE ALL CHANGES.
              </p>
            </section>

            <section className="production-panel">
              <div className="production-panel-heading">
                <div>
                  <span className="production-label">ACCOUNT MANAGEMENT</span>
                  <h2>Create contestant login</h2>
                </div>
              </div>

              <p>
                Create a username and password for an individual contestant.
              </p>

              <form onSubmit={createContestantAccount}>
                <label className="field-label" htmlFor="account-contestant">
                  SELECT CONTESTANT
                </label>

                <select
                  id="account-contestant"
                  value={accountTeam}
                  onChange={event => setAccountTeam(event.target.value)}
                >
                  {teams.map(team => (
                    <option key={team.id} value={team.id}>
                      {team.players?.[0]?.trim() || team.name || `Contestant ${team.id}`}
                    </option>
                  ))}
                </select>

                <label className="field-label" htmlFor="account-username">
                  USERNAME
                </label>

                <input
                  id="account-username"
                  type="text"
                  required
                  minLength={3}
                  maxLength={20}
                  pattern="[a-zA-Z0-9_]+"
                  value={accountUsername}
                  onChange={event => setAccountUsername(event.target.value)}
                  placeholder="3–20 letters, numbers or underscores"
                />

                <label className="field-label" htmlFor="account-password">
                  PASSWORD
                </label>

                <input
                  id="account-password"
                  type="password"
                  minLength={8}
                  required
                  value={accountPassword}
                  onChange={event => setAccountPassword(event.target.value)}
                  placeholder="Minimum 8 characters"
                />

                <button type="submit" disabled={accountLoading}>
                  {accountLoading
                    ? 'CREATING ACCOUNT...'
                    : 'CREATE CONTESTANT ACCOUNT'}
                </button>
              </form>

              {accountMessage && (
                <p role="status" style={{ marginTop: '18px' }}>
                  {accountMessage}
                </p>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  )
}

export default Production