import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ChevronsRight, Pause, Play, RotateCcw } from "lucide-react";
import design from "../../assets/landing/design.webp";
import manufacture from "../../assets/landing/manufacture.webp";
import deliver from "../../assets/landing/deliver.webp";

const WorkflowRenderer = lazy(() => import("./WorkflowRenderer"));
const reducedMotion = "(prefers-reduced-motion: reduce)";
const steps = [
  { title: "Design", description: "Create or choose a model", image: design },
  { title: "Manufacture", description: "Get it 3D printed by verified printers", image: manufacture },
  { title: "Deliver", description: "Receive your printed product at your doorstep", image: deliver },
];

class WorkflowBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onState("unavailable"); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function HomeWorkflow() {
  const host = useRef(null);
  const actions = useRef(null);
  const pointer = useRef(null);
  const changedMotion = useRef(false);
  const [paused, setPaused] = useState(() => window.matchMedia(reducedMotion).matches);
  const [state, setState] = useState("loading");
  const [activated, setActivated] = useState(false);
  const settings = useRef({ paused, speed: 1 });
  const onState = useCallback(value => setState(value), []);
  const ready = state === "ready";

  useEffect(() => {
    if (!("IntersectionObserver" in window)) {
      const frame = requestAnimationFrame(() => setActivated(true));
      return () => cancelAnimationFrame(frame);
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setActivated(true);
      observer.disconnect();
    }, { rootMargin: "120px" });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);

  function changePause(value) {
    settings.current.paused = value;
    setPaused(value);
    actions.current?.wake();
  }

  useEffect(() => {
    const media = window.matchMedia(reducedMotion);
    const update = () => { if (!changedMotion.current) changePause(media.matches); };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  function startDrag(event) {
    if (!ready || pointer.current || !event.isPrimary || event.button !== 0 ||
        (event.pointerType === "touch" && !event.target.closest(".market-stage-grip"))) return;
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.dragging = "";
    actions.current?.drag(true);
  }

  function move(event) {
    const current = pointer.current;
    if (current?.id !== event.pointerId) return;
    actions.current?.orbit(event.clientX - current.x, event.clientY - current.y);
    current.x = event.clientX;
    current.y = event.clientY;
  }

  function endDrag(event) {
    if (pointer.current?.id !== event.pointerId) return;
    pointer.current = null;
    delete event.currentTarget.dataset.dragging;
    actions.current?.drag(false);
  }

  function keyOrbit(event) {
    const delta = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, -11], ArrowDown: [0, 11] }[event.key];
    if (!ready || !delta) return;
    event.preventDefault();
    actions.current?.orbit(...delta);
  }

  return <div className="market-workflow" ref={host} data-state={state}>
    <ol className="market-steps" aria-label="From design to delivery">
      {steps.map(({ title, description, image }, index) => <li key={title} className="market-step-item" data-stage={title.toLowerCase()}>
        <div className="market-step">
          <img src={image} alt="" width="720" height="1080" decoding="async" fetchPriority={index === 0 ? "high" : "auto"} />
          <div className="market-stage-visual" role="group" aria-label={`${title} 3D view`} tabIndex={ready ? 0 : undefined}
            onPointerDown={startDrag} onPointerMove={move} onPointerUp={endDrag} onPointerCancel={endDrag}
            onLostPointerCapture={endDrag} onKeyDown={keyOrbit}>
            <canvas className="market-stage-canvas" width="1" height="1" aria-hidden="true" />
            <div className="market-stage-grip" aria-hidden="true" />
          </div>
          {index === 1 && <div className="market-stage-progress">
            <span>Print simulation</span>
            <progress max="100" defaultValue="0" aria-label="Simulated print progress" />
          </div>}
          <div className="market-step-caption">
            <span className="market-step-number" aria-hidden="true">0{index + 1}</span>
            <div><h2>{title}</h2><p>{description}</p></div>
          </div>
        </div>
        {index < steps.length - 1 && <div className="market-step-next" aria-hidden="true">
          <ChevronsRight />
          <span className="market-step-pulse" />
        </div>}
      </li>)}
    </ol>
    <span className="market-transfer-trail" aria-hidden="true" />
    <canvas className="market-transfer-canvas" width="1" height="1" aria-hidden="true" />
    <div className="market-workflow-controls" role="group" aria-label="3D workflow controls">
      <p>{ready ? "Drag the model or use arrow keys" : state === "unavailable" ? "Static workflow preview" : "Loading 3D preview…"}</p>
      <div>
        <button type="button" disabled={!ready} aria-label={paused ? "Resume animation" : "Pause animation"}
          onClick={() => { changedMotion.current = true; changePause(!paused); }}>
          {paused ? <Play size={14} /> : <Pause size={14} />}<span>{paused ? "Play" : "Pause"}</span>
        </button>
        <select aria-label="Rotation speed" defaultValue="1" disabled={!ready}
          onChange={event => { settings.current.speed = Number(event.target.value); actions.current?.wake(); }}>
          <option value="0.5">0.5×</option><option value="1">1×</option><option value="1.5">1.5×</option>
        </select>
        <button type="button" disabled={!ready} aria-label="Reset viewing angle" onClick={() => actions.current?.reset()}>
          <RotateCcw size={14} />
        </button>
      </div>
    </div>
    {activated && <WorkflowBoundary onState={onState}><Suspense fallback={null}>
      <WorkflowRenderer host={host} settings={settings} actions={actions} onState={onState} />
    </Suspense></WorkflowBoundary>}
  </div>;
}
