import { lazy, Suspense, useEffect, useState } from "react";
import { api } from "../../api";
import logoImg from "../../assets/Logo.png";
import { FieldError, validateMandatoryFields } from "../../utils/formValidation";
import { useAutoRefresh } from "../../utils/useAutoRefresh";
import "./VenueOwnerPortal.css";

const LocationPicker = lazy(() => import("../../components/LocationPicker"));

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

const SLOTS = ["5 PM", "6 PM", "7 PM", "8 PM", "9 PM"];
const PRICING_BASE = [
  ["Weekday mornings", 300],
  ["Weekday evenings", 400],
  ["Weekends", 500],
];

export default function VenueOwnerPortal({ user, onBack, onLogout }) {
  const [view, setView] = useState("overview");
  const [filter, setFilter] = useState("All");
  const [grid, setGrid] = useState({});
  const [showAddCourt, setShowAddCourt] = useState(false);
  const [newCourt, setNewCourt] = useState({
    name: "",
    sport: "Badminton",
    surface: "Indoor, wooden floor",
    price_per_hour: "400",
  });
  const [registered, setRegistered] = useState(false);
  const [loadingState, setLoadingState] = useState(true);
  const [regForm, setRegForm] = useState({
    name: "",
    address: "",
    contact_number: "",
    latitude: null,
    longitude: null,
  });
  const [regErrors, setRegErrors] = useState({});
  const [dbCourts, setDbCourts] = useState([]);
  const [dbBookings, setDbBookings] = useState([]);
  const [dbGames, setDbGames] = useState([]);
  const [dbNotifications, setDbNotifications] = useState([]);
  const [portalError, setPortalError] = useState("");
  const [savedProfile, setSavedProfile] = useState(false);
  const [venueProfile, setVenueProfile] = useState({
    name: "",
    address: "",
    latitude: null,
    longitude: null,
    hours: "",
    amenities: "",
  });
  const [prices, setPrices] = useState({});
  const [promos, setPromos] = useState({
    "First-time players, 20% off": true,
    "Off-peak hours, 15% off": false,
  });
  const [featured, setFeatured] = useState({});
  const [settingsToggles, setSettingsToggles] = useState({
    "Email me about new bookings": true,
    "Auto-confirm bookings": false,
    "Show my venue on TRIVAMVIR": true,
  });

  const applyPortalState = (data, { syncForms = false } = {}) => {
    setRegistered(data.registered !== false);
    if (syncForms && data.venue) {
      setVenueProfile({
        name: data.venue.name || "",
        address: data.venue.address || "",
        latitude: data.venue.latitude != null ? Number(data.venue.latitude) : null,
        longitude: data.venue.longitude != null ? Number(data.venue.longitude) : null,
        hours: data.venue.opening_hours_text || "",
        amenities: data.venue.amenities || "",
      });
    }
    const loadedCourts = Array.isArray(data.courts) ? data.courts : [];
    const loadedBookings = Array.isArray(data.bookings) ? data.bookings : [];
    const loadedGames = Array.isArray(data.games) ? data.games : [];
    setDbCourts(loadedCourts);
    setDbBookings(loadedBookings);
    setDbGames(loadedGames);
    if (Array.isArray(data.notifications)) setDbNotifications(data.notifications);
    if (Array.isArray(data.slot_blocks)) {
      const nextGrid = {};
      data.slot_blocks.forEach((b) => {
        nextGrid[`${b.court_label}::${b.slot_label}`] = b.is_blocked ? "blocked" : "open";
      });
      setGrid(nextGrid);
    }
    if (syncForms && data.config) {
      if (data.config.pricing_tiers) setPrices(data.config.pricing_tiers);
      if (data.config.promotions) setPromos((p) => ({ ...p, ...data.config.promotions }));
      if (data.config.featured_games) setFeatured(data.config.featured_games);
      if (data.config.settings) setSettingsToggles((s) => ({ ...s, ...data.config.settings }));
    }
  };

  useEffect(() => {
    let cancelled = false;
    api("/api/venues/portal/state/")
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
      const data = await api("/api/venues/portal/state/");
      applyPortalState(data, { syncForms: false });
    },
    { enabled: !loadingState }
  );

  const patchPortalState = async (payload) => {
    setPortalError("");
    try {
      await api("/api/venues/portal/state/", { method: "PATCH", body: payload });
    } catch (err) {
      setPortalError(err.message);
    }
  };

  const activeTitle = NAV_ITEMS.find(([key]) => key === view)?.[1] || "Overview";
  const unreadCount = dbNotifications.filter((n) => !n.is_read).length;
  const userInitial = (user?.username || "M").charAt(0).toUpperCase();

  const bookings = dbBookings.map((b) => ({
    id: b.id,
    isDb: true,
    who: b.player_name || `Player #${b.player}`,
    court: `${b.number_of_courts} court(s)`,
    time: `${b.booking_date} ${String(b.start_time || "").slice(0, 5)}`,
    src: "TRIVAMVIR",
    amt: `₹${b.total_price}`,
    status: b.status.charAt(0).toUpperCase() + b.status.slice(1),
    rawStatus: b.status,
    totalPrice: Number(b.total_price || 0),
    bookingDate: b.booking_date,
  }));

  const filteredBookings = bookings.filter(
    (b) => filter === "All" || b.status === filter
  );

  const courts = dbCourts.map((c) => ({
    id: c.id,
    sport: c.sport,
    n: c.name,
    d: c.surface,
    price: `₹${Number(c.price_per_hour)}`,
  }));

  const todayIso = new Date().toISOString().slice(0, 10);
  const todaysBookings = bookings.filter((b) => b.bookingDate === todayIso && b.rawStatus !== "cancelled");
  const confirmedRevenue = bookings
    .filter((b) => b.rawStatus === "confirmed")
    .reduce((sum, b) => sum + b.totalPrice, 0);
  const totalSlotsCount = courts.length * SLOTS.length;
  const blockedSlotsCount = courts.reduce(
    (sum, court) =>
      sum + SLOTS.filter((slot) => grid[`${court.n}::${slot}`] === "blocked").length,
    0
  );
  const openSlotsLeft = Math.max(0, totalSlotsCount - blockedSlotsCount);
  const utilisationPct = totalSlotsCount > 0
    ? Math.round((blockedSlotsCount / totalSlotsCount) * 100)
    : 0;

  const stats = [
    { k: "Today's bookings", v: String(todaysBookings.length) },
    { k: "Confirmed revenue", v: `₹${confirmedRevenue.toLocaleString("en-IN")}` },
    { k: "Blocked / used slots", v: `${utilisationPct}%` },
    { k: "Open slots left", v: String(openSlotsLeft) },
  ];

  return (
    <div className="venue-portal-shell">
      <aside className="venue-portal-sidebar">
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
            {registered ? (
              <>
                <b>{venueProfile.name || "Your venue"}</b>{" "}
                {venueProfile.address && (
                  <span className="venue-portal-muted">· {venueProfile.address}</span>
                )}
              </>
            ) : (
              <>
                <b>Venue owner portal</b>{" "}
                <span className="venue-portal-muted">· Register your venue</span>
              </>
            )}
          </div>
          <div className="venue-portal-topbar-right">
            {registered && (
              unreadCount > 0 ? (
                <button
                  type="button"
                  className="venue-portal-muted"
                  style={{ background: "none", border: "none", padding: 0, cursor: "pointer", font: "inherit" }}
                  onClick={() => setView("alerts")}
                >
                  {unreadCount} new {unreadCount === 1 ? "alert" : "alerts"}
                </button>
              ) : (
                <span className="venue-portal-muted">No new alerts</span>
              )
            )}
            <div className="venue-portal-avatar">{userInitial}</div>
          </div>
        </header>

        <main className="venue-portal-content">
          {loadingState ? (
            <p className="venue-portal-muted">Loading venue portal...</p>
          ) : !registered ? (
            <div className="venue-portal-card" style={{ maxWidth: 520 }}>
              <h1 className="venue-portal-h venue-portal-title">Register your venue</h1>
              <p className="venue-portal-muted" style={{ marginTop: 6 }}>
                Register a venue to manage courts, bookings, and pricing.
              </p>
              <form
                noValidate
                onSubmit={async (e) => {
                  e.preventDefault();
                  setPortalError("");
                  const errors = validateMandatoryFields({
                    name: regForm.name,
                    address: regForm.address,
                    contact_number: regForm.contact_number,
                  });
                  if (Object.keys(errors).length > 0) {
                    setRegErrors(errors);
                    return;
                  }
                  setRegErrors({});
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
                        latitude:
                          created.venue.latitude != null
                            ? Number(created.venue.latitude)
                            : null,
                        longitude:
                          created.venue.longitude != null
                            ? Number(created.venue.longitude)
                            : null,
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
                  value={regForm.name}
                  onChange={(e) => {
                    setRegForm((f) => ({ ...f, name: e.target.value }));
                    if (regErrors.name) setRegErrors((prev) => ({ ...prev, name: "" }));
                  }}
                />
                <FieldError message={regErrors.name} />
                <label className="venue-portal-label">Address</label>
                <input
                  className="venue-portal-input"
                  value={regForm.address}
                  onChange={(e) => {
                    setRegForm((f) => ({ ...f, address: e.target.value }));
                    if (regErrors.address) setRegErrors((prev) => ({ ...prev, address: "" }));
                  }}
                />
                <FieldError message={regErrors.address} />
                <label className="venue-portal-label">Pin location on map</label>
                <Suspense fallback={<p className="venue-portal-muted">Loading map...</p>}>
                  <LocationPicker
                    addressText={regForm.address}
                    onAddressTextChange={(addr) => {
                      setRegForm((f) => ({ ...f, address: addr }));
                      if (regErrors.address) setRegErrors((prev) => ({ ...prev, address: "" }));
                    }}
                    latitude={regForm.latitude}
                    longitude={regForm.longitude}
                    onLocationChange={({ latitude, longitude }) =>
                      setRegForm((f) => ({ ...f, latitude, longitude }))
                    }
                  />
                </Suspense>
                <label className="venue-portal-label">Contact phone</label>
                <input
                  className="venue-portal-input"
                  value={regForm.contact_number}
                  onChange={(e) => {
                    setRegForm((f) => ({ ...f, contact_number: e.target.value }));
                    if (regErrors.contact_number) {
                      setRegErrors((prev) => ({ ...prev, contact_number: "" }));
                    }
                  }}
                />
                <FieldError message={regErrors.contact_number} />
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
                    {bookings.length === 0 ? (
                      <div className="venue-portal-muted">No bookings yet.</div>
                    ) : (
                      bookings.slice(0, 4).map((b) => (
                        <div className="venue-portal-row" key={b.id}>
                          <span>
                            {b.time} · {b.who}
                          </span>
                          <span className="venue-portal-muted">{b.court}</span>
                          <span style={{ color: "#ff6500", fontWeight: 600 }}>
                            {b.status}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div className="venue-portal-card">
                  <div className="venue-portal-h" style={{ fontSize: 17 }}>
                    TRIVAMVIR games here
                  </div>
                  <div className="venue-portal-list">
                    {dbGames.length === 0 ? (
                      <div className="venue-portal-muted">No games hosted at this venue yet.</div>
                    ) : (
                      dbGames.slice(0, 4).map((g) => (
                        <div key={g.id}>
                          {g.title}
                          <div className="venue-portal-muted">
                            {new Date(g.date_time).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} · {g.confirmed_players || 1}/{g.max_players} joined
                          </div>
                        </div>
                      ))
                    )}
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
                {filteredBookings.length === 0 ? (
                  <div style={{ padding: 18 }} className="venue-portal-muted">
                    No bookings found.
                  </div>
                ) : (
                  filteredBookings.map((b) => (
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
                        }}
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="venue-portal-btn-sm secondary"
                        onClick={async () => {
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
                        }}
                      >
                        Cancel
                      </button>
                    </span>
                  </div>
                  ))
                )}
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
                {courts.length === 0 ? (
                  <p className="venue-portal-muted" style={{ marginTop: 12 }}>
                    Add courts in Facilities to manage slot availability.
                  </p>
                ) : (
                  courts.map((court) => (
                    <div className="venue-portal-avail-row" key={court.id || court.n}>
                      <b style={{ fontSize: 14 }}>{court.n}</b>
                      {SLOTS.map((slot) => {
                        const key = `${court.n}::${slot}`;
                        const state = grid[key] || "open";
                        const label = state === "blocked" ? "Blocked" : "Free";
                        return (
                          <button
                            key={key}
                            type="button"
                            className={`venue-portal-slot ${state}`}
                            onClick={async () => {
                              const nextState = state === "open" ? "blocked" : "open";
                              setGrid((prev) => ({ ...prev, [key]: nextState }));
                              try {
                                await api("/api/venues/portal/availability/", {
                                  method: "POST",
                                  body: {
                                    court_label: court.n,
                                    slot_label: slot,
                                    is_blocked: nextState === "blocked",
                                  },
                                });
                              } catch (err) {
                                setPortalError(err.message);
                              }
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
            </>
          )}

          {view === "facilities" && (
            <>
              <div className="venue-portal-facilities-grid">
                {courts.length === 0 ? (
                  <p className="venue-portal-muted">No courts added yet.</p>
                ) : (
                  courts.map((c) => (
                    <div className="venue-portal-card" key={c.id || c.n}>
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
                      {c.id && (
                        <button
                          type="button"
                          className="venue-portal-btn-sm secondary"
                          style={{ marginTop: 12 }}
                          onClick={async () => {
                            try {
                              await api(`/api/venues/portal/courts/${c.id}/`, { method: "DELETE" });
                              setDbCourts((prev) => prev.filter((item) => item.id !== c.id));
                            } catch (err) {
                              setPortalError(err.message);
                            }
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
              {showAddCourt ? (
                <form
                  className="venue-portal-card"
                  style={{ marginTop: 18, maxWidth: 460 }}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newCourt.name.trim()) return;
                    setPortalError("");
                    try {
                      const created = await api("/api/venues/portal/courts/", {
                        method: "POST",
                        body: {
                          name: newCourt.name.trim(),
                          sport: newCourt.sport.trim() || "Badminton",
                          surface: newCourt.surface.trim() || "Indoor",
                          price_per_hour: Number(newCourt.price_per_hour) || 400,
                        },
                      });
                      setDbCourts((prev) => [...prev, created]);
                      setNewCourt({ name: "", sport: "Badminton", surface: "Indoor, wooden floor", price_per_hour: "400" });
                      setShowAddCourt(false);
                    } catch (err) {
                      setPortalError(err.message);
                    }
                  }}
                >
                  <label className="venue-portal-label" style={{ marginTop: 0 }}>Court / facility name</label>
                  <input
                    className="venue-portal-input"
                    placeholder="e.g. Court 4 or Table 1"
                    value={newCourt.name}
                    onChange={(e) => setNewCourt((f) => ({ ...f, name: e.target.value }))}
                  />
                  <label className="venue-portal-label">Sport</label>
                  <input
                    className="venue-portal-input"
                    value={newCourt.sport}
                    onChange={(e) => setNewCourt((f) => ({ ...f, sport: e.target.value }))}
                  />
                  <label className="venue-portal-label">Surface / details</label>
                  <input
                    className="venue-portal-input"
                    value={newCourt.surface}
                    onChange={(e) => setNewCourt((f) => ({ ...f, surface: e.target.value }))}
                  />
                  <label className="venue-portal-label">Price per hour (₹)</label>
                  <input
                    className="venue-portal-input"
                    type="number"
                    min="0"
                    value={newCourt.price_per_hour}
                    onChange={(e) => setNewCourt((f) => ({ ...f, price_per_hour: e.target.value }))}
                  />
                  <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
                    <button type="submit" className="venue-portal-btn">Save court</button>
                    <button
                      type="button"
                      className="venue-portal-btn-sm secondary"
                      onClick={() => setShowAddCourt(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  className="venue-portal-btn"
                  style={{ marginTop: 18 }}
                  onClick={() => setShowAddCourt(true)}
                >
                  Add facility
                </button>
              )}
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
              {dbGames.length === 0 ? (
                <div style={{ padding: 18 }} className="venue-portal-muted">
                  No TRIVAMVIR games are currently listed at this venue.
                </div>
              ) : (
                dbGames.map((game) => {
                  const key = String(game.id);
                  const isFeatured = !!featured[key];
                  const joined = `${game.confirmed_players || 1}/${game.max_players}`;
                  const timeText = new Date(game.date_time).toLocaleString([], {
                    dateStyle: "medium",
                    timeStyle: "short",
                  });
                  return (
                    <div
                      key={game.id}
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
                        {game.title}
                        <div className="venue-portal-muted">{timeText}</div>
                      </span>
                      <span className="venue-portal-muted">{joined} joined</span>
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
                          const next = { ...featured, [key]: !isFeatured };
                          setFeatured(next);
                          patchPortalState({ featured_games: next });
                        }}
                      >
                        {isFeatured ? "Featured" : "Feature this game"}
                      </button>
                    </div>
                  );
                })
              )}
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
                      latitude: venueProfile.latitude,
                      longitude: venueProfile.longitude,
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
                <div className="venue-portal-muted" style={{ marginBottom: 10 }}>Map pin</div>
                <Suspense fallback={<p className="venue-portal-muted">Loading map...</p>}>
                  <LocationPicker
                    addressText={venueProfile.address}
                    onAddressTextChange={(addr) => {
                      setSavedProfile(false);
                      setVenueProfile((p) => ({ ...p, address: addr }));
                    }}
                    latitude={venueProfile.latitude}
                    longitude={venueProfile.longitude}
                    onLocationChange={({ latitude, longitude }) => {
                      setSavedProfile(false);
                      setVenueProfile((p) => ({ ...p, latitude, longitude }));
                    }}
                  />
                </Suspense>
                <div className="venue-portal-muted" style={{ marginTop: 10 }}>
                  Click the map or drag the pin to adjust the venue location, then click Save changes.
                </div>
              </div>
            </div>
          )}

          {view === "analytics" && (() => {
            const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
            const dayTotals = { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 };
            bookings
              .filter((b) => b.rawStatus === "confirmed" && b.bookingDate)
              .forEach((b) => {
                const day = dayNames[new Date(`${b.bookingDate}T00:00:00`).getDay()];
                if (day && dayTotals[day] !== undefined) {
                  dayTotals[day] += b.totalPrice;
                }
              });
            const bars = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => [d, dayTotals[d]]);
            const maxBar = Math.max(1, ...bars.map(([, val]) => val));

            const sportCounts = {};
            courts.forEach((c) => {
              sportCounts[c.sport] = (sportCounts[c.sport] || 0) + 1;
            });
            const totalCourts = Math.max(1, courts.length);
            const sportRows = Object.entries(sportCounts).map(([sport, count]) => [
              sport,
              Math.round((count / totalCourts) * 100),
            ]);

            return (
              <div className="venue-portal-two-col">
                <div className="venue-portal-card">
                  <div className="venue-portal-h" style={{ fontSize: 17 }}>
                    Confirmed revenue by weekday (₹)
                  </div>
                  <div className="venue-portal-bars">
                    {bars.map(([day, val]) => (
                      <div className="venue-portal-bar-col" key={day}>
                        <span className="venue-portal-muted">{val}</span>
                        <div
                          className="venue-portal-bar"
                          style={{ height: `${Math.max(4, Math.round((val / maxBar) * 180))}px` }}
                        />
                        <span className="venue-portal-muted">{day}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="venue-portal-card">
                  <div className="venue-portal-h" style={{ fontSize: 17 }}>
                    Courts by sport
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
                    {sportRows.length === 0 ? (
                      <div className="venue-portal-muted">No courts configured yet.</div>
                    ) : (
                      sportRows.map(([sport, pct]) => (
                        <div key={sport}>
                          {sport} ({pct}%)
                          <div
                            className="venue-portal-bar-track"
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
                      ))
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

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
