import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, getToken, saveSession } from "../../api";
import PrivacyTermsModal from "../../components/PrivacyTermsModal";
import CustomerSupportCard from "../../components/CustomerSupportCard";
import { FieldError, validateMandatoryFields } from "../../utils/formValidation";
import "./index.css";

function Login() {
  const location = useLocation();
  const navigate = useNavigate();
  const [isRegister, setIsRegister] = useState(() => location.state?.isRegister === true);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [isTermsOpen, setIsTermsOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (getToken()) {
      navigate("/dashboard", { replace: true });
    }
  }, [navigate]);

  const handlePhoneChange = (e) => {
    const raw = e.target.value.replace(/[^0-9]/g, "").slice(0, 10);
    setPhone(raw);
    if (fieldErrors.phone) setFieldErrors((prev) => ({ ...prev, phone: "" }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const requiredFields = isRegister
      ? { name, email, username, phone, password, confirmPassword }
      : { phone, password };
    const errors = validateMandatoryFields(requiredFields);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    if (isRegister && password !== confirmPassword) {
      setFieldErrors({ confirmPassword: "Passwords do not match." });
      return;
    }
    if (isRegister && !acceptedTerms) return;
    setFieldErrors({});

    if (phone.length < 10) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        // Registration flow
        const payload = {
          first_name: name.trim() || "Player",
          last_name: "",
          email: email.trim().toLowerCase(),
          username: username.trim() || `user_${phone}`,
          phone_number: phone,
          password: password,
        };
        const data = await api("/api/users/register/", {
          method: "POST",
          auth: false,
          body: payload,
        });
        navigate("/verify-email", {
          replace: true,
          state: {
            email: data.email || payload.email,
            verificationEmailSent: data.verification_email_sent,
          },
        });
      } else {
        // Login flow: identifier can be phone number or email
        const identifier = phone || email.trim();
        const data = await api("/api/users/login/", {
          method: "POST",
          auth: false,
          body: { identifier, password },
        });
        saveSession(data.token);
        navigate("/login-success", {
          replace: true,
          state: { needsOnboarding: Boolean(data.needs_onboarding) },
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="app-viewport auth-screen">
      <Link to="/welcome" className="auth-back">
        ← Back
      </Link>

      <div className="auth-header">
        <h1 className="auth-title">
          {isRegister ? "Create account" : "What's your number?"}
        </h1>
        <p className="auth-subtitle">
          {isRegister
            ? "Sign up with your phone number to find games and teammates near you."
            : "Enter your registered phone number or email to sign in."}
        </p>
      </div>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {isRegister && (
          <>
            <label className="auth-label">Full Name</label>
            <input
              type="text"
              className="auth-input"
              placeholder="Enter your full name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: "" }));
              }}
            />
            <FieldError message={fieldErrors.name} />

            <label className="auth-label">Email</label>
            <input
              type="email"
              className="auth-input"
              placeholder="aarav@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: "" }));
              }}
            />
            <FieldError message={fieldErrors.email} />

            <label className="auth-label">Username</label>
            <input
              type="text"
              className="auth-input"
              placeholder="aarav21"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                if (fieldErrors.username) setFieldErrors((prev) => ({ ...prev, username: "" }));
              }}
            />
            <FieldError message={fieldErrors.username} />
          </>
        )}

        <label className="auth-label">Phone number</label>
        <div className="phone-row">
          <div className="country-code">+91</div>
          <input
            id="ph"
            type="tel"
            inputMode="numeric"
            maxLength={10}
            placeholder="98765 43210"
            className="auth-input phone-input"
            value={phone}
            onChange={handlePhoneChange}
          />
        </div>
        <FieldError message={fieldErrors.phone} />

        <label className="auth-label">Password</label>
        <input
          type="password"
          className="auth-input"
          placeholder="Enter password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (fieldErrors.password || fieldErrors.confirmPassword) {
              setFieldErrors((prev) => ({
                ...prev,
                password: "",
                confirmPassword: "",
              }));
            }
          }}
          minLength={6}
        />
        <FieldError message={fieldErrors.password} />

        {isRegister && (
          <>
            <label className="auth-label" htmlFor="confirm-password">Confirm Password</label>
            <input
              id="confirm-password"
              type="password"
              className="auth-input"
              placeholder="Re-enter password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (fieldErrors.confirmPassword) {
                  setFieldErrors((prev) => ({ ...prev, confirmPassword: "" }));
                }
              }}
              minLength={6}
            />
            <FieldError message={fieldErrors.confirmPassword} />
          </>
        )}

        {isRegister && (
          <div className="auth-consent">
            <label htmlFor="accept-terms">
              <input
                id="accept-terms"
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
              />
              I accept the
            </label>
            <button
              type="button"
              className="auth-terms-link"
              onClick={() => setIsTermsOpen(true)}
            >
              Privacy Policy &amp; Terms and Conditions
            </button>
          </div>
        )}

        {error && <div className="auth-error">{error}</div>}

        <div className="auth-spacer"></div>

        <button
          type="submit"
          className="auth-submit-btn"
          disabled={submitting || (isRegister && !acceptedTerms)}
        >
          {submitting
            ? "Connecting..."
            : isRegister
            ? "Create Account"
            : "Log In"}
        </button>

        <div className="auth-toggle">
          {isRegister ? (
            <p>
              Already have an account?{" "}
              <button
                type="button"
                className="toggle-btn"
                onClick={() => {
                  setIsRegister(false);
                  setAcceptedTerms(false);
                  setError("");
                }}
              >
                Log in
              </button>
            </p>
          ) : (
            <p>
              New to Trivamvir?{" "}
              <button
                type="button"
                className="toggle-btn"
                onClick={() => {
                  setIsRegister(true);
                  setError("");
                }}
              >
                Create an account
              </button>
            </p>
          )}
        </div>

        {!isRegister && (
          <p className="auth-terms">
            By continuing you agree to the Terms of Use and Privacy Policy.
          </p>
        )}
        <CustomerSupportCard compact />
      </form>
      {isTermsOpen && <PrivacyTermsModal onClose={() => setIsTermsOpen(false)} />}
    </div>
  );
}

export default Login;
