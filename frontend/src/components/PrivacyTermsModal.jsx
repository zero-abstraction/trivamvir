import { useEffect } from "react";
import "./PrivacyTermsModal.css";

function PrivacyTermsModal({ onClose }) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="privacy-terms-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="privacy-terms-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-terms-title"
      >
        <header className="privacy-terms-header">
          <div>
            <h2 id="privacy-terms-title">Privacy Policy &amp; Terms of Service</h2>
            <p>Platform Governance &amp; Legal Compliance Document — trivamvir</p>
          </div>
          <button
            type="button"
            className="privacy-terms-close"
            aria-label="Close privacy policy and terms"
            onClick={onClose}
          >
            ×
          </button>
        </header>

        <div className="privacy-terms-content">
          <h3>PART I: PRIVACY POLICY</h3>
          <h4>1. Introduction</h4>
          <p>
            This Privacy Policy describes how the platform collects, uses, discloses, and safeguards
            personal information when individuals access or use our mobile applications, websites,
            and associated services. By using the Platform, users agree to the collection and use of
            information in accordance with this Privacy Policy and applicable laws. Some of the
            information used will be related to the further implementation phases.
          </p>

          <h4>2. Information We Collect</h4>
          <p>We collect several types of information to provide, maintain, and improve the Platform:</p>
          <ul>
            <li>
              <strong>Account and Identity Information:</strong> When users create an account, we
              collect basic details such as full name, email address, phone number, gender, profile
              photo, and user preferences (e.g., sports interests, skill levels, and general
              availability).
            </li>
            <li>
              <strong>Verification Data:</strong> To ensure safety and trust, users may undergo
              identity verification. This includes phone One-Time Passwords (OTP), government-issued
              ID verification, selfie verification checks, and related metadata.
            </li>
            <li>
              <strong>Location Data:</strong> We collect precise or approximate geolocation data from
              users&apos; devices when enabled. This data is essential for displaying nearby sports
              meet-ups, locating public sports venues, providing navigational directions, and
              operating emergency location-sharing features.
            </li>
            <li>
              <strong>Activity and Match Data:</strong> We retain data generated during Platform
              usage, including game requests created or joined, match histories, venue check-ins,
              sports performance metrics, reliability scores, attendance logs, and player feedback.
            </li>
            <li>
              <strong>Communication Data:</strong> We process messages, text, and metadata exchanged
              through in-app group chats associated with confirmed matches. In-app communications may
              be monitored or filtered automatically for safety, anti-harassment, and moderation
              purposes.
            </li>
            <li>
              <strong>Payment and Billing Information:</strong> Payments for premium subscriptions,
              venue bookings, tournament registrations, or group fee splits are processed by
              third-party payment gateways. We store payment transaction identifiers and billing
              status, while full payment card and bank details are handled securely by
              PCI-DSS-compliant payment processors.
            </li>
            <li>
              <strong>Technical and Usage Data:</strong> Information regarding device type, operating
              system, unique device identifiers, IP addresses, crash logs, and app interaction
              statistics.
            </li>
          </ul>

          <h4>3. How We Use Information</h4>
          <p>Collected information is used for the following operational and commercial purposes:</p>
          <ul>
            <li>Facilitating user registration, profile creation, identity verification, and access control.</li>
            <li>
              Operating the player-matching engine to connect compatible players based on location,
              skill level, reliability, and preferences.
            </li>
            <li>Enabling in-app communications, match reminders, venue reservations, and notifications.</li>
            <li>Enforcing safety, moderation, user rating systems, and fraud prevention measures.</li>
            <li>Processing subscription billing, venue bookings, and in-app financial transactions.</li>
            <li>
              Improving Platform functionality, user experience, machine learning algorithms, and
              user safety protocols.
            </li>
            <li>
              Generating aggregated, anonymized insights, reports, and analytical products regarding
              sports participation, venue demand, and activity trends for commercial partners, sports
              organizations, and researchers.
            </li>
          </ul>

          <h4>4. Information Sharing and Disclosure</h4>
          <p>We may disclose collected information in the following circumstances:</p>
          <ul>
            <li>
              <strong>With Other Users:</strong> Public profile information, sports preferences,
              verification status, and reliability scores are visible to other users. Detailed match
              participant details and temporary group chat access are shared exclusively with
              confirmed match participants.
            </li>
            <li>
              <strong>With Trusted Service Providers:</strong> Third-party vendors assisting in
              identity verification, cloud hosting, payment processing, push notifications,
              maps/geolocation, customer support, and analytics.
            </li>
            <li>
              <strong>Commercial and Business Partners (Aggregated Data Only):</strong> Anonymized
              and aggregated market data (containing no personally identifiable information) may be
              provided to sports brands, venue operators, municipal bodies, and health institutions.
            </li>
            <li>
              <strong>Safety and Emergency Disclosures:</strong> Live location or contact information
              may be transmitted to designated emergency contacts or law enforcement if a user
              activates emergency assistance tools or during safety investigations.
            </li>
            <li>
              <strong>Legal Compliance:</strong> Disclosures required by court order, law, or
              regulatory bodies to protect legal rights, user safety, or platform security.
            </li>
          </ul>

          <h4>5. Data Security and Retention</h4>
          <p>
            We implement industry-standard encryption, access controls, and technical safety measures
            to safeguard personal data. Personal data is retained for as long as necessary to fulfill
            the purposes outlined in this policy, satisfy legal requirements, or resolve disputes.
            Active database records are archived periodically, while personal details are encrypted
            and securely stored.
          </p>

          <h4>6. User Rights and Choices</h4>
          <p>
            Users may access, correct, or update profile information at any time within the Platform.
            Users may also request account deletion or withdraw consent for specific data processing
            activities, subject to legal and operational data retention requirements.
          </p>

          <h3>PART II: TERMS OF SERVICE / TERMS OF CONDITION</h3>
          <h4>1. Acceptance of Terms</h4>
          <p>
            By downloading, accessing, or using the Platform, users agree to be bound by these Terms
            of Service. If a user does not agree to these Terms, they must not access or use the
            Platform.
          </p>

          <h4>2. Account Eligibility and Identity Verification</h4>
          <ul>
            <li>Eligibility: Users must provide accurate, truthful registration and verification information.</li>
            <li>
              Identity Verification: Access to specific features (such as hosting events, joining
              verified-only games, or accessing premium tools) may require completion of identity
              verification procedures. Misrepresenting one&apos;s identity or using fraudulent
              verification documents will result in immediate account termination.
            </li>
            <li>
              Account Responsibility: Users are solely responsible for maintaining the
              confidentiality of their credentials and for all activities under their account.
            </li>
          </ul>

          <h4>3. Platform Functionality and User Conduct</h4>
          <ul>
            <li>
              Purpose: The Platform provides a digital matchmaking directory connecting individuals
              for recreational sports meet-ups and venue bookings.
            </li>
            <li>
              Public Meeting Locations: All meet-ups organized through the Platform must occur at
              approved public venues, sports grounds, turfs, or designated public facilities. Private
              residential addresses are strictly prohibited.
            </li>
            <li>
              Prohibited Conduct: Users agree not to engage in unsafe, disruptive, abusive,
              harassing, discriminatory, or unlawful behavior during games or in digital
              communications. Automated language detection, user rating tools, and moderation panels
              monitor compliance.
            </li>
            <li>
              Ratings and Reliability: Users are evaluated through post-game peer ratings and
              punctuality metrics. Low reliability scores or repeated cancellations may result in
              temporary or permanent restriction of account privileges.
            </li>
          </ul>

          <h4>4. Subscriptions, Fees, and Payments</h4>
          <ul>
            <li>
              Free and Premium Tiers: Basic features are provided free of charge, supported by
              advertising. Premium subscription plans provide enhanced perks, priority matching,
              advanced filters, and ad-free access.
            </li>
            <li>
              Billing and Renewal: Subscriptions renew automatically at specified intervals unless
              cancelled prior to the billing date.
            </li>
            <li>
              Venue Bookings and Split Payments: Users booking venues or splitting costs through the
              Platform agree to the associated fees, cancellation policies, and payment processor
              terms. Refund eligibility is determined by the specific venue&apos;s cancellation policy.
            </li>
          </ul>

          <h4>5. Assumption of Risk and Physical Activity Disclaimer</h4>
          <ul>
            <li>
              Personal Risk: Participation in physical sports, athletic events, and outdoor
              activities involves inherent risks of physical injury, illness, property damage, or
              death. The company and/or platform will not be responsible for these mishaps.
            </li>
            <li>
              Assumption of Liability: Users voluntarily assume all risks associated with
              organizing, attending, or participating in meet-ups arranged via the Platform.
            </li>
            <li>
              Health and Fitness: Users are responsible for evaluating their own physical readiness
              and consulting medical professionals before engaging in sports activities.
            </li>
            <li>
              No Warranty for Venues or Participants: The Platform does not inspect venue
              conditions, guarantee player suitability, or provide medical supervision during events.
            </li>
          </ul>

          <h4>6. In-App Messaging and Moderation</h4>
          <ul>
            <li>Temporary Group Communications: Group chats for confirmed matches open prior to the event and close automatically post-game.</li>
            <li>
              Content Rights and Monitoring: We reserve the right to review, restrict, or delete
              messages that violate community guidelines or legal standards.
            </li>
          </ul>

          <h4>7. Intellectual Property</h4>
          <p>
            All intellectual property rights in the Platform—including trademarks, platform
            branding, algorithms, interface designs, software code, and analytics tools—are the
            exclusive property of the Platform operator.
          </p>

          <h4>8. Limitation of Liability</h4>
          <p>
            To the maximum extent permitted by applicable law, the Platform, its operators,
            directors, employees, and affiliates shall not be liable for any indirect, incidental,
            consequential, or punitive damages, or for injuries, losses, or disputes arising out of
            user interactions, venue conditions, or match participation.
          </p>

          <h4>9. Account Suspension and Termination</h4>
          <p>
            We reserve the right to suspend or permanently terminate user accounts, restrict
            Platform access, or block device identifiers for violations of these Terms, safety policy
            breaches, fake profile creation, or deceptive practices.
          </p>

          <h4>10. Modifications to Terms</h4>
          <p>
            We reserve the right to update or modify these Terms at any time. Continued use of the
            Platform following updated Terms constitutes acceptance of those changes.
          </p>

          <h4>11. Governing Law and Dispute Resolution</h4>
          <p>
            These Terms shall be governed by and construed in accordance with the laws made by Govt.
            of India. Any legal action or proceeding arising under these Terms shall be subject to
            the exclusive jurisdiction of the competent courts.
          </p>
          <p className="privacy-terms-jurisdiction">
            ALL LEGAL DISPUTES ARE SUBJECT TO THE JURISDICTION OF DELHI, INDIA ONLY.
          </p>
        </div>
      </section>
    </div>
  );
}

export default PrivacyTermsModal;