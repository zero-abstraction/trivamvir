import { useEffect, useState } from "react";
import { API_BASE, api } from "../../api";

const listFrom = (data) => (
  Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : []
);

function BackButton({ onBack }) {
  return <button className="btn-secondary panel-back" onClick={onBack}>Back to profile</button>;
}

function formatRelativeTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.max(0, Math.floor(diffMs / 1000));
  const diffMin = Math.floor(diffSec / 60);
  const diffHr = Math.floor(diffMin / 60);

  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin} min ago`;
  if (diffHr < 24) return `${diffHr} hr ago`;

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((startOfToday - startOfDate) / 86400000);

  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays} days ago`;
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function NotificationsPanel({ onBack }) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api("/api/notifications/")
      .then((data) => {
        if (!cancelled) {
          setNotifications(listFrom(data));
          setError("");
        }
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const markRead = async (item) => {
    if (item.is_read) return;
    setError("");
    try {
      const updated = await api(`/api/notifications/${item.id}/read/`, { method: "PATCH" });
      setNotifications((current) => current.map((notice) => (
        notice.id === item.id ? updated : notice
      )));
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const markAllRead = async () => {
    const unread = notifications.filter((item) => !item.is_read);
    if (!unread.length) return;
    setMarkingAll(true);
    setError("");
    try {
      const updatedList = await Promise.all(
        unread.map((item) => api(`/api/notifications/${item.id}/read/`, { method: "PATCH" }))
      );
      const byId = new Map(updatedList.map((u) => [u.id, u]));
      setNotifications((current) =>
        current.map((item) => byId.get(item.id) || item)
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setMarkingAll(false);
    }
  };

  const hasUnread = notifications.some((item) => !item.is_read);

  return (
    <section className="dashboard-panel">
      <button type="button" className="btn-secondary panel-back" onClick={onBack}>Back</button>
      <div className="notifications-header-row">
        <h2 className="section-title" style={{ margin: 0 }}>Notifications</h2>
        {hasUnread && (
          <button
            type="button"
            className="notifications-mark-all"
            disabled={markingAll}
            onClick={markAllRead}
          >
            {markingAll ? "Marking..." : "Mark all read"}
          </button>
        )}
      </div>
      {loading && <p className="panel-empty">Loading notifications...</p>}
      {!loading && notifications.length === 0 && !error && (
        <p className="panel-empty">You have no notifications.</p>
      )}
      <div className="notifications-list">
        {notifications.map((item) => {
          const isHighlight = item.notification_type === "game_cancelled" || !item.is_read;
          return (
            <button
              type="button"
              key={item.id}
              className={`notification-card ${item.is_read ? "read" : ""}`}
              onClick={() => markRead(item)}
            >
              <div className="notification-card-top">
                <strong
                  className="notification-card-tag"
                  style={{ color: isHighlight ? "#FF6500" : "#FFFFFF" }}
                >
                  {item.title}
                </strong>
                <span className="notification-card-time">
                  {formatRelativeTime(item.created_at)}
                </span>
              </div>
              <div className="notification-card-body">{item.message}</div>
            </button>
          );
        })}
      </div>
      {error && <p className="panel-error" role="alert">{error}</p>}
    </section>
  );
}

export function AccountPanel({ onBack }) {
  const [verification, setVerification] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [blocked, setBlocked] = useState([]);
  const [reports, setReports] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [blockedUserId, setBlockedUserId] = useState("");
  const [reportedUserId, setReportedUserId] = useState("");
  const [reportReason, setReportReason] = useState("other");
  const [supportSubject, setSupportSubject] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api("/api/verification/me/"),
      api("/api/subscriptions/current/"),
      api("/api/safety/blocked/"),
      api("/api/safety/reports/"),
      api("/api/support/"),
    ])
      .then(([verificationData, subscriptionData, blockedData, reportData, ticketData]) => {
        if (cancelled) return;
        setVerification(verificationData);
        setSubscription(listFrom(subscriptionData)[0] || null);
        setBlocked(listFrom(blockedData));
        setReports(listFrom(reportData));
        setTickets(listFrom(ticketData));
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const submitSafetyAction = async (event, endpoint, payload, update) => {
    event.preventDefault();
    setError("");
    try {
      const created = await api(endpoint, { method: "POST", body: payload });
      update((current) => [created, ...current]);
      return true;
    } catch (requestError) {
      setError(requestError.message);
      return false;
    }
  };

  const submitSupport = async (event) => {
    const saved = await submitSafetyAction(
      event,
      "/api/support/",
      { subject: supportSubject, message: supportMessage },
      setTickets,
    );
    if (saved) {
      setSupportSubject("");
      setSupportMessage("");
    }
  };

  return (
    <section className="dashboard-panel">
      <BackButton onBack={onBack} />
      <h2 className="section-title">Account, safety & support</h2>

      <article className="game-card">
        <h3 className="game-card-title">Verification</h3>
        <p className="panel-copy">
          Phone: {verification?.is_phone_verified ? "Verified" : "Not verified"} ·
          Identity: {verification?.identity_status || "Loading"}
        </p>
        <p className="panel-hint">Verification is reviewed by the platform; this prototype does not send SMS or store identity documents.</p>
      </article>

      <article className="game-card">
        <h3 className="game-card-title">Membership</h3>
        <p className="panel-copy">
          {subscription
            ? `${subscription.plan} plan · ${subscription.status}`
            : "No active membership"}
        </p>
        <p className="panel-hint">Payments are not configured, so membership cannot be purchased in this prototype.</p>
      </article>

      <form className="panel-form panel-form-stacked" onSubmit={(event) => submitSafetyAction(
        event,
        "/api/safety/block/",
        { blocked: Number(blockedUserId) },
        setBlocked,
      )}>
        <h3 className="game-card-title">Block a player</h3>
        <input
          className="auth-input"
          type="number"
          min="1"
          placeholder="Player account ID"
          value={blockedUserId}
          onChange={(event) => setBlockedUserId(event.target.value)}
          required
        />
        <button className="btn-secondary" type="submit">Block player</button>
      </form>

      <form className="panel-form panel-form-stacked" onSubmit={(event) => submitSafetyAction(
        event,
        "/api/safety/report/",
        { reported_user: Number(reportedUserId), reason: reportReason },
        setReports,
      )}>
        <h3 className="game-card-title">Report a player</h3>
        <input
          className="auth-input"
          type="number"
          min="1"
          placeholder="Player account ID"
          value={reportedUserId}
          onChange={(event) => setReportedUserId(event.target.value)}
          required
        />
        <select
          className="auth-input"
          value={reportReason}
          onChange={(event) => setReportReason(event.target.value)}
        >
          {["harassment", "abuse", "fake_profile", "unsafe_behaviour", "spam", "other"].map((reason) => (
            <option key={reason} value={reason}>{reason.replaceAll("_", " ")}</option>
          ))}
        </select>
        <button className="btn-secondary" type="submit">Submit report</button>
      </form>

      <form className="panel-form panel-form-stacked" onSubmit={submitSupport}>
        <h3 className="game-card-title">Help & support</h3>
        <input
          className="auth-input"
          maxLength={150}
          placeholder="Subject"
          value={supportSubject}
          onChange={(event) => setSupportSubject(event.target.value)}
          required
        />
        <textarea
          className="auth-input"
          maxLength={5000}
          placeholder="How can we help?"
          value={supportMessage}
          onChange={(event) => setSupportMessage(event.target.value)}
          required
        />
        <button className="btn-primary" type="submit">Send to support</button>
      </form>

      <h3 className="section-title">My support requests</h3>
      {tickets.length === 0 ? <p className="panel-empty">No support requests yet.</p> : tickets.map((ticket) => (
        <article className="game-card" key={ticket.id}>
          <strong>{ticket.subject}</strong>
          <span className="level-badge">{ticket.status}</span>
          <p className="panel-copy">{ticket.message}</p>
        </article>
      ))}
      <p className="panel-hint">Blocked players: {blocked.length} · Reports submitted: {reports.length}</p>
      {error && <p className="panel-error" role="alert">{error}</p>}
    </section>
  );
}

export function VenueOwnerPanel({ onBack }) {
  const [venues, setVenues] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [error, setError] = useState("");
  const [venueForm, setVenueForm] = useState({
    name: "",
    address: "",
    contact_number: "",
    opening_time: "06:00",
    closing_time: "22:00",
    price_per_hour: "0",
    number_of_courts: "1",
    sports_offered: "badminton",
  });

  const refresh = async () => {
    const [venueData, bookingData] = await Promise.all([
      api("/api/venues/?mine=1"),
      api("/api/bookings/venue/"),
    ]);
    setVenues(listFrom(venueData));
    setBookings(listFrom(bookingData));
  };

  useEffect(() => {
    refresh().catch((requestError) => setError(requestError.message));
  }, []);

  const createVenue = async (event) => {
    event.preventDefault();
    setError("");
    try {
      const venue = await api("/api/venues/", {
        method: "POST",
        body: {
          ...venueForm,
          number_of_courts: Number(venueForm.number_of_courts),
          sports_offered: venueForm.sports_offered.split(",").map((sport) => sport.trim()).filter(Boolean),
        },
      });
      setVenues((current) => [venue, ...current]);
      setVenueForm((current) => ({ ...current, name: "", address: "", contact_number: "" }));
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const updateBooking = async (bookingId, status) => {
    setError("");
    try {
      const updated = await api(`/api/bookings/${bookingId}/manage/`, {
        method: "PATCH",
        body: { status },
      });
      setBookings((current) => current.map((booking) => (
        booking.id === bookingId ? updated : booking
      )));
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return (
    <section className="dashboard-panel">
      <BackButton onBack={onBack} />
      <h2 className="section-title">Venue owner portal</h2>
      <p className="panel-hint">New venues remain unlisted until reviewed by an administrator.</p>
      <form className="panel-form panel-form-stacked" onSubmit={createVenue}>
        <input className="auth-input" placeholder="Venue name" required value={venueForm.name} onChange={(e) => setVenueForm({ ...venueForm, name: e.target.value })} />
        <input className="auth-input" placeholder="Address" required value={venueForm.address} onChange={(e) => setVenueForm({ ...venueForm, address: e.target.value })} />
        <input className="auth-input" placeholder="Contact number" required value={venueForm.contact_number} onChange={(e) => setVenueForm({ ...venueForm, contact_number: e.target.value })} />
        <input className="auth-input" type="time" aria-label="Opening time" required value={venueForm.opening_time} onChange={(e) => setVenueForm({ ...venueForm, opening_time: e.target.value })} />
        <input className="auth-input" type="time" aria-label="Closing time" required value={venueForm.closing_time} onChange={(e) => setVenueForm({ ...venueForm, closing_time: e.target.value })} />
        <input className="auth-input" type="number" min="1" aria-label="Number of courts" required value={venueForm.number_of_courts} onChange={(e) => setVenueForm({ ...venueForm, number_of_courts: e.target.value })} />
        <input className="auth-input" type="number" min="0" step="0.01" aria-label="Price per hour" required value={venueForm.price_per_hour} onChange={(e) => setVenueForm({ ...venueForm, price_per_hour: e.target.value })} />
        <input className="auth-input" placeholder="Sports (comma-separated)" required value={venueForm.sports_offered} onChange={(e) => setVenueForm({ ...venueForm, sports_offered: e.target.value })} />
        <button className="btn-primary" type="submit">Submit venue for review</button>
      </form>
      <h3 className="section-title">My venues</h3>
      {venues.map((venue) => (
        <article className="game-card" key={venue.id}>
          <strong>{venue.name}</strong>
          <span className="level-badge">{venue.is_approved ? "Approved" : "Pending review"}</span>
          <p className="panel-copy">{venue.address}</p>
        </article>
      ))}
      <h3 className="section-title">Booking requests</h3>
      {bookings.filter((booking) => booking.status === "pending").map((booking) => (
        <article className="game-card" key={booking.id}>
          <p className="panel-copy">Booking #{booking.id} at venue #{booking.venue} on {booking.booking_date}</p>
          <div className="panel-actions">
            <button className="btn-primary" onClick={() => updateBooking(booking.id, "confirmed")}>Confirm</button>
            <button className="btn-secondary" onClick={() => updateBooking(booking.id, "rejected")}>Reject</button>
          </div>
        </article>
      ))}
      {error && <p className="panel-error" role="alert">{error}</p>}
    </section>
  );
}

export function OrganizerPanel({ onBack }) {
  const [organizer, setOrganizer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    organization_name: "",
    description: "",
    contact_email: "",
    contact_number: "",
    website: "",
  });

  useEffect(() => {
    api("/api/organizers/me/")
      .then((data) => {
        setOrganizer(data);
        setForm({
          organization_name: data.organization_name || "",
          description: data.description || "",
          contact_email: data.contact_email || "",
          contact_number: data.contact_number || "",
          website: data.website || "",
        });
      })
      .catch((requestError) => {
        if (requestError.status !== 404) setError(requestError.message);
      })
      .finally(() => setLoading(false));
  }, []);

  const saveOrganizer = async (event) => {
    event.preventDefault();
    setError("");
    try {
      const data = await api(
        organizer ? "/api/organizers/me/" : "/api/organizers/register/",
        { method: organizer ? "PATCH" : "POST", body: form },
      );
      setOrganizer(data);
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return (
    <section className="dashboard-panel">
      <BackButton onBack={onBack} />
      <h2 className="section-title">Organizer portal</h2>
      {loading ? <p className="panel-empty">Loading organizer profile...</p> : (
        <>
          {organizer && <p className="panel-hint">Application status: {organizer.status}</p>}
          <form className="panel-form panel-form-stacked" onSubmit={saveOrganizer}>
            <input className="auth-input" placeholder="Organization name" required value={form.organization_name} onChange={(e) => setForm({ ...form, organization_name: e.target.value })} />
            <textarea className="auth-input" placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <input className="auth-input" type="email" placeholder="Contact email" value={form.contact_email} onChange={(e) => setForm({ ...form, contact_email: e.target.value })} />
            <input className="auth-input" placeholder="Contact number" value={form.contact_number} onChange={(e) => setForm({ ...form, contact_number: e.target.value })} />
            <input className="auth-input" type="url" placeholder="Website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            <button className="btn-primary" type="submit">{organizer ? "Save changes" : "Apply as organizer"}</button>
          </form>
        </>
      )}
      {error && <p className="panel-error" role="alert">{error}</p>}
      <a className="panel-link" href={`${API_BASE}/admin/`}>Open Django admin (staff only)</a>
    </section>
  );
}
