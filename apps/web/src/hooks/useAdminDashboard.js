import { useEffect, useState } from "react";
import { api } from "../lib/api";

export function useAdminDashboard(endpoint, query = "", revision = 0) {
  const [state, setState] = useState({ key: "", data: null, error: "" });
  const key = endpoint ? endpoint + (query ? "?" + query : "") : "";
  useEffect(() => {
    if (!key) return;
    let current = true;
    api.get(key).then(
      (data) => { if (current) setState({ key, revision, data, error: "" }); },
      (error) => { if (current) setState({ key, revision, data: null, error: error.message }); },
    );
    return () => { current = false; };
  }, [key, revision]);

  if (!key) return { data: null, error: "", loading: false };
  if (state.key !== key || state.revision !== revision) return { data: null, error: "", loading: true };
  return { ...state, loading: false };
}
