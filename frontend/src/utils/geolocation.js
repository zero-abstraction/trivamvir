export async function checkGeolocationPermission() {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return "unsupported";
  }
  if (typeof window !== "undefined" && window.isSecureContext === false) {
    return "insecure";
  }
  if (!navigator.permissions?.query) {
    return "unknown";
  }
  try {
    const status = await navigator.permissions.query({ name: "geolocation" });
    return status?.state || "unknown";
  } catch {
    return "unknown";
  }
}

export async function getGeolocationErrorMessage(err) {
  if (typeof window !== "undefined" && window.isSecureContext === false) {
    return "Live browser location requires HTTPS (or localhost). Please search an address or click the map to pin your location.";
  }

  if (err && err.code === err.PERMISSION_DENIED) {
    const state = await checkGeolocationPermission();
    if (state === "denied") {
      return "Location access is blocked in your browser site settings. Click the icon beside the address bar to allow Location, then try again.";
    }
    return "Location permission wasn't granted yet. Click the button again and choose Allow when your browser asks.";
  }

  if (err && err.code === err.TIMEOUT) {
    return "Location request timed out. Please try again and click Allow when your browser prompts for location access.";
  }

  return "Could not determine your current location right now. Please search an address or click the map to pin.";
}

export function requestCurrentPosition({
  onDetecting,
  onSuccess,
  onError,
  timeout = 20000,
  maximumAge = 60000,
}) {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    onError?.("Geolocation is not supported by your browser.");
    return;
  }

  if (typeof window !== "undefined" && window.isSecureContext === false) {
    onError?.(
      "Live browser location requires HTTPS (or localhost). Please search an address or click the map to pin your location."
    );
    return;
  }

  onDetecting?.("Waiting for location access — click Allow if your browser prompts you...");

  // Call getCurrentPosition synchronously within the user click so browsers show the prompt reliably.
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      onSuccess?.(pos);
    },
    async (err) => {
      const message = await getGeolocationErrorMessage(err);
      onError?.(message, err);
    },
    { enableHighAccuracy: true, timeout, maximumAge }
  );
}
