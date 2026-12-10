import { useEffect, useState } from "react";
import { api } from "../../api";
import { FieldError, validateMandatoryFields } from "../../utils/formValidation";
import { useAutoRefresh } from "../../utils/useAutoRefresh";

const listFrom = (data) => (
  Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : []
);

function PanelBack({ onBack }) {
  return (
    <button type="button" className="btn-secondary panel-back" onClick={onBack}>
      ← Back to Discover
    </button>
  );
}

export function RatingsPanel({ games, onBack }) {
  const [received, setReceived] = useState([]);
  const [given, setGiven] = useState([]);
  const [form, setForm] = useState({
    game: games[0]?.id ? String(games[0].id) : "",
    reviewed_player: "",
    rating: "5",
    comment: "",
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadRatings = async () => {
    const [recData, givData] = await Promise.all([api("/api/ratings/received/"), api("/api/ratings/given/")]);
    setReceived(listFrom(recData));
    setGiven(listFrom(givData));
  };

  useEffect(() => {
    let cancelled = false;
    Promise.all([api("/api/ratings/received/"), api("/api/ratings/given/")])
      .then(([recData, givData]) => {
        if (cancelled) return;
        setReceived(listFrom(recData));
        setGiven(listFrom(givData));
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useAutoRefresh(loadRatings);

  const submitRating = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    const errors = validateMandatoryFields({
      game: form.game,
      reviewed_player: form.reviewed_player,
    });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    try {
      const created = await api("/api/ratings/submit/", {
        method: "POST",
        body: {
          game: Number(form.game),
          reviewed_player: Number(form.reviewed_player),
          rating: Number(form.rating),
          comment: form.comment.trim(),
        },
      });
      setGiven((curr) => [created, ...curr]);
      setForm((curr) => ({ ...curr, reviewed_player: "", comment: "" }));
      setSuccess("Rating submitted.");
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="dashboard-panel">
      <PanelBack onBack={onBack} />
      <h2 className="section-title">Post-game ratings</h2>
      <form className="panel-form panel-form-stacked" onSubmit={submitRating} noValidate>
        <label className="panel-label">Game</label>
        <select
          className="auth-input"
          value={form.game}
          onChange={(e) => {
            setForm({ ...form, game: e.target.value });
            if (fieldErrors.game) setFieldErrors((prev) => ({ ...prev, game: "" }));
          }}
        >
          <option value="">Select a game</option>
          {games.map((g) => (
            <option key={g.id} value={g.id}>#{g.id} · {g.title}</option>
          ))}
        </select>
        <FieldError message={fieldErrors.game} />
        <input
          type="number"
          min="1"
          className="auth-input"
          placeholder="Player user ID"
          value={form.reviewed_player}
          onChange={(e) => {
            setForm({ ...form, reviewed_player: e.target.value });
            if (fieldErrors.reviewed_player) {
              setFieldErrors((prev) => ({ ...prev, reviewed_player: "" }));
            }
          }}
        />
        <FieldError message={fieldErrors.reviewed_player} />
        <select
          className="auth-input"
          value={form.rating}
          onChange={(e) => setForm({ ...form, rating: e.target.value })}
        >
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>{n} ★</option>
          ))}
        </select>
        <input
          type="text"
          className="auth-input"
          placeholder="Feedback comment (optional)"
          value={form.comment}
          onChange={(e) => setForm({ ...form, comment: e.target.value })}
        />
        <button type="submit" className="btn-primary">Submit rating</button>
      </form>
      {success && <p className="panel-hint">{success}</p>}
      {error && <p className="panel-error" role="alert">{error}</p>}
      <h3 className="section-title">Ratings received ({received.length})</h3>
      {received.length === 0 && <p className="panel-empty">No ratings received yet.</p>}
      {received.map((r) => (
        <article className="game-card" key={r.id}>
          <div className="game-card-top">
            <strong>{r.rating} ★</strong>
            <span className="level-badge">Game #{r.game}</span>
          </div>
          {r.comment && <p className="panel-copy">{r.comment}</p>}
        </article>
      ))}
      <h3 className="section-title">Ratings given ({given.length})</h3>
      {given.map((r) => (
        <article className="game-card" key={r.id}>
          <div className="game-card-top">
            <strong>{r.rating} ★</strong>
            <span className="level-badge">Player #{r.reviewed_player}</span>
          </div>
          {r.comment && <p className="panel-copy">{r.comment}</p>}
        </article>
      ))}
    </section>
  );
}

export function HistoryPanel({ participations, games, onSelect, onBack }) {
  const pastOrAll = participations.length > 0
    ? participations.map((p) => ({ status: p.status, game: p.game_details })).filter((x) => x.game)
    : games.map((g) => ({ status: g.status, game: g }));

  return (
    <section className="dashboard-panel">
      <PanelBack onBack={onBack} />
      <h2 className="section-title">Game history</h2>
      {pastOrAll.length === 0 && <p className="panel-empty">No game history recorded yet.</p>}
      <div className="games-list">
        {pastOrAll.map(({ status, game }) => (
          <article className="game-card" key={`${status}-${game.id}`}>
            <div className="game-card-top">
              <span className="sport-tag">{game.sport}</span>
              <span className="level-badge">{status}</span>
            </div>
            <h3 className="game-card-title">{game.title}</h3>
            <p className="panel-copy">
              {new Date(game.date_time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} · {game.venue_name}
            </p>
            <button type="button" className="btn-secondary" onClick={() => onSelect(game)}>
              Open game details
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

export function AccountSettingsPanel({ user, profile, onUpdated, onBack }) {
  const [form, setForm] = useState({
    first_name: user?.first_name || "",
    last_name: user?.last_name || "",
    username: user?.username || "",
    phone_number: user?.phone_number || "",
    city: profile?.city || "",
    bio: profile?.bio || "",
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const handleSave = async (e) => {
    e.preventDefault();
    const errors = validateMandatoryFields({ username: form.username });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const [updatedUser, updatedProfile] = await Promise.all([
        api("/api/users/me/", {
          method: "PATCH",
          body: {
            first_name: form.first_name.trim(),
            last_name: form.last_name.trim(),
            username: form.username.trim(),
            phone_number: form.phone_number.trim(),
          },
        }),
        api("/api/profiles/me/", {
          method: "PATCH",
          body: {
            city: form.city.trim(),
            bio: form.bio.trim(),
          },
        }),
      ]);
      onUpdated(updatedUser, updatedProfile);
      setMessage("Account settings saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="dashboard-panel">
      <PanelBack onBack={onBack} />
      <h2 className="section-title">Account settings</h2>
      <form className="panel-form panel-form-stacked" onSubmit={handleSave} noValidate>
        <label className="panel-label" htmlFor="account-first-name">First name</label>
        <input id="account-first-name" className="auth-input" placeholder="First name" value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} />
        <label className="panel-label" htmlFor="account-last-name">Last name</label>
        <input id="account-last-name" className="auth-input" placeholder="Last name" value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} />
        <label className="panel-label" htmlFor="account-username">Username</label>
        <input id="account-username" className="auth-input" placeholder="Username" value={form.username} onChange={(e) => { setForm({ ...form, username: e.target.value }); if (fieldErrors.username) setFieldErrors((prev) => ({ ...prev, username: "" })); }} />
        <FieldError message={fieldErrors.username} />
        <label className="panel-label" htmlFor="account-phone-number">Phone number</label>
        <input id="account-phone-number" className="auth-input" placeholder="Phone number" value={form.phone_number} onChange={(e) => setForm({ ...form, phone_number: e.target.value })} />
        <label className="panel-label" htmlFor="account-city">City</label>
        <input id="account-city" className="auth-input" placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        <label className="panel-label" htmlFor="account-bio">Bio</label>
        <textarea id="account-bio" className="auth-input" placeholder="Bio" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? "Saving..." : "Save account settings"}
        </button>
      </form>
      {message && <p className="panel-hint">{message}</p>}
      {error && <p className="panel-error" role="alert">{error}</p>}
    </section>
  );
}

export function VerificationPanel({ onBack }) {
  const [verification, setVerification] = useState(null);
  const [phone, setPhone] = useState("");
  const [accountUser, setAccountUser] = useState(null);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [phoneError, setPhoneError] = useState("");

  useEffect(() => {
    Promise.all([
      api("/api/verification/me/"),
      api("/api/users/me/").catch(() => null),
    ])
      .then(([data, userData]) => {
        setVerification(data);
        setPhone(data?.phone_number || "");
        if (userData) setAccountUser(userData);
      })
      .catch((err) => setError(err.message));
  }, []);

  const resendEmailVerification = async () => {
    setError("");
    setMessage("");
    setResendingEmail(true);
    try {
      const res = await api("/api/users/resend-verification/", {
        method: "POST",
        body: {},
      });
      setMessage(res.message || "Verification email sent.");
      if (res.is_email_verified) {
        setAccountUser((prev) => (prev ? { ...prev, is_email_verified: true } : prev));
      }
    } catch (err) {
      setError(err.message || "Could not send verification email.");
    } finally {
      setResendingEmail(false);
    }
  };

  const submitVerification = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");
    const errors = validateMandatoryFields({ phone });
    if (errors.phone) {
      setPhoneError(errors.phone);
      return;
    }
    setPhoneError("");
    try {
      const updated = await api("/api/verification/me/", {
        method: "PATCH",
        body: {
          phone_number: phone.trim(),
          submit_identity: true,
          selfie_submitted: true,
        },
      });
      setVerification(updated);
      setMessage("Verification request submitted.");
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="dashboard-panel">
      <PanelBack onBack={onBack} />
      <h2 className="section-title">Player verification</h2>
      <div className="modal-info">
        <div className="info-row">
          <span>Email verified</span>
          <strong>{accountUser?.is_email_verified ? "Yes" : "No"}</strong>
        </div>
        <div className="info-row">
          <span>Identity status</span>
          <strong>{verification?.identity_status || "not_started"}</strong>
        </div>
        <div className="info-row">
          <span>Phone verified</span>
          <strong>{verification?.is_phone_verified ? "Yes" : "No"}</strong>
        </div>
        <div className="info-row">
          <span>Document & selfie</span>
          <strong>{verification?.identity_document_submitted ? "Submitted" : "Not submitted"}</strong>
        </div>
      </div>
      {accountUser && !accountUser.is_email_verified && (
        <div style={{ marginBottom: 12 }}>
          <button
            type="button"
            className="btn-secondary"
            disabled={resendingEmail}
            onClick={resendEmailVerification}
          >
            {resendingEmail ? "Sending..." : `Send verification link to ${accountUser.email}`}
          </button>
        </div>
      )}
      <form className="panel-form panel-form-stacked" onSubmit={submitVerification} noValidate>
        <input
          type="tel"
          className="auth-input"
          placeholder="Verification phone number"
          value={phone}
          onChange={(e) => {
            setPhone(e.target.value);
            if (phoneError) setPhoneError("");
          }}
        />
        <FieldError message={phoneError} />
        <button type="submit" className="btn-primary">Submit verification</button>
      </form>
      {message && <p className="panel-hint">{message}</p>}
      {error && <p className="panel-error" role="alert">{error}</p>}
    </section>
  );
}

const PROFILE_THEMES = [
  { value: "default", label: "Classic" },
  { value: "court", label: "Court" },
  { value: "sunset", label: "Sunset" },
  { value: "midnight", label: "Midnight" },
];

const CUSTOM_PROFILE_BADGES = [
  "Weekend Warrior",
  "Early Bird",
  "Team Player",
  "Court Regular",
  "Sports Explorer",
];

const PLUS_FEATURES = [
  "Skill-level, time-slot, and distance filters",
  "Preferred sports and group preferences",
  "Recurring weekly game schedules",
  "Custom profile themes, sections, and sports interests",
  "Custom community badges (separate from verification)",
];

const RAZORPAY_CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

let razorpayScriptPromise = null;

function loadRazorpayCheckout() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Razorpay Checkout is only available in the browser."));
  }
  if (window.Razorpay) {
    return Promise.resolve(window.Razorpay);
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }
  razorpayScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${RAZORPAY_CHECKOUT_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(window.Razorpay), { once: true });
      existing.addEventListener("error", () => {
        razorpayScriptPromise = null;
        reject(new Error("Could not load Razorpay Checkout. Check your connection or ad blocker."));
      }, { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = RAZORPAY_CHECKOUT_SRC;
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) {
        resolve(window.Razorpay);
      } else {
        razorpayScriptPromise = null;
        reject(new Error("Razorpay Checkout failed to initialize."));
      }
    };
    script.onerror = () => {
      razorpayScriptPromise = null;
      reject(new Error("Could not load Razorpay Checkout. Check your connection or ad blocker."));
    };
    document.body.appendChild(script);
  });
  return razorpayScriptPromise;
}

export function PremiumPanel({ onBack, profile, sports = [], onProfileUpdated, onSubscriptionChanged }) {
  const [current, setCurrent] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [processingPlan, setProcessingPlan] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [customization, setCustomization] = useState({
    profile_theme: profile?.profile_theme || "default",
    featured_sports: profile?.featured_sports || [],
    custom_sections: profile?.custom_sections || [],
    custom_badges: profile?.custom_badges || [],
  });
  const [sectionDraft, setSectionDraft] = useState({ title: "", content: "" });

  useEffect(() => {
    setCustomization({
      profile_theme: profile?.profile_theme || "default",
      featured_sports: profile?.featured_sports || [],
      custom_sections: profile?.custom_sections || [],
      custom_badges: profile?.custom_badges || [],
    });
  }, [profile]);

  const loadSubscriptions = async () => {
    const [currData, histData] = await Promise.all([
      api("/api/subscriptions/current/"),
      api("/api/subscriptions/"),
    ]);
    const activeSubscription = listFrom(currData)[0] || null;
    setCurrent(activeSubscription);
    onSubscriptionChanged?.(activeSubscription);
    setHistory(listFrom(histData));
  };

  useEffect(() => {
    loadSubscriptions().catch((err) => setError(err.message));
  }, []);

  useAutoRefresh(loadSubscriptions);

  const startRazorpayCheckout = async (plan) => {
    setError("");
    setMessage("");
    setProcessingPlan(plan);
    try {
      const [orderData, RazorpayCheckout] = await Promise.all([
        api("/api/subscriptions/razorpay/order/", {
          method: "POST",
          body: { plan },
        }),
        loadRazorpayCheckout(),
      ]);

      const rzp = new RazorpayCheckout({
        key: orderData.key_id,
        amount: orderData.amount,
        currency: orderData.currency || "INR",
        name: "Trivamvir",
        description: `Trivamvir Plus (${plan === "yearly" ? "Yearly" : "Monthly"})`,
        order_id: orderData.order_id,
        prefill: orderData.prefill || {},
        theme: { color: "#10b981" },
        handler: async (paymentResponse) => {
          try {
            await api("/api/subscriptions/razorpay/verify/", {
              method: "POST",
              body: {
                razorpay_order_id: paymentResponse.razorpay_order_id,
                razorpay_payment_id: paymentResponse.razorpay_payment_id,
                razorpay_signature: paymentResponse.razorpay_signature,
              },
            });
            await loadSubscriptions();
            setMessage(`Plus ${plan} is now active! Payment ID: ${paymentResponse.razorpay_payment_id}`);
          } catch (verifyErr) {
            setError(verifyErr.message || "Payment succeeded, but verification failed. Please contact support.");
          } finally {
            setProcessingPlan(null);
          }
        },
        modal: {
          ondismiss: () => {
            setProcessingPlan(null);
          },
        },
      });

      rzp.on("payment.failed", (failureResponse) => {
        const failureDescription = failureResponse?.error?.description || "Payment failed or was cancelled.";
        setError(failureDescription);
        setProcessingPlan(null);
      });

      rzp.open();
    } catch (err) {
      setError(err.message || "Could not start Razorpay checkout.");
      setProcessingPlan(null);
    }
  };

  const saveCustomization = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setSavingProfile(true);
    try {
      const updatedProfile = await api("/api/profiles/me/", {
        method: "PATCH",
        body: customization,
      });
      onProfileUpdated?.(updatedProfile);
      setMessage("Your Plus profile customization has been saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const addCustomSection = () => {
    if (
      !sectionDraft.title.trim()
      || !sectionDraft.content.trim()
      || customization.custom_sections.length >= 3
    ) return;
    setCustomization((currentSettings) => ({
      ...currentSettings,
      custom_sections: [
        ...currentSettings.custom_sections,
        { title: sectionDraft.title.trim(), content: sectionDraft.content.trim() },
      ],
    }));
    setSectionDraft({ title: "", content: "" });
  };

  const toggleFeaturedSport = (sportId) => {
    setCustomization((currentSettings) => {
      const currentIds = currentSettings.featured_sports.map(String);
      const nextIds = currentIds.includes(String(sportId))
        ? currentIds.filter((id) => id !== String(sportId))
        : currentIds.length < 5
          ? [...currentIds, String(sportId)]
          : currentIds;
      return { ...currentSettings, featured_sports: nextIds };
    });
  };

  const toggleCustomBadge = (badge) => {
    setCustomization((currentSettings) => ({
      ...currentSettings,
      custom_badges: currentSettings.custom_badges.includes(badge)
        ? currentSettings.custom_badges.filter((selected) => selected !== badge)
        : currentSettings.custom_badges.length < 3
          ? [...currentSettings.custom_badges, badge]
          : currentSettings.custom_badges,
    }));
  };

  const isPlus = Boolean(current?.is_active);

  return (
    <section className="dashboard-panel">
      <PanelBack onBack={onBack} />
      <div className="premium-hero">
        <span className="premium-eyebrow">LEVEL UP YOUR GAME</span>
        <h2 className="section-title">Find your people. Play more.</h2>
        <p className="panel-copy">Start free, or unlock the full Plus toolkit for discovering and hosting games.</p>
      </div>
      <div className="premium-status modal-info">
        <div className="info-row">
          <span>Active plan</span>
          <strong>{isPlus ? `Plus ${current.plan}` : "Free"}</strong>
        </div>
        {current?.end_date && (
          <div className="info-row">
            <span>Current term ends</span>
            <strong>{new Date(current.end_date).toLocaleDateString()}</strong>
          </div>
        )}
      </div>

      <div className="premium-plan-grid">
        <article className={`premium-plan-card ${!isPlus ? "selected" : ""}`}>
          {!isPlus && <span className="premium-current-badge">CURRENT</span>}
          <div className="premium-plan-heading">
            <div>
              <span className="premium-plan-label">ESSENTIALS</span>
              <h3>Free</h3>
            </div>
          </div>
          <p className="premium-price">₹0 <span>forever</span></p>
          <ul className="premium-feature-list">
            <li><span className="feature-included">✓</span> Discover games with basic filters</li>
            <li><span className="feature-excluded">—</span> Advanced discovery filters</li>
            <li><span className="feature-excluded">—</span> Recurring game schedules</li>
            <li><span className="feature-excluded">—</span> Plus profile customization</li>
          </ul>
          <button type="button" className="btn-secondary premium-plan-button" disabled>
            {!isPlus ? "Your current plan" : "Free after expiry"}
          </button>
        </article>

        <article className={`premium-plan-card ${current?.plan === "monthly" && isPlus ? "selected" : ""}`}>
          {current?.plan === "monthly" && isPlus && <span className="premium-current-badge">CURRENT</span>}
          <div className="premium-plan-heading">
            <div>
              <span className="premium-plan-label">PLUS</span>
              <h3>Monthly</h3>
            </div>
          </div>
          <p className="premium-price">₹99 <span>/ month</span></p>
          <ul className="premium-feature-list">
            {PLUS_FEATURES.map((feature) => <li key={feature}><span className="feature-included">✓</span> {feature}</li>)}
          </ul>
          <button
            type="button"
            className="btn-primary premium-plan-button"
            disabled={Boolean(processingPlan)}
            onClick={() => startRazorpayCheckout("monthly")}
          >
            {processingPlan === "monthly"
              ? "Opening Razorpay..."
              : current?.plan === "monthly" && isPlus
                ? "Renew monthly"
                : "Choose monthly"}
          </button>
        </article>

        <article className={`premium-plan-card premium-plan-featured ${current?.plan === "yearly" && isPlus ? "selected" : ""}`}>
          {current?.plan === "yearly" && isPlus && <span className="premium-current-badge">CURRENT</span>}
          <div className="premium-plan-heading">
            <div>
              <span className="premium-plan-label">BEST VALUE · PLUS</span>
              <h3>Yearly</h3>
            </div>
          </div>
          <p className="premium-price">₹799 <span>/ year</span></p>
          <p className="premium-savings">Save ₹389 compared with monthly</p>
          <ul className="premium-feature-list">
            {PLUS_FEATURES.map((feature) => <li key={feature}><span className="feature-included">✓</span> {feature}</li>)}
          </ul>
          <button
            type="button"
            className="btn-primary premium-plan-button"
            disabled={Boolean(processingPlan)}
            onClick={() => startRazorpayCheckout("yearly")}
          >
            {processingPlan === "yearly"
              ? "Opening Razorpay..."
              : current?.plan === "yearly" && isPlus
                ? "Renew yearly"
                : "Choose yearly"}
          </button>
        </article>
      </div>
      <p className="premium-payment-note">Payments are processed securely via Razorpay (UPI, cards, netbanking, and wallets).</p>
      {message && <p className="panel-hint">{message}</p>}
      {error && <p className="panel-error" role="alert">{error}</p>}

      <section className="premium-customization">
        <div>
          <span className="premium-plan-label">MAKE IT YOURS</span>
          <h3 className="section-title">Plus profile studio</h3>
          <p className="panel-copy">Show your style, the sports you love, and what makes you a great teammate.</p>
        </div>
        {isPlus ? (
          <form className="panel-form panel-form-stacked" onSubmit={saveCustomization}>
            <label className="panel-label" htmlFor="profile-theme">Profile theme</label>
            <select
              id="profile-theme"
              className="auth-input"
              value={customization.profile_theme}
              onChange={(event) => setCustomization({ ...customization, profile_theme: event.target.value })}
            >
              {PROFILE_THEMES.map((theme) => <option key={theme.value} value={theme.value}>{theme.label}</option>)}
            </select>

            <span className="panel-label">Featured sports interests <span className="panel-hint">(choose up to 5)</span></span>
            <div className="premium-choice-grid">
              {sports.map((sport) => (
                <label key={sport.id} className="premium-choice">
                  <input
                    type="checkbox"
                    checked={customization.featured_sports.map(String).includes(String(sport.id))}
                    onChange={() => toggleFeaturedSport(sport.id)}
                  />
                  {sport.name}
                </label>
              ))}
              {sports.length === 0 && <span className="panel-hint">No sports are available to feature yet.</span>}
            </div>

            <span className="panel-label">Custom profile badges <span className="panel-hint">(not verification badges)</span></span>
            <div className="premium-choice-grid">
              {CUSTOM_PROFILE_BADGES.map((badge) => (
                <label key={badge} className="premium-choice">
                  <input
                    type="checkbox"
                    checked={customization.custom_badges.includes(badge)}
                    onChange={() => toggleCustomBadge(badge)}
                  />
                  {badge}
                </label>
              ))}
            </div>

            <span className="panel-label">Additional profile sections <span className="panel-hint">({customization.custom_sections.length}/3)</span></span>
            {customization.custom_sections.map((section, index) => (
              <div className="premium-custom-section" key={`${section.title}-${index}`}>
                <div><strong>{section.title}</strong><p className="panel-copy">{section.content}</p></div>
                <button
                  type="button"
                  className="btn-secondary"
                  aria-label={`Remove ${section.title} section`}
                  onClick={() => setCustomization({
                    ...customization,
                    custom_sections: customization.custom_sections.filter((_, sectionIndex) => sectionIndex !== index),
                  })}
                >
                  Remove
                </button>
              </div>
            ))}
            {customization.custom_sections.length < 3 && (
              <div className="premium-section-draft">
                <input
                  className="auth-input"
                  maxLength="50"
                  placeholder="Section title (e.g. My game-day ritual)"
                  value={sectionDraft.title}
                  onChange={(event) => setSectionDraft({ ...sectionDraft, title: event.target.value })}
                />
                <textarea
                  className="auth-input"
                  maxLength="300"
                  placeholder="Share a little more about yourself"
                  value={sectionDraft.content}
                  onChange={(event) => setSectionDraft({ ...sectionDraft, content: event.target.value })}
                />
                <button type="button" className="btn-secondary" onClick={addCustomSection}>Add section</button>
              </div>
            )}
            <button type="submit" className="btn-primary" disabled={savingProfile}>
              {savingProfile ? "Saving..." : "Save profile studio"}
            </button>
          </form>
        ) : (
          <div className="premium-unlock-card">
            <strong>Make your profile stand out with Plus</strong>
            <p className="panel-copy">Choose a theme, feature sports, add your own sections, and collect community badges.</p>
          </div>
        )}
      </section>

      {history.length > 0 && (
        <>
          <h3 className="section-title">Plan history</h3>
          {history.map((sub) => (
            <article className="game-card" key={sub.id}>
              <div className="game-card-top">
                <strong>Plus {sub.plan} · ₹{sub.amount_inr}</strong>
                <span className="level-badge">{sub.status}</span>
              </div>
              <p className="panel-copy">
                {sub.start_date ? new Date(sub.start_date).toLocaleDateString() : "Not started"}
                {sub.end_date ? ` – ${new Date(sub.end_date).toLocaleDateString()}` : ""}
                {sub.razorpay_payment_id ? ` · Payment ID: ${sub.razorpay_payment_id}` : ""}
              </p>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
