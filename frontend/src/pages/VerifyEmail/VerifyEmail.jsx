import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api, getToken, saveSession } from "../../api";
import "../Login/index.css";

function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const token = (searchParams.get("token") || "").trim();
  const registrationEmailSent = location.state?.verificationEmailSent;
  const [email, setEmail] = useState(
    location.state?.email || searchParams.get("email") || ""
  );
  const [code, setCode] = useState("");
  const [status, setStatus] = useState(token ? "verifying" : "idle");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [resending, setResending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resendMessage, setResendMessage] = useState("");
  const [resendError, setResendError] = useState("");

  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;

    async function verifyLink() {
      try {
        const data = await api("/api/users/verify-email/", {
          method: "POST",
          auth: false,
          body: { token },
        });
        if (!cancelled) {
          setStatus("success");
          setMessage(data.message || "Email verified successfully.");
        }
      } catch (err) {
        if (!cancelled) {
          setStatus("error");
          setMessage(err.message || "Verification link is invalid or expired.");
        }
      }
    }

    verifyLink();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleVerify = async (e) => {
    e.preventDefault();
    setError("");
    if (!email.trim()) {
      setError("Enter the email address used to create your account.");
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit code from your email.");
      return;
    }

    setSubmitting(true);
    try {
      const data = await api("/api/users/verify-email/", {
        method: "POST",
        auth: false,
        body: { email: email.trim().toLowerCase(), code },
      });
      saveSession(data.token);
      navigate("/login-success", {
        replace: true,
        state: { needsOnboarding: Boolean(data.needs_onboarding) },
      });
    } catch (err) {
      setError(err.message || "Could not verify this code.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setResendMessage("");
    setResendError("");
    if (!email.trim()) {
      setResendError("Enter the account email address first.");
      return;
    }

    setResending(true);
    try {
      const data = await api("/api/users/resend-verification/", {
        method: "POST",
        auth: Boolean(getToken()),
        body: { email: email.trim().toLowerCase() },
      });
      setResendMessage(data.message || "If this account needs verification, a new code will be sent.");
    } catch (err) {
      setResendError(err.message || "Could not resend the verification code.");
    } finally {
      setResending(false);
    }
  };

  const hasSession = Boolean(getToken());

  return (
    <div className="app-viewport auth-screen">
      <Link to={hasSession ? "/dashboard" : "/login"} className="auth-back">
        ← Back
      </Link>

      <div className="auth-header">
        <h1 className="auth-title">
          {status === "verifying"
            ? "Verifying email..."
            : status === "success"
              ? "Email verified"
              : status === "error"
                ? "Email verification"
              : "Check your email"}
        </h1>
        <p className="auth-subtitle">
          {status === "verifying"
            ? "Please wait while we verify your email address."
            : status === "success"
              ? message
              : status === "error"
                ? message
                : registrationEmailSent === false
                  ? `We could not send a code to ${email || "your email address"}. Try sending it again below.`
                  : `Enter the 6-digit verification code sent to ${email || "your email address"} to finish creating your account.`}
        </p>
        {!token && status !== "success" && (
          <p className="auth-subtitle">
            If the email is not in your inbox, check your spam or junk folder.
          </p>
        )}
      </div>

      {status === "success" ? (
        <div className="auth-form">
          <button
            type="button"
            className="auth-submit-btn"
            onClick={() => navigate("/login", { replace: true })}
          >
            Continue to Log In
          </button>
        </div>
      ) : status === "verifying" ? null : (
        <form className="auth-form" onSubmit={handleVerify} noValidate>
          <label className="auth-label" htmlFor="verification-email">
            Email address
          </label>
          <input
            id="verification-email"
            type="email"
            className="auth-input"
            autoComplete="email"
            placeholder="aarav@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <label className="auth-label" htmlFor="verification-code">
            Verification code
          </label>
          <input
            id="verification-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            pattern="[0-9]{6}"
            className="auth-input"
            placeholder="123456"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            required
          />

          {error && <div className="auth-error">{error}</div>}
          {resendMessage && <p className="auth-subtitle">{resendMessage}</p>}
          {resendError && <div className="auth-error">{resendError}</div>}

          <button type="submit" className="auth-submit-btn" disabled={submitting}>
            {submitting ? "Verifying..." : "Verify Email"}
          </button>
          <button
            type="button"
            className="toggle-btn"
            onClick={handleResend}
            disabled={resending}
          >
            {resending ? "Sending..." : "Resend verification code"}
          </button>
        </form>
      )}
    </div>
  );
}

export default VerifyEmail;
