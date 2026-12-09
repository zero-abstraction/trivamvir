import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, getToken } from "../../api";
import { FieldError, validateMandatoryFields } from "../../utils/formValidation";
import "../Onboarding/index.css";

const LocationPicker = lazy(() => import("../../components/LocationPicker"));

function readImageAsDataUrl(file, maxWidth, maxHeight) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => reject(new Error("Could not process the selected image."));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });
}

function EditProfile() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const sportsSectionRef = useRef(null);
  const [sports, setSports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeMediaMenu, setActiveMediaMenu] = useState(null);
  const avatarCameraRef = useRef(null);
  const avatarDeviceRef = useRef(null);
  const bannerCameraRef = useRef(null);
  const bannerDeviceRef = useRef(null);
  const [form, setForm] = useState({
    full_name: "",
    city: "",
    latitude: null,
    longitude: null,
    date_of_birth: "",
    skill_level: "intermediate",
    gender: "prefer_not_to_say",
    profile_picture: "",
    profile_banner: "",
    bio: "",
    preferred_sports: [],
    is_profile_public: true,
  });
  const [fieldErrors, setFieldErrors] = useState({});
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
        setForm({
          full_name: profile?.full_name || "",
          city: profile?.city || "",
          latitude: profile?.latitude != null ? Number(profile.latitude) : null,
          longitude: profile?.longitude != null ? Number(profile.longitude) : null,
          date_of_birth: profile?.date_of_birth || "",
          skill_level: profile?.skill_level || "intermediate",
          gender: profile?.gender || "prefer_not_to_say",
          profile_picture: profile?.profile_picture || "",
          profile_banner: profile?.profile_banner || "",
          bio: profile?.bio || "",
          preferred_sports: Array.isArray(profile?.preferred_sports) ? profile.preferred_sports : [],
          is_profile_public: profile?.is_profile_public !== false,
        });
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  useEffect(() => {
    if (!loading && searchParams.get("section") === "sports" && sportsSectionRef.current) {
      sportsSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [loading, searchParams]);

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

  const handleImagePick = async (field, event, maxW, maxH) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    setActiveMediaMenu(null);
    if (!file) return;
    setError("");
    try {
      const dataUrl = await readImageAsDataUrl(file, maxW, maxH);
      setForm((prev) => ({ ...prev, [field]: dataUrl }));
    } catch (err) {
      setError(err.message);
    }
  };

  const renderMediaMenu = (mediaType) => {
    if (activeMediaMenu !== mediaType) return null;

    const isAvatar = mediaType === "avatar";
    const imageField = isAvatar ? "profile_picture" : "profile_banner";

    return (
      <div
        className="media-picker-menu"
        aria-label={`${isAvatar ? "Profile photo" : "Profile banner"} options`}
      >
        <button
          type="button"
          className="skill-pill"
          onClick={() => (isAvatar ? avatarCameraRef : bannerCameraRef).current?.click()}
        >
          Take photo (Camera)
        </button>
        <button
          type="button"
          className="skill-pill"
          onClick={() => (isAvatar ? avatarDeviceRef : bannerDeviceRef).current?.click()}
        >
          Choose from device
        </button>
        {form[imageField] && (
          <button
            type="button"
            className="skill-pill"
            onClick={() => {
              setForm((prev) => ({ ...prev, [imageField]: "" }));
              setActiveMediaMenu(null);
            }}
          >
            Remove
          </button>
        )}
      </div>
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const errors = validateMandatoryFields({
      full_name: form.full_name,
      city: form.city,
    });
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      const payload = {
        ...form,
        date_of_birth: form.date_of_birth || null,
      };
      await api("/api/profiles/me/", {
        method: "PATCH",
        body: payload,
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
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
        <button
          type="button"
          className="btn-secondary"
          style={{ padding: "8px 14px", borderRadius: 10 }}
          onClick={() => navigate("/dashboard")}
        >
          ← Back
        </button>
        <span className="step-counter" style={{ margin: 0 }}>Profile & Sports</span>
      </div>

      <div className="onboard-header">
        <h1 className="onboard-title">Edit profile & sports</h1>
        <p className="onboard-subtitle">
          Update your personal details, location, preferred sports, and skill level.
        </p>
      </div>

      <form className="onboard-form" onSubmit={handleSubmit} noValidate>
        <div className="media-setup-title">Profile banner</div>
        <div
          className="onboard-banner-box"
          role="button"
          tabIndex={0}
          aria-label="Edit profile banner"
          onClick={() => setActiveMediaMenu((m) => (m === "banner" ? null : "banner"))}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setActiveMediaMenu((m) => (m === "banner" ? null : "banner"));
            }
          }}
        >
          {form.profile_banner ? (
            <img src={form.profile_banner} alt="Profile banner" className="onboard-banner-img" />
          ) : (
            <span className="onboard-banner-placeholder">Tap to add profile banner</span>
          )}
        </div>
        {renderMediaMenu("banner")}

        <input
          ref={avatarCameraRef}
          type="file"
          accept="image/*"
          capture="user"
          hidden
          onChange={(e) => handleImagePick("profile_picture", e, 400, 400)}
        />
        <input
          ref={avatarDeviceRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => handleImagePick("profile_picture", e, 400, 400)}
        />
        <input
          ref={bannerCameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => handleImagePick("profile_banner", e, 1200, 450)}
        />
        <input
          ref={bannerDeviceRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => handleImagePick("profile_banner", e, 1200, 450)}
        />

        <div className="media-setup-title">Profile photo</div>
        <div className="avatar-row">
          <button
            type="button"
            className="avatar-circle avatar-picker-btn"
            aria-label="Edit profile photo"
            onClick={() => setActiveMediaMenu((m) => (m === "avatar" ? null : "avatar"))}
          >
            {form.profile_picture ? (
              <img src={form.profile_picture} alt="Profile" className="avatar-img" />
            ) : (
              initial
            )}
          </button>
          <div>
            <div className="avatar-name">{form.full_name || "Player"}</div>
            <div className="avatar-sub">Tap your photo to change it.</div>
          </div>
        </div>
        {renderMediaMenu("avatar")}

        <label className="onboard-label">Full Name</label>
        <input
          type="text"
          className="onboard-input"
          placeholder="Enter your full name"
          value={form.full_name}
          onChange={(e) => {
            setForm({ ...form, full_name: e.target.value });
            if (fieldErrors.full_name) {
              setFieldErrors((prev) => ({ ...prev, full_name: "" }));
            }
          }}
        />
        <FieldError message={fieldErrors.full_name} />

        <label className="onboard-label">City / Area</label>
        <input
          type="text"
          className="onboard-input"
          placeholder="e.g. Delhi, Sector 21"
          value={form.city}
          onChange={(e) => {
            setForm({ ...form, city: e.target.value });
            if (fieldErrors.city) {
              setFieldErrors((prev) => ({ ...prev, city: "" }));
            }
          }}
        />
        <FieldError message={fieldErrors.city} />

        <label className="onboard-label">Pin Location on Map</label>
        <Suspense fallback={<p className="panel-hint">Loading map...</p>}>
          <LocationPicker
            addressText={form.city}
            onAddressTextChange={(addr) => {
              setForm((prev) => ({ ...prev, city: addr }));
              if (fieldErrors.city) {
                setFieldErrors((prev) => ({ ...prev, city: "" }));
              }
            }}
            latitude={form.latitude}
            longitude={form.longitude}
            onLocationChange={({ latitude, longitude }) =>
              setForm((prev) => ({ ...prev, latitude, longitude }))
            }
          />
        </Suspense>

        <label className="onboard-label">Date of Birth (Optional)</label>
        <input
          type="date"
          className="onboard-input"
          value={form.date_of_birth || ""}
          onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
        />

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

        <div ref={sportsSectionRef} id="sports-section">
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

          <label className="onboard-label">Sports You Play</label>
          {loading ? (
            <p className="panel-hint">Loading available sports...</p>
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
          ) : (
            <p className="panel-hint">No sports are configured yet.</p>
          )}
        </div>

        <label className="onboard-label">Bio (Optional)</label>
        <textarea
          className="onboard-textarea"
          placeholder="Weekend badminton player, ready for singles and doubles..."
          rows={3}
          value={form.bio}
          onChange={(e) => setForm({ ...form, bio: e.target.value })}
        />

        <label className="onboard-label">Profile Visibility</label>
        <div className="skill-selector">
          <button
            type="button"
            className={`skill-pill ${form.is_profile_public ? "active" : ""}`}
            onClick={() => setForm({ ...form, is_profile_public: true })}
          >
            Public
          </button>
          <button
            type="button"
            className={`skill-pill ${!form.is_profile_public ? "active" : ""}`}
            onClick={() => setForm({ ...form, is_profile_public: false })}
          >
            Private
          </button>
        </div>

        {error && <div className="onboard-error">{error}</div>}

        <div className="onboard-actions" style={{ display: "flex", gap: 10 }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ flex: 1 }}
            onClick={() => navigate("/dashboard")}
          >
            Cancel
          </button>
          <button type="submit" className="btn-primary" style={{ flex: 2 }} disabled={submitting}>
            {submitting ? "Saving..." : "Save changes"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default EditProfile;
