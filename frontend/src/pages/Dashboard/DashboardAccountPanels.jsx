import { lazy, Suspense, useEffect, useState } from "react";
import { API_BASE, api } from "../../api";
import { FieldError, validateMandatoryFields } from "../../utils/formValidation";

const LocationPicker = lazy(() => import("../../components/LocationPicker"));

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

  const [supportErrors, setSupportErrors] = useState({});
  const [blockError, setBlockError] = useState("");
  const [reportError, setReportError] = useState("");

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
    event.preventDefault();
    const errors = validateMandatoryFields({
      supportSubject,
      supportMessage,
    });
    if (Object.keys(errors).length > 0) {
      setSupportErrors(errors);
      return;
    }
    setSupportErrors({});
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

      <form
        className="panel-form panel-form-stacked"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const errors = validateMandatoryFields({ blockedUserId });
          if (errors.blockedUserId) {
            setBlockError(errors.blockedUserId);
            return;
          }
          setBlockError("");
          submitSafetyAction(
            event,
            "/api/safety/block/",
            { blocked: Number(blockedUserId) },
            setBlocked,
          );
        }}
      >
        <h3 className="game-card-title">Block a player</h3>
        <input
          className="auth-input"
          type="number"
          min="1"
          placeholder="Player account ID"
          value={blockedUserId}
          onChange={(event) => {
            setBlockedUserId(event.target.value);
            if (blockError) setBlockError("");
          }}
        />
        <FieldError message={blockError} />
        <button className="btn-secondary" type="submit">Block player</button>
      </form>

      <form
        className="panel-form panel-form-stacked"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const errors = validateMandatoryFields({ reportedUserId });
          if (errors.reportedUserId) {
            setReportError(errors.reportedUserId);
            return;
          }
          setReportError("");
          submitSafetyAction(
            event,
            "/api/safety/report/",
            { reported_user: Number(reportedUserId), reason: reportReason },
            setReports,
          );
        }}
      >
        <h3 className="game-card-title">Report a player</h3>
        <input
          className="auth-input"
          type="number"
          min="1"
          placeholder="Player account ID"
          value={reportedUserId}
          onChange={(event) => {
            setReportedUserId(event.target.value);
            if (reportError) setReportError("");
          }}
        />
        <FieldError message={reportError} />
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

      <form className="panel-form panel-form-stacked" onSubmit={submitSupport} noValidate>
        <h3 className="game-card-title">Help & support</h3>
        <input
          className="auth-input"
          maxLength={150}
          placeholder="Subject"
          value={supportSubject}
          onChange={(event) => {
            setSupportSubject(event.target.value);
            if (supportErrors.supportSubject) {
              setSupportErrors((prev) => ({ ...prev, supportSubject: "" }));
            }
          }}
        />
        <FieldError message={supportErrors.supportSubject} />
        <textarea
          className="auth-input"
          maxLength={5000}
          placeholder="How can we help?"
          value={supportMessage}
          onChange={(event) => {
            setSupportMessage(event.target.value);
            if (supportErrors.supportMessage) {
              setSupportErrors((prev) => ({ ...prev, supportMessage: "" }));
            }
          }}
        />
        <FieldError message={supportErrors.supportMessage} />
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
    latitude: null,
    longitude: null,
    contact_number: "",
    opening_time: "06:00",
    closing_time: "22:00",
    price_per_hour: "0",
    number_of_courts: "1",
    sports_offered: "badminton",
  });
  const [venueFieldErrors, setVenueFieldErrors] = useState({});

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
    const errors = validateMandatoryFields({
      name: venueForm.name,
      address: venueForm.address,
      contact_number: venueForm.contact_number,
      opening_time: venueForm.opening_time,
      closing_time: venueForm.closing_time,
      number_of_courts: venueForm.number_of_courts,
      price_per_hour: venueForm.price_per_hour,
      sports_offered: venueForm.sports_offered,
    });
    if (Object.keys(errors).length > 0) {
      setVenueFieldErrors(errors);
      return;
    }
    setVenueFieldErrors({});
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
      setVenueForm((current) => ({
        ...current,
        name: "",
        address: "",
        latitude: null,
        longitude: null,
        contact_number: "",
      }));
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
      <form className="panel-form panel-form-stacked" onSubmit={createVenue} noValidate>
        <input className="auth-input" placeholder="Venue name" value={venueForm.name} onChange={(e) => { setVenueForm({ ...venueForm, name: e.target.value }); if (venueFieldErrors.name) setVenueFieldErrors((prev) => ({ ...prev, name: "" })); }} />
        <FieldError message={venueFieldErrors.name} />
        <input className="auth-input" placeholder="Address" value={venueForm.address} onChange={(e) => { setVenueForm({ ...venueForm, address: e.target.value }); if (venueFieldErrors.address) setVenueFieldErrors((prev) => ({ ...prev, address: "" })); }} />
        <FieldError message={venueFieldErrors.address} />
        <Suspense fallback={<p className="panel-hint">Loading map...</p>}>
          <LocationPicker
            addressText={venueForm.address}
            onAddressTextChange={(addr) => {
              setVenueForm((current) => ({ ...current, address: addr }));
              if (venueFieldErrors.address) {
                setVenueFieldErrors((prev) => ({ ...prev, address: "" }));
              }
            }}
            latitude={venueForm.latitude}
            longitude={venueForm.longitude}
            onLocationChange={({ latitude, longitude }) =>
              setVenueForm((current) => ({ ...current, latitude, longitude }))
            }
          />
        </Suspense>
        <input className="auth-input" placeholder="Contact number" value={venueForm.contact_number} onChange={(e) => { setVenueForm({ ...venueForm, contact_number: e.target.value }); if (venueFieldErrors.contact_number) setVenueFieldErrors((prev) => ({ ...prev, contact_number: "" })); }} />
        <FieldError message={venueFieldErrors.contact_number} />
        <input className="auth-input" type="time" aria-label="Opening time" value={venueForm.opening_time} onChange={(e) => { setVenueForm({ ...venueForm, opening_time: e.target.value }); if (venueFieldErrors.opening_time) setVenueFieldErrors((prev) => ({ ...prev, opening_time: "" })); }} />
        <FieldError message={venueFieldErrors.opening_time} />
        <input className="auth-input" type="time" aria-label="Closing time" value={venueForm.closing_time} onChange={(e) => { setVenueForm({ ...venueForm, closing_time: e.target.value }); if (venueFieldErrors.closing_time) setVenueFieldErrors((prev) => ({ ...prev, closing_time: "" })); }} />
        <FieldError message={venueFieldErrors.closing_time} />
        <input className="auth-input" type="number" min="1" aria-label="Number of courts" value={venueForm.number_of_courts} onChange={(e) => { setVenueForm({ ...venueForm, number_of_courts: e.target.value }); if (venueFieldErrors.number_of_courts) setVenueFieldErrors((prev) => ({ ...prev, number_of_courts: "" })); }} />
        <FieldError message={venueFieldErrors.number_of_courts} />
        <input className="auth-input" type="number" min="0" step="0.01" aria-label="Price per hour" value={venueForm.price_per_hour} onChange={(e) => { setVenueForm({ ...venueForm, price_per_hour: e.target.value }); if (venueFieldErrors.price_per_hour) setVenueFieldErrors((prev) => ({ ...prev, price_per_hour: "" })); }} />
        <FieldError message={venueFieldErrors.price_per_hour} />
        <input className="auth-input" placeholder="Sports (comma-separated)" value={venueForm.sports_offered} onChange={(e) => { setVenueForm({ ...venueForm, sports_offered: e.target.value }); if (venueFieldErrors.sports_offered) setVenueFieldErrors((prev) => ({ ...prev, sports_offered: "" })); }} />
        <FieldError message={venueFieldErrors.sports_offered} />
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

  const [orgErrors, setOrgErrors] = useState({});

  const saveOrganizer = async (event) => {
    event.preventDefault();
    setError("");
    const errors = validateMandatoryFields({
      organization_name: form.organization_name,
    });
    if (Object.keys(errors).length > 0) {
      setOrgErrors(errors);
      return;
    }
    setOrgErrors({});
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
          <form className="panel-form panel-form-stacked" onSubmit={saveOrganizer} noValidate>
            <input className="auth-input" placeholder="Organization name" value={form.organization_name} onChange={(e) => { setForm({ ...form, organization_name: e.target.value }); if (orgErrors.organization_name) setOrgErrors((prev) => ({ ...prev, organization_name: "" })); }} />
            <FieldError message={orgErrors.organization_name} />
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
