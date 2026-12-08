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

/**
 * Reusable rating summary, 1-5 star breakdown, and co-player review list.
 */
export default function PlayerRatingsSection({
  title = "Co-player Ratings",
  subjectName = "this player",
  averageRating = null,
  ratingsCount = 0,
  ratingBreakdown = null,
  ratings = [],
  loading = false,
  error = "",
  emptyMessage = "",
}) {
  const count = Number(ratingsCount || 0);
  const breakdown = ratingBreakdown || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  const list = Array.isArray(ratings) ? ratings : [];

  return (
    <div className="player-ratings-section">
      <h3 className="section-title">{title}</h3>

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
            {count === 0
              ? "No ratings yet"
              : `${count} ${count === 1 ? "rating" : "ratings"} from co-players`}
          </div>
        </div>

        <div className="rating-bars">
          {[5, 4, 3, 2, 1].map((star) => {
            const starCount = Number(breakdown[String(star)] ?? breakdown[star] ?? 0);
            const pct = count > 0 ? Math.round((starCount / count) * 100) : 0;
            return (
              <div className="rating-bar-row" key={star}>
                <span className="rating-bar-label">{star} ★</span>
                <div className="rating-bar-track">
                  <div className="rating-bar-fill" style={{ width: `${pct}%` }} />
                </div>
                <span className="rating-bar-count">{starCount}</span>
              </div>
            );
          })}
        </div>
      </div>

      {loading && list.length === 0 && (
        <p className="panel-hint">Loading player ratings...</p>
      )}
      {error && <p className="panel-error" role="alert">{error}</p>}

      {!loading && list.length === 0 && !error && (
        <p className="panel-empty">
          {emptyMessage || `No other players have rated ${subjectName} yet.`}
        </p>
      )}

      {list.length > 0 && (
        <div className="player-reviews-list">
          {list.map((review) => {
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
  );
}
