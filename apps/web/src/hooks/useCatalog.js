import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";

// Shared across Buyer-facing pages (BuyerHome, SearchResults, model detail)
// so we don't duplicate fetch/loading/error logic in each component.
export function useLiveModels() {
  const [models, setModels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const refresh = useCallback(() => {
    setLoading(true);
    setError(null);
    return api
      .getPublic("/catalog/models")
      .then(setModels)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { models, loading, error, refresh };
}

export function useModel(modelId, owner = false) {
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState(null);
  const refresh = () => setRequest(sequence => sequence + 1);
  const path = (owner ? "/catalog/my-models/" : "/catalog/models/") + encodeURIComponent(modelId);

  useEffect(() => {
    let current = true;
    const pending = owner ? api.get(path) : api.getPublic(path);
    pending.then(
      model => { if (current) setResult({ model, path, request }); },
      error => { if (current) setResult({ error: error.message, path, request }); },
    );
    return () => { current = false; };
  }, [path, owner, request]);
  if (result?.path !== path || result.request !== request) return { loading: true, refresh };
  return { ...result, loading: false, refresh };
}
