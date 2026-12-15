import { lazy, Suspense, useEffect, useState } from "react";
import { api } from "../../api";
import CustomerSupportCard from "../../components/CustomerSupportCard";
import { RatePlayersModal, RateVenueModal } from "../../components/MatchRatingModals";
import { FieldError, validateMandatoryFields } from "../../utils/formValidation";
import { useAutoRefresh } from "../../utils/useAutoRefresh";

const LocationPicker = lazy(() => import("../../components/LocationPicker"));

const listFrom = (data) => (
  Array.isArray(data) ? data : Array.isArray(data?.results) ? data.results : []
);

function BackButton({ onBack }) {
  return <button className="btn-secondary panel-back" onClick={onBack}>Back to Discover</button>;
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

export function NotificationsPanel({ currentUserId, onBack, onOpenGame }) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);
  const [ratingPlayersTarget, setRatingPlayersTarget] = useState(null);
  const [ratingVenueTarget, setRatingVenueTarget] = useState(null);
  const [error, setError] = useState("");

  const loadNotifications = async () => {
    const data = await api("/api/notifications/");
    setNotifications(listFrom(data));
    setError("");
  };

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

  useAutoRefresh(loadNotifications, { enabled: !loading });

  const markNotificationOnlyRead = async (item) => {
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

  const markRead = async (item) => {
    await markNotificationOnlyRead(item);
    if (item.related_game && onOpenGame) {
      onOpenGame(item.related_game);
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
          const isHighlight =
            item.notification_type === "game_cancelled" ||
            item.notification_type === "game_completed" ||
            !item.is_read;
          const isCompletedMatch =
            item.notification_type === "game_completed" && Boolean(item.related_game);

          return (
            <div
              role="button"
              tabIndex={0}
              key={item.id}
              className={`notification-card ${item.is_read ? "read" : ""}`}
              onClick={() => markRead(item)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  markRead(item);
                }
              }}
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
              {isCompletedMatch && (
                <div className="card-rating-actions" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ minHeight: 36, padding: "6px 12px" }}
                    onClick={() => {
                      markNotificationOnlyRead(item);
                      setRatingPlayersTarget({
                        gameId: item.related_game,
                        gameTitle: item.related_game_title || "Completed Match",
                      });
                    }}
                  >
                    Rate players
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ minHeight: 36, padding: "6px 12px" }}
                    onClick={() => {
                      markNotificationOnlyRead(item);
                      setRatingVenueTarget({
                        gameId: item.related_game,
                        gameTitle: item.related_game_title || "Completed Match",
                        venueName: item.related_game_venue || "",
                      });
                    }}
                  >
                    Rate venue
                  </button>
                </div>
              )}
              {item.related_game && (
                <div className="notification-card-link">View game details →</div>
              )}
            </div>
          );
        })}
      </div>
      {error && <p className="panel-error" role="alert">{error}</p>}

      {ratingPlayersTarget && (
        <RatePlayersModal
          gameId={ratingPlayersTarget.gameId}
          gameTitle={ratingPlayersTarget.gameTitle}
          currentUserId={currentUserId}
          onClose={() => setRatingPlayersTarget(null)}
        />
      )}

      {ratingVenueTarget && (
        <RateVenueModal
          gameId={ratingVenueTarget.gameId}
          gameTitle={ratingVenueTarget.gameTitle}
          venueName={ratingVenueTarget.venueName}
          onClose={() => setRatingVenueTarget(null)}
        />
      )}
    </section>
  );
}

function SupportTicketsSection() {
  const [tickets, setTickets] = useState([]);
  const [supportSubject, setSupportSubject] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [error, setError] = useState("");
  const [supportErrors, setSupportErrors] = useState({});
  const [supportAck, setSupportAck] = useState("");
  const [supportSubmitError, setSupportSubmitError] = useState("");
  const [submittingSupport, setSubmittingSupport] = useState(false);
  const [closingTicketId, setClosingTicketId] = useState(null);

  const refreshTickets = async () => {
    const data = await api("/api/support/");
    setTickets(listFrom(data));
  };

  useEffect(() => {
    let cancelled = false;
    setLoadingTickets(true);
    api("/api/support/")
      .then((data) => {
        if (!cancelled) setTickets(listFrom(data));
      })
      .catch((requestError) => {
        if (!cancelled) setError(requestError.message || "Could not load support requests.");
      })
      .finally(() => {
        if (!cancelled) setLoadingTickets(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useAutoRefresh(refreshTickets, { enabled: !loadingTickets });

  const submitSupport = async (event) => {
    event.preventDefault();
    setSupportAck("");
    setSupportSubmitError("");
    const trimmedSubject = supportSubject.trim();
    const trimmedMessage = supportMessage.trim();
    const errors = validateMandatoryFields({
      supportSubject: trimmedSubject,
      supportMessage: trimmedMessage,
    });
    if (Object.keys(errors).length > 0) {
      setSupportErrors(errors);
      return;
    }
    setSupportErrors({});
    setSubmittingSupport(true);
    try {
      const created = await api("/api/support/", {
        method: "POST",
        body: { subject: trimmedSubject, message: trimmedMessage },
      });
      setTickets((current) => [created, ...current]);
      setSupportSubject("");
      setSupportMessage("");
      setSupportAck(
        `Support request #${created.id} submitted (Status: ${created.status}). It is saved under My support requests below.`
      );
    } catch (requestError) {
      setSupportSubmitError(requestError.message || "Could not submit support request.");
    } finally {
      setSubmittingSupport(false);
    }
  };

  const closeSupportTicket = async (ticketId) => {
    setError("");
    setClosingTicketId(ticketId);
    try {
      const updated = await api(`/api/support/${ticketId}/`, {
        method: "PATCH",
        body: { status: "closed" },
      });
      setTickets((current) =>
        current.map((item) => (item.id === ticketId ? updated : item))
      );
    } catch (requestError) {
      setError(requestError.message || "Could not close support request.");
    } finally {
      setClosingTicketId(null);
    }
  };

  return (
    <>
      <form className="panel-form panel-form-stacked" onSubmit={submitSupport} noValidate>
        <h3 className="game-card-title">Help & support</h3>
        <p className="panel-hint" style={{ margin: 0 }}>
          Submit a complaint or issue—your request is saved for our support team to review.
        </p>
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
            if (supportAck) setSupportAck("");
            if (supportSubmitError) setSupportSubmitError("");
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
            if (supportAck) setSupportAck("");
            if (supportSubmitError) setSupportSubmitError("");
          }}
        />
        <FieldError message={supportErrors.supportMessage} />
        {supportAck && <p className="panel-success" role="status">{supportAck}</p>}
        {supportSubmitError && <p className="panel-error" role="alert">{supportSubmitError}</p>}
        <button className="btn-primary" type="submit" disabled={submittingSupport}>
          {submittingSupport ? "Sending..." : "Send to support"}
        </button>
      </form>

      <h3 className="section-title">My support requests ({tickets.length})</h3>
      {loadingTickets && tickets.length === 0 && (
        <p className="panel-hint">Loading support requests...</p>
      )}
      {!loadingTickets && tickets.length === 0 ? (
        <p className="panel-empty">No support requests yet.</p>
      ) : (
        tickets.map((ticket) => (
          <article className="game-card" key={ticket.id}>
            <div className="game-card-top">
              <strong>#{ticket.id} · {ticket.subject}</strong>
              <span className="level-badge">{String(ticket.status || "open").replaceAll("_", " ")}</span>
            </div>
            {ticket.created_at && (
              <div className="panel-hint">
                Submitted {new Date(ticket.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
              </div>
            )}
            <p className="panel-copy">{ticket.message}</p>
            {ticket.status !== "closed" && (
              <button
                type="button"
                className="btn-secondary"
                style={{ minHeight: 34, padding: "4px 12px" }}
                disabled={closingTicketId === ticket.id}
                onClick={() => closeSupportTicket(ticket.id)}
              >
                {closingTicketId === ticket.id ? "Closing..." : "Mark closed"}
              </button>
            )}
          </article>
        ))
      )}
      {error && <p className="panel-error" role="alert">{error}</p>}
    </>
  );
}

export function SupportPanel({ onBack }) {
  return (
    <section className="dashboard-panel">
      <BackButton onBack={onBack} />
      <h2 className="section-title">Customer support</h2>
      <CustomerSupportCard />
      <SupportTicketsSection />
    </section>
  );
}

export function AccountPanel({ onBack, onSafetyChanged }) {
  const [accountUser, setAccountUser] = useState(null);
  const [verification, setVerification] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [blocked, setBlocked] = useState([]);
  const [reports, setReports] = useState([]);
  const [emailVerifyAck, setEmailVerifyAck] = useState("");
  const [emailVerifyErr, setEmailVerifyErr] = useState("");
  const [resendingEmail, setResendingEmail] = useState(false);
  const [blockedUserTarget, setBlockedUserTarget] = useState("");
  const [reportedUserTarget, setReportedUserTarget] = useState("");
  const [reportReason, setReportReason] = useState("other");
  const [reportDescription, setReportDescription] = useState("");
  const [error, setError] = useState("");

  const refreshAccountData = async () => {
    const [verificationRes, subscriptionRes, blockedRes, reportRes] = await Promise.allSettled([
      api("/api/verification/me/"),
      api("/api/subscriptions/current/"),
      api("/api/safety/blocked/"),
      api("/api/safety/reports/"),
    ]);
    if (verificationRes.status === "fulfilled") setVerification(verificationRes.value);
    if (subscriptionRes.status === "fulfilled") {
      setSubscription(listFrom(subscriptionRes.value)[0] || null);
    }
    if (blockedRes.status === "fulfilled") setBlocked(listFrom(blockedRes.value));
    if (reportRes.status === "fulfilled") setReports(listFrom(reportRes.value));
  };

  const handleResendEmailVerification = async () => {
    setEmailVerifyAck("");
    setEmailVerifyErr("");
    setResendingEmail(true);
    try {
      const res = await api("/api/users/resend-verification/", {
        method: "POST",
        body: {},
      });
      setEmailVerifyAck(res.message || "Verification email sent.");
      if (res.is_email_verified) {
        setAccountUser((prev) => (prev ? { ...prev, is_email_verified: true } : prev));
      }
    } catch (requestError) {
      setEmailVerifyErr(requestError.message || "Could not send verification email.");
    } finally {
      setResendingEmail(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      api("/api/users/me/"),
      api("/api/verification/me/"),
      api("/api/subscriptions/current/"),
      api("/api/safety/blocked/"),
      api("/api/safety/reports/"),
    ])
      .then(([userRes, verificationRes, subscriptionRes, blockedRes, reportRes]) => {
        if (cancelled) return;
        if (userRes.status === "fulfilled") setAccountUser(userRes.value);
        if (verificationRes.status === "fulfilled") setVerification(verificationRes.value);
        if (subscriptionRes.status === "fulfilled") {
          setSubscription(listFrom(subscriptionRes.value)[0] || null);
        }
        if (blockedRes.status === "fulfilled") setBlocked(listFrom(blockedRes.value));
        if (reportRes.status === "fulfilled") setReports(listFrom(reportRes.value));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useAutoRefresh(refreshAccountData);

  const [blockError, setBlockError] = useState("");
  const [blockAck, setBlockAck] = useState("");
  const [blocking, setBlocking] = useState(false);
  const [unblockingId, setUnblockingId] = useState(null);
  const [reportError, setReportError] = useState("");
  const [reportDescriptionError, setReportDescriptionError] = useState("");
  const [reportAck, setReportAck] = useState("");
  const [reporting, setReporting] = useState(false);

  const handleBlockSubmit = async (event) => {
    event.preventDefault();
    setBlockAck("");
    const errors = validateMandatoryFields({ blockedUserTarget });
    if (errors.blockedUserTarget) {
      setBlockError("Please enter a player username or account ID.");
      return;
    }
    setBlockError("");
    setBlocking(true);
    try {
      const created = await api("/api/safety/block/", {
        method: "POST",
        body: { identifier: blockedUserTarget.trim() },
      });
      setBlocked((current) => [created, ...current]);
      setBlockedUserTarget("");
      setBlockAck(
        `Player @${created.blocked_username} has been blocked. They will no longer see your games, profile, or activity.`
      );
      onSafetyChanged?.();
    } catch (requestError) {
      setBlockError(requestError.message || "Could not block this player.");
    } finally {
      setBlocking(false);
    }
  };

  const handleUnblock = async (blockItem) => {
    setBlockError("");
    setBlockAck("");
    setUnblockingId(blockItem.blocked);
    try {
      const resp = await api(`/api/safety/block/${blockItem.blocked}/`, {
        method: "DELETE",
      });
      setBlocked((current) => current.filter((item) => item.id !== blockItem.id));
      setBlockAck(resp.detail || `@${blockItem.blocked_username} has been unblocked.`);
      onSafetyChanged?.();
    } catch (requestError) {
      setBlockError(requestError.message || "Could not unblock this player.");
    } finally {
      setUnblockingId(null);
    }
  };

  const handleReportSubmit = async (event) => {
    event.preventDefault();
    setReportAck("");
    const errors = validateMandatoryFields({ reportedUserTarget });
    let hasError = false;
    if (errors.reportedUserTarget) {
      setReportError("Please enter a player username or account ID.");
      hasError = true;
    } else {
      setReportError("");
    }
    if (reportReason === "other" && !reportDescription.trim()) {
      setReportDescriptionError('Please elaborate on the reason when "Other" is selected.');
      hasError = true;
    } else {
      setReportDescriptionError("");
    }
    if (hasError) return;

    setReporting(true);
    try {
      const created = await api("/api/safety/report/", {
        method: "POST",
        body: {
          identifier: reportedUserTarget.trim(),
          reason: reportReason,
          description: reportDescription.trim(),
        },
      });
      setReports((current) => [created, ...current]);
      setReportedUserTarget("");
      setReportDescription("");
      setReportDescriptionError("");
      setReportReason("other");
      setReportAck(
        `Report #${created.id} against @${created.reported_username} has been submitted for staff review (Status: ${created.status}).`
      );
    } catch (requestError) {
      setReportError(requestError.message || "Could not submit report.");
    } finally {
      setReporting(false);
    }
  };

  return (
    <section className="dashboard-panel">
      <BackButton onBack={onBack} />
      <h2 className="section-title">Account, safety & support</h2>

      <article className="game-card">
        <h3 className="game-card-title">Verification</h3>
        <p className="panel-copy">
          Email: {accountUser?.is_email_verified ? "Verified" : "Not verified"} ·
          Phone: {verification?.is_phone_verified ? "Verified" : "Not verified"} ·
          Identity: {verification?.identity_status || "Loading"}
        </p>
        {accountUser && !accountUser.is_email_verified && (
          <div style={{ marginTop: 8 }}>
            <button
              type="button"
              className="btn-secondary"
              disabled={resendingEmail}
              onClick={handleResendEmailVerification}
            >
              {resendingEmail ? "Sending..." : `Verify ${accountUser.email}`}
            </button>
          </div>
        )}
        {emailVerifyAck && <p className="panel-hint">{emailVerifyAck}</p>}
        {emailVerifyErr && <p className="panel-error" role="alert">{emailVerifyErr}</p>}
        <p className="panel-hint">Identity verification is reviewed by the platform; email verification uses a direct link sent to your inbox.</p>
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
        onSubmit={handleBlockSubmit}
      >
        <h3 className="game-card-title">Block a player</h3>
        <p className="panel-hint" style={{ margin: 0 }}>
          Blocked players cannot see your games, profile, ratings, or chat messages.
        </p>
        <input
          className="auth-input"
          type="text"
          placeholder="Player username (e.g. @alex) or account ID"
          value={blockedUserTarget}
          onChange={(event) => {
            setBlockedUserTarget(event.target.value);
            if (blockError) setBlockError("");
            if (blockAck) setBlockAck("");
          }}
        />
        <FieldError message={blockError} />
        {blockAck && <p className="panel-success" role="status">{blockAck}</p>}
        <button className="btn-secondary" type="submit" disabled={blocking}>
          {blocking ? "Blocking..." : "Block player"}
        </button>

        {blocked.length > 0 && (
          <div className="safety-records-list">
            <div className="panel-label">Blocked players ({blocked.length})</div>
            {blocked.map((item) => (
              <div className="safety-record-row" key={item.id}>
                <div>
                  <strong>{item.blocked_name || item.blocked_username || `User #${item.blocked}`}</strong>
                  {item.blocked_username && (
                    <div className="panel-hint">@{item.blocked_username}</div>
                  )}
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ minHeight: 34, padding: "4px 10px" }}
                  disabled={unblockingId === item.blocked}
                  onClick={() => handleUnblock(item)}
                >
                  {unblockingId === item.blocked ? "Unblocking..." : "Unblock"}
                </button>
              </div>
            ))}
          </div>
        )}
      </form>

      <form
        className="panel-form panel-form-stacked"
        noValidate
        onSubmit={handleReportSubmit}
      >
        <h3 className="game-card-title">Report a player</h3>
        <p className="panel-hint" style={{ margin: 0 }}>
          Reports are saved for platform staff to review manually.
        </p>
        <input
          className="auth-input"
          type="text"
          placeholder="Player username (e.g. @alex) or account ID"
          value={reportedUserTarget}
          onChange={(event) => {
            setReportedUserTarget(event.target.value);
            if (reportError) setReportError("");
            if (reportAck) setReportAck("");
          }}
        />
        <FieldError message={reportError} />
        <select
          className="auth-input"
          value={reportReason}
          onChange={(event) => {
            const nextReason = event.target.value;
            setReportReason(nextReason);
            if (nextReason !== "other" && reportDescriptionError) {
              setReportDescriptionError("");
            }
            if (reportAck) setReportAck("");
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
            if (reportAck) setReportAck("");
          }}
        />
        <FieldError message={reportDescriptionError} />
        {reportAck && <p className="panel-success" role="status">{reportAck}</p>}
        <button className="btn-secondary" type="submit" disabled={reporting}>
          {reporting ? "Submitting..." : "Submit report"}
        </button>

        {reports.length > 0 && (
          <div className="safety-records-list">
            <div className="panel-label">Submitted reports ({reports.length})</div>
            {reports.map((report) => (
              <div className="safety-record-row" key={report.id}>
                <div>
                  <strong>
                    {report.reported_name || report.reported_username || `User #${report.reported_user}`}
                  </strong>
                  <div className="panel-hint">
                    {report.reported_username ? `@${report.reported_username} · ` : ""}
                    {String(report.reason || "").replaceAll("_", " ")}
                  </div>
                  {report.description && (
                    <div className="panel-hint">{report.description}</div>
                  )}
                </div>
                <span className="level-badge">{report.status}</span>
              </div>
            ))}
          </div>
        )}
      </form>

      <CustomerSupportCard />
      <SupportTicketsSection />
      <p className="panel-hint">Blocked players: {blocked.length} · Reports submitted: {reports.length}</p>
      {error && <p className="panel-error" role="alert">{error}</p>}
    </section>
  );
}

export function VenueOwnerPanel({ onBack }) {
  const [venues, setVenues] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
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

  useAutoRefresh(refresh);

  const createVenue = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");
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
      setSuccess(`Venue "${venue.name}" submitted! Sent to admin for confirmation.`);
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

  const resubmitVenue = async (venueId) => {
    setError("");
    setSuccess("");
    try {
      const updated = await api(`/api/venues/${venueId}/resubmit/`, { method: "POST" });
      setVenues((current) => current.map((v) => (v.id === venueId ? updated : v)));
      setSuccess(`Venue "${updated.name}" resubmitted to admin for confirmation.`);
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
      {venues.map((venue) => {
        const statusLabel = venue.is_approved || venue.approval_status === "approved"
          ? "Approved"
          : venue.approval_status === "rejected"
            ? "Rejected"
            : "Pending admin review";
        return (
          <article className="game-card" key={venue.id}>
            <strong>{venue.name}</strong>
            <span className="level-badge">{statusLabel}</span>
            <p className="panel-copy">{venue.address}</p>
            {venue.approval_status === "rejected" && venue.rejection_reason && (
              <p className="panel-error">Reason: {venue.rejection_reason}</p>
            )}
            {venue.approval_status === "rejected" && (
              <div className="panel-actions">
                <button className="btn-secondary" type="button" onClick={() => resubmitVenue(venue.id)}>
                  Resubmit for review
                </button>
              </div>
            )}
          </article>
        );
      })}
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
      {success && <p className="panel-success" role="status">{success}</p>}
      {error && <p className="panel-error" role="alert">{error}</p>}
    </section>
  );
}

export function OrganizerPanel({ onBack }) {
  const [organizer, setOrganizer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [form, setForm] = useState({
    organization_name: "",
    description: "",
    contact_email: "",
    contact_number: "",
    website: "",
  });

  const loadOrganizer = async ({ syncForm = false } = {}) => {
    try {
      const data = await api("/api/organizers/me/");
      setOrganizer(data);
      if (syncForm) {
        setForm({
          organization_name: data.organization_name || "",
          description: data.description || "",
          contact_email: data.contact_email || "",
          contact_number: data.contact_number || "",
          website: data.website || "",
        });
      }
    } catch (requestError) {
      if (requestError.status !== 404) setError(requestError.message);
    }
  };

  useEffect(() => {
    loadOrganizer({ syncForm: true }).finally(() => setLoading(false));
  }, []);

  useAutoRefresh(() => loadOrganizer({ syncForm: false }));

  const [orgErrors, setOrgErrors] = useState({});

  const saveOrganizer = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    const errors = validateMandatoryFields({
      organization_name: form.organization_name,
    });
    if (Object.keys(errors).length > 0) {
      setOrgErrors(errors);
      return;
    }
    setOrgErrors({});
    try {
      const isNew = !organizer;
      const isResubmit = organizer?.status === "rejected";
      const data = await api(
        isNew ? "/api/organizers/register/" : "/api/organizers/me/",
        {
          method: isNew ? "POST" : "PATCH",
          body: isResubmit ? { ...form, resubmit: true } : form,
        },
      );
      setOrganizer(data);
      if (isNew || isResubmit) {
        setSuccess("Application submitted! Sent to admin for confirmation.");
      } else {
        setSuccess("Organizer profile saved.");
      }
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const organizerStatusLabel = organizer
    ? organizer.status === "pending"
      ? "Pending admin review"
      : organizer.status.charAt(0).toUpperCase() + organizer.status.slice(1)
    : "";

  return (
    <section className="dashboard-panel">
      <BackButton onBack={onBack} />
      <h2 className="section-title">Organizer portal</h2>
      {loading ? <p className="panel-empty">Loading organizer profile...</p> : (
        <>
          {organizer && (
            <div style={{ marginBottom: 12 }}>
              <span className="level-badge">Status: {organizerStatusLabel}</span>
              {organizer.status === "rejected" && organizer.rejection_reason && (
                <p className="panel-error" style={{ marginTop: 6 }}>
                  Reason: {organizer.rejection_reason}
                </p>
              )}
            </div>
          )}
          <form className="panel-form panel-form-stacked" onSubmit={saveOrganizer} noValidate>
            <input className="auth-input" placeholder="Organization name" value={form.organization_name} onChange={(e) => { setForm({ ...form, organization_name: e.target.value }); if (orgErrors.organization_name) setOrgErrors((prev) => ({ ...prev, organization_name: "" })); }} />
            <FieldError message={orgErrors.organization_name} />
            <textarea className="auth-input" placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            <input className="auth-input" type="email" placeholder="Contact email" value={form.contact_email} onChange={(e) => setForm({ ...form, contact_email: e.target.value })} />
            <input className="auth-input" placeholder="Contact number" value={form.contact_number} onChange={(e) => setForm({ ...form, contact_number: e.target.value })} />
            <input className="auth-input" type="url" placeholder="Website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            <button className="btn-primary" type="submit">
              {!organizer
                ? "Apply as organizer"
                : organizer.status === "rejected"
                  ? "Resubmit application for review"
                  : "Save changes"}
            </button>
          </form>
        </>
      )}
      {success && <p className="panel-success" role="status">{success}</p>}
      {error && <p className="panel-error" role="alert">{error}</p>}
    </section>
  );
}

export function AdminPanel({ onBack }) {
  const [venueRequests, setVenueRequests] = useState([]);
  const [organizerApps, setOrganizerApps] = useState([]);
  const [statusFilter, setStatusFilter] = useState("pending");
  const [reasons, setReasons] = useState({});
  const [busyKey, setBusyKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const refresh = async () => {
    const [venueData, organizerData] = await Promise.all([
      api("/api/venues/admin/requests/"),
      api("/api/organizers/admin/applications/"),
    ]);
    setVenueRequests(listFrom(venueData));
    setOrganizerApps(listFrom(organizerData));
  };

  useEffect(() => {
    refresh()
      .catch((requestError) => setError(requestError.message))
      .finally(() => setLoading(false));
  }, []);

  useAutoRefresh(refresh);

  const handleVenueDecision = async (venue, decision) => {
    setError("");
    setSuccess("");
    setBusyKey(`venue-${venue.id}`);
    try {
      const reason = (reasons[`venue-${venue.id}`] || "").trim();
      const updated = await api(`/api/venues/admin/requests/${venue.id}/decision/`, {
        method: "POST",
        body: { decision, reason },
      });
      setVenueRequests((current) => current.map((v) => (v.id === venue.id ? updated : v)));
      setSuccess(
        decision === "approve"
          ? `Confirmed venue "${venue.name}".`
          : `Rejected venue "${venue.name}".`
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyKey("");
    }
  };

  const handleOrganizerDecision = async (application, decision) => {
    setError("");
    setSuccess("");
    setBusyKey(`org-${application.id}`);
    try {
      const reason = (reasons[`org-${application.id}`] || "").trim();
      const updated = await api(`/api/organizers/admin/applications/${application.id}/decision/`, {
        method: "POST",
        body: { decision, reason },
      });
      setOrganizerApps((current) => current.map((a) => (a.id === application.id ? updated : a)));
      setSuccess(
        decision === "approve"
          ? `Confirmed organizer "${application.organization_name}".`
          : `Rejected organizer "${application.organization_name}".`
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyKey("");
    }
  };

  const pendingVenueCount = venueRequests.filter((v) => (v.approval_status || (v.is_approved ? "approved" : "pending")) === "pending").length;
  const pendingOrgCount = organizerApps.filter((a) => a.status === "pending").length;

  const filteredVenues = venueRequests.filter((v) => {
    const st = v.approval_status || (v.is_approved ? "approved" : "pending");
    return statusFilter === "all" || st === statusFilter;
  });

  const filteredOrganizers = organizerApps.filter((a) => (
    statusFilter === "all" || a.status === statusFilter
  ));

  return (
    <section className="dashboard-panel">
      <BackButton onBack={onBack} />
      <h2 className="section-title">Admin confirmation dashboard</h2>
      <p className="panel-hint">
        Pending requests: {pendingVenueCount} venue(s), {pendingOrgCount} organizer(s)
      </p>

      <div className="panel-actions" style={{ marginBottom: 16 }}>
        {[
          { key: "pending", label: `Pending (${pendingVenueCount + pendingOrgCount})` },
          { key: "approved", label: "Approved" },
          { key: "rejected", label: "Rejected" },
          { key: "all", label: "All" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`filter-chip ${statusFilter === tab.key ? "active" : ""}`}
            onClick={() => setStatusFilter(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {success && <p className="panel-success" role="status">{success}</p>}
      {error && <p className="panel-error" role="alert">{error}</p>}

      {loading ? (
        <p className="panel-empty">Loading confirmation requests...</p>
      ) : (
        <>
          <h3 className="section-title">Venue confirmation requests</h3>
          {filteredVenues.length === 0 ? (
            <p className="panel-empty">No {statusFilter === "all" ? "" : statusFilter} venue requests.</p>
          ) : (
            filteredVenues.map((venue) => {
              const st = venue.approval_status || (venue.is_approved ? "approved" : "pending");
              const reasonKey = `venue-${venue.id}`;
              return (
                <article className="game-card" key={venue.id}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <strong>{venue.name}</strong>
                    <span className="level-badge">{st}</span>
                  </div>
                  <p className="panel-copy">
                    Owner: @{venue.owner_username || venue.owner} {venue.owner_email ? `(${venue.owner_email})` : ""}
                  </p>
                  <p className="panel-copy">{venue.address}</p>
                  <p className="panel-hint">
                    Contact: {venue.contact_number} · Courts: {venue.number_of_courts} · ₹{venue.price_per_hour}/hr
                  </p>
                  {venue.rejection_reason && (
                    <p className="panel-error">Rejection reason: {venue.rejection_reason}</p>
                  )}
                  {st !== "approved" && (
                    <div style={{ marginTop: 8 }}>
                      <input
                        className="auth-input"
                        placeholder="Rejection reason (optional)"
                        value={reasons[reasonKey] || ""}
                        onChange={(e) => setReasons((prev) => ({ ...prev, [reasonKey]: e.target.value }))}
                        style={{ marginBottom: 8 }}
                      />
                      <div className="panel-actions">
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={busyKey === reasonKey}
                          onClick={() => handleVenueDecision(venue, "approve")}
                        >
                          Confirm &amp; Approve
                        </button>
                        {st !== "rejected" && (
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={busyKey === reasonKey}
                            onClick={() => handleVenueDecision(venue, "reject")}
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}

          <h3 className="section-title" style={{ marginTop: 20 }}>Organizer applications</h3>
          {filteredOrganizers.length === 0 ? (
            <p className="panel-empty">No {statusFilter === "all" ? "" : statusFilter} organizer applications.</p>
          ) : (
            filteredOrganizers.map((app) => {
              const reasonKey = `org-${app.id}`;
              return (
                <article className="game-card" key={app.id}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <strong>{app.organization_name}</strong>
                    <span className="level-badge">{app.status}</span>
                  </div>
                  <p className="panel-copy">
                    Applicant: @{app.username || app.user} {app.user_email ? `(${app.user_email})` : ""}
                  </p>
                  {app.description && <p className="panel-copy">{app.description}</p>}
                  <p className="panel-hint">
                    {app.contact_email || "No email"} · {app.contact_number || "No phone"}
                    {app.website ? ` · ${app.website}` : ""}
                  </p>
                  {app.rejection_reason && (
                    <p className="panel-error">Rejection reason: {app.rejection_reason}</p>
                  )}
                  {app.status !== "approved" && (
                    <div style={{ marginTop: 8 }}>
                      <input
                        className="auth-input"
                        placeholder="Rejection reason (optional)"
                        value={reasons[reasonKey] || ""}
                        onChange={(e) => setReasons((prev) => ({ ...prev, [reasonKey]: e.target.value }))}
                        style={{ marginBottom: 8 }}
                      />
                      <div className="panel-actions">
                        <button
                          type="button"
                          className="btn-primary"
                          disabled={busyKey === reasonKey}
                          onClick={() => handleOrganizerDecision(app, "approve")}
                        >
                          Confirm &amp; Approve
                        </button>
                        {app.status !== "rejected" && (
                          <button
                            type="button"
                            className="btn-secondary"
                            disabled={busyKey === reasonKey}
                            onClick={() => handleOrganizerDecision(app, "reject")}
                          >
                            Reject
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}
        </>
      )}
    </section>
  );
}
