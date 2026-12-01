import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, getToken, profileNeedsOnboarding } from "../../api";
import "./index.css";

function LoginSuccess() {
  const navigate = useNavigate();
  const location = useLocation();
  const [destination, setDestination] = useState(null);
  const [countdown, setCountdown] = useState(2);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function resolveDestination() {
      if (!getToken()) {
        navigate("/login", { replace: true });
        return;
      }

      if (location.state?.needsOnboarding === true) {
        setDestination("/onboarding");
        return;
      }

      try {
        const [account, profile] = await Promise.all([
          api("/api/users/me/"),
          api("/api/profiles/me/"),
        ]);
        if (!cancelled) {
          if (account.is_staff) {
            setDestination("/portal/admin");
            return;
          }
          if (profileNeedsOnboarding(profile)) {
            setDestination("/onboarding");
            return;
          }

          const [organizerResult, venuesResult] = await Promise.allSettled([
            api("/api/organizers/me/"),
            api("/api/venues/?mine=1"),
          ]);
          if (cancelled) return;

          if (organizerResult.status === "fulfilled") {
            setDestination("/portal/organizer");
          } else if (organizerResult.reason.status !== 404) {
            setError(organizerResult.reason.message);
            setDestination("/dashboard");
          } else if (venuesResult.status === "fulfilled" && venuesResult.value.length > 0) {
            setDestination("/portal/venue-owner");
          } else {
            if (venuesResult.status === "rejected") {
              setError(venuesResult.reason.message);
            }
            setDestination("/dashboard");
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Failed to load profile");
          setDestination("/login");
        }
      }
    }

    resolveDestination();
    return () => {
      cancelled = true;
    };
  }, [location.state, navigate]);

  useEffect(() => {
    if (!destination) return;

    if (countdown <= 0) {
      navigate(destination, { replace: true });
      return;
    }

    const timer = setTimeout(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);

    return () => clearTimeout(timer);
  }, [destination, countdown, navigate]);

  return (
    <div className="app-viewport success-screen">
      <div className="success-card">
        <div className="success-icon-wrap">
          <svg className="success-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor">
            <polyline points="20 6 9 17 4 12" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>

        <h1 className="success-title">Login successful</h1>

        <p className="success-desc">
          {destination === "/onboarding"
            ? "Your player profile needs your name and city. Let's finish your onboarding."
            : destination === "/dashboard"
            ? "Your profile is ready. Connecting you to games and players near you."
            : "Checking your account status..."}
        </p>

        {error && <div className="success-error">{error}</div>}

        <div className="success-redirect-badge">
          Redirecting in {countdown}s
        </div>

        <button
          type="button"
          className="btn-primary success-btn"
          disabled={!destination}
          onClick={() => navigate(destination, { replace: true })}
        >
          {destination === "/onboarding"
            ? "Continue to Onboarding"
            : "Open Dashboard"}
        </button>
      </div>
    </div>
  );
}

export default LoginSuccess;
