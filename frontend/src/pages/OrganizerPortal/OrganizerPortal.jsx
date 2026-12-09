import { useEffect, useState } from "react";
import { api } from "../../api";
import logoImg from "../../assets/Logo.png";
import { FieldError, validateMandatoryFields } from "../../utils/formValidation";
import { useAutoRefresh } from "../../utils/useAutoRefresh";
import "../VenuePortal/VenueOwnerPortal.css";

const NAV_ITEMS = [
  ["overview", "Overview"],
  ["create", "Create game"],
  ["games", "Manage games"],
  ["parts", "Participants"],
  ["schedule", "Scheduling"],
  ["messages", "Messages"],
  ["history", "Event history"],
  ["analytics", "Analytics"],
  ["profile", "Organizer profile"],
  ["alerts", "Notifications"],
  ["settings", "Settings"],
];

const QUICK_MESSAGES = [
  ["Running late", "Hi all, the game may start 10 minutes late."],
  ["Venue change", "Heads up: the venue has changed, check the game page."],
  ["Payment reminder", "Please pay your share before the game."],
];

export default function OrganizerPortal({ user, onBack, onLogout }) {
  const [view, setView] = useState("overview");
  const [published, setPublished] = useState(false);
  const [gameTitle, setGameTitle] = useState("");
  const [sport, setSport] = useState("Badminton");
  const [venueName, setVenueName] = useState("");
  const [venueAddress, setVenueAddress] = useState("");
  const [gameDate, setGameDate] = useState(() => new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
  const [gameTime, setGameTime] = useState("18:00");
  const [playersNeeded, setPlayersNeeded] = useState("8");
  const [feePerPerson, setFeePerPerson] = useState("100");
  const [selectedGameId, setSelectedGameId] = useState("");
  const [partsTab, setPartsTab] = useState("Roster");
  const [paid, setPaid] = useState({});
  const [here, setHere] = useState({});
  const [audience, setAudience] = useState("All players");
  const [msg, setMsg] = useState("");
  const [sentCount, setSentCount] = useState(null);
  const [dbGames, setDbGames] = useState([]);
  const [registered, setRegistered] = useState(false);
  const [loadingState, setLoadingState] = useState(true);
  const [regForm, setRegForm] = useState({ organization_name: "", description: "" });
  const [regErrors, setRegErrors] = useState({});
  const [dbPastGames, setDbPastGames] = useState([]);
  const [dbParticipantsByGame, setDbParticipantsByGame] = useState({});
  const [dbNotifications, setDbNotifications] = useState([]);
  const [portalError, setPortalError] = useState("");
  const [clubName, setClubName] = useState("");
  const [clubBio, setClubBio] = useState("");
  const [savedProfile, setSavedProfile] = useState(false);
  const [settingsToggles, setSettingsToggles] = useState({
    "Alert me for each join request": true,
    "Auto-promote from waitlist": true,
    "Send reminders 2 hours before": true,
  });

  const applyPortalState = (data, { syncForms = false } = {}) => {
    setRegistered(data.registered !== false);
    if (syncForms && data.organizer) {
      setClubName(data.organizer.organization_name || "");
      setClubBio(data.organizer.description || "");
    }
    const loadedGames = Array.isArray(data.hosted_games) ? data.hosted_games : [];
    setDbGames(loadedGames);
    if (loadedGames.length > 0) {
      setSelectedGameId((prev) => prev || String(loadedGames[0].id));
    }
    if (Array.isArray(data.past_games)) setDbPastGames(data.past_games);
    if (data.participants_by_game) setDbParticipantsByGame(data.participants_by_game);
    if (Array.isArray(data.notifications)) setDbNotifications(data.notifications);
    if (data.portal_state) {
      if (data.portal_state.paid_players) setPaid(data.portal_state.paid_players);
      if (data.portal_state.attendance) setHere(data.portal_state.attendance);
      if (syncForms && data.portal_state.settings) {
        setSettingsToggles((s) => ({ ...s, ...data.portal_state.settings }));
      }
    }
  };

  useEffect(() => {
    let cancelled = false;
    api("/api/organizers/portal/state/")
      .then((data) => {
        if (!cancelled) applyPortalState(data, { syncForms: true });
      })
      .catch((err) => {
        if (!cancelled) setPortalError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoadingState(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useAutoRefresh(
    async () => {
      const data = await api("/api/organizers/portal/state/");
      applyPortalState(data, { syncForms: false });
    },
    { enabled: !loadingState }
  );

  const patchPortalState = async (payload) => {
    setPortalError("");
    try {
      await api("/api/organizers/portal/state/", { method: "PATCH", body: payload });
    } catch (err) {
      setPortalError(err.message);
    }
  };

  const activeTitle = NAV_ITEMS.find(([k]) => k === view)?.[1] || "Overview";
  const unreadCount = dbNotifications.filter((n) => !n.is_read).length;
  const userInitial = (user?.username || "O").charAt(0).toUpperCase();

  const games = dbGames.map((g) => {
    const parts = dbParticipantsByGame[String(g.id)] || [];
    const waitCount = parts.filter((p) => p.status === "waitlisted").length;
    const confirmedCount = parts.filter((p) => p.status === "confirmed").length || g.confirmed_players || 0;
    return {
      id: g.id,
      isDb: true,
      title: g.title,
      when: new Date(g.date_time).toLocaleString([], {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }),
      venue: g.venue_name,
      count: `${confirmedCount}/${g.max_players}`,
      confirmedCount,
      maxPlayers: g.max_players,
      state:
        g.status === "cancelled"
          ? "Cancelled"
          : confirmedCount >= g.max_players
          ? "Full"
          : "Open",
      wait: waitCount ? ` · ${waitCount} on waitlist` : "",
      isCancelled: g.status === "cancelled",
      date_time: g.date_time,
    };
  });

  const activeGameForParts = games.find((g) => String(g.id) === String(selectedGameId)) || games[0] || null;
  const activeGameParticipants = activeGameForParts
    ? dbParticipantsByGame[String(activeGameForParts.id)] || []
    : [];
  const fullRoster = activeGameParticipants.filter((p) => p.status === "confirmed");
  const waitlist = activeGameParticipants.filter((p) => p.status === "waitlisted");

  const allGamesCount = dbGames.length + dbPastGames.length;
  const totalConfirmedAcrossUpcoming = games.reduce((sum, g) => sum + g.confirmedCount, 0);
  const avgFillRate = games.length
    ? Math.round(
        (games.reduce((sum, g) => sum + (g.maxPlayers ? g.confirmedCount / g.maxPlayers : 0), 0) /
          games.length) *
          100
      )
    : 0;

  return (
    <div className="venue-portal-shell">
      <aside className="venue-portal-sidebar" style={{ overflowY: "auto" }}>
        <div className="venue-portal-brand">
          <img src={logoImg} alt="TRIVAMVIR wings mark" />
          <div className="venue-portal-brand-text">TRIVAMVIR</div>
        </div>
        {registered &&
          NAV_ITEMS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`venue-portal-nav-btn ${view === key ? "active" : ""}`}
              style={{ height: 40, flex: "none" }}
              onClick={() => {
                setView(key);
                setPublished(false);
              }}
            >
              {label}
            </button>
          ))}
        <button
          type="button"
          className="venue-portal-back-btn"
          onClick={onBack}
        >
          ← Back to app
        </button>
      </aside>

      <div className="venue-portal-main">
        <header className="venue-portal-topbar">
          <div>
            {registered ? (
              <>
                <b>{clubName || "Your club"}</b>{" "}
                <span className="venue-portal-muted">· Organizer</span>
              </>
            ) : (
              <>
                <b>Organizer portal</b>{" "}
                <span className="venue-portal-muted">· Register your club</span>
              </>
            )}
          </div>
          <div className="venue-portal-topbar-right">
            {registered && (
              <span className="venue-portal-muted">
                {unreadCount > 0 ? `${unreadCount} new alerts` : "No new alerts"}
              </span>
            )}
            <div className="venue-portal-avatar">{userInitial}</div>
          </div>
        </header>

        <main className="venue-portal-content">
          {loadingState ? (
            <p className="venue-portal-muted">Loading organizer portal...</p>
          ) : !registered ? (
            <div className="venue-portal-card" style={{ maxWidth: 520 }}>
              <h1 className="venue-portal-h venue-portal-title">Register as organizer</h1>
              <p className="venue-portal-muted" style={{ marginTop: 6 }}>
                Create an organizer profile to host games and manage participants.
              </p>
              <form
                noValidate
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPortalError("");
                  const errors = validateMandatoryFields({
                    organization_name: regForm.organization_name,
                  });
                  if (Object.keys(errors).length > 0) {
                    setRegErrors(errors);
                    return;
                  }
                  setRegErrors({});
                  try {
                    const created = await api("/api/organizers/portal/state/", {
                      method: "POST",
                      body: regForm,
                    });
                    setRegistered(true);
                    if (created.organizer) {
                      setClubName(created.organizer.organization_name);
                      setClubBio(created.organizer.description || "");
                    }
                  } catch (err) {
                    setPortalError(err.message);
                  }
                }}
              >
                <label className="venue-portal-label">Club or organization name</label>
                <input
                  className="venue-portal-input"
                  value={regForm.organization_name}
                  onChange={(e) => {
                    setRegForm((f) => ({ ...f, organization_name: e.target.value }));
                    if (regErrors.organization_name) {
                      setRegErrors((prev) => ({ ...prev, organization_name: "" }));
                    }
                  }}
                />
                <FieldError message={regErrors.organization_name} />
                <label className="venue-portal-label">Description</label>
                <input
                  className="venue-portal-input"
                  value={regForm.description}
                  onChange={(e) => setRegForm((f) => ({ ...f, description: e.target.value }))}
                />
                <button type="submit" className="venue-portal-btn" style={{ marginTop: 18 }}>
                  Register organizer
                </button>
              </form>
            </div>
          ) : (
            <>
          <h1 className="venue-portal-h venue-portal-title">{activeTitle}</h1>

          {view === "overview" && (
            <>
              <div className="venue-portal-stats-grid">
                {[
                  { k: "Upcoming games", v: String(games.filter((g) => !g.isCancelled).length) },
                  { k: "Confirmed players", v: String(totalConfirmedAcrossUpcoming) },
                  { k: "Fill rate", v: `${avgFillRate}%` },
                  { k: "Past events", v: String(dbPastGames.length) },
                ].map((s) => (
                  <div className="venue-portal-card" key={s.k}>
                    <div className="venue-portal-muted">{s.k}</div>
                    <div className="venue-portal-h venue-portal-stat-val">
                      {s.v}
                    </div>
                  </div>
                ))}
              </div>
              <div
                className="venue-portal-card venue-portal-card-flush"
                style={{ marginTop: 18 }}
              >
                <div className="portal-row-flush">
                  <b>Upcoming games</b>
                  <button
                    type="button"
                    className="venue-portal-btn"
                    onClick={() => setView("create")}
                  >
                    Create game
                  </button>
                </div>
                {games.length === 0 ? (
                  <div style={{ padding: 18 }} className="venue-portal-muted">
                    No upcoming games yet. Create a game to get started.
                  </div>
                ) : (
                  games.map((g) => (
                    <div className="portal-row-flush" key={g.id}>
                      <span>
                        {g.title}
                        <div className="venue-portal-muted">
                          {g.when} · {g.venue}
                        </div>
                      </span>
                      <span>{g.count} joined</span>
                      <span style={{ color: "#ff6500", fontWeight: 600 }}>
                        {g.state}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {view === "create" &&
            (!published ? (
              <div
                className="venue-portal-card"
                style={{ marginTop: 18, maxWidth: 640 }}
              >
                <label
                  htmlFor="org-title"
                  className="venue-portal-label"
                  style={{ marginTop: 0 }}
                >
                  Game title
                </label>
                <input
                  id="org-title"
                  className="venue-portal-input"
                  placeholder="e.g. Sunday Doubles Badminton"
                  value={gameTitle}
                  onChange={(e) => setGameTitle(e.target.value)}
                />

                <div>
                  <div className="venue-portal-label">Sport</div>
                  <div
                    style={{
                      marginTop: 8,
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    {["Badminton", "Football", "Cricket", "Tennis"].map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        className={`venue-portal-pill ${
                          sport === opt ? "active" : ""
                        }`}
                        onClick={() => setSport(opt)}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>

                <label htmlFor="org-venue" className="venue-portal-label">
                  Venue name
                </label>
                <input
                  id="org-venue"
                  className="venue-portal-input"
                  placeholder="e.g. City Sports Complex"
                  value={venueName}
                  onChange={(e) => setVenueName(e.target.value)}
                />

                <label htmlFor="org-address" className="venue-portal-label">
                  Venue address
                </label>
                <input
                  id="org-address"
                  className="venue-portal-input"
                  placeholder="e.g. MG Road, Sector 14"
                  value={venueAddress}
                  onChange={(e) => setVenueAddress(e.target.value)}
                />

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 14,
                  }}
                >
                  <div>
                    <label htmlFor="org-date" className="venue-portal-label">
                      Date
                    </label>
                    <input
                      id="org-date"
                      type="date"
                      className="venue-portal-input"
                      value={gameDate}
                      onChange={(e) => setGameDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="org-time" className="venue-portal-label">
                      Starts at
                    </label>
                    <input
                      id="org-time"
                      type="time"
                      className="venue-portal-input"
                      value={gameTime}
                      onChange={(e) => setGameTime(e.target.value)}
                    />
                  </div>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 14,
                  }}
                >
                  <div>
                    <label htmlFor="org-players" className="venue-portal-label">
                      Players needed
                    </label>
                    <input
                      id="org-players"
                      type="number"
                      min="2"
                      className="venue-portal-input"
                      value={playersNeeded}
                      onChange={(e) => setPlayersNeeded(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="org-fee" className="venue-portal-label">
                      Fee per person (₹)
                    </label>
                    <input
                      id="org-fee"
                      className="venue-portal-input"
                      value={feePerPerson}
                      onChange={(e) => setFeePerPerson(e.target.value)}
                    />
                  </div>
                </div>

                <button
                  type="button"
                  className="venue-portal-btn"
                  style={{ marginTop: 20, height: 46 }}
                  onClick={async () => {
                    setPortalError("");
                    if (!gameTitle.trim()) {
                      setPortalError("Please enter a game title.");
                      return;
                    }
                    try {
                      const isoDateTime = new Date(`${gameDate}T${gameTime}`).toISOString();
                      const created = await api("/api/organizers/portal/games/", {
                        method: "POST",
                        body: {
                          title: gameTitle.trim(),
                          sport: sport.toLowerCase(),
                          venue_name: venueName.trim() || clubName || "Venue TBD",
                          address: venueAddress.trim() || "Address TBD",
                          date_time: isoDateTime,
                          max_players: Math.max(2, Number(playersNeeded) || 8),
                          description: feePerPerson ? `Fee: ₹${feePerPerson}` : "",
                        },
                      });
                      setDbGames((prev) => [created, ...prev]);
                      setSelectedGameId(String(created.id));
                      setGameTitle("");
                      setPublished(true);
                    } catch (err) {
                      setPortalError(err.message);
                    }
                  }}
                >
                  Publish game
                </button>
              </div>
            ) : (
              <div
                className="venue-portal-card"
                style={{ marginTop: 18, maxWidth: 640 }}
              >
                <div
                  className="venue-portal-h"
                  style={{ fontSize: 22, color: "#ff6500" }}
                >
                  Game published
                </div>
                <p className="venue-portal-muted" style={{ marginTop: 8 }}>
                  Nearby players can now find and join it. You will get an alert
                  for each request.
                </p>
                <button
                  type="button"
                  className="venue-portal-btn"
                  style={{ marginTop: 16 }}
                  onClick={() => {
                    setPublished(false);
                    setView("parts");
                  }}
                >
                  Manage participants
                </button>
              </div>
            ))}

          {view === "games" && (
            <div
              className="venue-portal-card venue-portal-card-flush"
              style={{ marginTop: 18 }}
            >
              {games.length === 0 ? (
                <div style={{ padding: 18 }} className="venue-portal-muted">
                  No upcoming games yet.
                </div>
              ) : (
                games.map((g) => (
                  <div className="portal-row-flush" key={g.id}>
                    <span>
                      {g.title}
                      <div className="venue-portal-muted">
                        {g.when} · {g.venue}
                      </div>
                    </span>
                    <span>
                      {g.count} joined{g.wait}
                    </span>
                    <span style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        className="venue-portal-btn-sm primary"
                        onClick={() => {
                          setSelectedGameId(String(g.id));
                          setView("parts");
                        }}
                      >
                        Participants
                      </button>
                      <button
                        type="button"
                        className="venue-portal-btn-sm secondary"
                        onClick={async () => {
                          try {
                            const updated = await api(
                              `/api/organizers/portal/games/${g.id}/`,
                              {
                                method: "PATCH",
                                body: {
                                  status: g.isCancelled ? "open" : "cancelled",
                                },
                              }
                            );
                            setDbGames((prev) =>
                              prev.map((item) => (item.id === g.id ? updated : item))
                            );
                          } catch (err) {
                            setPortalError(err.message);
                          }
                        }}
                      >
                        {g.isCancelled ? "Reopen" : "Cancel"}
                      </button>
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {view === "parts" && (
            <>
              {games.length === 0 ? (
                <p className="venue-portal-muted" style={{ marginTop: 12 }}>
                  Create a game first to manage participants.
                </p>
              ) : (
                <>
                  <div style={{ marginTop: 10, maxWidth: 420 }}>
                    <select
                      className="venue-portal-input"
                      aria-label="Select game"
                      value={activeGameForParts ? String(activeGameForParts.id) : ""}
                      onChange={(e) => setSelectedGameId(e.target.value)}
                    >
                      {games.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.title} ({g.when})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="venue-portal-pill-row">
                    {["Roster", "Waitlist", "Attendance"].map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        className={`venue-portal-pill ${
                          partsTab === tab ? "active" : ""
                        }`}
                        onClick={() => setPartsTab(tab)}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>
                  <div
                    className="venue-portal-card venue-portal-card-flush"
                    style={{ marginTop: 14 }}
                  >
                    {partsTab === "Roster" &&
                      (fullRoster.length === 0 ? (
                        <div style={{ padding: 18 }} className="venue-portal-muted">
                          No confirmed players yet.
                        </div>
                      ) : (
                        fullRoster.map((p) => {
                          const key = String(p.id);
                          const isPaid = !!paid[key];
                          return (
                            <div className="portal-row-flush" key={p.id}>
                              <span style={{ flex: 1 }}>
                                {p.player_name}
                                <div className="venue-portal-muted">
                                  Confirmed{isPaid ? " · Paid" : " · Payment pending"}
                                </div>
                              </span>
                              <button
                                type="button"
                                className={`venue-portal-btn-sm ${
                                  isPaid ? "secondary" : "primary"
                                }`}
                                style={
                                  isPaid
                                    ? { color: "#ff6500", borderColor: "#ff6500" }
                                    : undefined
                                }
                                onClick={() => {
                                  const next = { ...paid, [key]: !isPaid };
                                  setPaid(next);
                                  patchPortalState({ paid_players: next });
                                }}
                              >
                                {isPaid ? "Paid" : "Mark paid"}
                              </button>
                            </div>
                          );
                        })
                      ))}
                    {partsTab === "Waitlist" &&
                      (waitlist.length === 0 ? (
                        <div style={{ padding: 18 }} className="venue-portal-muted">
                          No players on the waitlist.
                        </div>
                      ) : (
                        waitlist.map((p) => (
                          <div className="portal-row-flush" key={p.id}>
                            <span style={{ flex: 1 }}>
                              {p.player_name}
                              <div className="venue-portal-muted">On waitlist</div>
                            </span>
                            <button
                              type="button"
                              className="venue-portal-btn-sm primary"
                              onClick={async () => {
                                try {
                                  const updated = await api("/api/organizers/portal/promote/", {
                                    method: "POST",
                                    body: { participation_id: p.id },
                                  });
                                  setDbParticipantsByGame((prev) => {
                                    const gKey = String(activeGameForParts.id);
                                    const current = prev[gKey] || [];
                                    return {
                                      ...prev,
                                      [gKey]: current.map((item) =>
                                        item.id === p.id ? { ...item, ...updated } : item
                                      ),
                                    };
                                  });
                                } catch (err) {
                                  setPortalError(err.message);
                                }
                              }}
                            >
                              Promote
                            </button>
                          </div>
                        ))
                      ))}
                    {partsTab === "Attendance" &&
                      (fullRoster.length === 0 ? (
                        <div style={{ padding: 18 }} className="venue-portal-muted">
                          No confirmed players yet.
                        </div>
                      ) : (
                        fullRoster.map((p) => {
                          const key = String(p.id);
                          const isHere = !!here[key];
                          return (
                            <div className="portal-row-flush" key={p.id}>
                              <span style={{ flex: 1 }}>
                                {p.player_name}
                                <div className="venue-portal-muted">Confirmed</div>
                              </span>
                              <button
                                type="button"
                                className={`venue-portal-btn-sm ${
                                  isHere ? "secondary" : "primary"
                                }`}
                                style={
                                  isHere
                                    ? { color: "#ff6500", borderColor: "#ff6500" }
                                    : undefined
                                }
                                onClick={() => {
                                  const next = { ...here, [key]: !isHere };
                                  setHere(next);
                                  patchPortalState({ attendance: next });
                                }}
                              >
                                {isHere ? "Present" : "Mark present"}
                              </button>
                            </div>
                          );
                        })
                      ))}
                  </div>
                </>
              )}
            </>
          )}

          {view === "schedule" && (
            <div
              className="venue-portal-card venue-portal-card-flush"
              style={{ marginTop: 18 }}
            >
              {games.length === 0 ? (
                <div style={{ padding: 18 }} className="venue-portal-muted">
                  No upcoming games to schedule.
                </div>
              ) : (
                games.map((g) => (
                  <div className="portal-row-flush" key={g.id}>
                    <span>
                      <b>{g.title}</b>
                      <div className="venue-portal-muted">
                        {g.when} · {g.venue}
                      </div>
                    </span>
                    <button
                      type="button"
                      className="venue-portal-btn-sm secondary"
                      onClick={async () => {
                        try {
                          const nextDt = new Date(new Date(g.date_time).getTime() + 60 * 60 * 1000).toISOString();
                          const updated = await api(
                            `/api/organizers/portal/games/${g.id}/`,
                            {
                              method: "PATCH",
                              body: { date_time: nextDt },
                            }
                          );
                          setDbGames((prev) =>
                            prev.map((item) => (item.id === g.id ? updated : item))
                          );
                        } catch (err) {
                          setPortalError(err.message);
                        }
                      }}
                    >
                      +1 hr
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {view === "messages" && (
            <div
              className="venue-portal-card"
              style={{ marginTop: 18, maxWidth: 640 }}
            >
              <div className="venue-portal-muted">Send to</div>
              <div className="venue-portal-pill-row" style={{ marginTop: 8 }}>
                {["All players", "Waitlist", "Unpaid"].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    className={`venue-portal-pill ${
                      audience === opt ? "active" : ""
                    }`}
                    onClick={() => {
                      setAudience(opt);
                      setSentCount(null);
                    }}
                  >
                    {opt}
                  </button>
                ))}
              </div>

              <div className="venue-portal-muted" style={{ marginTop: 14 }}>
                Quick message
              </div>
              <div
                style={{
                  marginTop: 8,
                  display: "flex",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                {QUICK_MESSAGES.map(([label, text]) => (
                  <button
                    key={label}
                    type="button"
                    className="venue-portal-pill"
                    style={{ height: 34 }}
                    onClick={() => {
                      setMsg(text);
                      setSentCount(null);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <label htmlFor="org-msg" className="venue-portal-label">
                Message
              </label>
              <textarea
                id="org-msg"
                rows={4}
                className="portal-textarea"
                value={msg}
                onChange={(e) => {
                  setMsg(e.target.value);
                  setSentCount(null);
                }}
              />
              <button
                type="button"
                className="venue-portal-btn"
                style={{ marginTop: 16, height: 44 }}
                onClick={async () => {
                  if (!msg.trim()) return;
                  setPortalError("");
                  try {
                    const res = await api("/api/organizers/portal/messages/", {
                      method: "POST",
                      body: { audience, message: msg.trim() },
                    });
                    setSentCount(res?.recipient_count ?? 0);
                  } catch (err) {
                    setPortalError(err.message);
                  }
                }}
              >
                {sentCount !== null ? `Sent to ${sentCount} player(s)` : "Send message"}
              </button>
            </div>
          )}

          {view === "history" && (
            <div
              className="venue-portal-card venue-portal-card-flush"
              style={{ marginTop: 18 }}
            >
              <div className="portal-row-flush venue-portal-muted">
                <span style={{ flex: 1 }}>Event</span>
                <span style={{ width: 120 }}>Players</span>
                <span style={{ width: 120 }}>Status</span>
              </div>
              {dbPastGames.length === 0 ? (
                <div style={{ padding: 18 }} className="venue-portal-muted">
                  No past events yet.
                </div>
              ) : (
                dbPastGames.map((ev) => (
                  <div className="portal-row-flush" key={ev.id}>
                    <span style={{ flex: 1 }}>
                      {ev.title}
                      <div className="venue-portal-muted">
                        {new Date(ev.date_time).toLocaleString([], {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}{" "}
                        · {ev.venue_name}
                      </div>
                    </span>
                    <span style={{ width: 120 }}>
                      {ev.confirmed_players || 0}/{ev.max_players}
                    </span>
                    <span style={{ width: 120, textTransform: "capitalize" }}>
                      {ev.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {view === "analytics" && (() => {
            const allOrgGames = [...dbGames, ...dbPastGames];
            const totalConfirmed = allOrgGames.reduce(
              (sum, g) => sum + (g.confirmed_players || 0),
              0
            );
            const totalCap = allOrgGames.reduce((sum, g) => sum + (g.max_players || 0), 0);
            const overallFill = totalCap > 0 ? Math.round((totalConfirmed / totalCap) * 100) : 0;

            const playerCounts = {};
            Object.values(dbParticipantsByGame).forEach((list) => {
              (list || []).forEach((p) => {
                if (p.status === "confirmed") {
                  playerCounts[p.player_id] = (playerCounts[p.player_id] || 0) + 1;
                }
              });
            });
            const uniquePlayers = Object.keys(playerCounts).length;
            const repeatPlayers = Object.values(playerCounts).filter((c) => c > 1).length;
            const repeatPct = uniquePlayers > 0 ? Math.round((repeatPlayers / uniquePlayers) * 100) : 0;

            const presentCount = Object.values(here).filter(Boolean).length;
            const showUpPct = uniquePlayers > 0 ? Math.round((presentCount / Math.max(1, totalConfirmed)) * 100) : 0;

            const recentBars = allOrgGames.slice(0, 6).map((g, idx) => {
              const pct = g.max_players
                ? Math.min(100, Math.round(((g.confirmed_players || 0) / g.max_players) * 100))
                : 0;
              return [g.title.slice(0, 8) || `G${idx + 1}`, pct];
            });

            return (
              <>
                <div className="venue-portal-stats-grid">
                  {[
                    { k: "Fill rate", v: `${overallFill}%` },
                    { k: "Show-up rate", v: `${Math.min(100, showUpPct)}%` },
                    { k: "Repeat players", v: `${repeatPct}%` },
                    { k: "Games hosted", v: String(allGamesCount) },
                  ].map((s) => (
                    <div className="venue-portal-card" key={s.k}>
                      <div className="venue-portal-muted">{s.k}</div>
                      <div className="venue-portal-h venue-portal-stat-val">
                        {s.v}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="venue-portal-card" style={{ marginTop: 14 }}>
                  <div className="venue-portal-h" style={{ fontSize: 17 }}>
                    Fill rate by game (%)
                  </div>
                  {recentBars.length === 0 ? (
                    <p className="venue-portal-muted" style={{ marginTop: 12 }}>
                      No hosted games yet.
                    </p>
                  ) : (
                    <div className="venue-portal-bars" style={{ height: 200 }}>
                      {recentBars.map(([label, pct], i) => (
                        <div className="venue-portal-bar-col" key={`${label}-${i}`}>
                          <span className="venue-portal-muted">{pct}</span>
                          <div
                            className="venue-portal-bar"
                            style={{ height: `${Math.max(4, Math.round((pct / 100) * 150))}px` }}
                          />
                          <span className="venue-portal-muted">{label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            );
          })()}

          {view === "profile" && (
            <div
              className="venue-portal-card"
              style={{ marginTop: 18, maxWidth: 640 }}
            >
              <div style={{ color: "#ff6500", fontWeight: 600, fontSize: 14 }}>
                Verified organizer
              </div>
              <label htmlFor="org-gn" className="venue-portal-label">
                Group or club name
              </label>
              <input
                id="org-gn"
                className="venue-portal-input"
                value={clubName}
                onChange={(e) => {
                  setClubName(e.target.value);
                  setSavedProfile(false);
                }}
              />
              <label htmlFor="org-bio" className="venue-portal-label">
                About
              </label>
              <input
                id="org-bio"
                className="venue-portal-input"
                value={clubBio}
                onChange={(e) => {
                  setClubBio(e.target.value);
                  setSavedProfile(false);
                }}
              />
              <label htmlFor="org-plan" className="venue-portal-label">
                Plan
              </label>
              <input
                id="org-plan"
                className="venue-portal-input"
                value="Organizer / Club, monthly"
                disabled
              />
              <button
                type="button"
                className="venue-portal-btn"
                style={{ marginTop: 18 }}
                onClick={async () => {
                  await patchPortalState({
                    organization_name: clubName,
                    description: clubBio,
                  });
                  setSavedProfile(true);
                }}
              >
                {savedProfile ? "Saved" : "Save changes"}
              </button>
            </div>
          )}

          {view === "alerts" && (
            <div
              style={{
                marginTop: 18,
                display: "flex",
                flexDirection: "column",
                gap: 10,
                maxWidth: 720,
              }}
            >
              {dbNotifications.length === 0 ? (
                <p className="venue-portal-muted">No notifications yet.</p>
              ) : (
                dbNotifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    className={`venue-portal-alert-btn ${n.is_read ? "read" : ""}`}
                    onClick={async () => {
                      if (n.is_read) return;
                      try {
                        const updated = await api(`/api/notifications/${n.id}/read/`, {
                          method: "PATCH",
                        });
                        setDbNotifications((prev) =>
                          prev.map((item) => (item.id === n.id ? updated : item))
                        );
                      } catch (err) {
                        setPortalError(err.message);
                      }
                    }}
                  >
                    <b style={{ fontSize: 14 }}>{n.title}</b>
                    <div style={{ fontSize: 13, marginTop: 4 }}>{n.message}</div>
                  </button>
                ))
              )}
            </div>
          )}

          {view === "settings" && (
            <>
              <div
                className="venue-portal-card"
                style={{
                  marginTop: 18,
                  maxWidth: 520,
                  display: "flex",
                  flexDirection: "column",
                  gap: 16,
                }}
              >
                {Object.keys(settingsToggles).map((key) => {
                  const on = settingsToggles[key];
                  return (
                    <div
                      key={key}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        fontSize: 14,
                      }}
                    >
                      <span>{key}</span>
                      <button
                        type="button"
                        aria-label={key}
                        className={`venue-portal-toggle ${on ? "on" : ""}`}
                        onClick={() => {
                          const next = { ...settingsToggles, [key]: !on };
                          setSettingsToggles(next);
                          patchPortalState({ settings: next });
                        }}
                      >
                        <span className="venue-portal-toggle-knob" />
                      </button>
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={onLogout}
                style={{
                  marginTop: 16,
                  width: 120,
                  height: 40,
                  borderRadius: 12,
                  background: "#111111",
                  border: "1px solid #292929",
                  color: "#ffffff",
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: "pointer",
                }}
              >
                Log out
              </button>
            </>
          )}
          {portalError && (
            <p className="panel-error" role="alert" style={{ marginTop: 14 }}>
              {portalError}
            </p>
          )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
