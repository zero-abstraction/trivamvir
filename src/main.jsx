import { StrictMode } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { createRoot } from 'react-dom/client';
<<<<<<< HEAD:frontend/src/main.jsx
import Splash from './pages/Splash/Splash';
import Welcome from './pages/Welcome/Welcome';
import Login from './pages/Login/Login';
import LoginSuccess from './pages/LoginSuccess/LoginSuccess';
import Onboarding from './pages/Onboarding/Onboarding';
import Dashboard from './pages/Dashboard/Dashboard';
import './global.css';
=======
import HomeScreen from './pages/HomeScreen/HomeScreen';
import Login from './pages/Login/Login'
import ContactUs from './pages/Contact-us/Contact-Us';
>>>>>>> fb717365eabcf46a6ca4735c2e8546b66ff952fb:src/main.jsx

// Master Router configured in the desired prototype order:
// 1. Splash -> 2. Welcome -> 3. Auth (Login/Register) -> 4. LoginSuccess -> 5. Onboarding -> 6. Discover (Dashboard)
const router = createBrowserRouter([
<<<<<<< HEAD:frontend/src/main.jsx
  { path: "/", element: <Splash /> },
  { path: "/splash", element: <Splash /> },
  { path: "/welcome", element: <Welcome /> },
  { path: "/login", element: <Login /> },
  { path: "/auth", element: <Login /> },
  { path: "/login-success", element: <LoginSuccess /> },
  { path: "/onboarding", element: <Onboarding /> },
  { path: "/dashboard", element: <Dashboard /> },
  { path: "/discover", element: <Dashboard /> },
  { path: "/portal/venue-owner", element: <Dashboard initialTab="venue-owner" /> },
  { path: "/portal/organizer", element: <Dashboard initialTab="organizer" /> },
  { path: "/portal/admin", element: <Dashboard initialTab="admin" /> },
  { path: "*", element: <Splash /> },
=======
  {path: "/", element: <HomeScreen/>},
  {path: "/login", element: <Login />},
  {path: "/contact-us", element: <ContactUs />}
>>>>>>> fb717365eabcf46a6ca4735c2e8546b66ff952fb:src/main.jsx
]);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);
