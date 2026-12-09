import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Box, Maximize, Minimize, Minus, Pause, Play, Plus, RotateCcw, X } from "lucide-react";
import { listingPrice, modelBounds, modelLicenseLabel } from "../../lib/catalogPresentation";
import { api } from "../../lib/api";
import CatalogThumbnail from "../CatalogThumbnail";
import PreviewSurface from "./PreviewSurface";

const motionQuery = "(prefers-reduced-motion: reduce)";

export default function PreviewDialog({ selection, onClose }) {
  const { model, owner, path, trigger } = selection;
  const id = useId();
  const dialog = useRef(null);
  const content = useRef(null);
  const dismissTimer = useRef(0);
  const controls = useRef(null);
  const downOutside = useRef(false);
  const closeButton = useRef(null);
  const [loaded, setLoaded] = useState(model.fileFormat ? model : null);
  const [availability, setAvailability] = useState("loading");
  const [paused, setPaused] = useState(() => window.matchMedia(motionQuery).matches);
  const [fullscreen, setFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [closing, setClosing] = useState(false);
  const supported = !loaded || ["stl", "obj", "glb"].includes(loaded.fileFormat?.toLowerCase());
  const ready = supported && availability === "ready";
  const details = loaded ?? model;
  const bounds = modelBounds(details);

  useLayoutEffect(() => {
    const element = dialog.current;
    const fullscreenTarget = content.current;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    closeButton.current.focus({ preventScroll: true });
    const update = () => setFullscreen(document.fullscreenElement === fullscreenTarget);
    document.addEventListener("fullscreenchange", update);
    return () => {
      clearTimeout(dismissTimer.current);
      if (document.fullscreenElement === fullscreenTarget) document.exitFullscreen?.().catch(() => {});
      element.close();
      document.body.style.overflow = previous;
      document.removeEventListener("fullscreenchange", update);
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [trigger]);

  useEffect(() => {
    if (model.fileFormat) return;
    let active = true;
    api.getPublic("/catalog/models/" + encodeURIComponent(model.id)).then(data => { if (active) setLoaded(data); })
      .catch(() => { if (active) setAvailability("unavailable"); });
    return () => { active = false; };
  }, [model]);

  function dismiss() {
    if (closing) return;
    if (window.matchMedia(motionQuery).matches) { onClose(); return; }
    setClosing(true);
    dismissTimer.current = setTimeout(onClose, 170);
  }

  async function toggleFullscreen() {
    if (expanded) { setExpanded(false); return; }
    try {
      if (fullscreen) await document.exitFullscreen();
      else await content.current.requestFullscreen();
    } catch { setExpanded(!fullscreen); }
  }

  const outside = event => {
    const rect = dialog.current.getBoundingClientRect();
    return event.target === dialog.current &&
      (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom);
  };
  return <dialog ref={dialog} className="product-preview-dialog" data-closing={closing ? "" : undefined}
    data-expanded={expanded ? "" : undefined} aria-labelledby={id}
    onCancel={event => { event.preventDefault(); if (expanded) setExpanded(false); else dismiss(); }}
    onPointerDown={event => { downOutside.current = outside(event); }}
    onClick={event => { if (downOutside.current && outside(event)) dismiss(); }}>
    <div ref={content} className="product-preview-dialog-content">
    <header className="product-preview-header">
      <h2 id={id}>{details.title}</h2>
      <button ref={closeButton} type="button" className="button-secondary" aria-label="Close preview" onClick={dismiss}><X size={18} /></button>
    </header>
    <div className="product-preview-dialog-view">
      {loaded ? <PreviewSurface model={loaded} owner={owner} priority controls={controls} onState={setAvailability} />
        : <CatalogThumbnail model={model} fallback={<Box size={46} aria-hidden="true" className="text-teal-400/55" />} />}
      {!ready && <p role="status">{!supported || availability === "unavailable" ? "3D preview unavailable for this model." : "Loading 3D preview…"}</p>}
    </div>
    <div className="product-preview-toolbar" role="group" aria-label="3D preview controls">
      <button type="button" disabled={!ready} className="button-secondary" aria-label="Zoom in" onClick={() => controls.current?.zoom(.83)}><Plus size={17} /></button>
      <button type="button" disabled={!ready} className="button-secondary" aria-label="Zoom out" onClick={() => controls.current?.zoom(1.2)}><Minus size={17} /></button>
      <button type="button" disabled={!ready} className="button-secondary" aria-label={paused ? "Resume rotation" : "Pause rotation"}
        onClick={() => { controls.current?.pause(!paused); setPaused(!paused); }}>
        {paused ? <Play size={16} /> : <Pause size={16} />}{paused ? "Play" : "Pause"}
      </button>
      <button type="button" disabled={!ready} className="button-secondary" aria-label="Reset view" onClick={() => controls.current?.reset()}><RotateCcw size={16} />Reset</button>
      <button type="button" className="button-secondary" aria-label={fullscreen || expanded ? "Exit fullscreen" : "Fullscreen"}
        onClick={toggleFullscreen}>{fullscreen || expanded ? <Minimize size={17} /> : <Maximize size={17} />}</button>
    </div>
    <footer className="product-preview-footer">
      <dl>
        <div><dt>{bounds?.label ?? "Dimensions"}</dt><dd>{bounds?.value ?? "Unavailable"}</dd></div>
        <div><dt>Format</dt><dd>{details.fileFormat?.toUpperCase() ?? "Unavailable"}</dd></div>
        <div><dt>License</dt><dd>{modelLicenseLabel(details)}</dd></div>
        <div><dt>Catalogue price</dt><dd>{listingPrice(details)}</dd></div>
      </dl>
      {path && loaded && <Link className="button-primary" to={path} onClick={onClose}>View Details</Link>}
    </footer>
    </div>
  </dialog>;
}
