import React, { useState } from "react";
import { api, setTokens, clearTokens, getStoredUser, setStoredUser } from "../lib/api";
import { AuthContext } from "./useAuth";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    // Discard obsolete demo sessions without affecting real accounts.
    const storedUser = getStoredUser();
    if (localStorage.getItem("polyhub_access_token") === "mock-token" ||
        localStorage.getItem("polyhub_refresh_token") === "mock-refresh" ||
        storedUser?.id === "demo-user-1") {
      clearTokens();
      localStorage.removeItem("polyhub_user");
      return null;
    }
    return storedUser;
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  function completeSession(data) {
    if (data.requiresEmailVerification) return data;
    setTokens(data);
    setStoredUser(data.user);
    setUser(data.user);
    return data.user;
  }

  async function login(email, password) {
    setLoading(true);
    setError(null);
    try {
      const data = await api.post("/auth/login", { email, password });
      return completeSession(data);
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }

  async function register(email, password, name, roles) {
    setLoading(true);
    setError(null);
    try {
      const data = await api.post("/auth/register", { email, password, name, roles });
      return completeSession(data);
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    clearTokens();
    localStorage.removeItem("polyhub_user");
    setUser(null);
  }

  async function activateRole(role) {
    const account = await api.post("/auth/roles", { role });
    if (getStoredUser()?.id !== account.id) return;
    setStoredUser(account);
    setUser(account);
  }

  return (
    <AuthContext.Provider value={{ user, loading, error, login, register, completeSession, activateRole, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
