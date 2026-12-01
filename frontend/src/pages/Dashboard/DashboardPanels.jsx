import { useEffect, useState } from "react";
import { api } from "../../api";

function formatDate(value) {
  if (!value) return "Time not set";
  return new Date(value).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function MyGamesPanel({ participations, onLeave, onSelect }) {
  if (participations.length === 0) {
    return <p className="panel-empty">You have not joined any games yet.</p>;
  }

  return (
    <section className="dashboard-panel">
      <h2 className="section-title">My Games</h2>
      <div className="games-list">
        {participations.map((participation) => {
          const game = participation.game_details;
          if (!game) return null;
          return (
            <article className="game-card" key={participation.id}>
              <div className="game-card-top">
                <span className="sport-tag">{game.sport}</span>
                <span className="level-badge">{participation.status}</span>
              </div>
              <h3 className="game-card-title">{game.title}</h3>
              <div className="game-card-details">
                <div>{formatDate(game.date_time)}</div>
                <div>{game.venue_name} · {game.address}</div>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => onSelect(game)}
              >
                Game details
              </button>
              {participation.status !== "cancelled" && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => onLeave(game.id)}
                >
                  Leave game
                </button>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function GameDetailsPanel({ game, currentUserId, onBack, onChanged }) {
  const [participants, setParticipants] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: game.title,
    venue_name: game.venue_name,
    address: game.address,
    description: game.description || "",
  });

  useEffect(() => {
    let cancelled = false;
    api(`/api/participation/${game.id}/participants/`)
      .then((data) => {
        if (!cancelled) setParticipants(Array.isArray(data) ? data : data.results || []);
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError.message);
      });
    return () => {
      cancelled = true;
    };
  }, [game.id]);

  const updateGame = async (updates) => {
    setSaving(true);
    setError("");
    try {
      const updated = await api(`/api/games/${game.id}/`, {
        method: "PATCH",
        body: updates,
      });
      onChanged(updated);
      setForm((current) => ({ ...current, ...updates }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const saveChanges = async (event) => {
    event.preventDefault();
    await updateGame(form);
  };

  const submitRating = async (participant, event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const formData = new FormData(formElement);
    setError("");
    try {
      await api("/api/ratings/submit/", {
        method: "POST",
        body: {
          game: game.id,
          reviewed_player: participant.player,
          rating: Number(formData.get("rating")),
          comment: formData.get("comment"),
        },
      });
      formElement.reset();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const isHost = game.host === currentUserId;
  const gameHasPassed = new Date(game.date_time).getTime() <= Date.now();

  return (
    <section className="dashboard-panel">
      <button className="btn-secondary panel-back" onClick={onBack}>Back to games</button>
      <div className="game-card">
        <div className="game-card-top">
          <span className="sport-tag">{game.sport}</span>
          <span className="level-badge">{game.status}</span>
        </div>
        <h2 className="game-card-title">{game.title}</h2>
        <p className="panel-copy">{formatDate(game.date_time)} · {game.venue_name}, {game.address}</p>
        <p className="panel-copy">{game.description || "No game description."}</p>
        <p className="panel-hint">{game.confirmed_players || 1} / {game.max_players} players · {game.skill_level}</p>
      </div>

      {isHost && game.status === "open" && (
        <>
          <form className="panel-form panel-form-stacked" onSubmit={saveChanges}>
            <h3 className="game-card-title">Edit game</h3>
            <input className="auth-input" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required aria-label="Game title" />
            <input className="auth-input" value={form.venue_name} onChange={(event) => setForm({ ...form, venue_name: event.target.value })} required aria-label="Venue name" />
            <input className="auth-input" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} required aria-label="Address" />
            <textarea className="auth-input" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} aria-label="Description" />
            <button type="submit" className="btn-primary" disabled={saving}>Save changes</button>
          </form>
          {gameHasPassed ? (
            <button className="btn-secondary" disabled={saving} onClick={() => updateGame({ status: "completed" })}>Mark game completed</button>
          ) : (
            <button className="btn-secondary" disabled={saving} onClick={() => updateGame({ status: "cancelled" })}>Cancel game</button>
          )}
        </>
      )}

      <h3 className="section-title">Participants</h3>
      {participants.length === 0 && !error && <p className="panel-empty">No confirmed participants yet.</p>}
      {participants.map((participant) => (
        <article className="game-card" key={participant.id}>
          <strong>{participant.player_name}</strong>
          {game.status === "completed" && participant.player !== currentUserId && (
            <form className="panel-form panel-form-stacked" onSubmit={(event) => submitRating(participant, event)}>
              <select className="auth-input" name="rating" defaultValue="5" aria-label="Rating">
                {[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} stars</option>)}
              </select>
              <input className="auth-input" name="comment" placeholder="Comment (optional)" />
              <button className="btn-secondary" type="submit">Rate player</button>
            </form>
          )}
        </article>
      ))}
      {error && <p className="panel-error" role="alert">{error}</p>}
    </section>
  );
}

export function ChatPanel({ games, currentUserId }) {
  const [gameId, setGameId] = useState("");
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!games.length) {
      setGameId("");
      return;
    }
    if (!games.some((game) => String(game.id) === gameId)) {
      setGameId(String(games[0].id));
    }
  }, [games, gameId]);

  useEffect(() => {
    if (!gameId) {
      setMessages([]);
      return undefined;
    }

    let cancelled = false;
    const loadMessages = async () => {
      try {
        const data = await api(`/api/chat/?game=${gameId}`);
        if (!cancelled) {
          setMessages(Array.isArray(data) ? data : data.results || []);
          setError("");
        }
      } catch (requestError) {
        if (!cancelled) setError(requestError.message);
      }
    };

    loadMessages();
    const intervalId = window.setInterval(loadMessages, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [gameId]);

  const sendMessage = async (event) => {
    event.preventDefault();
    if (!message.trim() || !gameId) return;

    setSending(true);
    setError("");
    try {
      const created = await api("/api/chat/", {
        method: "POST",
        body: { game: Number(gameId), message: message.trim() },
      });
      setMessages((current) => [...current, created]);
      setMessage("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="dashboard-panel">
      <h2 className="section-title">Game Chat</h2>
      {games.length === 0 ? (
        <p className="panel-empty">Join or host a game to use its chat.</p>
      ) : (
        <>
          <label className="panel-label" htmlFor="chat-game">Game</label>
          <select
            id="chat-game"
            className="auth-input"
            value={gameId}
            onChange={(event) => setGameId(event.target.value)}
          >
            {games.map((game) => (
              <option key={game.id} value={game.id}>{game.title}</option>
            ))}
          </select>
          <div className="chat-messages" aria-live="polite">
            {messages.length === 0 ? (
              <p className="panel-empty">No messages yet. Start the conversation.</p>
            ) : messages.map((item) => (
              <article
                className={`chat-message ${item.sender === currentUserId ? "mine" : ""}`}
                key={item.id}
              >
                <strong>{item.sender === currentUserId ? "You" : `Player ${item.sender}`}</strong>
                <p>{item.message}</p>
                <time>{formatDate(item.created_at)}</time>
              </article>
            ))}
          </div>
          <form className="panel-form" onSubmit={sendMessage}>
            <input
              className="auth-input"
              maxLength={2000}
              placeholder="Write a message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
            />
            <button type="submit" className="btn-primary" disabled={sending || !message.trim()}>
              {sending ? "Sending..." : "Send"}
            </button>
          </form>
        </>
      )}
      {error && <p className="panel-error" role="alert">{error}</p>}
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

  const bookableVenues = venues.filter((venue) => venue.accepts_direct_bookings);
  const selectedVenue = bookableVenues.find((venue) => String(venue.id) === venueId);

  const createBooking = async (event) => {
    event.preventDefault();
    if (!venueId) return;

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
            <form className="panel-form panel-form-stacked" onSubmit={createBooking}>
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
                onChange={(event) => setBookingDate(event.target.value)}
                required
              />
              <div className="panel-time-row">
                <input
                  className="auth-input"
                  type="time"
                  aria-label="Start time"
                  value={startTime}
                  onChange={(event) => setStartTime(event.target.value)}
                  required
                />
                <input
                  className="auth-input"
                  type="time"
                  aria-label="End time"
                  value={endTime}
                  onChange={(event) => setEndTime(event.target.value)}
                  required
                />
              </div>
              <label className="panel-label" htmlFor="booking-courts">Courts</label>
              <input
                id="booking-courts"
                className="auth-input"
                type="number"
                min="1"
                max={selectedVenue?.number_of_courts || 1}
                value={courts}
                onChange={(event) => setCourts(event.target.value)}
                required
              />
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
