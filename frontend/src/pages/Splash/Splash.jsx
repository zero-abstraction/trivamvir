import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import logo from "../../assets/Logo.png";
import { getToken } from "../../api";
import "./Splash.css";

function Splash() {
  const navigate = useNavigate();

  useEffect(() => {
    const timer = setTimeout(() => {
      if (getToken()) {
        navigate("/dashboard", { replace: true });
      } else {
        navigate("/welcome", { replace: true });
      }
    }, 1800);

    return () => clearTimeout(timer);
  }, [navigate]);

  const handleSkip = () => {
    if (getToken()) {
      navigate("/dashboard", { replace: true });
    } else {
      navigate("/welcome", { replace: true });
    }
  };

  return (
    <div className="app-viewport splash-screen" onClick={handleSkip}>
      <div className="splash-glow"></div>
      <div className="splash-content">
        <div className="splash-logo-container">
          <img src={logo} alt="TRIVAMVIR mark" className="splash-logo" />
        </div>
        <h1 className="splash-title">TRIVAMVIR</h1>
        <p className="splash-tagline">
          Find your game. <span className="highlight">Find your people.</span>
        </p>
      </div>
      <div className="splash-loader">
        <div className="dot dot-1"></div>
        <div className="dot dot-2"></div>
        <div className="dot dot-3"></div>
      </div>
    </div>
  );
}

export default Splash;
