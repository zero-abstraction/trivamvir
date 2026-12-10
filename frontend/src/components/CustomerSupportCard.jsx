import { useState } from "react";
import "./CustomerSupportCard.css";

export const SUPPORT_HELPLINES = [
  {
    label: "Primary Helpline",
    email: "trivamvir@gmail.com",
  },
  {
    label: "Secondary Helpline",
    email: "trivamvir2@gmail.com",
  },
];

function CustomerSupportCard({ compact = false }) {
  const [copiedEmail, setCopiedEmail] = useState("");

  const handleCopy = async (email) => {
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(email);
      setTimeout(() => {
        setCopiedEmail((current) => (current === email ? "" : current));
      }, 2000);
    } catch {
      // Fallback: mailto link remains directly clickable
    }
  };

  if (compact) {
    return (
      <div className="support-compact" aria-label="Customer support helplines">
        <span className="support-compact-label">Customer Support Helpline:</span>
        <div className="support-compact-links">
          {SUPPORT_HELPLINES.map((item, index) => (
            <span key={item.email}>
              <a className="support-compact-link" href={`mailto:${item.email}`}>
                {item.email}
              </a>
              {index < SUPPORT_HELPLINES.length - 1 && (
                <span className="support-compact-sep"> · </span>
              )}
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <article className="game-card support-helpline-card" aria-label="Customer support helplines">
      <div className="support-helpline-head">
        <div>
          <h3 className="game-card-title">Customer Support Helplines</h3>
          <p className="panel-hint" style={{ margin: "4px 0 0" }}>
            Need help with your account, games, or technical issues? Email our support team directly:
          </p>
        </div>
      </div>

      <div className="support-helpline-list">
        {SUPPORT_HELPLINES.map((item) => (
          <div className="support-helpline-row" key={item.email}>
            <div className="support-helpline-meta">
              <span className="support-helpline-label">{item.label}</span>
              <a
                className="support-helpline-email"
                href={`mailto:${item.email}?subject=Trivamvir%20Customer%20Support`}
              >
                {item.email}
              </a>
            </div>
            <div className="support-helpline-actions">
              <a
                className="btn-secondary support-action-btn"
                href={`mailto:${item.email}?subject=Trivamvir%20Customer%20Support`}
              >
                Email
              </a>
              <button
                type="button"
                className="btn-secondary support-action-btn"
                onClick={() => handleCopy(item.email)}
              >
                {copiedEmail === item.email ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}

export default CustomerSupportCard;
