import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, getToken } from "../../api";
import "../Login/index.css";

function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = (searchParams.get("token") || "").trim();
  const loggedIn = Boolean(getToken());

  const [status, setStatus] = useState(token ? "verifying" : "missing");
  const [message, setMessage] = useState(
    token ? "Verifying your email address..." : "No verification token found in this link."
  );
  const [alreadyVerified, setAlreadyVerified] = useState(false);

  const [resendEmail, setResendEmail] = useState("");
  const [resendStatus, setResendStatus] = useState("");
  const [resendError, setResendError] = useState("");
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    async function verifyToken() {
      setStatus("verifying");
      try {
        const data = await api("/api/users/verify-email/", {
          method: "POST",
          auth: false,
          body: { token },
        });
        if (cancelled) return;
        setStatus("success");
        setMessage(data.message || "Email verified successfully.");
      } catch (err) {
        if (cancelled) return;
        setStatus("error");
        setMessage(err.message || "Verification link is invalid or expired.");
        if (err.data?.already_verified) {
          setAlreadyVerified(true);
        }
      }
    }

    verifyToken();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleResend = async (e) => {
    e.preventDefault();
    setResendStatus("");
    setResendError("");
    if (!loggedIn && !resendEmail.trim()) {
      setResendError("Enter your account email address.");
      return;
    }

    setResending(true);
    try {
      const data = await api("/api/users/resend-verification/", {
        method: "POST",
        auth: loggedIn,
        body: loggedIn ? {} : { email: resendEmail.trim().toLowerCase() },
      });
      setResendStatus(data.message || "Verification link sent.");
    } catch (err) {
      setResendError(err.message || "Could not resend verification email.");
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="app-viewport auth-screen">
      <Link to={loggedIn ? "/dashboard" : "/login"} className="auth-back">
        ← Back
      </Link>

      <div className="auth-header">
        <h1 className="auth-title">
          {status === "success" || alreadyVerified
            ? "Email verified"
            : status === "verifying"
              ? "Verifying email..."
              : "Email verification"}
        </h1>
        <p className="auth-subtitle">{message}</p>
      </div>

      {status === "success" || alreadyVerified ? (
        <div className="auth-form">
          <button
            type="button"
            className="auth-submit-btn"
            onClick={() => navigate(loggedIn ? "/dashboard" : "/login", { replace: true })}
          >
            {loggedIn ? "Go to Dashboard" : "Continue to Log In"}
          </button>
        </div>
      ) : (
        status !== "verifying" && (
          <form className="auth-form" onSubmit={handleResend} noValidate>
            {!loggedIn && (
              <>
                <label className="auth-label" htmlFor="resend-email">
                  Account Email
                </label>
                <input
                  id="resend-email"
                  type="email"
                  className="auth-input"
                  placeholder="aarav@example.com"
                  value={resendEmail}
                  onChange={(e) => setResendEmail(e.target.value)}
                />
              </>
            )}

            {resendStatus && <p className="auth-subtitle">{resendStatus}</p>}
            {resendError && <div className="auth-error">{resendError}</div>}

            <button type="submit" className="auth-submit-btn" disabled={resending}>
              {resending ? "Sending..." : "Resend Verification Email"}
            </button>
          </form>
        )
      )}
    </div>
  );
}

export default VerifyEmail;
