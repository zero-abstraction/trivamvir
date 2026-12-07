import { useEffect, useState } from "react";
import { api } from "../../api";
import logoImg from "../../assets/Logo.png";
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

const INITIAL_GAMES = [
  ["Weekend badminton league", "Sun, 6:00 PM", "Sector 21 Sports Arena", 6, 8, 0],
  ["Friday 5-a-side football", "Fri, 7:30 PM", "Turf Park, Sector 62", 9, 10, 0],
  ["Saturday box cricket", "Sat, 7:00 AM", "Box Arena, Sector 18", 12, 12, 3],
];

const INITIAL_ROSTER = [
  ["Aarav S", "Intermediate"],
  ["Priya S", "Intermediate"],
  ["Kabir A", "Beginner"],
  ["Neha T", "Advanced"],
  ["Ishita S", "Intermediate"],
  ["Dev K", "Beginner"],
];

const INITIAL_WAITLIST = ["Mehul R", "Sana L", "Tarun B"];

const QUICK_MESSAGES = [
  ["Running late", "Hi all, the game may start 10 minutes late."],
  ["Venue change", "Heads up: the venue has changed, check the game page."],
  ["Payment reminder", "Please pay your share before the game."],
];

const FILL_BARS = [
  ["W1", 72],
  ["W2", 80],
  ["W3", 88],
  ["W4", 85],
  ["W5", 92],
  ["W6", 91],
];

const ALERTS = [
  ["New join request", "Mehul R wants to join Saturday box cricket."],
  ["Waitlist promoted", "Sana L moved into Friday 5-a-side after a drop-out."],
  ["Payment received", "Neha T paid for the weekend badminton league."],
  ["Low fill rate", "Sunday league has 2 spots left, share it to fill them."],
];

const PAST_EVENTS = [
  { t: "Weekend badminton league", d: "Sun, last week", a: "8/8", r: "₹800" },
  { t: "Friday 5-a-side football", d: "Fri, last week", a: "9/10", r: "₹900" },
  { t: "Saturday box cricket", d: "Sat, last week", a: "11/12", r: "₹1,320" },
  { t: "Weekend badminton league", d: "Sun, 2 weeks ago", a: "7/8", r: "₹700" },
];

export default function OrganizerPortal({ user, onBack, onLogout }) {
  const [view, setView] = useState("overview");
  const [published, setPublished] = useState(false);
  const [gameTitle, setGameTitle] = useState("Weekend badminton league");
  const [sport, setSport] = useState("Badminton");
  const [dateChip, setDateChip] = useState("Sun");
  const [timeChip, setTimeChip] = useState("6:00 PM");
  const [playersNeeded, setPlayersNeeded] = useState("8");
  const [feePerPerson, setFeePerPerson] = useState("₹100");
  const [cancelled, setCancelled] = useState({});
  const [partsTab, setPartsTab] = useState("Roster");
  const [paid, setPaid] = useState({});
  const [here, setHere] = useState({});
  const [promoted, setPromoted] = useState({});
  const [rescheduled, setRescheduled] = useState({});
  const [audience, setAudience] = useState("All players");
  const [msg, setMsg] = useState("");
  const [sent, setSent] = useState(false);
  const [dbGames, setDbGames] = useState([]);
  const [registered, setRegistered] = useState(true);
  const [regForm, setRegForm] = useState({ organization_name: "", description: "" });
  const [dbPastGames, setDbPastGames] = useState([]);
  const [dbParticipantsByGame, setDbParticipantsByGame] = useState({});
  const [dbNotifications, setDbNotifications] = useState([]);
  const [portalError, setPortalError] = useState("");
  const [clubName, setClubName] = useState("Noida Weekend Badminton Club");
  const [clubBio, setClubBio] = useState(
    "Friendly weekly badminton for all levels in Sector 21."
  );
  const [savedProfile, setSavedProfile] = useState(false);
  const [readAlerts, setReadAlerts] = useState({});
  const [settingsToggles, setSettingsToggles] = useState({
    "Alert me for each join request": true,
    "Auto-promote from waitlist": true,
    "Send reminders 2 hours before": true,
  });

  useEffect(() => {
    let cancelled = false;
    api("/api/organizers/portal/state/")
      .then((data) => {
        if (cancelled) return;
        setRegistered(data.registered !== false);
        if (data.organizer) {
          setClubName(data.organizer.organization_name || "Noida Weekend Badminton Club");
          setClubBio(data.organizer.description || "");
        }
        if (Array.isArray(data.hosted_games)) setDbGames(data.hosted_games);
        if (Array.isArray(data.past_games)) setDbPastGames(data.past_games);
        if (data.participants_by_game) setDbParticipantsByGame(data.participants_by_game);
        if (Array.isArray(data.notifications)) setDbNotifications(data.notifications);
        if (data.portal_state) {
          if (data.portal_state.paid_players) setPaid(data.portal_state.paid_players);
          if (data.portal_state.attendance) setHere(data.portal_state.attendance);
          if (data.portal_state.settings) {
            setSettingsToggles((s) => ({ ...s, ...data.portal_state.settings }));
          }
        }
      })
      .catch((err) => {
        if (!cancelled) setPortalError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const patchPortalState = async (payload) => {
    setPortalError("");
    try {
      await api("/api/organizers/portal/state/", { method: "PATCH", body: payload });
    } catch (err) {
      setPortalError(err.message);
    }
  };

  const activeTitle = NAV_ITEMS.find(([k]) => k === view)?.[1] || "Overview";
  const unreadCount = dbNotifications.length
    ? dbNotifications.filter((n) => !n.is_read).length
    : ALERTS.length - Object.keys(readAlerts).length;
  const userInitial = (user?.username || "R").charAt(0).toUpperCase();

  const games = dbGames.length
    ? dbGames.map((g) => ({
        id: g.id,
        isDb: true,
        title: g.title,
        when: new Date(g.date_time).toLocaleString([], {
          weekday: "short",
          hour: "numeric",
          minute: "2-digit",
        }),
        venue: g.venue_name,
        count: `${g.confirmed_players || 1}/${g.max_players}`,
        state:
          g.status === "cancelled"
            ? "Cancelled"
            : (g.confirmed_players || 1) >= g.max_players
            ? "Full"
            : "Open",
        wait: "",
        isCancelled: g.status === "cancelled",
        date_time: g.date_time,
      }))
    : INITIAL_GAMES.map((g, i) => {
        const isCancelled = !!cancelled[i];
        return {
          id: i,
          isDb: false,
          title: g[0],
          when: g[1],
          venue: g[2],
          count: `${g[3]}/${g[4]}`,
          state: isCancelled ? "Cancelled" : g[3] === g[4] ? "Full" : "Open",
          wait: g[5] ? ` · ${g[5]} on waitlist` : "",
          isCancelled,
        };
      });

  const promotedRoster = Object.keys(promoted)
    .filter((name) => promoted[name])
    .map((name) => [name, "Promoted from waitlist"]);
  const fullRoster = [...INITIAL_ROSTER, ...promotedRoster];
  const waitlist = INITIAL_WAITLIST.filter((name) => !promoted[name]);
  const audienceCount =
    audience === "All players" ? 6 : audience === "Waitlist" ? 3 : 2;

  return (
    <div className="venue-portal-shell">
      <aside className="venue-portal-sidebar" style={{ overflowY: "auto" }}>
        <div className="venue-portal-brand">
          <img src={logoImg} alt="TRIVAMVIR wings mark" />
          <div className="venue-portal-brand-text">TRIVAMVIR</div>
        </div>
        {NAV_ITEMS.map(([key, label]) => (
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
            <b>{clubName}</b>{" "}
            <span className="venue-portal-muted">· Organizer</span>
          </div>
          <div className="venue-portal-topbar-right">
            <span className="venue-portal-muted">{unreadCount} new alerts</span>
            <div className="venue-portal-avatar">{userInitial}</div>
          </div>
        </header>

        <main className="venue-portal-content">
          {!registered ? (
            <div className="venue-portal-card" style={{ maxWidth: 520 }}>
              <h1 className="venue-portal-h venue-portal-title">Register as organizer</h1>
              <p className="venue-portal-muted" style={{ marginTop: 6 }}>
                Create an organizer profile to host games and manage participants.
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPortalError("");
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
                  required
                  value={regForm.organization_name}
                  onChange={(e) => setRegForm((f) => ({ ...f, organization_name: e.target.value }))}
                />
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
                  { k: "Upcoming games", v: "3" },
                  { k: "Players this week", v: "27" },
                  { k: "Fill rate", v: "91%" },
                  { k: "Collected this month", v: "₹18,400" },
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
                {games.map((g) => (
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
                ))}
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
                  value={gameTitle}
                  onChange={(e) => setGameTitle(e.target.value)}
                />

                {[
                  {
                    label: "Sport",
                    opts: ["Badminton", "Football", "Cricket", "Tennis"],
                    val: sport,
                    set: setSport,
                  },
                  {
                    label: "Date",
                    opts: ["Fri", "Sat", "Sun"],
                    val: dateChip,
                    set: setDateChip,
                  },
                  {
                    label: "Starts at",
                    opts: ["6:00 PM", "7:00 PM", "8:00 PM"],
                    val: timeChip,
                    set: setTimeChip,
                  },
                ].map((grp) => (
                  <div key={grp.label}>
                    <div className="venue-portal-label">{grp.label}</div>
                    <div
                      style={{
                        marginTop: 8,
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      {grp.opts.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          className={`venue-portal-pill ${
                            grp.val === opt ? "active" : ""
                          }`}
                          onClick={() => grp.set(opt)}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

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
                      className="venue-portal-input"
                      value={playersNeeded}
                      onChange={(e) => setPlayersNeeded(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="org-fee" className="venue-portal-label">
                      Fee per person
                    </label>
                    <input
                      id="org-fee"
                      className="venue-portal-input"
                      value={feePerPerson}
                      onChange={(e) => setFeePerPerson(e.target.value)}
                    />
                  </div>
                </div>

                <div className="venue-portal-label">
                  Repeat weekly{" "}
                  <span
                    style={{
                      color: "#ff6500",
                      fontSize: 12,
                      fontWeight: 600,
                      border: "1px solid #ff6500",
                      borderRadius: 8,
                      padding: "2px 8px",
                      marginLeft: 6,
                    }}
                  >
                    Plan feature
                  </span>
                </div>

                <button
                  type="button"
                  className="venue-portal-btn"
                  style={{ marginTop: 20, height: 46 }}
                  onClick={async () => {
                    setPortalError("");
                    try {
                      const created = await api("/api/organizers/portal/games/", {
                        method: "POST",
                        body: {
                          title: gameTitle.trim() || "Weekend badminton league",
                          sport: sport.toLowerCase(),
                          max_players: Math.max(2, Number(playersNeeded) || 8),
                          description: `Fee: ${feePerPerson}`,
                        },
                      });
                      setDbGames((prev) => [created, ...prev]);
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
              {games.map((g) => (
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
                      onClick={() => setView("parts")}
                    >
                      Participants
                    </button>
                    <button
                      type="button"
                      className="venue-portal-btn-sm secondary"
                      onClick={async () => {
                        if (g.isDb) {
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
                        } else {
                          setCancelled((prev) => ({
                            ...prev,
                            [g.id]: !g.isCancelled,
                          }));
                        }
                      }}
                    >
                      {g.isCancelled ? "Reopen" : "Cancel"}
                    </button>
                  </span>
                </div>
              ))}
            </div>
          )}

          {view === "parts" && (
            <>
              <div className="venue-portal-muted" style={{ marginTop: 6 }}>
                Weekend badminton league · Sun 6:00 PM · Sector 21 Sports Arena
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
                  fullRoster.map(([name, level]) => {
                    const isPaid = !!paid[name];
                    return (
                      <div className="portal-row-flush" key={name}>
                        <span style={{ flex: 1 }}>
                          {name}
                          <div className="venue-portal-muted">
                            {level}
                            {isPaid ? " · Paid" : " · Payment pending"}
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
                            const next = { ...paid, [name]: !isPaid };
                            setPaid(next);
                            patchPortalState({ paid_players: next });
                          }}
                        >
                          {isPaid ? "Paid" : "Mark paid"}
                        </button>
                      </div>
                    );
                  })}
                {partsTab === "Waitlist" &&
                  waitlist.map((name) => (
                    <div className="portal-row-flush" key={name}>
                      <span style={{ flex: 1 }}>
                        {name}
                        <div className="venue-portal-muted">On waitlist</div>
                      </span>
                      <button
                        type="button"
                        className="venue-portal-btn-sm primary"
                        onClick={() =>
                          setPromoted((prev) => ({ ...prev, [name]: true }))
                        }
                      >
                        Promote
                      </button>
                    </div>
                  ))}
                {partsTab === "Attendance" &&
                  INITIAL_ROSTER.map(([name, level]) => {
                    const isHere = !!here[name];
                    return (
                      <div className="portal-row-flush" key={name}>
                        <span style={{ flex: 1 }}>
                          {name}
                          <div className="venue-portal-muted">{level}</div>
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
                            const next = { ...here, [name]: !isHere };
                            setHere(next);
                            patchPortalState({ attendance: next });
                          }}
                        >
                          {isHere ? "Present" : "Mark present"}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </>
          )}

          {view === "schedule" && (
            <div
              className="venue-portal-card venue-portal-card-flush"
              style={{ marginTop: 18 }}
            >
              {games.map((g) => {
                const isMoved = !!rescheduled[g.id];
                const [day, time] = g.when.split(", ");
                return (
                  <div className="portal-row-flush" key={g.id}>
                    <span>
                      <b>{day}</b> · {g.title}
                      <div className="venue-portal-muted">
                        {isMoved ? "Moved to 7:00 PM" : time} · {g.venue}
                      </div>
                    </span>
                    <button
                      type="button"
                      className="venue-portal-btn-sm secondary"
                      onClick={() =>
                        setRescheduled((prev) => ({
                          ...prev,
                          [g.id]: !isMoved,
                        }))
                      }
                    >
                      {isMoved ? "Undo" : "Reschedule"}
                    </button>
                  </div>
                );
              })}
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
                      setSent(false);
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
                      setSent(false);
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
                  setSent(false);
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
                    await api("/api/organizers/portal/messages/", {
                      method: "POST",
                      body: { audience, message: msg.trim() },
                    });
                    setSent(true);
                  } catch (err) {
                    setPortalError(err.message);
                  }
                }}
              >
                {sent ? `Sent to ${audienceCount} players` : "Send message"}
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
                <span style={{ width: 120 }}>Attendance</span>
                <span style={{ width: 120 }}>Collected</span>
              </div>
              {PAST_EVENTS.map((ev, idx) => (
                <div className="portal-row-flush" key={idx}>
                  <span style={{ flex: 1 }}>
                    {ev.t}
                    <div className="venue-portal-muted">{ev.d}</div>
                  </span>
                  <span style={{ width: 120 }}>{ev.a}</span>
                  <span style={{ width: 120 }}>{ev.r}</span>
                </div>
              ))}
            </div>
          )}

          {view === "analytics" && (
            <>
              <div className="venue-portal-stats-grid">
                {[
                  { k: "Fill rate", v: "91%" },
                  { k: "Show-up rate", v: "88%" },
                  { k: "Repeat players", v: "64%" },
                  { k: "Games hosted", v: "38" },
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
                  Fill rate by week (%)
                </div>
                <div className="venue-portal-bars" style={{ height: 200 }}>
                  {FILL_BARS.map(([wk, pct]) => (
                    <div className="venue-portal-bar-col" key={wk}>
                      <span className="venue-portal-muted">{pct}</span>
                      <div
                        className="venue-portal-bar"
                        style={{ height: `${Math.round((pct / 100) * 150)}px` }}
                      />
                      <span className="venue-portal-muted">{wk}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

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
              {ALERTS.map(([title, desc], idx) => {
                const isRead = !!readAlerts[idx];
                return (
                  <button
                    key={title}
                    type="button"
                    className={`venue-portal-alert-btn ${isRead ? "read" : ""}`}
                    onClick={() =>
                      setReadAlerts((prev) => ({ ...prev, [idx]: true }))
                    }
                  >
                    <b style={{ fontSize: 14 }}>{title}</b>
                    <div style={{ fontSize: 13, marginTop: 4 }}>{desc}</div>
                  </button>
                );
              })}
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
