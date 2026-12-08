import { useEffect, useState } from "react";
import { api } from "../api";

const listFrom = (data) => (
  Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : []
);

export function RatePlayersModal({ gameId, gameTitle = "Match", currentUserId, onClose, onRated }) {
  const [players, setPlayers] = useState([]);
  const [givenByPlayerId, setGivenByPlayerId] = useState({});
  const [loading, setLoading] = useState(true);
  const [submittingId, setSubmittingId] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!gameId) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    Promise.all([
      api(`/api/games/${gameId}/players/`),
      api("/api/ratings/given/"),
    ])
      .then(([playersData, givenData]) => {
        if (cancelled) return;
        const roster = Array.isArray(playersData?.players) ? playersData.players : [];
        setPlayers(roster.filter((p) => p.id !== currentUserId));

        const ratingsMap = {};
        for (const item of listFrom(givenData)) {
          if (Number(item.game) === Number(gameId)) {
            ratingsMap[item.reviewed_player] = item;
          }
        }
        setGivenByPlayerId(ratingsMap);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Could not load players to rate.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [gameId, currentUserId]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleSubmit = async (player, event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError("");
    setSuccess("");
    setSubmittingId(player.id);
    try {
      const created = await api("/api/ratings/submit/", {
        method: "POST",
        body: {
          game: Number(gameId),
          reviewed_player: player.id,
          rating: Number(formData.get("rating")),
          comment: String(formData.get("comment") || "").trim(),
        },
      });
      setGivenByPlayerId((curr) => ({ ...curr, [player.id]: created }));
      setSuccess(`Rated ${player.full_name || player.username} (${created.rating} ★).`);
      onRated?.();
    } catch (err) {
      setError(err.message || "Could not submit rating.");
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Rate players">
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top-bar player-modal-top-bar">
          <button type="button" className="btn-secondary panel-back" onClick={onClose}>
            ← Back
          </button>
          <span className="panel-hint">Rate Players</span>
        </div>

        <h3 className="section-title" style={{ marginBottom: 4 }}>{gameTitle}</h3>
        <p className="panel-hint" style={{ marginBottom: 14 }}>
          Rate the teammates and opponents you played with in this match.
        </p>

        {loading && <p className="panel-hint">Loading match players...</p>}
        {success && <p className="panel-success" role="status">{success}</p>}
        {error && <p className="panel-error" role="alert">{error}</p>}

        {!loading && players.length === 0 && !error && (
          <p className="panel-empty">No other confirmed players in this match to rate.</p>
        )}

        <div className="player-roster-list">
          {players.map((player) => {
            const displayName = player.full_name || player.username || "Player";
            const existing = givenByPlayerId[player.id];
            return (
              <article className="game-card" key={player.id}>
                <div className="game-card-top">
                  <div className="player-name-line">
                    {(player.role === "host" || player.is_admin) && (
                      <span className="level-badge admin-prefix-badge">Admin</span>
                    )}
                    <strong>{displayName}</strong>
                  </div>
                  <span className="panel-hint">@{player.username}</span>
                </div>

                {existing ? (
                  <div className="panel-success" style={{ marginTop: 8 }}>
                    Rated {existing.rating} ★{existing.comment ? ` — “${existing.comment}”` : ""}
                  </div>
                ) : (
                  <form
                    className="panel-form panel-form-stacked"
                    style={{ marginTop: 8 }}
                    onSubmit={(e) => handleSubmit(player, e)}
                  >
                    <select className="auth-input" name="rating" defaultValue="5" aria-label={`Rating for ${displayName}`}>
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>{n} ★</option>
                      ))}
                    </select>
                    <input className="auth-input" name="comment" placeholder="Feedback comment (optional)" />
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={submittingId === player.id}
                    >
                      {submittingId === player.id ? "Submitting..." : "Submit rating"}
                    </button>
                  </form>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function RateVenueModal({
  gameId,
  gameTitle = "Match",
  venueName: initialVenueName = "",
  address: initialAddress = "",
  onClose,
  onRated,
}) {
  const [venueInfo, setVenueInfo] = useState({
    title: gameTitle,
    venueName: initialVenueName,
    address: initialAddress,
  });
  const [existingRating, setExistingRating] = useState(null);
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!gameId) return;
    let cancelled = false;
    setLoading(true);
    setError("");
    Promise.all([
      api(`/api/games/${gameId}/`).catch(() => null),
      api(`/api/ratings/venue/?game=${gameId}`),
    ])
      .then(([gameData, venueRatingsData]) => {
        if (cancelled) return;
        if (gameData) {
          setVenueInfo({
            title: gameData.title || gameTitle,
            venueName: gameData.venue_name || initialVenueName,
            address: gameData.address || initialAddress,
          });
        }
        const list = listFrom(venueRatingsData);
        setExistingRating(list[0] || null);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "Could not load venue rating details.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [gameId, gameTitle, initialVenueName, initialAddress]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const created = await api("/api/ratings/venue/submit/", {
        method: "POST",
        body: {
          game: Number(gameId),
          rating: Number(rating),
          comment: comment.trim(),
        },
      });
      setExistingRating(created);
      setSuccess(`Venue rating (${created.rating} ★) submitted for ${created.venue_name}.`);
      onRated?.();
    } catch (err) {
      setError(err.message || "Could not submit venue rating.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Rate venue">
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-top-bar player-modal-top-bar">
          <button type="button" className="btn-secondary panel-back" onClick={onClose}>
            ← Back
          </button>
          <span className="panel-hint">Rate Venue</span>
        </div>

        <h3 className="section-title" style={{ marginBottom: 4 }}>
          {venueInfo.venueName || "Match Venue"}
        </h3>
        <p className="panel-hint" style={{ marginBottom: 14 }}>
          {venueInfo.title}
          {venueInfo.address ? ` · ${venueInfo.address}` : ""}
        </p>

        {loading && <p className="panel-hint">Loading venue details...</p>}
        {success && <p className="panel-success" role="status">{success}</p>}
        {error && <p className="panel-error" role="alert">{error}</p>}

        {!loading && existingRating && (
          <div className="panel-success" role="status">
            You rated {existingRating.venue_name}: {existingRating.rating} ★
            {existingRating.comment ? ` — “${existingRating.comment}”` : ""}
          </div>
        )}

        {!loading && !existingRating && (
          <form className="panel-form panel-form-stacked" onSubmit={handleSubmit}>
            <select
              className="auth-input"
              value={rating}
              onChange={(e) => setRating(e.target.value)}
              aria-label="Venue rating"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>{n} ★</option>
              ))}
            </select>
            <textarea
              className="auth-input"
              maxLength={1000}
              placeholder="How were the courts, lighting, and facilities? (optional)"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit venue rating"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
