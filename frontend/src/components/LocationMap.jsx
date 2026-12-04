import { useEffect } from "react";
import { MapContainer, Marker, TileLayer, useMap } from "react-leaflet";
import "./leafletSetup";

function InvalidateOnVisible({ center }) {
  const map = useMap();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 50);
    return () => window.clearTimeout(timer);
  }, [map, center]);

  return null;
}

export default function LocationMap({ latitude, longitude, addressText }) {
  const hasCoordinates =
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    !Number.isNaN(latitude) &&
    !Number.isNaN(longitude);

  if (!hasCoordinates) {
    return (
      <div className="location-map-fallback">
        <p className="panel-copy">{addressText}</p>
        <p className="panel-hint">Map not available for this match</p>
      </div>
    );
  }

  // Leaflet expects [latitude, longitude]
  const position = [latitude, longitude];
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    `${latitude},${longitude}`
  )}`;

  return (
    <div className="location-map-readonly">
      <div className="location-map-header">
        <p className="panel-copy">{addressText}</p>
        <a
          className="btn-secondary"
          href={directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Get directions in Google Maps"
        >
          Get directions
        </a>
      </div>
      <div className="location-map-frame" style={{ height: "280px", width: "100%" }}>
        <MapContainer
          center={position}
          zoom={15}
          scrollWheelZoom={false}
          style={{ height: "100%", width: "100%", borderRadius: "10px" }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <InvalidateOnVisible center={position} />
          <Marker position={position} draggable={false} />
        </MapContainer>
      </div>
    </div>
  );
}
