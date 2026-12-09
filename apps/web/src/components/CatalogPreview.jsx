import { lazy, Suspense, useEffect, useState } from "react";
import { api } from "../lib/api";
import StatusPanel from "./StatusPanel";

const ModelViewer3D = lazy(() => import("./ModelViewer3D"));

export default function CatalogPreview({ model, owner = false }) {
  const [preview, setPreview] = useState(null);
  const [revision, setRevision] = useState(0);
  const retry = () => setRevision(version => version + 1);
  useEffect(() => {
    let current = true;
    const endpoint = (owner ? "/catalog/my-models/" : "/catalog/models/") + encodeURIComponent(model.id) + "/view-url";
    (owner ? api.get(endpoint) : api.getPublic(endpoint)).then(
      (data) => { if (current) setPreview({ url: data.url, revision }); },
      () => { if (current) setPreview({ revision, error: true }); },
    );
    return () => { current = false; };
  }, [model.id, owner, revision]);
  if (preview?.revision !== revision) return <StatusPanel title="Preparing 3D preview…" kind="loading" />;
  if (preview.error || !preview.url) return <StatusPanel title="The 3D preview is unavailable" action={retry} kind="error" />;
  return <Suspense fallback={<StatusPanel title="Loading the 3D viewer…" kind="loading" />}>
    <ModelViewer3D modelUrl={preview.url} fileFormat={model.fileFormat} onRetry={retry} />
  </Suspense>;
}
