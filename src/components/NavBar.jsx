import { Link } from "react-router-dom";
import logo from "../assets/Logo.png";
import { getToken } from "../api";
import "./NavBar.css";

function NavBar() {
  const loggedIn = Boolean(getToken());

  return (
    <div id="navBar">
      <div id="logo">
        <img src={logo} alt="Logo" />
        <h1>Trivamvir</h1>
      </div>
      <div id="navigate">
        <Link to="/">Home</Link>
        <Link to="/why-us">Why us?</Link>
        <Link to="/contact-us">Contact us</Link>
        {loggedIn ? (
          <Link to="/dashboard">Dashboard</Link>
        ) : (
          <Link to="/login">Log in</Link>
        )}
      </div>
    </div>
  );
}

export default NavBar;
