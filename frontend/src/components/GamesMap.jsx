import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import { DEFAULT_CENTER, DEFAULT_ZOOM, TILE_LAYER_PROPS } from "./leafletSetup";
import { searchAddress } from "../services/geocoding";
import { checkGeolocationPermission, requestCurrentPosition } from "../utils/geolocation";

function MapViewController({ center, zoom }) {
  const map = useMap();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [map]);

  useEffect(() => {
    if (center) {
      map.setView(center, zoom ?? map.getZoom(), { animate: true });
    }
  }, [map, center, zoom]);

  return null;
}

function getGameCoordinates(game) {
  if (game?.latitude == null || game?.longitude == null || game.latitude === "" || game.longitude === "") {
    return null;
  }
  const lat = Number(game.latitude);
  const lng = Number(game.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  return [lat, lng];
}

function formatGameTime(value) {
  return value ? new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Time not set";
}

/**
 * Interactive Leaflet map showing the user's location and all open games with coordinates.
 */
export default function GamesMap({
  games = [],
  city = "",
  currentUserId = null,
  joiningGameId = null,
  onSelectGame,
  onJoinGame,
}) {
  const [userPosition, setUserPosition] = useState(null);
  const [mapCenter, setMapCenter] = useState(DEFAULT_CENTER);
  const [mapZoom, setMapZoom] = useState(DEFAULT_ZOOM);
  const [locationStatus, setLocationStatus] = useState("");
  const [locating, setLocating] = useState(false);

  const gamesWithCoords = useMemo(
    () =>
      games
        .map((game) => {
          const coords = getGameCoordinates(game);
          return coords ? { game, coords } : null;
        })
        .filter(Boolean),
    [games]
  );

  const fallbackToCityOrGame = useCallback(
    async (signal) => {
      const trimmedCity = city.trim();
      if (trimmedCity.length >= 3) {
        try {
          const results = await searchAddress(trimmedCity, { signal });
          if (results.length > 0) {
            setMapCenter([results[0].latitude, results[0].longitude]);
            setMapZoom(12);
            return;
          }
        } catch (err) {
          if (err.name === "AbortError") return;
        }
      }

      if (gamesWithCoords.length > 0) {
        setMapCenter(gamesWithCoords[0].coords);
        setMapZoom(12);
      }
    },
    [city, gamesWithCoords]
  );

  const requestUserLocation = useCallback(
    (isManual = false, signal = undefined) => {
      if (!isManual) {
        checkGeolocationPermission().then((state) => {
          if (state !== "granted") {
            if (state === "prompt") {
              setLocationStatus("Tap 'Locate me' to allow location access and center the map near you.");
            }
            fallbackToCityOrGame(signal);
            return;
          }
          setLocating(true);
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const nextPos = [pos.coords.latitude, pos.coords.longitude];
              setUserPosition(nextPos);
              setMapCenter(nextPos);
              setMapZoom(13);
              setLocationStatus("");
              setLocating(false);
            },
            () => {
              setLocating(false);
              fallbackToCityOrGame(signal);
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
          );
        });
        return;
      }

      setLocating(true);
      requestCurrentPosition({
        onDetecting: (msg) => setLocationStatus(msg),
        onSuccess: (pos) => {
          const nextPos = [pos.coords.latitude, pos.coords.longitude];
          setUserPosition(nextPos);
          setMapCenter(nextPos);
          setMapZoom(13);
          setLocationStatus("");
          setLocating(false);
        },
        onError: (msg) => {
          setLocating(false);
          setLocationStatus(msg);
          fallbackToCityOrGame(signal);
        },
      });
    },
    [fallbackToCityOrGame]
  );

  useEffect(() => {
    const controller = new AbortController();
    requestUserLocation(false, controller.signal);
    return () => controller.abort();
    // Run once on mount so the map opens centered on the user's location
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const missingCoordsCount = games.length - gamesWithCoords.length;

  return (
    <div className="games-map-wrapper">
      <div className="games-map-toolbar">
        <span className="games-map-summary">
          {games.length === 0
            ? "No open games match this filter."
            : gamesWithCoords.length === games.length
              ? `${gamesWithCoords.length} open ${gamesWithCoords.length === 1 ? "game" : "games"} on map`
              : `Showing ${gamesWithCoords.length} of ${games.length} open games with map pins`}
        </span>
        <button
          type="button"
          className="games-map-locate-btn"
          onClick={() => requestUserLocation(true)}
          disabled={locating}
        >
          {locating ? "Locating..." : "Locate me"}
        </button>
      </div>

      {locationStatus && <p className="games-map-status">{locationStatus}</p>}

      <div className="games-map-frame">
        <MapContainer
          center={mapCenter}
          zoom={mapZoom}
          scrollWheelZoom={true}
          style={{ height: "100%", width: "100%" }}
        >
          <TileLayer {...TILE_LAYER_PROPS} />
          <MapViewController center={mapCenter} zoom={mapZoom} />

          {userPosition && (
            <CircleMarker
              center={userPosition}
              radius={8}
              pathOptions={{
                color: "#ffffff",
                weight: 2.5,
                fillColor: "#2563eb",
                fillOpacity: 1,
              }}
            >
              <Popup>
                <div className="games-map-popup">
                  <strong>You are here</strong>
                </div>
              </Popup>
            </CircleMarker>
          )}

          {gamesWithCoords.map(({ game, coords }) => {
            const isHost = currentUserId !== null && game.host === currentUserId;
            const isJoined = Boolean(game.is_joined);
            const isPending = !isHost && game.join_status === "pending";
            return (
              <Marker key={game.id} position={coords}>
                <Popup>
                  <div className="games-map-popup">
                    <div className="games-map-popup-tags">
                      <span className="games-map-popup-sport">{game.sport}</span>
                      <span className="games-map-popup-status">{game.status}</span>
                    </div>
                    <strong className="games-map-popup-title">{game.title}</strong>
                    <div className="games-map-popup-meta">
                      <div>🕒 {formatGameTime(game.date_time)}</div>
                      <div>
                        📍 {game.venue_name}
                        {game.address ? ` · ${game.address}` : ""}
                      </div>
                      <div>
                        👥 {game.confirmed_players || 1}/{game.max_players} · {game.skill_level}
                      </div>
                      {game.host_summary && (
                        <div>
                          👤 Host: {game.host_summary.full_name || game.host_summary.username}
                          {game.host_summary.average_rating !== null && game.host_summary.average_rating !== undefined
                            ? ` · ★ ${Number(game.host_summary.average_rating).toFixed(1)} (${game.host_summary.ratings_count})`
                            : " · New"}
                        </div>
                      )}
                    </div>
                    <div className="games-map-popup-actions">
                      {onJoinGame && (
                        <button
                          type="button"
                          className={`games-map-popup-btn primary ${isJoined ? "joined" : ""}`}
                          onClick={() => onJoinGame(game.id)}
                          disabled={isJoined || isPending || joiningGameId === game.id}
                        >
                          {isHost
                            ? "Hosting"
                            : isJoined
                              ? "Joined"
                              : isPending
                                ? "Pending"
                                : joiningGameId === game.id
                                  ? "Requesting..."
                                  : "Request to Join"}
                        </button>
                      )}
                      {onSelectGame && (
                        <button
                          type="button"
                          className="games-map-popup-btn secondary"
                          onClick={() => onSelectGame(game.id)}
                        >
                          Players & Details
                        </button>
                      )}
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>
      </div>

      {games.length > 0 && missingCoordsCount > 0 && (
        <p className="games-map-hint">
          {missingCoordsCount} {missingCoordsCount === 1 ? "game does" : "games do"} not have map coordinates yet.
        </p>
      )}
    </div>
  );
}
