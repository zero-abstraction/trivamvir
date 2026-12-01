<<<<<<< HEAD:frontend/src/pages/Login/Login.jsx
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, getToken, saveSession } from "../../api";
import "./index.css";

function Login() {
  const navigate = useNavigate();
  const [isRegister, setIsRegister] = useState(false);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (getToken()) {
      navigate("/dashboard", { replace: true });
    }
  }, [navigate]);

  const handlePhoneChange = (e) => {
    const raw = e.target.value.replace(/[^0-9]/g, "").slice(0, 10);
    setPhone(raw);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (phone.length < 10) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        // Registration flow
        const payload = {
          first_name: name.trim() || "Player",
          last_name: "",
          email: email.trim().toLowerCase(),
          username: username.trim() || `user_${phone}`,
          phone_number: phone,
          password: password,
        };
        const data = await api("/api/users/register/", {
          method: "POST",
          auth: false,
          body: payload,
        });
        saveSession(data.token);
        navigate("/login-success", {
          replace: true,
          state: { needsOnboarding: Boolean(data.needs_onboarding) },
        });
      } else {
        // Login flow: identifier can be phone number or email
        const identifier = phone || email.trim();
        const data = await api("/api/users/login/", {
          method: "POST",
          auth: false,
          body: { identifier, password },
        });
        saveSession(data.token);
        navigate("/login-success", {
          replace: true,
          state: { needsOnboarding: Boolean(data.needs_onboarding) },
        });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="app-viewport auth-screen">
      <Link to="/welcome" className="auth-back">
        ← Back
      </Link>

      <div className="auth-header">
        <h1 className="auth-title">
          {isRegister ? "Create account" : "What's your number?"}
        </h1>
        <p className="auth-subtitle">
          {isRegister
            ? "Sign up with your phone number to find games and teammates near you."
            : "Enter your registered phone number or email to sign in."}
        </p>
      </div>

      <form className="auth-form" onSubmit={handleSubmit}>
        {isRegister && (
          <>
            <label className="auth-label">Full Name</label>
            <input
              type="text"
              className="auth-input"
              placeholder="e.g. Aarav Sharma"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />

            <label className="auth-label">Email</label>
            <input
              type="email"
              className="auth-input"
              placeholder="aarav@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />

            <label className="auth-label">Username</label>
            <input
              type="text"
              className="auth-input"
              placeholder="aarav21"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </>
        )}

        <label className="auth-label">Phone number</label>
        <div className="phone-row">
          <div className="country-code">+91</div>
          <input
            id="ph"
            type="tel"
            inputMode="numeric"
            maxLength={10}
            placeholder="98765 43210"
            className="auth-input phone-input"
            value={phone}
            onChange={handlePhoneChange}
            required
          />
        </div>

        <label className="auth-label">Password</label>
        <input
          type="password"
          className="auth-input"
          placeholder="Enter password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={6}
          required
        />

        {error && <div className="auth-error">{error}</div>}

        <div className="auth-spacer"></div>

        <button type="submit" className="auth-submit-btn" disabled={submitting}>
          {submitting
            ? "Connecting..."
            : isRegister
            ? "Create Account"
            : "Log In"}
        </button>

        <div className="auth-toggle">
          {isRegister ? (
            <p>
              Already have an account?{" "}
              <button
                type="button"
                className="toggle-btn"
                onClick={() => {
                  setIsRegister(false);
                  setError("");
                }}
              >
                Log in
              </button>
            </p>
          ) : (
            <p>
              New to Trivamvir?{" "}
              <button
                type="button"
                className="toggle-btn"
                onClick={() => {
                  setIsRegister(true);
                  setError("");
                }}
              >
                Create an account
              </button>
            </p>
          )}
        </div>

        <p className="auth-terms">
          By continuing you agree to the Terms of Use and Privacy Policy.
        </p>
      </form>
    </div>
  );
}

export default Login;
=======
import './index.css';
import {Link, useNavigate} from 'react-router-dom';
import logo from '../../assets/Logo.png';
import { createRoot } from 'react-dom/client';


function Code(){
    return(
        <>
        <div id="login-form-page">
            <h1>Login</h1>
            <a href="/">Back</a>
            <h1>
                Enter the code
            </h1>
            <p>Please enter the valid code send to !phone number!</p>
            <div id="phone">
            <div id="phone-input">
            <input id="number" type="text" name="code" maxlength="6" required></input>
            </div>
            </div>
            <button id='btn2'>Verify</button>
        </div>
        </>
    )
}

function AboutYou(){
    return(
        <>
        <section id="next-steps">
            
        </section>
        </>
    )
}

function CreateAcc(){
    function handler(){
        createRoot(document.getElementById('login-form')).render(
            <Login_Page></Login_Page>
        )
    }
    function handler2(){
        createRoot(document.getElementById('login-form')).render(
            <Code></Code>
        )
    }
    return(
        <>
        <div id="login-form-page">
            <h1>Create Account</h1>
            <a href="/">Back</a>
            <h1>
                What's your 
                <br></br>
                number?
            </h1>
            <p>We'll text you a 6 digit code. A verified phone number is required to join games</p>
            <p>Phone number</p>
            <div id="phone">
            <div id="phone-input">
            <select id='number-code'>
                <option value="+91">+91</option>
            </select>
            <input id="number" type="tel" name="phone" maxlength="10" pattern="[0-9]{10}" onInput={(e) => {
                e.target.value = e.target.value.replace(/[^0-9]/g, '');
            }} required></input>
            </div>
            <div id='phone-redirect'>
            <p>Already have an account?</p>
            <button id='btn1' onClick={handler}>Log in</button>
            </div>
            </div>
            <button id='btn2' onClick={handler2}>Send Code</button>
        </div>
        </>
    )
}




function Login_Page(){
    function handler(){
     createRoot(document.getElementById('login-form')).render(
        <CreateAcc></CreateAcc>
     )
    }
    function handler2(){
        createRoot(document.getElementById('login-form')).render(
            <Code></Code>
        )
    }
    return(
        <>
        <div id="login-form-page">
            <h1>Login</h1>
            <a href="/">Back</a>
            <h1>
                What's your 
                <br></br>
                number?
            </h1>
            <p>We'll text you a 6 digit code. A verified phone number is required to join games</p>
            <p>Phone number</p>
            <div id="phone">
            <div id="phone-input">
            <select id='number-code'>
                <option value="+91">+91</option>
            </select>
            <input id="number" type="tel" name="phone" maxlength="10" pattern="[0-9]{10}" onInput={(e) => {
                e.target.value = e.target.value.replace(/[^0-9]/g, '');
            }} required></input>
            </div>
            <div id='phone-redirect'>
            <p>Don't have an account?</p>
            <button id='btn1' onClick={handler}>Create One</button>
            </div>
            </div>
            <button id='btn2' onClick={handler2}>Send Code</button>
        </div>
        </>
    )
}

function Login(){
    return(
    <>
    <section id='nav-bar'>
        <header>
          <h1>Trivamvir</h1>
          <img src={logo}></img>
        </header>
        <div>
          <Link to='/'>Home</Link>
          <Link to='/login'>Login</Link>
          <Link to='/contact-us'>Contact-Us</Link>
        </div>
      </section>
    <div id="LOGIN">
        <header>
            <h1 id="quote">Your Privacy<br /> is our <br />priority</h1>
        </header>
        <div id="login-form">
            <Login_Page></Login_Page>
        </div>
    </div>
    </>
    )
}

export default Login
>>>>>>> fb717365eabcf46a6ca4735c2e8546b66ff952fb:src/pages/Login/Login.jsx
