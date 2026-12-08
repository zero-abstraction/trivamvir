const NOMINATIM_BASE = "https://nominatim.openstreetmap.org";
const MIN_REQUEST_INTERVAL_MS = 1050;

const searchCache = new Map();
const reverseCache = new Map();
const reverseCityCache = new Map();
let lastRequestAt = 0;

async function waitForRateLimit() {
  const now = Date.now();
  const elapsed = now - lastRequestAt;
  if (elapsed < MIN_REQUEST_INTERVAL_MS) {
    await new Promise((resolve) => setTimeout(resolve, MIN_REQUEST_INTERVAL_MS - elapsed));
  }
  lastRequestAt = Date.now();
}

async function fetchNominatim(path, { signal } = {}) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new Error("You appear to be offline. Enter the address manually.");
  }

  await waitForRateLimit();

  let response;
  try {
    response = await fetch(`${NOMINATIM_BASE}${path}`, {
      signal,
      headers: {
        Accept: "application/json",
      },
    });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new Error("Unable to reach address lookup service. You can still type the address and drop a pin.");
  }

  if (response.status === 429) {
    throw new Error("Address search is temporarily rate-limited. Please wait a moment and try again.");
  }
  if (!response.ok) {
    throw new Error("Address lookup failed. Please try again or drop a pin on the map.");
  }

  return response.json();
}

export async function searchAddress(query, { signal } = {}) {
  const normalized = query.trim().toLowerCase();
  if (normalized.length < 3) return [];
  if (searchCache.has(normalized)) {
    return searchCache.get(normalized);
  }

  const params = new URLSearchParams({
    q: query.trim(),
    format: "jsonv2",
    addressdetails: "1",
    limit: "5",
  });

  const data = await fetchNominatim(`/search?${params.toString()}`, { signal });
  const results = (Array.isArray(data) ? data : []).map((item) => ({
    id: String(item.place_id),
    label: item.display_name,
    // Nominatim returns lat/lon as strings; convert to plain numbers for Leaflet [lat, lng]
    latitude: Number(item.lat),
    longitude: Number(item.lon),
  }));

  searchCache.set(normalized, results);
  return results;
}

export async function reverseGeocode(latitude, longitude, { signal } = {}) {
  const key = `${Number(latitude).toFixed(5)},${Number(longitude).toFixed(5)}`;
  if (reverseCache.has(key)) {
    return reverseCache.get(key);
  }

  const params = new URLSearchParams({
    lat: String(latitude),
    lon: String(longitude),
    format: "jsonv2",
  });

  const data = await fetchNominatim(`/reverse?${params.toString()}`, { signal });
  const label = data?.display_name || "";
  if (label) {
    reverseCache.set(key, label);
  }
  return label;
}

export async function reverseGeocodeCity(latitude, longitude, { signal } = {}) {
  const key = `${Number(latitude).toFixed(4)},${Number(longitude).toFixed(4)}`;
  if (reverseCityCache.has(key)) {
    return reverseCityCache.get(key);
  }

  const params = new URLSearchParams({
    lat: String(latitude),
    lon: String(longitude),
    format: "jsonv2",
    addressdetails: "1",
  });

  const data = await fetchNominatim(`/reverse?${params.toString()}`, { signal });
  const addr = data?.address || {};
  const place =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.municipality ||
    addr.suburb ||
    addr.state_district ||
    addr.county ||
    addr.state ||
    "";
  const label = place || (data?.display_name ? data.display_name.split(",")[0].trim() : "");
  if (label) {
    reverseCityCache.set(key, label);
  }
  return label;
}
