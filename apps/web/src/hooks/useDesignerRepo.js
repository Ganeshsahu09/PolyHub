import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";

export function useDesignerRepo(user) {
  const [models, setModels] = useState([]);
  const [followers, setFollowers] = useState([]);
  const [starredModels, setStarredModels] = useState([]);
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const loaded = useRef(false);

  const refresh = useCallback(async () => {
    if (!user) return;
    if (!loaded.current) setLoading(true);
    setError(null);
    try {
      const [myModels, myFollowers, myStars, myIncoming] = await Promise.all([
        api.get("/catalog/my-models"),
        api.get(`/designers/${user.id}/followers`),
        api.get("/me/stars"),
        api.get("/me/license-requests/incoming"),
      ]);
      setModels(myModels);
      setFollowers(myFollowers);
      setStarredModels(myStars);
      setIncomingRequests(myIncoming);
      loaded.current = true;
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function uploadModel({ file, title, description, category, priceBase, licenseType, tags, publish = true }) {
    const fileFormat = file.name.split(".").pop().toLowerCase();
    if (!["glb", "stl", "obj"].includes(fileFormat)) throw new Error("Choose a GLB, STL or OBJ file.");
    if (file.size === 0) throw new Error("The selected file is empty.");
    const contentType = fileFormat === "glb" ? "model/gltf-binary" : "application/octet-stream";

    // Server now enforces a real 200MB cap (baked into the S3 signature
    // itself), so a file this large would fail the upload-url request —
    // catching it here first gives a clear message instead of a generic
    // network/validation error partway through.
    const MAX_FILE_SIZE_BYTES = 200 * 1024 * 1024;
    if (file.size > MAX_FILE_SIZE_BYTES) {
      throw new Error(
        `File is too large (${(file.size / 1024 / 1024).toFixed(1)}MB) — the maximum is 200MB.`
      );
    }

    const { uploadUrl, key } = await api.post("/catalog/upload-url", {
      filename: file.name,
      contentType,
      fileSize: file.size,
    });

    const uploadResponse = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": contentType, "If-None-Match": "*" },
      body: file,
    });

    if (!uploadResponse.ok) throw new Error(`File upload failed (${uploadResponse.status}). No model was published.`);

    const model = await api.post("/catalog/models", {
      title,
      description,
      category,
      priceBase: Number(priceBase),
      licenseType,
      fileFormat,
      originalFilename: file.name,
      tags: tags || [],
      key,
    });

    try {
      return publish ? await api.post(`/catalog/models/${model.id}/publish`) : model;
    } catch (failure) {
      throw new Error("The file was saved as a draft. " + failure.message);
    } finally {
      await refresh();
    }
  }

  async function publishModel(modelId) {
    await api.post("/catalog/models/" + encodeURIComponent(modelId) + "/publish");
    await refresh();
  }

  async function respondToLicenseRequest(grantId, action) {
    await api.post(`/license-grants/${grantId}/respond`, { action });
    await refresh();
  }

  async function updateModel(modelId, patch) {
    const updated = await api.patch(`/catalog/models/${modelId}`, patch);
    await refresh();
    return updated;
  }

  async function deleteModel(modelId, password) {
    const result = await api.del(`/catalog/models/${modelId}`, { password });
    await refresh();
    return result;
  }

  async function saveRoyalty(modelId, royaltyPaisePerUnit) {
    const result = await api.patch("/manufacturing/models/" + encodeURIComponent(modelId) + "/royalty", { royaltyPaisePerUnit });
    setModels(old => old.map(model => model.id === modelId ? { ...model, designerRoyaltyPaise: result.designerRoyaltyPaise } : model));
  }

  return {
    models,
    followers,
    starredModels,
    incomingRequests,
    loading,
    error,
    refresh,
    uploadModel,
    publishModel,
    respondToLicenseRequest,
    updateModel,
    deleteModel,
    saveRoyalty,
  };
}
