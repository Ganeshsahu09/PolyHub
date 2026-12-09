import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";

const localImages = import.meta.glob("../assets/catalog/*.webp", { eager: true, import: "default", query: "?url" });

export default function CatalogThumbnail({ model, fallback, priority = false }) {
  const element = useRef(null);
  const [visible, setVisible] = useState(priority);
  const [url, setUrl] = useState(null);
  const local = localImages["../assets/catalog/" + model.id + ".webp"];
  useEffect(() => {
    if (visible || !model.thumbnailKey || local) return;
    if (!("IntersectionObserver" in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "180px" });
    if (element.current) observer.observe(element.current);
    return () => observer.disconnect();
  }, [visible, model.thumbnailKey, local]);
  useEffect(() => {
    if (!visible || !model.thumbnailKey || local) return;
    let active = true;
    api.getPublic("/catalog/models/" + encodeURIComponent(model.id) + "/thumbnail-url")
      .then(data => { if (active) setUrl(data.url); })
      .catch(() => { if (active) setUrl(null); });
    return () => { active = false; };
  }, [visible, model.id, model.thumbnailKey, local]);
  return <span ref={element} className="absolute inset-0 grid place-items-center">
    {local || url ? <img src={local || url} alt="" decoding="async" loading={priority ? "eager" : "lazy"}
      onError={() => setUrl(null)} className="h-full w-full object-contain" /> : fallback}
  </span>;
}
