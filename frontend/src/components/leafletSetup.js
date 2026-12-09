import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

// Fix default Leaflet marker icon paths when bundled with Vite.
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

export const DEFAULT_CENTER = [28.6139, 77.209]; // Delhi NCR [latitude, longitude]
export const DEFAULT_ZOOM = 11;

export const MAP_TILE_URL =
  import.meta.env.VITE_MAP_TILE_URL ||
  "https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png";

export const MAP_TILE_ATTRIBUTION =
  import.meta.env.VITE_MAP_TILE_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, Tiles style by <a href="https://www.hotosm.org/" target="_blank" rel="noreferrer">Humanitarian OpenStreetMap Team</a> hosted by <a href="https://openstreetmap.fr/" target="_blank" rel="noreferrer">OpenStreetMap France</a>';

export const MAP_TILE_SUBDOMAINS =
  import.meta.env.VITE_MAP_TILE_SUBDOMAINS || "abc";

export const TILE_LAYER_PROPS = {
  url: MAP_TILE_URL,
  attribution: MAP_TILE_ATTRIBUTION,
  maxNativeZoom: 19,
  maxZoom: 20,
  ...(MAP_TILE_URL.includes("{s}") ? { subdomains: MAP_TILE_SUBDOMAINS } : {}),
};
