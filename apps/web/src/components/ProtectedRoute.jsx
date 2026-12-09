import React from "react";
import { Navigate, Link, useLocation } from "react-router-dom";
import { useAuth } from "../context/useAuth";

// Wraps a route that requires login, and optionally a specific role.
// Redirects to /login if not authenticated, or back to a safe page if
// the user is logged in but doesn't hold the required role.
export default function ProtectedRoute({ children, requireRole }) {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }

  if (requireRole && !user.roles.includes(requireRole)) {
    return <main className="site-width py-12">
      <h1 className="page-title">Workspace access required</h1>
      <p className="mb-5 mt-2 text-zinc-400">This page requires the {requireRole.toLowerCase().replaceAll("_", " ")} role.</p>
      <Link className="button-secondary" to="/">Return to your workspace</Link>
    </main>;
  }

  return children;
}
