import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './RaceMap.css'
import { supabase } from './lib/supabase'

const TEAM_COLOURS = [
  '#e5b94f',
  '#3b82f6',
  '#ef4444',
  '#22c55e',
  '#a855f7'
]

const FALLBACK_TEAMS = [1, 2, 3, 4, 5].map(id => ({
  id,
  name: `Contestant ${id}`,
  colour: TEAM_COLOURS[id - 1],
  players: [],
  airport: null,
  eliminated: false,
  finished: false,
  flight: null
}))

function normalizeLongitude(longitude) {
  return ((longitude + 180) % 360 + 360) % 360 - 180
}

// Split flight paths at the International Date Line.
function getRouteSegments(origin, destination) {
  const fromLat = Number(origin.latitude)
  const fromLng = normalizeLongitude(Number(origin.longitude))
  const toLat = Number(destination.latitude)
  const toLng = normalizeLongitude(Number(destination.longitude))

  let delta = toLng - fromLng
  if (delta > 180) delta -= 360
  if (delta < -180) delta += 360

  const unwrappedToLng = fromLng + delta

  if (unwrappedToLng > 180) {
    const fraction = (180 - fromLng) / delta
    const crossingLat = fromLat + (toLat - fromLat) * fraction
    return [
      [[fromLat, fromLng], [crossingLat, 180]],
      [[crossingLat, -180], [toLat, normalizeLongitude(unwrappedToLng)]]
    ]
  }

  if (unwrappedToLng < -180) {
    const fraction = (-180 - fromLng) / delta
    const crossingLat = fromLat + (toLat - fromLat) * fraction
    return [
      [[fromLat, fromLng], [crossingLat, -180]],
      [[crossingLat, 180], [toLat, normalizeLongitude(unwrappedToLng)]]
    ]
  }

  return [[[fromLat, fromLng], [toLat, unwrappedToLng]]]
}

function getTeamPosition(team) {
  if (!team.flight) {
    if (!team.airport) return null

    return [
      Number(team.airport.latitude),
      Number(team.airport.longitude)
    ]
  }

  const now = Date.now()
  const start = new Date(team.flight.departure_at).getTime()
  const end = new Date(team.flight.arrival_at).getTime()

  const progress = end > start
    ? Math.min(1, Math.max(0, (now - start) / (end - start)))
    : 1

  const fromLat = Number(team.flight.origin.latitude)
  const fromLng = Number(team.flight.origin.longitude)

  const toLat = Number(team.flight.destination.latitude)
  const toLng = Number(team.flight.destination.longitude)

  let longitudeDifference = toLng - fromLng

  if (longitudeDifference > 180) longitudeDifference -= 360
  if (longitudeDifference < -180) longitudeDifference += 360

  return [
    fromLat + (toLat - fromLat) * progress,
    normalizeLongitude(fromLng + longitudeDifference * progress)
  ]
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character])
}

function createTeamIcon(team) {
  const photos = team.players
    .map(player => player?.photo_url || player?.avatar_url || player?.image_url)
    .filter(Boolean)

  const photoContent = photos.length
    ? photos.slice(0, 2).map(photo =>
        `<img src="${escapeHtml(photo)}" alt="">`
      ).join('')
    : `<span>${escapeHtml(team.id)}</span>`

  return L.divIcon({
    className: 'race-leaflet-team-icon',
    html: `
      <div class="race-leaflet-pin ${team.eliminated ? 'eliminated' : ''}"
           style="--team-colour:${team.colour}">
        ${photoContent}
      </div>
      ${team.flight ? '<div class="race-leaflet-plane">✈</div>' : ''}
    `,
    iconSize: [54, 58],
    iconAnchor: [27, 29]
  })
}

function RaceMap() {
  const mapElement = useRef(null)
  const mapInstance = useRef(null)
  const layers = useRef(null)

  const [teams, setTeams] = useState(FALLBACK_TEAMS)
  const [airports, setAirports] = useState([])
  const [selectedTeam, setSelectedTeam] = useState(null)
  const [raceStatus, setRaceStatus] = useState('LOADING')
  const [lastUpdated, setLastUpdated] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [clock, setClock] = useState(Date.now())

  // Create the geographical map.
  useEffect(() => {
    if (!mapElement.current || mapInstance.current) return

    const map = L.map(mapElement.current, {
      center: [20, 0],
      zoom: 2,
      minZoom: 2,
      maxZoom: 8,
      worldCopyJump: true
    })

    L.tileLayer(
  'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19
  }
).addTo(map)

    mapInstance.current = map
    layers.current = L.layerGroup().addTo(map)

    return () => {
      map.remove()
      mapInstance.current = null
      layers.current = null
    }
  }, [])

  // Load race information from Supabase.
  useEffect(() => {
    let active = true

    async function loadMapData() {
      const [
        { data: teamRows, error: teamError },
        { data: memberRows, error: memberError },
        { data: progressRows, error: progressError },
        { data: bookingRows, error: bookingError },
        { data: airportRows, error: airportError },
        { data: settingsRow, error: settingsError }
      ] = await Promise.all([
        supabase
          .from('race_teams')
          .select('id, team_name, team_colour')
          .order('id'),

        supabase
          .from('race_team_members')
          .select('*')
          .order('player_slot'),

        supabase
          .from('race_team_progress')
          .select('team_id, current_airport_code, is_eliminated, finished_at'),

        supabase
          .from('race_flight_bookings')
          .select('team_id, origin_airport, destination_airport, booking_status, departure_at, arrival_at')
          .in('booking_status', ['IN_PROGRESS', 'SCHEDULED'])
          .order('departure_at', { ascending: false }),

        supabase
          .from('race_airports')
          .select('airport_code, airport_name, city, country, latitude, longitude')
          .eq('is_active', true),

        supabase
          .from('race_settings')
          .select('race_status')
          .eq('id', 1)
          .maybeSingle()
      ])

      if (!active) return

      const firstError =
        teamError ||
        memberError ||
        progressError ||
        bookingError ||
        airportError ||
        settingsError

      if (firstError) {
        setError(firstError.message)
        setLoading(false)
        return
      }

      const airportList = airportRows || []

      const getAirport = code =>
        airportList.find(airport => airport.airport_code === code) || null

      const mappedTeams = (teamRows || []).map(team => {
        const progress = (progressRows || []).find(
          row => row.team_id === team.id
        )

        const booking = (bookingRows || []).find(
          row => row.team_id === team.id
        )

        // Keep showing a booked flight while it is scheduled or in the air,
        // including flights belonging to eliminated teams. Once its arrival
        // time has passed, stop rendering the flight tracker.
        const bookingHasArrived = Boolean(
          booking?.arrival_at &&
          new Date(booking.arrival_at).getTime() <= Date.now()
        )

        const visibleFlight = booking && !bookingHasArrived
          ? booking
          : null

        const players = [1].map(slot =>
          (memberRows || []).find(
            row => row.team_id === team.id && row.player_slot === slot
          ) || null
        )

        const origin = getAirport(visibleFlight?.origin_airport)
        const destination = getAirport(visibleFlight?.destination_airport)

        // If the flight has arrived but its database arrival processor has
        // not run yet, show the team at its destination airport on the map.
        const mappedAirport = bookingHasArrived
          ? getAirport(booking.destination_airport) ||
            getAirport(progress?.current_airport_code) ||
            getAirport('LHR')
          : getAirport(progress?.current_airport_code) || getAirport('LHR')

        return {
          id: team.id,
          name: (players[0]?.display_name || '').trim() || team.team_name || `Contestant ${team.id}`,
          colour: team.team_colour ||
            TEAM_COLOURS[(team.id - 1) % TEAM_COLOURS.length],
          players,
          airport: mappedAirport,
          eliminated: Boolean(progress?.is_eliminated),
          finished: Boolean(progress?.finished_at),
          flight: visibleFlight && origin && destination
            ? { ...visibleFlight, origin, destination }
            : null
        }
      })

      setTeams(mappedTeams.length ? mappedTeams : FALLBACK_TEAMS)
      setAirports(airportList)
      setRaceStatus(settingsRow?.race_status || 'UNKNOWN')
      setLastUpdated(new Date())
      setError('')
      setLoading(false)
    }

    loadMapData()

    const timer = window.setInterval(loadMapData, 30000)

    const channel = supabase
      .channel('public-race-map')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'race_team_progress' },
        loadMapData
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'race_flight_bookings' },
        loadMapData
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'race_team_members' },
        loadMapData
      )
      .subscribe()

    return () => {
      active = false
      window.clearInterval(timer)
      supabase.removeChannel(channel)
    }
  }, [])

  // Animate plane positions every second without reloading the data.
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(Date.now())
    }, 1000)

    return () => window.clearInterval(timer)
  }, [])

  // Draw airports, flight routes and team markers.
  useEffect(() => {
    if (!mapInstance.current || !layers.current) return

    const layer = layers.current
    layer.clearLayers()

    airports.forEach(airport => {
      if (airport.latitude == null || airport.longitude == null) return

      L.circleMarker(
        [Number(airport.latitude), Number(airport.longitude)],
        {
          radius: 3,
          color: '#ffffff',
          weight: 1,
          fillColor: '#8daac4',
          fillOpacity: 0.85
        }
      )
        .bindPopup(`
          <strong>${escapeHtml(airport.airport_code)}</strong><br>
          ${escapeHtml(airport.city)}, ${escapeHtml(airport.country)}
        `)
        .addTo(layer)
    })

    teams.forEach(team => {
      if (team.flight) {
        const origin = team.flight.origin
        const destination = team.flight.destination

        getRouteSegments(origin, destination).forEach(segment => {
          L.polyline(segment, {
            color: team.colour,
            weight: 3,
            opacity: 0.85,
            dashArray: '8, 9',
            noClip: true
          }).addTo(layer)
        })
      }

      const position = getTeamPosition(team)
      if (!position) return

      const sameLocationTeams = teams.filter(otherTeam => {
  const otherPosition = getTeamPosition(otherTeam)

  return otherPosition &&
    Math.abs(otherPosition[0] - position[0]) < 0.01 &&
    Math.abs(otherPosition[1] - position[1]) < 0.01
})

const overlapIndex = sameLocationTeams.findIndex(
  otherTeam => otherTeam.id === team.id
)

const angle = (2 * Math.PI * overlapIndex) / sameLocationTeams.length

const markerPosition = sameLocationTeams.length > 1
  ? [
      position[0] + 0.12 * Math.sin(angle),
      position[1] + 0.12 * Math.cos(angle)
    ]
  : position

      const marker = L.marker(markerPosition, {
        icon: createTeamIcon(team),
        zIndexOffset: 1000
      }).addTo(layer)

      const playerNames = team.players
        .map(player => escapeHtml(player?.display_name || 'To be announced'))
        .join('')

      const status = team.eliminated
        ? 'ELIMINATED'
        : team.finished
          ? 'FINISHED'
          : team.flight
            ? 'IN FLIGHT'
            : 'RACING'

      marker.bindPopup(`
        <div class="race-leaflet-popup">
          <strong style="color:${team.colour}">
            ${escapeHtml(team.name)}
          </strong>
          <p>${playerNames}</p>
          <b>${status}</b>
        </div>
      `)

      marker.on('click', () => setSelectedTeam(team.id))
    })

  }, [teams, airports, clock])

  const activeTeam = teams.find(team => team.id === selectedTeam)

  return (
    <section className="race-live-section" id="live-map">

      <div className="race-live-heading">
        <div>
          <span className="race-live-kicker">LIVE GLOBAL TRACKER</span>
          <h2>THE RACE <em>IN REAL TIME</em></h2>
          <p>Follow every contestant as they travel around the world.</p>
        </div>

        <div className="race-live-status">
          <span className={`race-live-dot ${raceStatus === 'LIVE' ? 'is-live' : ''}`} />
          {raceStatus.replaceAll('_', ' ')}
        </div>
      </div>

      <div className="race-map-shell">

        <div className="race-map-toolbar">
          <span>🌍 WORLD MAP <small>• LIVE CONTESTANT TRACKING</small></span>
          <span>
            {lastUpdated
              ? `UPDATED ${lastUpdated.toLocaleTimeString()}`
              : 'CONNECTING…'}
          </span>
        </div>

        <div
          ref={mapElement}
          className="race-leaflet-map"
        />

        <div className="race-map-legend">
          {teams.map(team => (
            <button
              type="button"
              key={team.id}
              onClick={() => {
                setSelectedTeam(team.id)
                const position = getTeamPosition(team)
                if (position && mapInstance.current) {
                  mapInstance.current.flyTo(position, 5)
                }
              }}
              className={`${selectedTeam === team.id ? 'active' : ''} ${team.eliminated ? 'is-eliminated' : ''}`}
            >
              <i style={{ background: team.colour }} />
              {team.name}
              {team.eliminated && <small>ELIMINATED</small>}
            </button>
          ))}
        </div>
      </div>

      {activeTeam && (
        <aside className="race-map-detail">

          <button
            type="button"
            className="race-map-close"
            onClick={() => setSelectedTeam(null)}
          >
            ×
          </button>

          <h3>{activeTeam.name}</h3>

          <div className="race-map-detail-players">
            {activeTeam.players.map((player, index) => {
              const photo = player?.photo_url ||
                player?.avatar_url ||
                player?.image_url

              return (
                <div className="race-map-player" key={index}>
                  {photo
                    ? <img src={photo} alt="" />
                    : <span>{(player?.display_name || '?').slice(0, 1)}</span>}
                  <b>{player?.display_name || 'To be announced'}</b>
                </div>
              )
            })}
          </div>

          <p>
            <strong>STATUS:</strong>{' '}
            {activeTeam.eliminated
              ? 'ELIMINATED'
              : activeTeam.finished
                ? 'FINISHED'
                : activeTeam.flight
                  ? 'IN FLIGHT'
                  : 'RACING'}
          </p>

          <p>
            <strong>LOCATION:</strong>{' '}
            {activeTeam.flight
              ? `${activeTeam.flight.origin.city} → ${activeTeam.flight.destination.city}`
              : activeTeam.airport
                ? `${activeTeam.airport.city}, ${activeTeam.airport.country}`
                : 'Location unavailable'}
          </p>

        </aside>
      )}

      {loading && (
        <p className="race-map-message">Connecting to the live race feed…</p>
      )}

      {error && (
        <p className="race-map-message race-map-error">
          Map data could not be loaded: {error}
        </p>
      )}

      {!loading && !error && (
        <p className="race-map-footnote">
          Map data is supplied by the race database.
        </p>
      )}

    </section>
  )
}

export default RaceMap