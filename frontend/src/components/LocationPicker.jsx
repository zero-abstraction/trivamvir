import { useEffect, useRef, useState } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { DEFAULT_CENTER, DEFAULT_ZOOM } from "./leafletSetup";
import { reverseGeocode, searchAddress } from "../services/geocoding";
import "./LocationPicker.css";

function MapController({ center, zoom }) {
  const map = useMap();

  useEffect(() => {
    map.invalidateSize();
  }, [map]);

  useEffect(() => {
    if (center) {
      map.setView(center, zoom ?? map.getZoom(), { animate: true });
    }
  }, [map, center, zoom]);

  return null;
}

function ClickToPin({ onPick }) {
  useMapEvents({
    click(event) {
      // Leaflet event.latlng uses [latitude, longitude]
      onPick(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

export default function LocationPicker({
  addressText,
  onAddressTextChange,
  latitude,
  longitude,
  onLocationChange,
  error = "",
}) {
  const hasPin = typeof latitude === "number" && typeof longitude === "number";
  const [mapCenter, setMapCenter] = useState(
    hasPin ? [latitude, longitude] : DEFAULT_CENTER
  );
  const [mapZoom, setMapZoom] = useState(hasPin ? 15 : DEFAULT_ZOOM);
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [searching, setSearching] = useState(false);
  const [geoStatus, setGeoStatus] = useState("");
  const [suggestedAddress, setSuggestedAddress] = useState("");
  const reverseAbortRef = useRef(null);

  // Try centering on user's current location on mount when no pin is set yet
  useEffect(() => {
    if (hasPin || typeof navigator === "undefined" || !navigator.geolocation) {
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMapCenter([pos.coords.latitude, pos.coords.longitude]);
        setMapZoom(13);
      },
      () => {
        // Keep default Delhi NCR center if denied or unavailable
      },
      { timeout: 4000 }
    );
  }, [hasPin]);

  // Debounced (>= 550ms) Nominatim address search
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      setSearching(false);
      return undefined;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      setGeoStatus("");
      try {
        const results = await searchAddress(trimmed, { signal: controller.signal });
        setSuggestions(results);
        if (results.length === 0) {
          setGeoStatus("No matching places found. Try clicking on the map to drop a pin.");
        }
      } catch (err) {
        if (err.name !== "AbortError") {
          setGeoStatus(err.message);
        }
      } finally {
        setSearching(false);
      }
    }, 550);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const handlePinSelected = async (lat, lng, explicitLabel = "") => {
    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));
    onLocationChange({ latitude: roundedLat, longitude: roundedLng });
    setMapCenter([roundedLat, roundedLng]);
    setMapZoom(15);

    if (explicitLabel) {
      if (!addressText.trim()) {
        onAddressTextChange(explicitLabel);
        setSuggestedAddress("");
      } else {
        setSuggestedAddress(explicitLabel);
      }
      return;
    }

    if (reverseAbortRef.current) {
      reverseAbortRef.current.abort();
    }
    const controller = new AbortController();
    reverseAbortRef.current = controller;

    try {
      const label = await reverseGeocode(roundedLat, roundedLng, {
        signal: controller.signal,
      });
      if (label) {
        setSuggestedAddress(label);
      }
    } catch (err) {
      if (err.name !== "AbortError") {
        setGeoStatus(err.message);
      }
    }
  };

  const handleUseCurrentLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoStatus("Geolocation is not supported by your browser.");
      return;
    }
    setGeoStatus("Detecting your current location...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoStatus("");
        handlePinSelected(pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGeoStatus("Location permission denied. Search an address or click the map to pin.");
        } else {
          setGeoStatus("Could not determine your current location. Please pin on the map.");
        }
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div className="location-picker">
      <div className="location-picker-toolbar">
        <input
          type="search"
          className="auth-input"
          placeholder="Search landmark or address on map..."
          aria-label="Search map address"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <button
          type="button"
          className="btn-secondary"
          onClick={handleUseCurrentLocation}
        >
          Use my current location
        </button>
      </div>

      {searching && <p className="panel-hint">Searching addresses...</p>}

      {suggestions.length > 0 && (
        <ul className="location-suggestions" role="listbox" aria-label="Address suggestions">
          {suggestions.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                className="location-suggestion-btn"
                onClick={() => {
                  setSuggestions([]);
                  setSearchQuery(item.label);
                  handlePinSelected(item.latitude, item.longitude, item.label);
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}

      {suggestedAddress && (
        <div className="location-suggestion-banner">
          <span>Pinned address: {suggestedAddress}</span>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              onAddressTextChange(suggestedAddress);
              setSuggestedAddress("");
            }}
          >
            Use this address
          </button>
        </div>
      )}

      <div className="location-map-frame" style={{ height: "300px", width: "100%" }}>
        <MapContainer
          center={mapCenter}
          zoom={mapZoom}
          scrollWheelZoom={false}
          style={{ height: "100%", width: "100%", borderRadius: "10px" }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapController center={mapCenter} zoom={mapZoom} />
          <ClickToPin onPick={(lat, lng) => handlePinSelected(lat, lng)} />
          {hasPin && (
            <Marker
              position={[latitude, longitude]}
              draggable
              eventHandlers={{
                dragend(event) {
                  const pos = event.target.getLatLng();
                  handlePinSelected(pos.lat, pos.lng);
                },
              }}
            />
          )}
        </MapContainer>
      </div>

      {hasPin ? (
        <div className="location-coords-row panel-hint">
          <span>Drag pin</span>
          <span>{`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`}</span>
        </div>
      ) : (
        <p className="panel-hint">
          Click anywhere on the map or search an address to drop a pin.
        </p>
      )}

      {geoStatus && <p className="panel-hint">{geoStatus}</p>}
      {error && <p className="panel-error" role="alert">{error}</p>}
    </div>
  );
}
