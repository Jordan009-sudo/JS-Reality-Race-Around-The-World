import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import './Contestant.css'

function TeamDashboard() {
  const [loading, setLoading] = useState(true)
  const [bookingLoading, setBookingLoading] = useState(false)
  const [finishLoading, setFinishLoading] = useState(false)
  const [finishMessage, setFinishMessage] = useState('')
  const [team, setTeam] = useState(null)
  const [race, setRace] = useState(null)
  const [checkpoints, setCheckpoints] = useState([])
  const [flights, setFlights] = useState([])
  const [currentBooking, setCurrentBooking] = useState(null)
  const [bookingMessage, setBookingMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    loadTeam()
  }, [])

  async function loadTeam() {
    try {
      setLoading(true)
      setError('')

      const { data: sessionData } = await supabase.auth.getSession()
      const user = sessionData?.session?.user

      if (!user) {
        window.location.replace(`${import.meta.env.BASE_URL}login`)
        return
      }

      const { data: membership, error: membershipError } = await supabase
        .from('race_team_members')
        .select('team_id, player_slot, display_name')
        .eq('user_id', user.id)
        .maybeSingle()

      if (membershipError || !membership) {
        throw new Error(
          membershipError?.message ||
          'Your contestant account has not yet been assigned a race entry.'
        )
      }

      // Process flights which have already arrived.
      const { error: arrivalError } = await supabase.rpc(
        'process_race_flight_arrivals'
      )

      if (arrivalError) throw arrivalError

      const teamId = membership.team_id

      const [
        teamResult,
        progressResult,
        walletResult,
        settingsResult,
        checkpointResult,
        airportResult,
        completedResult,
        bookingResult
      ] = await Promise.all([
        supabase
          .from('race_teams')
          .select('id, team_name, team_colour')
          .eq('id', teamId)
          .single(),

        supabase
          .from('race_team_progress')
          .select('current_airport_code, distance_km, finished_at, is_eliminated, eliminated_at')
          .eq('team_id', teamId)
          .single(),

        supabase
          .from('race_team_wallets')
          .select('balance')
          .eq('team_id', teamId)
          .single(),

        supabase
          .from('race_settings')
          .select('race_status, winner_team_id')
          .eq('id', 1)
          .maybeSingle(),

        supabase
          .from('race_checkpoints')
          .select('id, checkpoint_order, airport_code')
          .order('checkpoint_order'),

        supabase
          .from('race_airports')
          .select('airport_code, airport_name, city, country'),

        supabase
          .from('race_team_checkpoint_progress')
          .select('checkpoint_id, completed_at')
          .eq('team_id', teamId),

        supabase
          .from('race_flight_bookings')
          .select('*')
          .eq('team_id', teamId)
          .in('booking_status', ['BOOKED', 'IN_PROGRESS'])
          .maybeSingle()
      ])

      const results = [
        teamResult,
        progressResult,
        walletResult,
        settingsResult,
        checkpointResult,
        airportResult,
        completedResult,
        bookingResult
      ]

      const failedResult = results.find(result => result.error)

      if (failedResult) throw failedResult.error

      const airportCode = progressResult.data.current_airport_code

      const airport = airportResult.data?.find(
        item => item.airport_code === airportCode
      )

      setTeam({
        ...teamResult.data,
        currentPlayer: membership.display_name
      })


      setRace({
        status: settingsResult.data?.race_status || 'SETUP',
        winner: settingsResult.data?.winner_team_id,
        currentAirport: airport,
        airportCode,
        distanceMiles:
          Number(progressResult.data.distance_km || 0) * 0.621371,
        balance: Number(walletResult.data.balance || 0),
        finishedAt: progressResult.data.finished_at,
        isEliminated: progressResult.data.is_eliminated === true,
        eliminatedAt: progressResult.data.eliminated_at
      })

      const completedIds = new Set(
        (completedResult.data || []).map(item => item.checkpoint_id)
      )

      setCheckpoints(
        (checkpointResult.data || []).map(checkpoint => ({
          ...checkpoint,
          completed: completedIds.has(checkpoint.id)
        }))
      )

      const activeBooking = bookingResult.data
      setCurrentBooking(activeBooking || null)

      // Only show flights when you are on the ground.
      if (
        settingsResult.data?.race_status === 'LIVE' &&
        !activeBooking &&
        !progressResult.data.finished_at &&
        progressResult.data.is_eliminated !== true
      ) {
        const { data: availableFlights, error: flightError } = await supabase
          .from('race_flight_routes')
          .select(`
            id,
            origin_airport,
            destination_airport,
            distance_km,
            flight_duration_minutes,
            ticket_price
          `)
          .eq('origin_airport', airportCode)
          .eq('is_active', true)
          .order('ticket_price')

        if (flightError) throw flightError

        setFlights(
          (availableFlights || []).map(flight => ({
            ...flight,
            destination: airportResult.data?.find(
              item => item.airport_code === flight.destination_airport
            )
          }))
        )
      } else {
        setFlights([])
      }

      setLoading(false)
    } catch (err) {
      setError(err.message || 'Unable to load your contestant dashboard.')
      setLoading(false)
    }
  }

  async function handleFinishRace() {
    if (finishLoading) return

    const confirmed = window.confirm(
      'FINISH THE RACE?\\n\\n' +
      'This will officially record you as having finished. ' +
      'Your finish will be recorded individually.'
    )

    if (!confirmed) return

    try {
      setFinishLoading(true)
      setFinishMessage('')
      setError('')

      const { data, error: finishError } = await supabase.rpc(
        'finish_race_team'
      )

      if (finishError) throw finishError

      if (data?.success === false) {
        throw new Error(data.message || 'Your contestant cannot finish yet.')
      }

      setFinishMessage(data?.message || 'You have finished the race!')
      await loadTeam()
    } catch (err) {
      setFinishMessage(err.message || 'Unable to finish the race.')
    } finally {
      setFinishLoading(false)
    }
  }

  async function handleBookFlight(flight) {
    if (bookingLoading) return

    const price = Number(flight.ticket_price)

    if (price > race.balance) {
      setBookingMessage('You do not have enough money for this flight.')
      return
    }

    const destination = flight.destination
      ? `${flight.destination.city}, ${flight.destination.country}`
      : flight.destination_airport

    const confirmed = window.confirm(
      `BOOK THIS FLIGHT?\n\n` +
      `Destination: ${destination}\n` +
      `Duration: ${formatDuration(flight.flight_duration_minutes)}\n` +
      `Distance: ${formatMiles(flight.distance_km)} miles\n` +
      `Ticket price: £${price.toFixed(2)}\n\n` +
      `This will be deducted from your personal race wallet.`
    )

    if (!confirmed) return

    try {
      setBookingLoading(true)
      setBookingMessage('')

      const { data, error: bookingError } = await supabase.rpc(
        'book_race_flight',
        { p_route_id: flight.id }
      )

      if (bookingError) throw bookingError

      if (data?.success === false) {
        throw new Error(data.message || 'The flight could not be booked.')
      }

      setBookingMessage(
        data?.message || 'Flight successfully booked!'
      )

      // Reload server-confirmed booking and wallet information.
      await loadTeam()
    } catch (err) {
      setBookingMessage(err.message || 'Unable to book this flight.')
    } finally {
      setBookingLoading(false)
    }
  }

  function formatDuration(minutes) {
    const hours = Math.floor(minutes / 60)
    const remainingMinutes = minutes % 60

    if (hours === 0) return `${remainingMinutes} minutes`

    return remainingMinutes
      ? `${hours}h ${remainingMinutes}m`
      : `${hours} hours`
  }

  function formatMiles(distanceKm) {
    return (Number(distanceKm) * 0.621371).toLocaleString('en-GB', {
      maximumFractionDigits: 1
    })
  }

  function formatDate(date) {
    if (!date) return 'Calculating...'

    return new Date(date).toLocaleString('en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short'
    })
  }

  async function handleLogout() {
    await supabase.auth.signOut()
    window.location.replace(`${import.meta.env.BASE_URL}login`)
  }

  if (loading) {
    return (
      <div className="contestant-page">
        <div className="contestant-loading">
          LOADING YOUR RACE...
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="contestant-page">
        <div className="contestant-login-card">
          <h1>CONTESTANT ACCESS</h1>
          <p className="contestant-error">{error}</p>
          <button onClick={handleLogout}>SIGN OUT</button>
        </div>
      </div>
    )
  }

  return (
    <div className="contestant-page">
      <header className="contestant-header">
        <a href="/" className="contestant-brand">
          JS <span>REALITY</span>
        </a>

        <button onClick={handleLogout}>SIGN OUT</button>
      </header>

      <main className="team-dashboard solo-dashboard">

        <span className="contestant-eyebrow">
          RACE AROUND THE WORLD
        </span>

        <h1>YOUR <span>JOURNEY</span></h1>

        <section
          className="contestant-team-card solo-profile-card"
          style={{ '--team-colour': team.team_colour }}
        >
          <span>YOUR CONTESTANT PROFILE</span>
          <h2>{team.currentPlayer || team.team_name}</h2>

          <div className="contestant-solo-identity">
            <span>RACE PROFILE</span>
            <strong>{team.currentPlayer || team.team_name}</strong>
            <small>YOU</small>
          </div>
        </section>

        <section className="race-status-card">
          <span>RACE STATUS</span>
          <h2>{race.status}</h2>
        </section>

        <section className="race-stats-grid">

          <div className="race-stat-card">
            <span>CURRENT AIRPORT</span>
            <h2>{race.airportCode || 'LHR'}</h2>
            <p>
              {race.currentAirport
                ? `${race.currentAirport.city}, ${race.currentAirport.country}`
                : 'Airport details unavailable'}
            </p>
          </div>

          <div className="race-stat-card">
            <span>YOUR WALLET</span>
            <h2>
              £{race.balance.toLocaleString('en-GB', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              })}
            </h2>
            <p>Your available race funds</p>
          </div>

          <div className="race-stat-card">
            <span>DISTANCE TRAVELLED</span>
            <h2>
              {race.distanceMiles.toLocaleString('en-GB', {
                maximumFractionDigits: 1
              })} mi
            </h2>
            <p>Total journey distance</p>
          </div>

        </section>

        <section className="race-checkpoints-card">
          <span className="contestant-eyebrow">YOUR OBJECTIVES</span>
          <h2>RACE CHECKPOINTS</h2>

          {checkpoints.length === 0 ? (
            <p>Production has not configured the checkpoints yet.</p>
          ) : (
            <div className="race-checkpoint-list">
              {checkpoints.map(checkpoint => (
                <div className="race-checkpoint" key={checkpoint.id}>
                  <div>
                    <strong>
                      CHECKPOINT {checkpoint.checkpoint_order}
                    </strong>
                    <span>{checkpoint.airport_code}</span>
                  </div>

                  <small className={checkpoint.completed ? 'completed' : ''}>
                    {checkpoint.completed ? 'COMPLETED' : 'NOT COMPLETED'}
                  </small>
                </div>
              ))}
            </div>
          )}
        </section>

        {race.isEliminated && (
          <section className="race-checkpoints-card contestant-eliminated-card">
            <span className="contestant-eyebrow">RACE STATUS</span>
            <h2>YOU HAVE BEEN ELIMINATED</h2>
            <p>Your race journey has ended. Your previous progress remains recorded.</p>
          </section>
        )}

        {race.status === 'LIVE' &&
          !race.finishedAt &&
          !race.isEliminated &&
          !currentBooking &&
          race.airportCode === 'LHR' &&
          checkpoints.length > 0 &&
          checkpoints.every(checkpoint => checkpoint.completed) && (
            <section className="race-checkpoints-card">
              <span className="contestant-eyebrow">FINAL DESTINATION</span>
              <h2>YOU'RE BACK IN LONDON</h2>
              <p>
                All checkpoints are complete and you have returned to
                Heathrow. You can now officially finish the race.
              </p>
              <button
                className="flight-book-button"
                onClick={handleFinishRace}
                disabled={finishLoading}
              >
                {finishLoading ? 'FINISHING RACE...' : 'FINISH RACE'}
              </button>
              {finishMessage && (
                <p className="flight-booking-message">{finishMessage}</p>
              )}
            </section>
          )}

        {race.finishedAt && (
          <section className="race-checkpoints-card">
            <span className="contestant-eyebrow">RACE COMPLETE</span>
            <h2>YOU HAVE FINISHED!</h2>
            <p>Your finish has been recorded.</p>
          </section>
        )}

        {/* FLIGHT BOARD */}

        <section className="flight-board">

          <div className="flight-board-heading">
            <span className="contestant-eyebrow">PLAN YOUR NEXT MOVE</span>
            <h2>AVAILABLE FLIGHTS</h2>
            <p>
              Choose your next destination. You control your own route.
            </p>
          </div>

          {race.status !== 'LIVE' ? (
            <div className="flight-board-message">
              <h3>FLIGHTS NOT AVAILABLE YET</h3>
              <p>
                The flight board will open when Production launches the race.
              </p>
            </div>
          ) : race.isEliminated ? (
            <div className="flight-board-message">
              <h3>YOU HAVE BEEN ELIMINATED</h3>
              <p>Flight bookings are no longer available.</p>
            </div>
          ) : race.finishedAt ? (
            <div className="flight-board-message">
              <h3>YOUR RACE IS COMPLETE!</h3>
              <p>You have finished the race.</p>
            </div>
          ) : currentBooking ? (
            <div className="current-flight-card">
              <span className="contestant-eyebrow">YOUR FLIGHT</span>

              <h3>
                {currentBooking.origin_airport}
                {' → '}
                {currentBooking.destination_airport}
              </h3>

              <p>
                Flight duration:{' '}
                {formatDuration(currentBooking.flight_duration_minutes)}
              </p>

              <p>
                Scheduled arrival: {formatDate(currentBooking.arrival_at)}
              </p>

              <p>
                Flight status: {currentBooking.booking_status}
              </p>

              <p>
                You can book another flight after landing.
              </p>
            </div>
          ) : flights.length === 0 ? (
            <div className="flight-board-message">
              <h3>NO AVAILABLE FLIGHTS</h3>
              <p>
                There are currently no active direct flights from this airport.
              </p>
            </div>
          ) : (
            <>
              <div className="flight-board-grid">
                {flights.map(flight => (
                  <article className="flight-card" key={flight.id}>

                    <div className="flight-card-route">
                      <div>
                        <span>FROM</span>
                        <strong>{flight.origin_airport}</strong>
                      </div>

                      <span className="flight-arrow">✈</span>

                      <div>
                        <span>TO</span>
                        <strong>{flight.destination_airport}</strong>
                      </div>
                    </div>

                    <h3>
                      {flight.destination
                        ? flight.destination.city
                        : flight.destination_airport}
                    </h3>

                    {flight.destination && (
                      <p className="flight-country">
                        {flight.destination.country}
                      </p>
                    )}

                    <div className="flight-card-details">
                      <div>
                        <span>DISTANCE</span>
                        <strong>{formatMiles(flight.distance_km)} mi</strong>
                      </div>

                      <div>
                        <span>DURATION</span>
                        <strong>
                          {formatDuration(flight.flight_duration_minutes)}
                        </strong>
                      </div>

                      <div>
                        <span>TICKET PRICE</span>
                        <strong>
                          £{Number(flight.ticket_price).toFixed(2)}
                        </strong>
                      </div>
                    </div>

                    <button
                      className="flight-book-button"
                      disabled={
                        bookingLoading ||
                        Number(flight.ticket_price) > race.balance
                      }
                      onClick={() => handleBookFlight(flight)}
                    >
                      {bookingLoading
                        ? 'BOOKING...'
                        : Number(flight.ticket_price) > race.balance
                          ? 'INSUFFICIENT FUNDS'
                          : 'BOOK FLIGHT'}
                    </button>

                  </article>
                ))}
              </div>
            </>
          )}

          {bookingMessage && (
            <p className="flight-booking-message">
              {bookingMessage}
            </p>
          )}

        </section>

        <section className="contestant-coming-soon">
          <h2>YOUR NEXT ADVENTURE</h2>
          <p>
            Optional airport challenges will appear here as we build
            the next part of your race.
          </p>
        </section>

      </main>
    </div>
  )
}

export default TeamDashboard