import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, getToken } from "../../api";
import "./index.css";

function Onboarding() {
  const navigate = useNavigate();
  const [sports, setSports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    full_name: "",
    city: "",
    skill_level: "intermediate",
    gender: "prefer_not_to_say",
    bio: "",
    preferred_sports: [],
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!getToken()) {
      navigate("/login", { replace: true });
      return;
    }

    let cancelled = false;
    Promise.all([api("/api/profiles/me/"), api("/api/sports/")])
      .then(([profile, sportData]) => {
        if (cancelled) return;
        const list = Array.isArray(sportData) ? sportData : sportData?.results || [];
        setSports(list);
        setForm((previous) => ({
          ...previous,
          full_name: profile?.full_name || "",
          city: profile?.city || "",
          skill_level: profile?.skill_level || "intermediate",
          gender: profile?.gender || "prefer_not_to_say",
          bio: profile?.bio || "",
          preferred_sports:
            Array.isArray(profile?.preferred_sports) && profile.preferred_sports.length
              ? profile.preferred_sports
              : list.slice(0, 2).map((sport) => sport.id),
        }));
      })
      .catch((error) => {
        if (!cancelled) setError(error.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  const toggleSport = (id) => {
    setForm((prev) => {
      const exists = prev.preferred_sports.includes(id);
      return {
        ...prev,
        preferred_sports: exists
          ? prev.preferred_sports.filter((sId) => sId !== id)
          : [...prev.preferred_sports, id],
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!form.full_name.trim() || !form.city.trim()) {
      setError("Please provide your full name and city.");
      return;
    }

    setSubmitting(true);
    try {
      await api("/api/profiles/me/", {
        method: "PATCH",
        body: form,
      });
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err.message || "Could not update profile.");
    } finally {
      setSubmitting(false);
    }
  };

  const initial = form.full_name ? form.full_name.trim().charAt(0).toUpperCase() : "A";

  return (
    <div className="app-viewport onboarding-screen">
      {/* Step progress bar */}
      <div className="progress-track">
        <div className="progress-fill" style={{ width: "75%" }}></div>
      </div>
      <div className="step-counter">Step 1 of 2 · Player onboarding</div>

      <div className="onboard-header">
        <h1 className="onboard-title">About you</h1>
        <p className="onboard-subtitle">Add your details so local players can identify and invite you.</p>
      </div>

      <form className="onboard-form" onSubmit={handleSubmit}>
        {/* Avatar badge */}
        <div className="avatar-row">
          <div className="avatar-circle">{initial}</div>
          <div>
            <div className="avatar-name">{form.full_name || "New Player"}</div>
            <div className="avatar-sub">Profile avatar generated automatically</div>
          </div>
        </div>

        <label className="onboard-label">Full Name</label>
        <input
          type="text"
          className="onboard-input"
          placeholder="e.g. Aarav Sharma"
          value={form.full_name}
          onChange={(e) => setForm({ ...form, full_name: e.target.value })}
          required
        />

        <label className="onboard-label">City / Area</label>
        <input
          type="text"
          className="onboard-input"
          placeholder="e.g. Delhi, Sector 21"
          value={form.city}
          onChange={(e) => setForm({ ...form, city: e.target.value })}
          required
        />

        <label className="onboard-label">Skill Level</label>
        <div className="skill-selector">
          {["beginner", "intermediate", "advanced"].map((level) => (
            <button
              key={level}
              type="button"
              className={`skill-pill ${form.skill_level === level ? "active" : ""}`}
              onClick={() => setForm({ ...form, skill_level: level })}
            >
              {level.charAt(0).toUpperCase() + level.slice(1)}
            </button>
          ))}
        </div>

        <label className="onboard-label">Gender</label>
        <div className="skill-selector">
          {[
            ["female", "Female"],
            ["male", "Male"],
            ["other", "Other"],
            ["prefer_not_to_say", "Prefer not to say"],
          ].map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={`skill-pill ${form.gender === val ? "active" : ""}`}
              onClick={() => setForm({ ...form, gender: val })}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="onboard-label">Sports You Play</label>
        {loading ? (
          <p>Loading available sports...</p>
        ) : sports.length > 0 ? (
          <div className="sports-grid">
            {sports.map((sport) => {
            const isSelected = form.preferred_sports.includes(sport.id);
            return (
              <button
                key={sport.id}
                type="button"
                className={`sport-chip ${isSelected ? "selected" : ""}`}
                onClick={() => toggleSport(sport.id)}
              >
                {isSelected && <span className="check-mark">✓ </span>}
                {sport.name}
              </button>
            );
            })}
          </div>
        ) : <p>No sports are configured yet. You can finish your profile and add sports later.</p>}

        <label className="onboard-label">Bio (Optional)</label>
        <textarea
          className="onboard-textarea"
          placeholder="Weekend badminton player, ready for singles and doubles..."
          rows={3}
          value={form.bio}
          onChange={(e) => setForm({ ...form, bio: e.target.value })}
        />

        {error && <div className="onboard-error">{error}</div>}

        <div className="onboard-actions">
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? "Saving..." : "Finish and open dashboard"}
          </button>
          <button
            type="button"
            className="btn-cancel"
            onClick={() => navigate("/dashboard")}
          >
            Skip for now
          </button>
        </div>
      </form>
    </div>
  );
}

export default Onboarding;
