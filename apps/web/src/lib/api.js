const API_BASE = (import.meta.env.VITE_API_URL?.trim() || "http://localhost:4000").replace(/\/+$/, "");

function getAccessToken() {
  return localStorage.getItem("polyhub_access_token");
}

function getRefreshToken() {
  return localStorage.getItem("polyhub_refresh_token");
}

export function setTokens({ accessToken, refreshToken }) {
  localStorage.setItem("polyhub_access_token", accessToken);
  localStorage.setItem("polyhub_refresh_token", refreshToken);
}

export function clearTokens() {
  localStorage.removeItem("polyhub_access_token");
  localStorage.removeItem("polyhub_refresh_token");
}

export function getStoredUser() {
  try {
    const user = JSON.parse(localStorage.getItem("polyhub_user"));
    return user?.id && Array.isArray(user.roles) ? user : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user) {
  localStorage.setItem("polyhub_user", JSON.stringify(user));
}

function decodeExpiry(token) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")));
    return payload.exp * 1000;
  } catch {
    return 0;
  }
}

let refreshPromise = null;

async function doRefresh() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;

  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
      cache: "no-store",
    });
    if (!res.ok) return false;
    const data = await res.json();
    if (getRefreshToken() !== refreshToken) return false;
    setTokens(data);
    setStoredUser(data.user);
    return true;
  } catch {
    return false;
  }
}

async function ensureFreshToken() {
  const token = getAccessToken();
  if (!token) return;

  const isExpiringSoon = decodeExpiry(token) < Date.now() + 5000;
  if (!isExpiringSoon) return;

  if (!refreshPromise) {
    refreshPromise = doRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  await refreshPromise;
}

async function request(path, { authenticated = true, ...options } = {}, responseType = "json") {
  if (authenticated && path !== "/auth/login" && path !== "/auth/register" && path !== "/auth/refresh") {
    await ensureFreshToken();
  }

  const token = authenticated ? getAccessToken() : null;
  const headers = {
    ...(authenticated && !(options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers, cache: "no-store" });

  if (res.status === 401 && authenticated && path !== "/auth/login" && path !== "/auth/register") {
    // A request from a workspace we just left cannot invalidate a different session.
    if (getAccessToken() === token && (token || getStoredUser())) {
      clearTokens();
      localStorage.removeItem("polyhub_user");
      window.location.href = "/login";
    }
    throw new Error("Session expired — please log in again");
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      message = Array.isArray(body.message) ? body.message.join(", ") : body.message || message;
    } catch {
      // response wasn't JSON — keep the generic message
    }
    throw new Error(message);
  }

  if (res.status === 204) return null;
  if (responseType === "blob") return res.blob();
  return res.json();
}

const publicRequests = new Map();
function getPublic(path) {
  if (!publicRequests.has(path)) {
    const pending = request(path, { authenticated: false, credentials: "omit" })
      .finally(() => publicRequests.delete(path));
    publicRequests.set(path, pending);
  }
  return publicRequests.get(path);
}

export const api = {
  get: (path) => request(path),
  getPublic,
  download: (path) => request(path, {}, "blob"),
  postForm: (path, body) => request(path, { method: "POST", body }),
  post: (path, body) => request(path, { method: "POST", body: JSON.stringify(body) }),
  postPublic: (path, body) => request(path, { authenticated: false, credentials: "omit", method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  put: (path, body) => request(path, { method: "PUT", body: JSON.stringify(body) }),
  patch: (path, body) => request(path, { method: "PATCH", body: JSON.stringify(body) }),
  del: (path, body) => request(path, { method: "DELETE", ...(body ? { body: JSON.stringify(body) } : {}) }),
};
