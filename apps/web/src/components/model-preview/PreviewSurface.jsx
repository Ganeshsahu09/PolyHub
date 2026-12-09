import { useEffect, useRef, useState } from "react";
import { Box } from "lucide-react";
import CatalogThumbnail from "../CatalogThumbnail";
import { useProductPreview } from "./previewContext";

const formats = ["stl", "obj", "glb"];
const placeholder = <Box aria-hidden="true" size={38} className="text-teal-400/55" />;

export default function PreviewSurface({ model, owner = false, priority = false, controls, onState, children }) {
  const { attach } = useProductPreview();
  const anchor = useRef(null);
  const bitmap = useRef(null);
  const internalControls = useRef(null);
  const pointer = useRef(null);
  const dragged = useRef(false);
  const [near, setNear] = useState(priority);
  const format = model.fileFormat?.toLowerCase();
  const viewControls = controls ?? internalControls;
  const allowed = formats.includes(format) && (owner || model.status === "LIVE");

  useEffect(() => {
    if (near || !allowed || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setNear(true); observer.disconnect(); }
    }, { rootMargin: "140px" });
    observer.observe(anchor.current);
    return () => observer.disconnect();
  }, [allowed, near]);

  useEffect(() => {
    if (!near || !allowed) return;
    return attach({ element: anchor.current, canvas: bitmap.current, model, owner, priority, controls: viewControls, onState });
  }, [allowed, attach, model, near, onState, owner, priority, viewControls]);

  function press(event) {
    if (priority || !viewControls.current || anchor.current.dataset.previewState !== "ready" || !event.isPrimary || event.button !== 0) return;
    dragged.current = false;
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }
  function move(event) {
    const point = pointer.current;
    if (point?.id !== event.pointerId) return;
    const x = event.clientX - point.x;
    const y = event.clientY - point.y;
    if (!dragged.current) {
      if (Math.hypot(x, y) < 4) return;
      if (event.pointerType === "touch" && Math.abs(y) > Math.abs(x)) { pointer.current = null; return; }
      event.currentTarget.setPointerCapture(event.pointerId);
      dragged.current = true;
      viewControls.current?.drag(true);
    }
    viewControls.current?.orbit(x, y);
    point.x = event.clientX;
    point.y = event.clientY;
  }
  function release(event) {
    if (pointer.current?.id !== event.pointerId) return;
    pointer.current = null;
    if (dragged.current) viewControls.current?.drag(false);
  }
  return <div ref={anchor} className={"product-preview-surface" + (priority ? " product-preview-interactive" : "")}
    aria-label={priority ? "Interactive model. Drag to orbit, scroll or pinch to zoom." : undefined}
    onPointerDown={press} onPointerMove={move} onPointerUp={release} onPointerCancel={release}
    onLostPointerCapture={release} onClickCapture={event => {
      if (dragged.current && event.detail > 0) { event.preventDefault(); event.stopPropagation(); }
      dragged.current = false;
    }}>
    <div className="product-preview-fallback">
      {model.status === "LIVE" ? <CatalogThumbnail model={model} fallback={placeholder} /> : placeholder}
    </div>
    <canvas ref={bitmap} width="1" height="1" aria-hidden="true" />
    <span className="product-preview-skeleton" aria-hidden="true" />
    {!priority && allowed && <span className="product-preview-badge">3D Preview</span>}
    {children}
  </div>;
}
