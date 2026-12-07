import { useEffect, useState } from "react";
import { api } from "../../api";
import logoImg from "../../assets/Logo.png";
import "./VenueOwnerPortal.css";

const NAV_ITEMS = [
  ["overview", "Overview"],
  ["bookings", "Bookings"],
  ["availability", "Availability"],
  ["facilities", "Facilities"],
  ["pricing", "Pricing and promotions"],
  ["listings", "Game listings"],
  ["profile", "Venue profile"],
  ["analytics", "Analytics"],
  ["alerts", "Notifications"],
  ["settings", "Settings"],
];

const INITIAL_BOOKINGS = [
  ["Rohan M", "Court 1", "6:00 PM", "TRIVAMVIR game", "₹400", "Confirmed"],
  ["Aisha K", "Court 2", "6:00 PM", "Direct", "₹400", "Pending"],
  ["Dev Sharma", "Court 3", "7:00 PM", "TRIVAMVIR game", "₹800", "Pending"],
  ["Neha T", "Court 1", "8:00 PM", "Direct", "₹400", "Confirmed"],
  ["Karan P", "Court 2", "9:00 PM", "TRIVAMVIR game", "₹400", "Cancelled"],
  ["Ishita S", "Court 3", "9:00 PM", "Direct", "₹800", "Pending"],
];

const SLOTS = ["5 PM", "6 PM", "7 PM", "8 PM", "9 PM"];
const COURTS_LIST = ["Court 1", "Court 2", "Court 3"];
const REVENUE_BARS = [
  ["Mon", 6],
  ["Tue", 8],
  ["Wed", 7],
  ["Thu", 9],
  ["Fri", 12],
  ["Sat", 16],
  ["Sun", 14],
];
const ALERTS = [
  ["New booking request", "Dev Sharma requested Court 3 at 7:00 PM."],
  ["TRIVAMVIR game confirmed", "Badminton doubles at 6:00 PM is full (4/4)."],
  ["Cancellation", "Karan P cancelled Court 2 at 9:00 PM."],
  ["Payout processed", "Your weekly payout is on its way."],
];
const PRICING_BASE = [
  ["Weekday mornings", 300],
  ["Weekday evenings", 400],
  ["Weekends", 500],
];
const GAME_LISTINGS = [
  ["Badminton doubles", "Today 6:00 PM", "3/4"],
  ["Beginner singles ladder", "Sat 8:00 AM", "2/4"],
  ["Sunday league night", "Sun 7:00 PM", "6/8"],
];

export default function VenueOwnerPortal({ user, onBack, onLogout }) {
  const [view, setView] = useState("overview");
  const [filter, setFilter] = useState("All");
  const [bookingStatuses, setBookingStatuses] = useState({});
  const [grid, setGrid] = useState({
    "0-1": "booked",
    "0-3": "booked",
    "1-2": "booked",
    "2-0": "booked",
    "2-4": "booked",
    "0-0": "blocked",
  });
  const [addedFacility, setAddedFacility] = useState(false);
  const [registered, setRegistered] = useState(true);
  const [regForm, setRegForm] = useState({ name: "", address: "", contact_number: "" });
  const [dbCourts, setDbCourts] = useState([]);
  const [dbBookings, setDbBookings] = useState([]);
  const [dbNotifications, setDbNotifications] = useState([]);
  const [portalError, setPortalError] = useState("");
  const [savedProfile, setSavedProfile] = useState(false);
  const [venueProfile, setVenueProfile] = useState({
    name: "Sector 21 Sports Arena",
    address: "Sector 21, Noida, Uttar Pradesh",
    hours: "6:00 AM to 11:00 PM, daily",
    amenities: "Parking, changing rooms, drinking water, first aid",
  });
  const [prices, setPrices] = useState({});
  const [promos, setPromos] = useState({
    "First-time players, 20% off": true,
    "Off-peak hours, 15% off": false,
  });
  const [featured, setFeatured] = useState({});
  const [readAlerts, setReadAlerts] = useState({});
  const [settingsToggles, setSettingsToggles] = useState({
    "Email me about new bookings": true,
    "Auto-confirm bookings": false,
    "Show my venue on TRIVAMVIR": true,
  });

  useEffect(() => {
    let cancelled = false;
    api("/api/venues/portal/state/")
      .then((data) => {
        if (cancelled) return;
        setRegistered(data.registered !== false);
        if (data.venue) {
          setVenueProfile({
            name: data.venue.name || "Sector 21 Sports Arena",
            address: data.venue.address || "",
            hours: data.venue.opening_hours_text || "6:00 AM to 11:00 PM, daily",
            amenities: data.venue.amenities || "",
          });
        }
        if (Array.isArray(data.courts)) setDbCourts(data.courts);
        if (Array.isArray(data.bookings)) setDbBookings(data.bookings);
        if (Array.isArray(data.notifications)) setDbNotifications(data.notifications);
        if (Array.isArray(data.slot_blocks)) {
          setGrid((prev) => {
            const next = { ...prev };
            data.slot_blocks.forEach((b) => {
              const r = COURTS_LIST.indexOf(b.court_label);
              const c = SLOTS.indexOf(b.slot_label);
              if (r !== -1 && c !== -1) {
                next[`${r}-${c}`] = b.is_blocked ? "blocked" : "open";
              }
            });
            return next;
          });
        }
        if (data.config) {
          if (data.config.pricing_tiers) setPrices(data.config.pricing_tiers);
          if (data.config.promotions) setPromos((p) => ({ ...p, ...data.config.promotions }));
          if (data.config.featured_games) setFeatured(data.config.featured_games);
          if (data.config.settings) setSettingsToggles((s) => ({ ...s, ...data.config.settings }));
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
      await api("/api/venues/portal/state/", { method: "PATCH", body: payload });
    } catch (err) {
      setPortalError(err.message);
    }
  };

  const activeTitle = NAV_ITEMS.find(([key]) => key === view)?.[1] || "Overview";
  const unreadCount = dbNotifications.length
    ? dbNotifications.filter((n) => !n.is_read).length
    : ALERTS.length - Object.keys(readAlerts).length;
  const userInitial = (user?.username || "M").charAt(0).toUpperCase();

  const bookings = dbBookings.length
    ? dbBookings.map((b) => ({
        id: b.id,
        isDb: true,
        who: b.player_name || `Player #${b.player}`,
        court: `${b.number_of_courts} court(s)`,
        time: `${b.booking_date} ${String(b.start_time || "").slice(0, 5)}`,
        src: "TRIVAMVIR",
        amt: `₹${b.total_price}`,
        status: b.status.charAt(0).toUpperCase() + b.status.slice(1),
      }))
    : INITIAL_BOOKINGS.map((row, index) => ({
        id: index,
        isDb: false,
        who: row[0],
        court: row[1],
        time: row[2],
        src: row[3],
        amt: row[4],
        status: bookingStatuses[index] || row[5],
      }));

  const filteredBookings = bookings.filter(
    (b) => filter === "All" || b.status === filter
  );

  const courts = dbCourts.length
    ? dbCourts.map((c) => ({
        id: c.id,
        sport: c.sport,
        n: c.name,
        d: c.surface,
        price: `₹${Number(c.price_per_hour)}`,
      }))
    : [
        { sport: "Badminton", n: "Court 1", d: "Indoor, wooden floor", price: "₹400" },
        { sport: "Badminton", n: "Court 2", d: "Indoor, wooden floor", price: "₹400" },
        { sport: "Badminton", n: "Court 3", d: "Indoor, synthetic floor", price: "₹400" },
        ...(addedFacility
          ? [{ sport: "Table tennis", n: "Table 1", d: "Indoor, two tables", price: "₹250" }]
          : []),
      ];

  const stats = [
    { k: "Today's bookings", v: "14" },
    { k: "Revenue today", v: "₹9,800" },
    { k: "Court utilisation", v: "72%" },
    { k: "Open slots left", v: "6" },
  ];

  return (
    <div className="venue-portal-shell">
      <aside className="venue-portal-sidebar">
        <div className="venue-portal-brand">
          <img src={logoImg} alt="TRIVAMVIR wings mark" />
          <div className="venue-portal-brand-text">TRIVAMVIR</div>
        </div>
        {NAV_ITEMS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`venue-portal-nav-btn ${view === key ? "active" : ""}`}
            onClick={() => setView(key)}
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
            <b>{venueProfile.name}</b>{" "}
            <span className="venue-portal-muted">· Noida</span>
          </div>
          <div className="venue-portal-topbar-right">
            <span className="venue-portal-muted">{unreadCount} new alerts</span>
            <div className="venue-portal-avatar">{userInitial}</div>
          </div>
        </header>

        <main className="venue-portal-content">
          {!registered ? (
            <div className="venue-portal-card" style={{ maxWidth: 520 }}>
              <h1 className="venue-portal-h venue-portal-title">Register your venue</h1>
              <p className="venue-portal-muted" style={{ marginTop: 6 }}>
                Register a venue to manage courts, bookings, and pricing.
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPortalError("");
                  try {
                    const created = await api("/api/venues/portal/state/", {
                      method: "POST",
                      body: regForm,
                    });
                    setRegistered(true);
                    if (created.venue) {
                      setVenueProfile((p) => ({
                        ...p,
                        name: created.venue.name,
                        address: created.venue.address,
                      }));
                    }
                    if (Array.isArray(created.courts)) setDbCourts(created.courts);
                  } catch (err) {
                    setPortalError(err.message);
                  }
                }}
              >
                <label className="venue-portal-label">Venue name</label>
                <input
                  className="venue-portal-input"
                  required
                  value={regForm.name}
                  onChange={(e) => setRegForm((f) => ({ ...f, name: e.target.value }))}
                />
                <label className="venue-portal-label">Address</label>
                <input
                  className="venue-portal-input"
                  required
                  value={regForm.address}
                  onChange={(e) => setRegForm((f) => ({ ...f, address: e.target.value }))}
                />
                <label className="venue-portal-label">Contact phone</label>
                <input
                  className="venue-portal-input"
                  required
                  value={regForm.contact_number}
                  onChange={(e) => setRegForm((f) => ({ ...f, contact_number: e.target.value }))}
                />
                <button type="submit" className="venue-portal-btn" style={{ marginTop: 18 }}>
                  Register venue
                </button>
              </form>
            </div>
          ) : (
            <>
          <h1 className="venue-portal-h venue-portal-title">{activeTitle}</h1>

          {view === "overview" && (
            <>
              <div className="venue-portal-stats-grid">
                {stats.map((item) => (
                  <div className="venue-portal-card" key={item.k}>
                    <div className="venue-portal-muted">{item.k}</div>
                    <div className="venue-portal-h venue-portal-stat-val">
                      {item.v}
                    </div>
                  </div>
                ))}
              </div>
              <div className="venue-portal-two-col">
                <div className="venue-portal-card">
                  <div className="venue-portal-h" style={{ fontSize: 17 }}>
                    Next bookings
                  </div>
                  <div className="venue-portal-list">
                    {bookings.slice(0, 4).map((b) => (
                      <div className="venue-portal-row" key={b.id}>
                        <span>
                          {b.time} · {b.who}
                        </span>
                        <span className="venue-portal-muted">{b.court}</span>
                        <span style={{ color: "#ff6500", fontWeight: 600 }}>
                          {b.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="venue-portal-card">
                  <div className="venue-portal-h" style={{ fontSize: 17 }}>
                    TRIVAMVIR games here
                  </div>
                  <div className="venue-portal-list">
                    <div>
                      Badminton doubles
                      <div className="venue-portal-muted">
                        Today 6:00 PM · 3/4 joined
                      </div>
                    </div>
                    <div>
                      Beginner singles ladder
                      <div className="venue-portal-muted">
                        Sat 8:00 AM · 2/4 joined
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {view === "bookings" && (
            <>
              <div className="venue-portal-pill-row">
                {["All", "Confirmed", "Pending", "Cancelled"].map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={`venue-portal-pill ${filter === name ? "active" : ""}`}
                    onClick={() => setFilter(name)}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <div
                className="venue-portal-card venue-portal-card-flush"
                style={{ marginTop: 16 }}
              >
                <div className="venue-portal-table-row venue-portal-table-head venue-portal-muted">
                  <span>Customer</span>
                  <span>Court and time</span>
                  <span>Source</span>
                  <span>Amount</span>
                  <span>Status</span>
                  <span>Actions</span>
                </div>
                {filteredBookings.map((b) => (
                  <div className="venue-portal-table-row" key={b.id}>
                    <span>{b.who}</span>
                    <span>
                      {b.court}, {b.time}
                    </span>
                    <span className="venue-portal-muted">{b.src}</span>
                    <span>{b.amt}</span>
                    <span style={{ color: "#ff6500", fontWeight: 600 }}>
                      {b.status}
                    </span>
                    <span style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        className="venue-portal-btn-sm primary"
                        onClick={async () => {
                          if (b.isDb) {
                            try {
                              const updated = await api(`/api/bookings/${b.id}/manage/`, {
                                method: "PATCH",
                                body: { status: "confirmed" },
                              });
                              setDbBookings((prev) =>
                                prev.map((item) => (item.id === b.id ? { ...item, ...updated } : item))
                              );
                            } catch (err) {
                              setPortalError(err.message);
                            }
                          } else {
                            setBookingStatuses((prev) => ({
                              ...prev,
                              [b.id]: "Confirmed",
                            }));
                          }
                        }}
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="venue-portal-btn-sm secondary"
                        onClick={async () => {
                          if (b.isDb) {
                            try {
                              const updated = await api(`/api/bookings/${b.id}/manage/`, {
                                method: "PATCH",
                                body: { status: "cancelled" },
                              });
                              setDbBookings((prev) =>
                                prev.map((item) => (item.id === b.id ? { ...item, ...updated } : item))
                              );
                            } catch (err) {
                              setPortalError(err.message);
                            }
                          } else {
                            setBookingStatuses((prev) => ({
                              ...prev,
                              [b.id]: "Cancelled",
                            }));
                          }
                        }}
                      >
                        Cancel
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}

          {view === "availability" && (
            <>
              <p className="venue-portal-muted" style={{ marginTop: 8 }}>
                Click a free slot to block it, or a blocked slot to reopen it.
                Booked slots are locked.
              </p>
              <div className="venue-portal-card" style={{ marginTop: 16 }}>
                <div className="venue-portal-avail-row" style={{ marginTop: 0 }}>
                  <span />
                  {SLOTS.map((slot) => (
                    <span
                      key={slot}
                      className="venue-portal-muted"
                      style={{ textAlign: "center" }}
                    >
                      {slot}
                    </span>
                  ))}
                </div>
                {COURTS_LIST.map((court, r) => (
                  <div className="venue-portal-avail-row" key={court}>
                    <b style={{ fontSize: 14 }}>{court}</b>
                    {SLOTS.map((_, c) => {
                      const key = `${r}-${c}`;
                      const state = grid[key] || "open";
                      const label =
                        state === "open"
                          ? "Free"
                          : state === "blocked"
                          ? "Blocked"
                          : "Booked";
                      return (
                        <button
                          key={key}
                          type="button"
                          className={`venue-portal-slot ${state}`}
                          onClick={async () => {
                            if (state !== "booked") {
                              const nextState = state === "open" ? "blocked" : "open";
                              setGrid((prev) => ({ ...prev, [key]: nextState }));
                              try {
                                await api("/api/venues/portal/availability/", {
                                  method: "POST",
                                  body: {
                                    court_label: court,
                                    slot_label: SLOTS[c],
                                    is_blocked: nextState === "blocked",
                                  },
                                });
                              } catch (err) {
                                setPortalError(err.message);
                              }
                            }
                          }}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </>
          )}

          {view === "facilities" && (
            <>
              <div className="venue-portal-facilities-grid">
                {courts.map((c) => (
                  <div className="venue-portal-card" key={c.n}>
                    <div
                      style={{
                        color: "#ff6500",
                        fontSize: 12,
                        fontWeight: 600,
                        letterSpacing: "0.06em",
                        textTransform: "uppercase",
                      }}
                    >
                      {c.sport}
                    </div>
                    <div
                      className="venue-portal-h"
                      style={{ fontSize: 20, marginTop: 6 }}
                    >
                      {c.n}
                    </div>
                    <div className="venue-portal-muted" style={{ marginTop: 4 }}>
                      {c.d}
                    </div>
                    <div style={{ marginTop: 12, fontWeight: 600 }}>
                      {c.price} per hour
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="venue-portal-btn"
                style={{ marginTop: 18 }}
                onClick={async () => {
                  const extra = dbCourts.find((c) => c.name === "Table 1");
                  if (extra) {
                    try {
                      await api(`/api/venues/portal/courts/${extra.id}/`, { method: "DELETE" });
                      setDbCourts((prev) => prev.filter((c) => c.id !== extra.id));
                      setAddedFacility(false);
                    } catch (err) {
                      setPortalError(err.message);
                    }
                  } else if (dbCourts.length) {
                    try {
                      const created = await api("/api/venues/portal/courts/", {
                        method: "POST",
                        body: {
                          name: "Table 1",
                          sport: "Table tennis",
                          surface: "Indoor, two tables",
                          price_per_hour: 250,
                        },
                      });
                      setDbCourts((prev) => [...prev, created]);
                      setAddedFacility(true);
                    } catch (err) {
                      setPortalError(err.message);
                    }
                  } else {
                    setAddedFacility((prev) => !prev);
                  }
                }}
              >
                {dbCourts.some((c) => c.name === "Table 1") || addedFacility
                  ? "Remove Table 1"
                  : "Add facility"}
              </button>
            </>
          )}

          {view === "pricing" && (
            <>
              <div
                className="venue-portal-card venue-portal-card-flush"
                style={{ marginTop: 18, maxWidth: 720 }}
              >
                {PRICING_BASE.map(([name, base]) => {
                  const value = prices[name] ?? base;
                  return (
                    <div
                      key={name}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "14px 16px",
                        borderBottom: "1px solid #1a1a1a",
                        fontSize: 14,
                      }}
                    >
                      <span>{name}</span>
                      <span
                        style={{ display: "flex", alignItems: "center", gap: 10 }}
                      >
                        <button
                          type="button"
                          className="venue-portal-stepper-btn"
                          aria-label="Lower price"
                          onClick={() => {
                            const next = { ...prices, [name]: Math.max(100, value - 50) };
                            setPrices(next);
                            patchPortalState({ pricing_tiers: next });
                          }}
                        >
                          -
                        </button>
                        <b style={{ minWidth: 64, textAlign: "center" }}>
                          ₹{value}
                        </b>
                        <button
                          type="button"
                          className="venue-portal-stepper-btn"
                          aria-label="Raise price"
                          onClick={() => {
                            const next = { ...prices, [name]: value + 50 };
                            setPrices(next);
                            patchPortalState({ pricing_tiers: next });
                          }}
                        >
                          +
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>

              <div
                className="venue-portal-h"
                style={{ fontSize: 17, marginTop: 22 }}
              >
                Promotions
              </div>
              <div
                className="venue-portal-card"
                style={{
                  marginTop: 10,
                  maxWidth: 720,
                  display: "flex",
                  flexDirection: "column",
                  gap: 16,
                }}
              >
                {Object.keys(promos).map((key) => {
                  const on = promos[key];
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
                          const next = { ...promos, [key]: !on };
                          setPromos(next);
                          patchPortalState({ promotions: next });
                        }}
                      >
                        <span className="venue-portal-toggle-knob" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {view === "listings" && (
            <div
              className="venue-portal-card venue-portal-card-flush"
              style={{ marginTop: 18, maxWidth: 820 }}
            >
              {GAME_LISTINGS.map(([title, timeText, joined]) => {
                const isFeatured = !!featured[title];
                return (
                  <div
                    key={title}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                      padding: "14px 16px",
                      borderBottom: "1px solid #1a1a1a",
                      fontSize: 14,
                    }}
                  >
                    <span>
                      {title}
                      <div className="venue-portal-muted">{timeText}</div>
                    </span>
                    <span style={{ color: "#a3a3a3" }}>{joined} joined</span>
                    <button
                      type="button"
                      className={`venue-portal-btn-sm ${
                        isFeatured ? "secondary" : "primary"
                      }`}
                      style={
                        isFeatured
                          ? { color: "#ff6500", borderColor: "#ff6500" }
                          : undefined
                      }
                      onClick={() => {
                        const next = { ...featured, [title]: !isFeatured };
                        setFeatured(next);
                        patchPortalState({ featured_games: next });
                      }}
                    >
                      {isFeatured ? "Featured" : "Feature this game"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {view === "profile" && (
            <div className="venue-portal-equal-col">
              <div className="venue-portal-card">
                <label
                  htmlFor="vp-name"
                  className="venue-portal-label"
                  style={{ marginTop: 0 }}
                >
                  Venue name
                </label>
                <input
                  id="vp-name"
                  className="venue-portal-input"
                  value={venueProfile.name}
                  onChange={(e) => {
                    setSavedProfile(false);
                    setVenueProfile((p) => ({ ...p, name: e.target.value }));
                  }}
                />
                <label htmlFor="vp-addr" className="venue-portal-label">
                  Address
                </label>
                <input
                  id="vp-addr"
                  className="venue-portal-input"
                  value={venueProfile.address}
                  onChange={(e) => {
                    setSavedProfile(false);
                    setVenueProfile((p) => ({ ...p, address: e.target.value }));
                  }}
                />
                <label htmlFor="vp-hours" className="venue-portal-label">
                  Opening hours
                </label>
                <input
                  id="vp-hours"
                  className="venue-portal-input"
                  value={venueProfile.hours}
                  onChange={(e) => {
                    setSavedProfile(false);
                    setVenueProfile((p) => ({ ...p, hours: e.target.value }));
                  }}
                />
                <label htmlFor="vp-amenities" className="venue-portal-label">
                  Amenities
                </label>
                <input
                  id="vp-amenities"
                  className="venue-portal-input"
                  value={venueProfile.amenities}
                  onChange={(e) => {
                    setSavedProfile(false);
                    setVenueProfile((p) => ({
                      ...p,
                      amenities: e.target.value,
                    }));
                  }}
                />
                <button
                  type="button"
                  className="venue-portal-btn"
                  style={{ marginTop: 18 }}
                  onClick={async () => {
                    await patchPortalState({
                      name: venueProfile.name,
                      address: venueProfile.address,
                      opening_hours_text: venueProfile.hours,
                      amenities: venueProfile.amenities,
                    });
                    setSavedProfile(true);
                  }}
                >
                  {savedProfile ? "Saved" : "Save changes"}
                </button>
              </div>
              <div className="venue-portal-card">
                <div className="venue-portal-muted">Map pin</div>
                <div className="venue-portal-map-placeholder">
                  <div className="venue-portal-map-pin" />
                </div>
                <div className="venue-portal-muted" style={{ marginTop: 10 }}>
                  Drag the pin to adjust the venue location. Illustrative map.
                </div>
              </div>
            </div>
          )}

          {view === "analytics" && (
            <div className="venue-portal-two-col">
              <div className="venue-portal-card">
                <div className="venue-portal-h" style={{ fontSize: 17 }}>
                  Revenue this week (thousands of rupees)
                </div>
                <div className="venue-portal-bars">
                  {REVENUE_BARS.map(([day, val]) => (
                    <div className="venue-portal-bar-col" key={day}>
                      <span className="venue-portal-muted">{val}</span>
                      <div
                        className="venue-portal-bar"
                        style={{ height: `${Math.round((val / 16) * 180)}px` }}
                      />
                      <span className="venue-portal-muted">{day}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="venue-portal-card">
                <div className="venue-portal-h" style={{ fontSize: 17 }}>
                  Most booked sports
                </div>
                <div
                  style={{
                    marginTop: 14,
                    display: "flex",
                    flexDirection: "column",
                    gap: 14,
                    fontSize: 14,
                  }}
                >
                  {[
                    ["Badminton", 78],
                    ["Table tennis", 44],
                    ["Squash", 21],
                  ].map(([sport, pct]) => (
                    <div key={sport}>
                      {sport}
                      <div
                        style={{
                          height: 6,
                          background: "#292929",
                          borderRadius: 3,
                          marginTop: 6,
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: 6,
                            background: "#ff6500",
                            borderRadius: 3,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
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
              <div style={{ marginTop: 16, display: "flex", gap: 10 }}>
                <div
                  className="venue-portal-card"
                  style={{ maxWidth: 300, flex: 1 }}
                >
                  <div className="venue-portal-muted">Plan</div>
                  <div style={{ fontWeight: 600, marginTop: 4 }}>
                    Venue Pro, monthly
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  style={{
                    height: 40,
                    marginTop: "auto",
                    padding: "0 18px",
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
              </div>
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
