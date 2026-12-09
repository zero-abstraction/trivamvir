import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { api, getChatWebSocketUrl } from "../../api";
import { RatePlayersModal, RateVenueModal } from "../../components/MatchRatingModals";
import PlayerProfileModal from "../../components/PlayerProfileModal";
import { FieldError, validateMandatoryFields } from "../../utils/formValidation";
import { useAutoRefresh } from "../../utils/useAutoRefresh";

const LocationMap = lazy(() => import("../../components/LocationMap"));

function formatDate(value) {
  if (!value) return "Time not set";
  return new Date(value).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatLabel(value, fallback = "Not set") {
  if (!value) return fallback;
  return String(value)
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function MyGamesPanel({
  hostedGames = [],
  participations,
  currentUserId,
  onLeave,
  onSelect,
}) {
  const [ratingPlayersGame, setRatingPlayersGame] = useState(null);
  const [ratingVenueGame, setRatingVenueGame] = useState(null);
  const hostedIds = new Set(hostedGames.map((g) => g.id));
  const joinedParticipations = participations.filter(
    (p) => p.game_details && !hostedIds.has(p.game_details.id)
  );

  if (hostedGames.length === 0 && joinedParticipations.length === 0) {
    return <p className="panel-empty">You have not hosted or joined any games yet.</p>;
  }

  return (
    <section className="dashboard-panel">
      <h2 className="section-title">My Games</h2>
      <div className="games-list">
        {hostedGames.map((game) => {
          const isCompleted = game.status === "completed";
          return (
            <article className="game-card" key={`hosted-${game.id}`}>
              <div className="game-card-top">
                <span className="sport-tag">{game.sport}</span>
                <span className={`level-badge ${isCompleted ? "status-completed-badge" : ""}`}>
                  Host · {game.status}
                </span>
              </div>
              <h3 className="game-card-title">{game.title}</h3>
              <div className="game-card-details">
                <div>{formatDate(game.date_time)}</div>
                <div>{game.venue_name} · {game.address}</div>
                <div>{game.confirmed_players || 1}/{game.max_players} players</div>
              </div>
              {isCompleted && (
                <div className="card-rating-actions" style={{ marginBottom: 10 }}>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setRatingPlayersGame(game)}
                  >
                    Rate players
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setRatingVenueGame(game)}
                  >
                    Rate venue
                  </button>
                </div>
              )}
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onSelect(game)}
              >
                Manage game
              </button>
            </article>
          );
        })}
        {joinedParticipations.map((participation) => {
          const game = participation.game_details;
          if (!game) return null;
          const isCompleted = game.status === "completed";
          const displayStatus = isCompleted
            ? "completed"
            : game.status === "cancelled"
              ? "cancelled"
              : participation.status === "pending"
                ? "Pending approval"
                : participation.status;
          const canRateCompleted = isCompleted && participation.status === "confirmed";

          return (
            <article className="game-card" key={participation.id}>
              <div className="game-card-top">
                <span className="sport-tag">{game.sport}</span>
                <span className={`level-badge ${isCompleted ? "status-completed-badge" : ""}`}>
                  {displayStatus}
                </span>
              </div>
              <h3 className="game-card-title">{game.title}</h3>
              <div className="game-card-details">
                <div>{formatDate(game.date_time)}</div>
                <div>{game.venue_name} · {game.address}</div>
              </div>
              {canRateCompleted && (
                <div className="card-rating-actions" style={{ marginBottom: 10 }}>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setRatingPlayersGame(game)}
                  >
                    Rate players
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setRatingVenueGame(game)}
                  >
                    Rate venue
                  </button>
                </div>
              )}
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onSelect(game)}
              >
                Game details
              </button>
              {game.status === "open" &&
                participation.status !== "cancelled" &&
                participation.status !== "rejected" && (
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ marginTop: 8 }}
                    onClick={() => onLeave(game.id)}
                  >
                    {participation.status === "pending" ? "Cancel request" : "Leave game"}
                  </button>
                )}
            </article>
          );
        })}
      </div>

      {ratingPlayersGame && (
        <RatePlayersModal
          gameId={ratingPlayersGame.id}
          gameTitle={ratingPlayersGame.title}
          currentUserId={currentUserId}
          onClose={() => setRatingPlayersGame(null)}
        />
      )}

      {ratingVenueGame && (
        <RateVenueModal
          gameId={ratingVenueGame.id}
          gameTitle={ratingVenueGame.title}
          venueName={ratingVenueGame.venue_name}
          address={ratingVenueGame.address}
          onClose={() => setRatingVenueGame(null)}
        />
      )}
    </section>
  );
}

export function GameDetailsPanel({
  game,
  currentUserId,
  canOpenChat = false,
  onOpenChat,
  onJoin,
  onLeave,
  onBack,
  onChanged,
  onMembershipChanged,
}) {
  const [players, setPlayers] = useState([]);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [isCurrentUserAdmin, setIsCurrentUserAdmin] = useState(game.host === currentUserId);
  const [loadingPlayers, setLoadingPlayers] = useState(true);
  const [inspectingPlayer, setInspectingPlayer] = useState(null);
  const [showRateVenueModal, setShowRateVenueModal] = useState(false);
  const [openMenuPlayerId, setOpenMenuPlayerId] = useState(null);
  const [adminActionBusy, setAdminActionBusy] = useState(false);
  const [adminActionSuccess, setAdminActionSuccess] = useState("");
  const [adminActionError, setAdminActionError] = useState("");
  const [reportingPlayer, setReportingPlayer] = useState(null);
  const [reportReason, setReportReason] = useState("harassment");
  const [reportDescription, setReportDescription] = useState("");
  const [reportDescriptionError, setReportDescriptionError] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);
  const [ratingsRefreshKey, setRatingsRefreshKey] = useState(0);
  const [respondingId, setRespondingId] = useState(null);
  const [requestFeedback, setRequestFeedback] = useState("");
  const [error, setError] = useState("");
  const [gameUpdateSuccess, setGameUpdateSuccess] = useState("");
  const [ratingSuccess, setRatingSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [joining, setJoining] = useState(false);
  const menuContainerRef = useRef(null);
  const [form, setForm] = useState({
    title: game.title,
    venue_name: game.venue_name,
    address: game.address,
    description: game.description || "",
  });

  useEffect(() => {
    setForm({
      title: game.title,
      venue_name: game.venue_name,
      address: game.address,
      description: game.description || "",
    });
  }, [game.id, game.title, game.venue_name, game.address, game.description]);

  const loadPlayers = async (showSpinner = false) => {
    if (showSpinner) {
      setLoadingPlayers(true);
      setError("");
    }
    const data = await api(`/api/games/${game.id}/players/`);
    const list = Array.isArray(data) ? data : data?.players || data?.results || [];
    setPlayers(list);
    setPendingRequests(Array.isArray(data?.pending_requests) ? data.pending_requests : []);
    setIsCurrentUserAdmin(
      Boolean(
        data?.is_current_user_admin ||
        game.host === currentUserId ||
        list.some((p) => p.id === currentUserId && p.is_admin)
      )
    );
  };

  useEffect(() => {
    let cancelled = false;
    setLoadingPlayers(true);
    setError("");
    api(`/api/games/${game.id}/players/`)
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data) ? data : data?.players || data?.results || [];
        setPlayers(list);
        setPendingRequests(Array.isArray(data?.pending_requests) ? data.pending_requests : []);
        setIsCurrentUserAdmin(
          Boolean(
            data?.is_current_user_admin ||
            game.host === currentUserId ||
            list.some((p) => p.id === currentUserId && p.is_admin)
          )
        );
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError.message);
      })
      .finally(() => {
        if (!cancelled) setLoadingPlayers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [game.id, game.host, currentUserId, game.is_joined, game.join_status, game.confirmed_players, ratingsRefreshKey]);

  useAutoRefresh(() => loadPlayers(false), { enabled: Boolean(game?.id) });

  useEffect(() => {
    if (openMenuPlayerId === null) return;
    const handlePointerDown = (event) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target)) {
        setOpenMenuPlayerId(null);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [openMenuPlayerId]);

  const updateGame = async (updates) => {
    setSaving(true);
    setError("");
    setGameUpdateSuccess("");
    try {
      const updated = await api(`/api/games/${game.id}/`, {
        method: "PATCH",
        body: updates,
      });
      onChanged(updated);
      setForm((current) => ({ ...current, ...updates }));
      if (updates.status === "cancelled") {
        setGameUpdateSuccess(
          updated.cancellation_message ||
            `Game "${updated.title}" cancelled successfully. All participants in the match have been notified.`
        );
      } else if (updates.status === "completed") {
        setGameUpdateSuccess("Game marked as completed.");
      } else {
        setGameUpdateSuccess("Game details updated.");
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const [editErrors, setEditErrors] = useState({});
  const [editSaveSuccess, setEditSaveSuccess] = useState("");
  const [editSaveError, setEditSaveError] = useState("");

  const saveChanges = async (event) => {
    event.preventDefault();
    setEditSaveSuccess("");
    setEditSaveError("");
    const trimmed = {
      title: form.title.trim(),
      venue_name: form.venue_name.trim(),
      address: form.address.trim(),
      description: form.description.trim(),
    };
    const errors = validateMandatoryFields({
      title: trimmed.title,
      venue_name: trimmed.venue_name,
      address: trimmed.address,
    });
    if (Object.keys(errors).length > 0) {
      setEditErrors(errors);
      return;
    }
    setEditErrors({});
    setSaving(true);
    try {
      const updated = await api(`/api/games/${game.id}/`, {
        method: "PATCH",
        body: trimmed,
      });
      onChanged(updated);
      setForm({
        title: updated.title,
        venue_name: updated.venue_name,
        address: updated.address,
        description: updated.description || "",
      });
      const msg = `Game "${updated.title}" updated successfully.`;
      setEditSaveSuccess(msg);
      setGameUpdateSuccess(msg);
    } catch (requestError) {
      setEditSaveError(requestError.message || "Could not save game changes.");
    } finally {
      setSaving(false);
    }
  };

  const submitRating = async (player, event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const formData = new FormData(formElement);
    setError("");
    setRatingSuccess("");
    try {
      await api("/api/ratings/submit/", {
        method: "POST",
        body: {
          game: game.id,
          reviewed_player: player.id,
          rating: Number(formData.get("rating")),
          comment: formData.get("comment"),
        },
      });
      formElement.reset();
      setRatingSuccess(`Rated ${player.full_name || player.username}.`);
      setRatingsRefreshKey((k) => k + 1);
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const isHost = game.host === currentUserId;
  const isPending = !isHost && game.join_status === "pending";
  const gameHasPassed = new Date(game.date_time).getTime() <= Date.now();
  const canRatePlayers = game.status === "completed" && (isHost || Boolean(game.is_joined));

  const respondToRequest = async (requester, action) => {
    if (!requester.participation_id) return;
    setError("");
    setRequestFeedback("");
    setRespondingId(requester.participation_id);
    try {
      const updated = await api(
        `/api/participation/${game.id}/requests/${requester.participation_id}/respond/`,
        {
          method: "POST",
          body: { action },
        }
      );
      const displayName = requester.full_name || requester.username || "Player";
      setPendingRequests((current) =>
        current.filter((item) => item.participation_id !== requester.participation_id)
      );
      if (action === "approve") {
        setRequestFeedback(
          updated.status === "waitlisted"
            ? `${displayName} was added to the waitlist (game is full).`
            : `Accepted ${displayName} into the game.`
        );
      } else {
        setRequestFeedback(`Declined ${displayName}'s join request.`);
      }
      setRatingsRefreshKey((k) => k + 1);
      if (onMembershipChanged) {
        await onMembershipChanged();
      }
    } catch (requestError) {
      setError(requestError.message || "Could not update join request.");
    } finally {
      setRespondingId(null);
    }
  };

  const handleAdminBlockPlayer = async (player) => {
    setOpenMenuPlayerId(null);
    setAdminActionError("");
    setAdminActionSuccess("");
    setAdminActionBusy(true);
    try {
      const created = await api("/api/safety/block/", {
        method: "POST",
        body: { blocked: player.id },
      });
      setAdminActionSuccess(
        `Player @${created.blocked_username || player.username} has been blocked. They will no longer see your activity.`
      );
    } catch (requestError) {
      setAdminActionError(requestError.message || "Could not block this player.");
    } finally {
      setAdminActionBusy(false);
    }
  };

  const openReportModalForPlayer = (player) => {
    setOpenMenuPlayerId(null);
    setAdminActionError("");
    setAdminActionSuccess("");
    setReportReason("harassment");
    setReportDescription("");
    setReportDescriptionError("");
    setReportingPlayer(player);
  };

  const submitAdminPlayerReport = async (event) => {
    event.preventDefault();
    if (!reportingPlayer) return;
    if (reportReason === "other" && !reportDescription.trim()) {
      setReportDescriptionError('Please elaborate on the reason when "Other" is selected.');
      return;
    }
    setReportDescriptionError("");
    setAdminActionError("");
    setSubmittingReport(true);
    try {
      const created = await api("/api/safety/report/", {
        method: "POST",
        body: {
          reported_user: reportingPlayer.id,
          reason: reportReason,
          description: reportDescription.trim(),
        },
      });
      const targetName = reportingPlayer.full_name || reportingPlayer.username;
      setReportingPlayer(null);
      setAdminActionSuccess(
        `Report #${created.id} against ${targetName} submitted for staff review (Status: ${created.status}).`
      );
    } catch (requestError) {
      setAdminActionError(requestError.message || "Could not submit report.");
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleAdminRemovePlayer = async (player) => {
    setOpenMenuPlayerId(null);
    setAdminActionError("");
    setAdminActionSuccess("");
    setAdminActionBusy(true);
    try {
      await api(`/api/participation/${game.id}/players/${player.id}/remove/`, {
        method: "POST",
      });
      const displayName = player.full_name || player.username;
      setPlayers((current) => current.filter((p) => p.id !== player.id));
      setAdminActionSuccess(`Removed ${displayName} from the game.`);
      setRatingsRefreshKey((k) => k + 1);
      if (onMembershipChanged) {
        await onMembershipChanged();
      }
    } catch (requestError) {
      setAdminActionError(requestError.message || "Could not remove this player.");
    } finally {
      setAdminActionBusy(false);
    }
  };

  const handleAdminMakeAdmin = async (player) => {
    setOpenMenuPlayerId(null);
    setAdminActionError("");
    setAdminActionSuccess("");
    setAdminActionBusy(true);
    try {
      await api(`/api/participation/${game.id}/players/${player.id}/make-admin/`, {
        method: "POST",
      });
      const displayName = player.full_name || player.username;
      setPlayers((current) =>
        current.map((p) => (p.id === player.id ? { ...p, is_admin: true } : p))
      );
      setAdminActionSuccess(`${displayName} is now a game admin.`);
    } catch (requestError) {
      setAdminActionError(requestError.message || "Could not promote this player to admin.");
    } finally {
      setAdminActionBusy(false);
    }
  };

  const handleJoinClick = async () => {
    if (!onJoin) return;
    setJoining(true);
    setError("");
    try {
      await onJoin(game.id);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setJoining(false);
    }
  };

  const handleLeaveClick = async () => {
    if (!onLeave) return;
    setJoining(true);
    setError("");
    try {
      await onLeave(game.id);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setJoining(false);
    }
  };

  return (
    <section className="dashboard-panel">
      <button className="btn-secondary panel-back" onClick={onBack}>Back to games</button>
      {gameUpdateSuccess && <p className="panel-success" role="status">{gameUpdateSuccess}</p>}
      <div className="game-card">
        <div className="game-card-top">
          <span className="sport-tag">{game.sport}</span>
          <span className="level-badge">{game.status}</span>
        </div>
        {game.status === "cancelled" && !gameUpdateSuccess && (
          <p className="panel-error" style={{ marginBottom: 10 }}>
            This match was cancelled by the matchmaker.
          </p>
        )}
        <h2 className="game-card-title">{game.title}</h2>
        <div className="game-info-list">
          <div className="info-row">
            <span>Title</span>
            <strong>{game.title}</strong>
          </div>
          <div className="info-row">
            <span>Sport</span>
            <strong>{formatLabel(game.sport)}</strong>
          </div>
          <div className="info-row">
            <span>Date & Time</span>
            <strong>{formatDate(game.date_time)}</strong>
          </div>
          <div className="info-row">
            <span>Place / Venue</span>
            <strong>{game.venue_name}</strong>
          </div>
          <div className="info-row">
            <span>Address</span>
            <strong>{game.address}</strong>
          </div>
          <div className="info-row">
            <span>Players</span>
            <strong>{game.confirmed_players || 1} / {game.max_players}</strong>
          </div>
          <div className="info-row">
            <span>Skill Level</span>
            <strong>{formatLabel(game.skill_level)}</strong>
          </div>
          {game.host_summary && (
            <div className="info-row">
              <span>Matchmaker</span>
              <strong>{game.host_summary.full_name || game.host_summary.username}</strong>
            </div>
          )}
          <div className="info-row-stacked">
            <span>Description</span>
            <p className="panel-copy" style={{ margin: "4px 0 0" }}>
              {game.description || "No game description provided."}
            </p>
          </div>
        </div>
        <Suspense fallback={<p className="panel-hint">Loading map...</p>}>
          <LocationMap
            latitude={game.latitude}
            longitude={game.longitude}
            addressText={game.address_text || game.address}
          />
        </Suspense>
        <div className="location-map-header" style={{ marginTop: 10 }}>
          {!isHost && game.status === "open" && !game.is_joined && !isPending && onJoin && (
            <button
              type="button"
              className="btn-primary"
              disabled={joining}
              onClick={handleJoinClick}
            >
              {joining ? "Sending request..." : "Request to Join"}
            </button>
          )}
          {isPending && (
            <>
              <span className="level-badge">Pending creator approval</span>
              {onLeave && (
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={joining}
                  onClick={handleLeaveClick}
                >
                  {joining ? "Cancelling..." : "Cancel request"}
                </button>
              )}
            </>
          )}
          {!isHost && game.status === "open" && game.is_joined && onLeave && (
            <button
              type="button"
              className="btn-secondary"
              disabled={joining}
              onClick={handleLeaveClick}
            >
              {joining ? "Updating..." : "Leave match"}
            </button>
          )}
          {canOpenChat && onOpenChat && game.status !== "cancelled" && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => onOpenChat(game.id)}
            >
              Open chat
            </button>
          )}
          {canRatePlayers && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowRateVenueModal(true)}
            >
              Rate venue
            </button>
          )}
        </div>
      </div>

      {isHost && game.status === "open" && (
        <>
          <form className="panel-form panel-form-stacked" onSubmit={saveChanges} noValidate>
            <h3 className="game-card-title">Edit game</h3>

            <label className="panel-label" htmlFor="edit-game-title">Title</label>
            <input
              id="edit-game-title"
              className="auth-input"
              placeholder="Enter match title"
              value={form.title}
              onChange={(event) => {
                setForm({ ...form, title: event.target.value });
                if (editErrors.title) setEditErrors((prev) => ({ ...prev, title: "" }));
                if (editSaveSuccess) setEditSaveSuccess("");
                if (editSaveError) setEditSaveError("");
              }}
            />
            <FieldError message={editErrors.title} />

            <label className="panel-label" htmlFor="edit-game-venue">Place / Venue Name</label>
            <input
              id="edit-game-venue"
              className="auth-input"
              placeholder="Enter venue or court name"
              value={form.venue_name}
              onChange={(event) => {
                setForm({ ...form, venue_name: event.target.value });
                if (editErrors.venue_name) setEditErrors((prev) => ({ ...prev, venue_name: "" }));
                if (editSaveSuccess) setEditSaveSuccess("");
                if (editSaveError) setEditSaveError("");
              }}
            />
            <FieldError message={editErrors.venue_name} />

            <label className="panel-label" htmlFor="edit-game-address">Address</label>
            <input
              id="edit-game-address"
              className="auth-input"
              placeholder="Enter venue address"
              value={form.address}
              onChange={(event) => {
                setForm({ ...form, address: event.target.value });
                if (editErrors.address) setEditErrors((prev) => ({ ...prev, address: "" }));
                if (editSaveSuccess) setEditSaveSuccess("");
                if (editSaveError) setEditSaveError("");
              }}
            />
            <FieldError message={editErrors.address} />

            <label className="panel-label" htmlFor="edit-game-description">Description</label>
            <textarea
              id="edit-game-description"
              className="auth-input"
              placeholder="Match description, rules, or equipment notes (optional)"
              value={form.description}
              onChange={(event) => {
                setForm({ ...form, description: event.target.value });
                if (editSaveSuccess) setEditSaveSuccess("");
                if (editSaveError) setEditSaveError("");
              }}
            />

            {editSaveSuccess && <p className="panel-success" role="status">{editSaveSuccess}</p>}
            {editSaveError && <p className="panel-error" role="alert">{editSaveError}</p>}
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Saving..." : "Save changes"}
            </button>
          </form>
          <div className="panel-actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={saving}
              onClick={() => updateGame({ status: "completed" })}
            >
              Mark game completed
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={saving}
              onClick={() => updateGame({ status: "cancelled" })}
            >
              Cancel game
            </button>
          </div>
        </>
      )}

      {isCurrentUserAdmin && game.status === "open" && (
        <div className="join-requests-section">
          <div className="roster-section-header">
            <h3 className="section-title" style={{ marginBottom: 0 }}>
              Join Requests ({pendingRequests.length})
            </h3>
            <span className="panel-hint">
              Accept (✓) or reject (✕) players requesting to join this game
            </span>
          </div>

          {requestFeedback && (
            <p className="panel-success" role="status">{requestFeedback}</p>
          )}

          {pendingRequests.length === 0 ? (
            <p className="panel-empty">No pending join requests right now.</p>
          ) : (
            <div className="join-requests-list">
              {pendingRequests.map((requester) => {
                const reqName = requester.full_name || requester.username || "Player";
                const isBusy = respondingId === requester.participation_id;
                const hasRating =
                  requester.average_rating !== null && requester.average_rating !== undefined;

                return (
                  <article className="game-card join-request-card" key={requester.participation_id || requester.id}>
                    <div className="join-request-row">
                      <button
                        type="button"
                        className="join-request-person"
                        onClick={() => setInspectingPlayer(requester)}
                      >
                        <div className="player-avatar-xs">
                          {requester.profile_picture ? (
                            <img src={requester.profile_picture} alt={reqName} />
                          ) : (
                            <span>{reqName.charAt(0).toUpperCase()}</span>
                          )}
                        </div>
                        <div className="join-request-meta">
                          <strong className="player-display-name">{reqName}</strong>
                          <span className="panel-hint">
                            @{requester.username}
                            {requester.skill_level ? ` · ${requester.skill_level}` : ""}
                            {hasRating
                              ? ` · ★ ${Number(requester.average_rating).toFixed(1)} (${requester.ratings_count})`
                              : " · New"}
                          </span>
                        </div>
                      </button>

                      <div className="request-decision-actions">
                        <button
                          type="button"
                          className="request-action-btn accept"
                          aria-label={`Accept ${reqName}`}
                          title={`Accept ${reqName}`}
                          disabled={isBusy}
                          onClick={() => respondToRequest(requester, "approve")}
                        >
                          ✓
                        </button>
                        <button
                          type="button"
                          className="request-action-btn reject"
                          aria-label={`Reject ${reqName}`}
                          title={`Reject ${reqName}`}
                          disabled={isBusy}
                          onClick={() => respondToRequest(requester, "reject")}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="roster-section-header">
        <h3 className="section-title" style={{ marginBottom: 0 }}>
          Game Participants ({players.length || game.confirmed_players || 1}/{game.max_players})
        </h3>
        <span className="panel-hint">Includes the matchmaker (creator) and confirmed players · Tap to view profile & ratings</span>
      </div>

      {adminActionSuccess && <p className="panel-success" role="status">{adminActionSuccess}</p>}
      {adminActionError && <p className="panel-error" role="alert">{adminActionError}</p>}

      {loadingPlayers && players.length === 0 && (
        <p className="panel-hint">Loading players and ratings...</p>
      )}
      {!loadingPlayers && players.length === 0 && !error && (
        <p className="panel-empty">No confirmed participants yet.</p>
      )}

      <div className="player-roster-list" ref={menuContainerRef}>
        {players.map((player) => {
          const displayName = player.full_name || player.username || "Player";
          const avatarLetter = displayName.charAt(0).toUpperCase();
          const hasRating = player.average_rating !== null && player.average_rating !== undefined;
          const latestReview = Array.isArray(player.ratings) && player.ratings.length > 0 ? player.ratings[0] : null;
          const sportsList = Array.isArray(player.preferred_sports) ? player.preferred_sports : [];
          const showAdminMenu = isCurrentUserAdmin && player.id !== currentUserId;
          const isMenuOpen = openMenuPlayerId === player.id;

          return (
            <article className="game-card player-roster-card" key={player.id}>
              <div className="player-roster-top">
                <div className="player-roster-identity">
                  <div className="player-avatar-sm">
                    {player.profile_picture ? (
                      <img src={player.profile_picture} alt={displayName} />
                    ) : (
                      <span>{avatarLetter}</span>
                    )}
                  </div>
                  <div className="player-roster-names">
                    <div className="player-name-line">
                      {(player.role === "host" || player.is_admin) && (
                        <span className="level-badge admin-prefix-badge">Admin</span>
                      )}
                      <strong className="player-display-name">{displayName}</strong>
                      {player.role === "host" && (
                        <span className="level-badge verified-badge">Matchmaker</span>
                      )}
                      {player.is_verified && (
                        <span className="level-badge verified-badge">Verified</span>
                      )}
                    </div>
                    <div className="panel-hint">
                      @{player.username}
                      {player.city ? ` · ${player.city}` : ""}
                      {player.skill_level ? ` · ${player.skill_level}` : ""}
                    </div>
                  </div>
                </div>

                <div className="player-roster-top-right">
                  <div className="player-rating-pill" title="Average rating from co-players">
                    {hasRating
                      ? `★ ${Number(player.average_rating).toFixed(1)} (${player.ratings_count})`
                      : "New"}
                  </div>
                  {showAdminMenu && (
                    <div className="player-menu-wrap">
                      <button
                        type="button"
                        className="player-kebab-btn"
                        aria-label={`Actions for ${displayName}`}
                        aria-expanded={isMenuOpen}
                        aria-haspopup="menu"
                        disabled={adminActionBusy}
                        onClick={() =>
                          setOpenMenuPlayerId((curr) => (curr === player.id ? null : player.id))
                        }
                      >
                        ⋮
                      </button>
                      {isMenuOpen && (
                        <div className="player-kebab-menu" role="menu">
                          <button
                            type="button"
                            role="menuitem"
                            className="player-kebab-item"
                            onClick={() => handleAdminBlockPlayer(player)}
                          >
                            Block
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            className="player-kebab-item"
                            onClick={() => openReportModalForPlayer(player)}
                          >
                            Report
                          </button>
                          {player.role !== "host" && (
                            <button
                              type="button"
                              role="menuitem"
                              className="player-kebab-item danger"
                              onClick={() => handleAdminRemovePlayer(player)}
                            >
                              Remove
                            </button>
                          )}
                          <button
                            type="button"
                            role="menuitem"
                            className="player-kebab-item"
                            disabled={Boolean(player.is_admin)}
                            onClick={() => handleAdminMakeAdmin(player)}
                          >
                            {player.is_admin ? "Already admin" : "Make admin"}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {player.bio && (
                <p className="player-roster-bio">{player.bio}</p>
              )}

              {sportsList.length > 0 && (
                <div className="player-sports-row">
                  {sportsList.slice(0, 3).map((sportName) => (
                    <span className="level-badge" key={sportName}>{sportName}</span>
                  ))}
                  {sportsList.length > 3 && (
                    <span className="panel-hint">+{sportsList.length - 3} more</span>
                  )}
                </div>
              )}

              {latestReview && (
                <div className="player-review-snippet">
                  <span>
                    Latest rating: <strong>{latestReview.rating} ★</strong> by {latestReview.reviewer_name || latestReview.reviewer_username}
                    {latestReview.comment ? ` — “${latestReview.comment}”` : ""}
                  </span>
                </div>
              )}

              <div className="player-roster-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setInspectingPlayer(player)}
                >
                  View profile & ratings ({player.ratings_count || 0})
                </button>
              </div>

              {canRatePlayers && player.id !== currentUserId && (
                <form className="panel-form panel-form-stacked" style={{ marginTop: 10 }} onSubmit={(event) => submitRating(player, event)}>
                  <select className="auth-input" name="rating" defaultValue="5" aria-label={`Rate ${displayName}`}>
                    {[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} stars</option>)}
                  </select>
                  <input className="auth-input" name="comment" placeholder="Comment (optional)" />
                  <button className="btn-secondary" type="submit">Rate player</button>
                </form>
              )}
            </article>
          );
        })}
      </div>

      {ratingSuccess && <p className="panel-hint">{ratingSuccess}</p>}
      {error && <p className="panel-error" role="alert">{error}</p>}

      {inspectingPlayer && (
        <PlayerProfileModal
          player={inspectingPlayer}
          onClose={() => setInspectingPlayer(null)}
        />
      )}

      {showRateVenueModal && (
        <RateVenueModal
          gameId={game.id}
          gameTitle={game.title}
          venueName={game.venue_name}
          address={game.address}
          onClose={() => setShowRateVenueModal(false)}
        />
      )}

      {reportingPlayer && (
        <div
          className="modal-overlay"
          onClick={() => setReportingPlayer(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Report ${reportingPlayer.full_name || reportingPlayer.username}`}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-top-bar player-modal-top-bar">
              <button
                type="button"
                className="btn-secondary panel-back"
                onClick={() => setReportingPlayer(null)}
              >
                ← Cancel
              </button>
              <span className="panel-hint">Report Player</span>
            </div>
            <h3 className="section-title">
              Report {reportingPlayer.full_name || reportingPlayer.username}
            </h3>
            <p className="panel-hint">
              @{reportingPlayer.username} · Saved for staff review.
            </p>
            <form className="panel-form panel-form-stacked" onSubmit={submitAdminPlayerReport} noValidate>
              <select
                className="auth-input"
                value={reportReason}
                onChange={(event) => {
                  const nextReason = event.target.value;
                  setReportReason(nextReason);
                  if (nextReason !== "other" && reportDescriptionError) {
                    setReportDescriptionError("");
                  }
                }}
              >
                {["harassment", "abuse", "fake_profile", "unsafe_behaviour", "spam", "other"].map((reason) => (
                  <option key={reason} value={reason}>{reason.replaceAll("_", " ")}</option>
                ))}
              </select>
              <textarea
                className="auth-input"
                maxLength={2000}
                required={reportReason === "other"}
                placeholder={
                  reportReason === "other"
                    ? "Please elaborate on the reason (required)"
                    : "Details for staff review (optional)"
                }
                value={reportDescription}
                onChange={(event) => {
                  setReportDescription(event.target.value);
                  if (reportDescriptionError) setReportDescriptionError("");
                }}
              />
              <FieldError message={reportDescriptionError} />
              <button type="submit" className="btn-primary" disabled={submittingReport}>
                {submittingReport ? "Submitting..." : "Submit report"}
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

function mergeUniqueMessages(existing, incomingList) {
  const seen = new Set(existing.map((item) => item.id));
  const merged = [...existing];
  for (const item of incomingList) {
    if (item && !seen.has(item.id)) {
      seen.add(item.id);
      merged.push(item);
    }
  }
  return merged;
}

function getSportEmoji(sport) {
  const key = String(sport || "").toLowerCase();
  if (key.includes("foot") || key.includes("soccer")) return "⚽";
  if (key.includes("basket")) return "🏀";
  if (key.includes("tennis") && !key.includes("table")) return "🎾";
  if (key.includes("table") || key.includes("ping")) return "🏓";
  if (key.includes("badminton")) return "🏸";
  if (key.includes("cricket")) return "🏏";
  if (key.includes("volley")) return "🏐";
  if (key.includes("run") || key.includes("track")) return "🏃";
  if (key.includes("swim")) return "🏊";
  if (key.includes("cycl") || key.includes("bike")) return "🚴";
  if (key.includes("box") || key.includes("mma")) return "🥊";
  if (key.includes("golf")) return "⛳";
  return "🏆";
}

function formatChatTime(value) {
  if (!value) return "";
  return new Date(value).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatChatDayLabel(value) {
  if (!value) return "";
  const date = new Date(value);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((today - target) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  return date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

const SENDER_NAME_COLORS = [
  "#FF8A47",
  "#38BDF8",
  "#34D399",
  "#F472B6",
  "#A78BFA",
  "#FBBF24",
];

function getSenderColor(senderId) {
  const numeric = Number(senderId) || 0;
  return SENDER_NAME_COLORS[Math.abs(numeric) % SENDER_NAME_COLORS.length];
}

export function ChatPanel({
  games,
  currentUserId,
  initialGameId = "",
  resetSignal = 0,
  onClearInitialGame,
}) {
  const [gameId, setGameId] = useState(() =>
    initialGameId && games.some((game) => String(game.id) === String(initialGameId))
      ? String(initialGameId)
      : ""
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [messages, setMessages] = useState([]);
  const [lastMessageByGame, setLastMessageByGame] = useState({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [wsStatus, setWsStatus] = useState("disconnected");
  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const reconnectAttemptRef = useRef(0);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    if (resetSignal > 0) {
      setGameId("");
    }
  }, [resetSignal]);

  useEffect(() => {
    if (initialGameId && games.some((game) => String(game.id) === String(initialGameId))) {
      setGameId(String(initialGameId));
    }
  }, [initialGameId, games]);

  useEffect(() => {
    if (gameId && !games.some((game) => String(game.id) === gameId)) {
      setGameId("");
    }
  }, [games, gameId]);

  const selectedGame = games.find((game) => String(game.id) === gameId) || null;
  const isReadOnly = Boolean(
    selectedGame && (selectedGame.status === "completed" || selectedGame.status === "cancelled")
  );

  useEffect(() => {
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close(1000, "Switching game chat");
      wsRef.current = null;
    }

    if (!gameId) {
      setMessages([]);
      setLoadingMessages(false);
      setWsStatus("disconnected");
      return undefined;
    }

    let cancelled = false;
    setMessages([]);
    setError("");
    setLoadingMessages(true);
    reconnectAttemptRef.current = 0;

    const loadHistory = async () => {
      try {
        const data = await api(`/api/chat/?game=${gameId}&page=1&page_size=50`);
        if (!cancelled) {
          const history = Array.isArray(data) ? data : data.results || [];
          setMessages((current) => {
            const merged = mergeUniqueMessages(history, current);
            if (merged.length > 0) {
              const latest = merged[merged.length - 1];
              setLastMessageByGame((prev) => ({ ...prev, [String(gameId)]: latest }));
            }
            return merged;
          });
        }
      } catch (requestError) {
        if (!cancelled) setError(requestError.message);
      } finally {
        if (!cancelled) setLoadingMessages(false);
      }
    };

    loadHistory();

    if (isReadOnly) {
      setWsStatus("closed");
      return () => {
        cancelled = true;
      };
    }

    const connectWebSocket = () => {
      if (cancelled) return;
      setWsStatus(reconnectAttemptRef.current > 0 ? "reconnecting" : "connecting");

      const socket = new WebSocket(getChatWebSocketUrl(gameId));
      wsRef.current = socket;

      socket.onopen = () => {
        if (cancelled) {
          socket.close(1000, "Stale connection");
          return;
        }
        reconnectAttemptRef.current = 0;
        setWsStatus("connected");
        setError("");
      };

      socket.onmessage = (event) => {
        if (cancelled) return;
        try {
          const payload = JSON.parse(event.data);
          if (payload.type === "chat_message" && payload.message) {
            if (String(payload.message.game) === String(gameId)) {
              setMessages((current) => mergeUniqueMessages(current, [payload.message]));
              setLastMessageByGame((prev) => ({
                ...prev,
                [String(gameId)]: payload.message,
              }));
            }
          } else if (payload.type === "error") {
            setError(payload.detail || "Unable to deliver message.");
          }
        } catch {
          setError("Received an invalid message from the server.");
        }
      };

      socket.onerror = () => {
        if (!cancelled) {
          setError("WebSocket connection error.");
        }
      };

      socket.onclose = (event) => {
        if (wsRef.current === socket) {
          wsRef.current = null;
        }
        if (cancelled) return;

        if (event.code === 4001 || event.code === 4003) {
          setWsStatus("disconnected");
          setError("You are not authorized to access this game's chat.");
          return;
        }

        setWsStatus("reconnecting");
        const delayMs = Math.min(1000 * 2 ** reconnectAttemptRef.current, 10000);
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connectWebSocket, delayMs);
      };
    };

    connectWebSocket();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.close(1000, "Leaving chat");
        wsRef.current = null;
      }
    };
  }, [gameId, isReadOnly]);

  useEffect(() => {
    if (gameId && messages.length > 0) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [gameId, messages.length]);

  const handleBackToGroups = () => {
    setGameId("");
    setError("");
    setMessage("");
    if (onClearInitialGame) {
      onClearInitialGame();
    }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || !gameId || isReadOnly) return;

    setError("");
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ message: trimmed }));
      setMessage("");
      return;
    }

    setSending(true);
    try {
      const created = await api("/api/chat/", {
        method: "POST",
        body: { game: Number(gameId), message: trimmed },
      });
      setMessages((current) => mergeUniqueMessages(current, [created]));
      setLastMessageByGame((prev) => ({ ...prev, [String(gameId)]: created }));
      setMessage("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredGames = normalizedQuery
    ? games.filter((game) =>
        [game.title, game.sport, game.venue_name]
          .filter(Boolean)
          .some((field) => String(field).toLowerCase().includes(normalizedQuery))
      )
    : games;

  if (!gameId) {
    return (
      <section className="dashboard-panel wa-panel">
        <div className="wa-list-header">
          <div>
            <h2 className="section-title">Chats</h2>
            <p className="wa-list-subtitle">
              {games.length === 0
                ? "No match groups yet"
                : `${games.length} match ${games.length === 1 ? "group" : "groups"}`}
            </p>
          </div>
        </div>

        {games.length === 0 ? (
          <div className="wa-empty-state">
            <span className="wa-empty-icon" aria-hidden="true">💬</span>
            <p className="panel-empty">Join or host a match to unlock its group chat.</p>
          </div>
        ) : (
          <>
            <div className="wa-search-box">
              <span className="wa-search-icon" aria-hidden="true">🔍</span>
              <input
                type="search"
                className="wa-search-input"
                placeholder="Search match groups..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                aria-label="Search match groups"
              />
            </div>

            {filteredGames.length === 0 ? (
              <p className="panel-empty">No match groups match "{searchQuery}".</p>
            ) : (
              <div className="wa-group-list" role="list">
                {filteredGames.map((game) => {
                  const latestMsg = lastMessageByGame[String(game.id)];
                  const isClosed =
                    game.status === "completed" || game.status === "cancelled";
                  const previewText = latestMsg
                    ? `${
                        latestMsg.sender === currentUserId
                          ? "You"
                          : latestMsg.sender_username || `Player ${latestMsg.sender}`
                      }: ${latestMsg.message}`
                    : `${formatLabel(game.sport, "Match")} · ${
                        game.venue_name || formatDate(game.date_time)
                      }`;
                  const timeLabel = latestMsg
                    ? formatChatTime(latestMsg.created_at)
                    : formatChatDayLabel(game.date_time);

                  return (
                    <button
                      type="button"
                      className="wa-group-item"
                      key={game.id}
                      onClick={() => setGameId(String(game.id))}
                    >
                      <div className="wa-group-avatar" aria-hidden="true">
                        <span>{getSportEmoji(game.sport)}</span>
                        <span
                          className={`wa-group-status-dot ${isClosed ? "closed" : "live"}`}
                        />
                      </div>
                      <div className="wa-group-content">
                        <div className="wa-group-top">
                          <span className="wa-group-name">{game.title}</span>
                          {timeLabel && <span className="wa-group-time">{timeLabel}</span>}
                        </div>
                        <div className="wa-group-bottom">
                          <span className="wa-group-preview">{previewText}</span>
                          {isClosed ? (
                            <span className="wa-group-badge closed">
                              {formatLabel(game.status)}
                            </span>
                          ) : game.host === currentUserId ? (
                            <span className="wa-group-badge host">Host</span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>
    );
  }

  const statusLabel = isReadOnly
    ? `Read-only · ${formatLabel(selectedGame?.status)}`
    : wsStatus === "connected"
      ? "Online"
      : formatLabel(wsStatus);

  return (
    <section className="dashboard-panel wa-panel wa-chat-room">
      <header className="wa-chat-header">
        <button
          type="button"
          className="wa-back-btn"
          onClick={handleBackToGroups}
          aria-label="Back to match groups"
        >
          ←
        </button>
        <div className="wa-chat-avatar" aria-hidden="true">
          {getSportEmoji(selectedGame?.sport)}
        </div>
        <div className="wa-chat-header-info">
          <h2 className="wa-chat-title">{selectedGame?.title || "Match Chat"}</h2>
          <p className="wa-chat-subtitle">
            <span
              className={`wa-status-indicator ${
                isReadOnly ? "closed" : wsStatus === "connected" ? "online" : "connecting"
              }`}
            />
            {statusLabel}
            {selectedGame?.sport ? ` · ${formatLabel(selectedGame.sport)}` : ""}
            {selectedGame?.venue_name ? ` · ${selectedGame.venue_name}` : ""}
          </p>
        </div>
      </header>

      <div className="wa-messages-area" aria-live="polite">
        {loadingMessages ? (
          <p className="panel-empty">Loading chat history...</p>
        ) : messages.length === 0 ? (
          <div className="wa-empty-chat">
            <p className="wa-system-pill">
              No messages yet. Say hello to your match squad!
            </p>
          </div>
        ) : (
          messages.map((item, index) => {
            const isMine = item.sender === currentUserId;
            const prev = index > 0 ? messages[index - 1] : null;
            const dayLabel = formatChatDayLabel(item.created_at);
            const prevDayLabel = prev ? formatChatDayLabel(prev.created_at) : "";
            const showDateDivider = dayLabel && dayLabel !== prevDayLabel;
            const isFirstInGroup =
              !prev || showDateDivider || prev.sender !== item.sender;

            return (
              <div className="wa-message-row-wrap" key={item.id}>
                {showDateDivider && (
                  <div className="wa-date-divider">
                    <span>{dayLabel}</span>
                  </div>
                )}
                <article
                  className={`wa-bubble ${isMine ? "mine" : "theirs"} ${
                    isFirstInGroup ? "first" : "grouped"
                  }`}
                >
                  {!isMine && isFirstInGroup && (
                    <span
                      className="wa-sender-name"
                      style={{ color: getSenderColor(item.sender) }}
                    >
                      {item.sender_username || `Player ${item.sender}`}
                    </span>
                  )}
                  <div className="wa-bubble-body">
                    <p className="wa-bubble-text">{item.message}</p>
                    <span className="wa-bubble-meta">
                      <time>{formatChatTime(item.created_at)}</time>
                      {isMine && (
                        <span className="wa-ticks" aria-hidden="true">
                          ✓✓
                        </span>
                      )}
                    </span>
                  </div>
                </article>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {error && <p className="panel-error" role="alert">{error}</p>}

      {isReadOnly ? (
        <div className="wa-readonly-banner">
          Chat closed ({selectedGame?.status}) · History is read-only
        </div>
      ) : (
        <form className="wa-composer" onSubmit={sendMessage}>
          <input
            className="wa-composer-input"
            maxLength={2000}
            placeholder="Message"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
          <button
            type="submit"
            className="wa-send-btn"
            disabled={sending || !message.trim()}
            aria-label="Send message"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
            </svg>
          </button>
        </form>
      )}
    </section>
  );
}

export function VenuesPanel({ venues }) {
  const [bookings, setBookings] = useState([]);
  const [venueId, setVenueId] = useState("");
  const [bookingDate, setBookingDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [courts, setCourts] = useState(1);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [bookingErrors, setBookingErrors] = useState({});

  useEffect(() => {
    if (!venues.length) {
      setVenueId("");
      return;
    }
    if (!venues.some((venue) => String(venue.id) === venueId)) {
      const defaultVenue = venues.find((venue) => venue.accepts_direct_bookings) || venues[0];
      setVenueId(String(defaultVenue.id));
    }
  }, [venues, venueId]);

  const loadBookings = async () => {
    const data = await api("/api/bookings/my/");
    setBookings(Array.isArray(data) ? data : data.results || []);
  };

  useEffect(() => {
    let cancelled = false;
    api("/api/bookings/my/")
      .then((data) => {
        if (!cancelled) setBookings(Array.isArray(data) ? data : data.results || []);
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useAutoRefresh(loadBookings);

  const bookableVenues = venues.filter((venue) => venue.accepts_direct_bookings);
  const selectedVenue = bookableVenues.find((venue) => String(venue.id) === venueId);

  const createBooking = async (event) => {
    event.preventDefault();
    if (!venueId) return;

    const errors = validateMandatoryFields({
      bookingDate,
      startTime,
      endTime,
      courts,
    });
    if (Object.keys(errors).length > 0) {
      setBookingErrors(errors);
      return;
    }
    setBookingErrors({});

    setSaving(true);
    setError("");
    try {
      const created = await api("/api/bookings/my/", {
        method: "POST",
        body: {
          venue: Number(venueId),
          booking_date: bookingDate,
          start_time: startTime,
          end_time: endTime,
          number_of_courts: Number(courts),
          notes,
        },
      });
      setBookings((current) => [created, ...current]);
      setNotes("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const cancelBooking = async (bookingId) => {
    setError("");
    try {
      await api(`/api/bookings/${bookingId}/cancel/`, { method: "POST" });
      setBookings((current) => current.map((booking) => (
        booking.id === bookingId ? { ...booking, status: "cancelled" } : booking
      )));
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return (
    <section className="dashboard-panel">
      <h2 className="section-title">Venues</h2>
      {venues.length === 0 ? (
        <p className="panel-empty">No approved venues are listed in your area yet.</p>
      ) : (
        <>
          <div className="games-list">
            {venues.map((venue) => (
              <article className="game-card" key={venue.id}>
                <div className="game-card-top">
                  <span className="sport-tag">{venue.sports_offered?.join(", ") || "Sports venue"}</span>
                  <span className="level-badge">{venue.accepts_direct_bookings ? "Bookable" : "Contact venue"}</span>
                </div>
                <h3 className="game-card-title">{venue.name}</h3>
                <div className="game-card-details">
                  <div>{venue.address}</div>
                  <div>{venue.number_of_courts} courts · {venue.opening_time}–{venue.closing_time}</div>
                  <div>{venue.price_per_hour} per hour</div>
                </div>
              </article>
            ))}
          </div>
          {bookableVenues.length > 0 && (
            <form className="panel-form panel-form-stacked" onSubmit={createBooking} noValidate>
              <h3 className="section-title">Request a booking</h3>
              <label className="panel-label" htmlFor="booking-venue">Venue</label>
              <select
                id="booking-venue"
                className="auth-input"
                value={venueId}
                onChange={(event) => setVenueId(event.target.value)}
              >
                {bookableVenues.map((venue) => (
                  <option key={venue.id} value={venue.id}>{venue.name}</option>
                ))}
              </select>
              {selectedVenue && (
                <p className="panel-hint">
                  Open {selectedVenue.opening_time}–{selectedVenue.closing_time}; {selectedVenue.number_of_courts} courts available.
                </p>
              )}
              <label className="panel-label" htmlFor="booking-date">Date</label>
              <input
                id="booking-date"
                className="auth-input"
                type="date"
                value={bookingDate}
                onChange={(event) => {
                  setBookingDate(event.target.value);
                  if (bookingErrors.bookingDate) {
                    setBookingErrors((prev) => ({ ...prev, bookingDate: "" }));
                  }
                }}
              />
              <FieldError message={bookingErrors.bookingDate} />
              <div className="panel-time-row">
                <div>
                  <input
                    className="auth-input"
                    type="time"
                    aria-label="Start time"
                    value={startTime}
                    onChange={(event) => {
                      setStartTime(event.target.value);
                      if (bookingErrors.startTime) {
                        setBookingErrors((prev) => ({ ...prev, startTime: "" }));
                      }
                    }}
                  />
                  <FieldError message={bookingErrors.startTime} />
                </div>
                <div>
                  <input
                    className="auth-input"
                    type="time"
                    aria-label="End time"
                    value={endTime}
                    onChange={(event) => {
                      setEndTime(event.target.value);
                      if (bookingErrors.endTime) {
                        setBookingErrors((prev) => ({ ...prev, endTime: "" }));
                      }
                    }}
                  />
                  <FieldError message={bookingErrors.endTime} />
                </div>
              </div>
              <label className="panel-label" htmlFor="booking-courts">Courts</label>
              <input
                id="booking-courts"
                className="auth-input"
                type="number"
                min="1"
                max={selectedVenue?.number_of_courts || 1}
                value={courts}
                onChange={(event) => {
                  setCourts(event.target.value);
                  if (bookingErrors.courts) {
                    setBookingErrors((prev) => ({ ...prev, courts: "" }));
                  }
                }}
              />
              <FieldError message={bookingErrors.courts} />
              <textarea
                className="auth-input"
                placeholder="Notes (optional)"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? "Requesting..." : "Request booking"}
              </button>
            </form>
          )}
        </>
      )}
      <h3 className="section-title">My bookings</h3>
      {bookings.length === 0 ? (
        <p className="panel-empty">No bookings yet.</p>
      ) : bookings.map((booking) => (
        <article className="game-card" key={booking.id}>
          <h3 className="game-card-title">{booking.venue_name || `Venue #${booking.venue}`}</h3>
          <div className="game-card-details">
            <div>{booking.booking_date} · {booking.start_time}–{booking.end_time}</div>
            <div>{booking.status} · Total {booking.total_price}</div>
          </div>
          {["pending", "confirmed"].includes(booking.status) && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => cancelBooking(booking.id)}
            >
              Cancel booking
            </button>
          )}
        </article>
      ))}
      {error && <p className="panel-error" role="alert">{error}</p>}
    </section>
  );
}
