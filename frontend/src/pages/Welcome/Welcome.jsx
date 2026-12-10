import { Link } from "react-router-dom";
import logo from "../../assets/Logo.png";
import CustomerSupportCard from "../../components/CustomerSupportCard";
import "./Welcome.css";

function Welcome() {
  return (
    <div className="app-viewport welcome-screen">
      {/* Brand header */}
      <div className="welcome-brand">
        <img src={logo} alt="TRIVAMVIR mark" className="welcome-logo" />
        <div className="welcome-brand-text">TRIVAMVIR</div>
      </div>

      {/* Main hero title */}
      <div className="welcome-hero">
        Find your game.<br />
        <span className="welcome-accent">Find your people.</span>
      </div>

      <p className="welcome-desc">
        Meet players near you who want to play badminton, football, cricket or tennis at the same time as you.
      </p>

      {/* Step benefit cards */}
      <div className="welcome-cards">
        <div className="feature-card">
          <div className="card-num">1</div>
          <div>
            <div className="card-title">Pick a game nearby</div>
            <div className="card-sub">Browse open games on a map or list.</div>
          </div>
        </div>

        <div className="feature-card">
          <div className="card-num">2</div>
          <div>
            <div className="card-title">Join in one tap</div>
            <div className="card-sub">Group chat opens once the match is confirmed.</div>
          </div>
        </div>

        <div className="feature-card">
          <div className="card-num">3</div>
          <div>
            <div className="card-title">Play, rate, repeat</div>
            <div className="card-sub">Verified players and public venues only.</div>
          </div>
        </div>
      </div>

      <div className="welcome-spacer"></div>

      {/* Action buttons */}
      <Link to="/login" className="btn-primary">
        Continue with phone number
      </Link>
      <Link to="/login" state={{ isRegister: true }} className="welcome-create-link">
        Create a new account
      </Link>
      <Link to="/login" className="welcome-login-link">
        Already have an account? <span className="login-highlight">Log in</span>
      </Link>
      <CustomerSupportCard compact />
    </div>
  );
}

export default Welcome;
