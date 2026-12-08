import { useEffect, useState } from "react";
import { api } from "../../api";
import { FieldError, validateMandatoryFields } from "../../utils/formValidation";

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
        <input className="auth-input" placeholder="First name" value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} />
        <input className="auth-input" placeholder="Last name" value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} />
        <input className="auth-input" placeholder="Username" value={form.username} onChange={(e) => { setForm({ ...form, username: e.target.value }); if (fieldErrors.username) setFieldErrors((prev) => ({ ...prev, username: "" })); }} />
        <FieldError message={fieldErrors.username} />
        <input className="auth-input" placeholder="Phone number" value={form.phone_number} onChange={(e) => setForm({ ...form, phone_number: e.target.value })} />
        <input className="auth-input" placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        <textarea className="auth-input" placeholder="Bio" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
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
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [phoneError, setPhoneError] = useState("");

  useEffect(() => {
    api("/api/verification/me/")
      .then((data) => {
        setVerification(data);
        setPhone(data?.phone_number || "");
      })
      .catch((err) => setError(err.message));
  }, []);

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

export function PremiumPanel({ onBack }) {
  const [current, setCurrent] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadSubscriptions = async () => {
    const [currData, histData] = await Promise.all([
      api("/api/subscriptions/current/"),
      api("/api/subscriptions/"),
    ]);
    setCurrent(listFrom(currData)[0] || null);
    setHistory(listFrom(histData));
  };

  useEffect(() => {
    loadSubscriptions().catch((err) => setError(err.message));
  }, []);

  const activatePlan = async (plan) => {
    setError("");
    setMessage("");
    try {
      await api("/api/subscriptions/", {
        method: "POST",
        body: { plan },
      });
      await loadSubscriptions();
      setMessage(`Activated ${plan} plan.`);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <section className="dashboard-panel">
      <PanelBack onBack={onBack} />
      <h2 className="section-title">Trivamvir Premium</h2>
      <div className="modal-info">
        <div className="info-row">
          <span>Active plan</span>
          <strong>{current ? `${current.plan} (${current.status})` : "Free"}</strong>
        </div>
        {current?.end_date && (
          <div className="info-row">
            <span>Valid until</span>
            <strong>{new Date(current.end_date).toLocaleDateString()}</strong>
          </div>
        )}
      </div>
      <div className="panel-actions">
        <button type="button" className="btn-primary" onClick={() => activatePlan("monthly")}>
          Activate Monthly
        </button>
        <button type="button" className="btn-secondary" onClick={() => activatePlan("yearly")}>
          Activate Yearly
        </button>
      </div>
      {message && <p className="panel-hint">{message}</p>}
      {error && <p className="panel-error" role="alert">{error}</p>}
      {history.length > 0 && (
        <>
          <h3 className="section-title">Subscription history</h3>
          {history.map((sub) => (
            <article className="game-card" key={sub.id}>
              <div className="game-card-top">
                <strong>{sub.plan}</strong>
                <span className="level-badge">{sub.status}</span>
              </div>
            </article>
          ))}
        </>
      )}
    </section>
  );
}

export function SupervisedPanel({ user, profile, onOpenSafety, onBack }) {
  return (
    <section className="dashboard-panel">
      <PanelBack onBack={onBack} />
      <h2 className="section-title">Supervised account</h2>
      <div className="modal-info">
        <div className="info-row">
          <span>Account</span>
          <strong>@{user?.username}</strong>
        </div>
        <div className="info-row">
          <span>Public venues only</span>
          <strong>Enabled</strong>
        </div>
        <div className="info-row">
          <span>City</span>
          <strong>{profile?.city || "Not set"}</strong>
        </div>
      </div>
      <p className="panel-copy">
        Supervised mode restricts matches to verified public venues and lets you manage blocked players or safety incidents at any time.
      </p>
      <button type="button" className="btn-primary" onClick={onOpenSafety}>
        Open Safety & Block Controls
      </button>
    </section>
  );
}
