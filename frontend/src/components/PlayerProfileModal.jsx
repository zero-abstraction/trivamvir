import { useEffect, useState } from "react";
import { api } from "../api";
import PlayerRatingsSection from "./PlayerRatingsSection";

function formatLabel(value, fallback = "Not set") {
  if (!value) return fallback;
  return String(value)
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function formatReviewDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleDateString([], { dateStyle: "medium" });
}

export default function PlayerProfileModal({ player, onClose }) {
  const [details, setDetails] = useState(player || null);
  const [loading, setLoading] = useState(Boolean(player?.id));
  const [error, setError] = useState("");

  useEffect(() => {
    setDetails(player || null);
    if (!player?.id) return;

    let cancelled = false;
    setLoading(true);
    setError("");
    api(`/api/profiles/${player.id}/`)
      .then((data) => {
        if (!cancelled) {
          setDetails((current) => ({ ...current, ...data }));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || "Could not load full player profile.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [player]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  if (!details) return null;

  const displayName = details.full_name || details.username || "Player";
  const avatarLetter = displayName.charAt(0).toUpperCase();
  const preferredSports = Array.isArray(details.preferred_sports) ? details.preferred_sports : [];
  const featuredSports = Array.isArray(details.featured_sports) ? details.featured_sports : [];
  const customBadges = Array.isArray(details.custom_badges) ? details.custom_badges : [];
  const customSections = Array.isArray(details.custom_sections) ? details.custom_sections : [];

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label={`${displayName} profile`}>
      <div
        className={`modal-sheet player-profile-sheet player-profile-theme ${details.profile_theme || "default"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-top-bar player-modal-top-bar">
          <button type="button" className="btn-secondary panel-back" onClick={onClose}>
            ← Back
          </button>
          <span className="panel-hint">Player Profile</span>
        </div>

        <div className="profile-hero">
          <div className="profile-banner-box">
            {details.profile_banner && (
              <img
                src={details.profile_banner}
                alt={`${displayName} banner`}
                className="profile-banner-img"
              />
            )}
          </div>
          <div className="profile-hero-avatar">
            {details.profile_picture ? (
              <img
                src={details.profile_picture}
                alt={displayName}
                className="profile-hero-avatar-img"
              />
            ) : (
              <span>{avatarLetter}</span>
            )}
          </div>
        </div>

        <div className="profile-identity-header">
          <div>
            <h2 className="section-title" style={{ marginBottom: 2 }}>
              {displayName}
            </h2>
            <p className="panel-copy" style={{ margin: 0 }}>
              @{details.username}
              {details.city ? ` · ${details.city}` : ""}
            </p>
          </div>
          <div className="player-badges-row">
            {details.role && (
              <span className={`level-badge ${details.role === "host" ? "verified-badge" : ""}`}>
                {details.role === "host" ? "Host" : "Player"}
              </span>
            )}
            <span className={`level-badge ${details.is_verified ? "verified-badge" : ""}`}>
              {details.is_verified ? "Verified" : "Unverified"}
            </span>
          </div>
        </div>
        {customBadges.length > 0 && details.is_profile_public !== false && (
          <div className="custom-profile-badges" aria-label="Community badges">
            <span className="panel-label">Community badges</span>
            {customBadges.map((badge) => <span key={badge} className="custom-profile-badge">{badge}</span>)}
          </div>
        )}

        {details.is_profile_public === false ? (
          <p className="profile-bio-box">
            This player keeps their personal bio and city private. Community skill level and co-player ratings are still shown below.
          </p>
        ) : (
          details.bio && <p className="profile-bio-box">{details.bio}</p>
        )}

        {customSections.map((section, index) => (
          <article className="custom-profile-section" key={`${section.title}-${index}`}>
            <h3>{section.title}</h3>
            <p>{section.content}</p>
          </article>
        ))}

        <div className="modal-info">
          <div className="info-row">
            <span>Skill Level</span>
            <strong>{formatLabel(details.skill_level)}</strong>
          </div>
          {details.is_profile_public !== false && (
            <div className="info-row">
              <span>Preferred Sports</span>
              <strong>{preferredSports.length > 0 ? preferredSports.join(", ") : "Not set"}</strong>
            </div>
          )}
          {featuredSports.length > 0 && details.is_profile_public !== false && (
            <div className="info-row">
              <span>Featured interests</span>
              <strong>{featuredSports.join(", ")}</strong>
            </div>
          )}
          <div className="info-row">
            <span>Games Played</span>
            <strong>{details.games_played ?? 0}</strong>
          </div>
          {details.date_joined && (
            <div className="info-row">
              <span>Member Since</span>
              <strong>{formatReviewDate(details.date_joined)}</strong>
            </div>
          )}
        </div>

        <PlayerRatingsSection
          title="Co-player Ratings"
          subjectName={displayName}
          averageRating={details.average_rating}
          ratingsCount={details.ratings_count}
          ratingBreakdown={details.rating_breakdown}
          ratings={details.ratings}
          loading={loading}
          error={error}
        />
      </div>
    </div>
  );
}
