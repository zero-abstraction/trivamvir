import { useEffect, useState } from "react";
import { api } from "../api";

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

function renderStars(score) {
  const rounded = Math.round(Number(score) || 0);
  return "★".repeat(Math.max(0, Math.min(5, rounded))) + "☆".repeat(Math.max(0, 5 - rounded));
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
  const ratings = Array.isArray(details.ratings) ? details.ratings : [];
  const ratingsCount = Number(details.ratings_count || 0);
  const averageRating = details.average_rating;
  const breakdown = details.rating_breakdown || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  const preferredSports = Array.isArray(details.preferred_sports) ? details.preferred_sports : [];

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label={`${displayName} profile`}>
      <div className="modal-sheet player-profile-sheet" onClick={(e) => e.stopPropagation()}>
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

        {details.is_profile_public === false ? (
          <p className="profile-bio-box">
            This player keeps their personal bio and city private. Community skill level and co-player ratings are still shown below.
          </p>
        ) : (
          details.bio && <p className="profile-bio-box">{details.bio}</p>
        )}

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

        <div className="player-ratings-section">
          <h3 className="section-title">Co-player Ratings</h3>

          <div className="rating-summary-card">
            <div className="rating-summary-score">
              <div className="rating-big-number">
                {averageRating !== null && averageRating !== undefined
                  ? Number(averageRating).toFixed(1)
                  : "—"}
              </div>
              <div className="rating-stars-gold" aria-hidden="true">
                {averageRating !== null && averageRating !== undefined
                  ? renderStars(averageRating)
                  : "☆☆☆☆☆"}
              </div>
              <div className="panel-hint">
                {ratingsCount === 0
                  ? "No ratings yet"
                  : `${ratingsCount} ${ratingsCount === 1 ? "rating" : "ratings"} from co-players`}
              </div>
            </div>

            <div className="rating-bars">
              {[5, 4, 3, 2, 1].map((star) => {
                const count = Number(breakdown[String(star)] ?? breakdown[star] ?? 0);
                const pct = ratingsCount > 0 ? Math.round((count / ratingsCount) * 100) : 0;
                return (
                  <div className="rating-bar-row" key={star}>
                    <span className="rating-bar-label">{star} ★</span>
                    <div className="rating-bar-track">
                      <div className="rating-bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="rating-bar-count">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {loading && ratings.length === 0 && (
            <p className="panel-hint">Loading player ratings...</p>
          )}
          {error && <p className="panel-error" role="alert">{error}</p>}

          {!loading && ratings.length === 0 && !error && (
            <p className="panel-empty">No other players have rated {displayName} yet.</p>
          )}

          {ratings.length > 0 && (
            <div className="player-reviews-list">
              {ratings.map((review) => {
                const reviewerName = review.reviewer_name || review.reviewer_username || "Player";
                return (
                  <article className="rating-review-card" key={review.id}>
                    <div className="rating-review-top">
                      <div className="rating-reviewer-meta">
                        <div className="player-avatar-xs">
                          {review.reviewer_profile_picture ? (
                            <img src={review.reviewer_profile_picture} alt={reviewerName} />
                          ) : (
                            <span>{reviewerName.charAt(0).toUpperCase()}</span>
                          )}
                        </div>
                        <div>
                          <strong className="rating-reviewer-name">{reviewerName}</strong>
                          <div className="panel-hint">
                            @{review.reviewer_username} · {formatReviewDate(review.created_at)}
                          </div>
                        </div>
                      </div>
                      <span className="player-rating-pill">{review.rating} ★</span>
                    </div>

                    <div className="rating-game-context">
                      Played together in <strong>{review.game_title}</strong> ({formatLabel(review.game_sport)})
                    </div>

                    {review.comment && (
                      <p className="rating-review-comment">“{review.comment}”</p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
