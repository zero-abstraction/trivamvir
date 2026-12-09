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
        const profile = await api("/api/profiles/me/");
        if (!cancelled) {
          if (profileNeedsOnboarding(profile)) {
            setDestination("/onboarding");
            return;
          }

          setDestination("/dashboard");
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

        {location.state?.registeredEmail && (
          <p className="success-desc" style={{ marginTop: 8, fontSize: "0.92rem" }}>
            {location.state.verificationEmailSent
              ? `Verification link sent to ${location.state.registeredEmail}. Please check your inbox.`
              : `Account created for ${location.state.registeredEmail}. You can request a verification link from your Profile tab.`}
          </p>
        )}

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
