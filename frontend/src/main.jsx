import { StrictMode } from 'react';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { createRoot } from 'react-dom/client';
import Splash from './pages/Splash/Splash';
import Welcome from './pages/Welcome/Welcome';
import Login from './pages/Login/Login';
import LoginSuccess from './pages/LoginSuccess/LoginSuccess';
import VerifyEmail from './pages/VerifyEmail/VerifyEmail';
import Onboarding from './pages/Onboarding/Onboarding';
import EditProfile from './pages/EditProfile/EditProfile';
import Dashboard from './pages/Dashboard/Dashboard';
import { applyTheme, getSavedTheme } from './api';
import './global.css';

applyTheme(getSavedTheme());

// Master Router configured in the desired prototype order:
// 1. Splash -> 2. Welcome -> 3. Auth (Login/Register) -> 4. LoginSuccess -> 5. Onboarding -> 6. Discover (Dashboard)
const router = createBrowserRouter([
  { path: "/", element: <Splash /> },
  { path: "/splash", element: <Splash /> },
  { path: "/welcome", element: <Welcome /> },
  { path: "/login", element: <Login /> },
  { path: "/auth", element: <Login /> },
  { path: "/login-success", element: <LoginSuccess /> },
  { path: "/verify-email", element: <VerifyEmail /> },
  { path: "/verify", element: <VerifyEmail /> },
  { path: "/onboarding", element: <Onboarding /> },
  { path: "/edit-profile", element: <EditProfile /> },
  { path: "/dashboard", element: <Dashboard /> },
  { path: "/discover", element: <Dashboard /> },
  { path: "/portal/venue-owner", element: <Dashboard initialTab="venue-dashboard" /> },
  { path: "/portal/organizer", element: <Dashboard initialTab="organizer-dashboard" /> },
  { path: "/portal/admin", element: <Dashboard initialTab="admin" /> },
  { path: "*", element: <Splash /> },
]);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>
);
