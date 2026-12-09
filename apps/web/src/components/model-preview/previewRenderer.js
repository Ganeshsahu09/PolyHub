import {
  ACESFilmicToneMapping, AmbientLight, CanvasTexture, DirectionalLight, Mesh, MeshBasicMaterial,
  PerspectiveCamera, PlaneGeometry, Scene, Spherical, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { adaptiveResolution, renderingDevice, sharpenTextures } from "../../lib/renderQuality";
import { createPreviewFrame } from "../../lib/previewFrame";
import { loadPreview } from "./previewAssets";

const turnsPerSecond = Math.PI * 2 / 18;
const initialAzimuth = .55;
const initialPolar = 1.18;
const cacheBytes = 72 * 1024 * 1024;
const motionQuery = "(prefers-reduced-motion: reduce)";

function makeShadow() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const context = canvas.getContext("2d");
  const shadow = context.createRadialGradient(16, 16, 1, 16, 16, 16);
  shadow.addColorStop(0, "#020406b0");
  shadow.addColorStop(1, "#02040600");
  context.fillStyle = shadow;
  context.fillRect(0, 0, 32, 32);
  return new CanvasTexture(canvas);
}

export function createPreviewRenderer() {
  if (!("IntersectionObserver" in window) || !("ResizeObserver" in window)) return null;
  const buffer = document.createElement("canvas");
  const options = { alpha: true, antialias: true, powerPreference: "low-power" };
  const context = buffer.getContext("webgl2", options);
  if (!context) return null;
  const device = renderingDevice(context);
  const cardResolution = adaptiveResolution(device, "cards");
  const modalResolution = adaptiveResolution(device, "large");
  const renderer = new WebGLRenderer({ canvas: buffer, context, ...options });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  const batch = createPreviewFrame(renderer, device);
  const orbit = new Spherical();

  const shadowTexture = makeShadow();
  const shadowMaterial = new MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false });
  const shadowGeometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const objects = new Map();
  const byElement = new Map();
  const reducedMotion = window.matchMedia(motionQuery);
  let pending = 0;
  let modal = false;
  let frame = 0;
  let lastTime = 0;
  let disposed = false;
  let unavailable = false;
  let idle = 0;

  function eligible(view) {
    return view.priority ? modal : !modal;
  }

  function fit(view) {
    if (!view.scene || !view.width || !view.height) return;
    view.camera.aspect = view.width / view.height;
    view.camera.updateProjectionMatrix();
    const vertical = view.camera.fov * Math.PI / 360;
    const distance = view.radius / Math.sin(Math.min(vertical, Math.atan(Math.tan(vertical) * view.camera.aspect))) * (view.priority ? 1.26 : 1.13);
    view.distance = distance;
    if (view.controls) {
      view.controls.minDistance = distance * .32;
      view.controls.maxDistance = distance * 2.5;
    }
  }

  function orient(view) {
    view.camera.position.setFromSpherical(orbit.set(view.distance, view.polar, view.yaw));
    if (view.controls) {
      view.controls.target.set(0, 0, 0);
      view.controls.update(0);
    } else view.camera.lookAt(0, 0, 0);
  }

  function updateSize(view) {
    view.width = view.element.clientWidth;
    view.height = view.element.clientHeight;
    const before = view.distance;
    fit(view);
    if (view.controls && view.distance && before) {
      view.camera.position.sub(view.controls.target).multiplyScalar(view.distance / before).add(view.controls.target);
    }
    view.dirty = true;
    wake();
  }

  function setState(view, value) {
    if (view.element.dataset.previewState === value) return;
    view.element.dataset.previewState = value;
    view.onState?.(value);
  }

  function mount(view, asset) {
    if (view.scene) return;
    view.scene = new Scene();
    view.camera = new PerspectiveCamera(38, 1, .025, 100);
    view.radius = asset.radius;
    view.scene.add(clone(asset.object), new AmbientLight("#dce8ed", .68));
    const key = new DirectionalLight("#fff8ef", 2.75);
    key.position.set(3, 6, 4);
    const rim = new DirectionalLight("#81ded2", 1.4);
    rim.position.set(-3, 2, -3);
    const shadow = new Mesh(shadowGeometry, shadowMaterial);
    shadow.position.y = -asset.height / 2 - .016;
    shadow.scale.set(asset.radius * 2.9, 1, asset.radius * 2.9);
    view.scene.add(key, rim, shadow);
    fit(view);
    if (view.priority) {
      view.controls = new OrbitControls(view.camera, view.element);
      view.controls.enableDamping = true;
      view.controls.dampingFactor = .09;
      view.controls.autoRotateSpeed = 60 / 18;
      view.controls.addEventListener("start", () => { view.dragging = true; wake(); });
      view.controls.addEventListener("end", () => { view.dragging = false; wake(); });
      view.controls.addEventListener("change", () => { view.dirty = true; wake(); });
      fit(view);
    }
    orient(view);
    view.dirty = true;
  }

  function dropView(view) {
    view.controls?.dispose();
    view.controls = null;
    view.scene?.traverse(object => object.skeleton?.dispose());
    view.scene = null;
    if (buffer.parentElement === view.element) buffer.remove();
    view.canvas.width = view.canvas.height = 1;
    setState(view, "idle");
  }

  function trim() {
    const active = new Set([...byElement.values()].filter(view => view.near || view.priority).map(view => view.key));
    let total = 0;
    for (const entry of objects.values()) total += entry.asset?.bytes ?? 0;
    for (const [key, entry] of [...objects].sort(([, a], [, b]) => a.used - b.used)) {
      if (active.has(key)) continue;
      if (entry.owner || !entry.asset || objects.size > 14 || total > cacheBytes) {
        entry.controller.abort();
        entry.asset?.dispose();
        total -= entry.asset?.bytes ?? 0;
        objects.delete(key);
      }
    }
  }

  function load(view) {
    const previous = objects.get(view.key);
    if (previous) {
      previous.used = performance.now();
      if (previous.asset) mount(view, previous.asset);
      else setState(view, previous.failed ? "unavailable" : "loading");
      return;
    }
    if (pending >= 3) return;
    const { key, model, owner } = view;
    const controller = new AbortController();
    const entry = { owner, controller, used: performance.now() };
    objects.set(key, entry);
    setState(view, "loading");
    pending++;
    loadPreview(model, owner, controller.signal).then(asset => {
      if (objects.get(key) !== entry) { asset.dispose(); return; }
      sharpenTextures(asset.textures, renderer, device);
      entry.asset = asset;
      entry.used = performance.now();
    }).catch(() => {
      if (objects.get(key) === entry) entry.failed = true;
    }).finally(() => {
      pending--;
      trim();
      prepare();
      wake();
    });
  }

  function prepare() {
    if (disposed || unavailable || document.hidden) return;
    const candidates = [...byElement.values()].filter(view => view.near && eligible(view) && !view.scene);
    candidates.sort((a, b) => Number(b.priority) - Number(a.priority) || Number(b.visible) - Number(a.visible));
    candidates.forEach(load);
  }

  const isStill = view => view.paused ?? reducedMotion.matches;
  function wake() {
    if (disposed || unavailable || document.hidden || ![...byElement.values()].some(view => view.visible && eligible(view) && view.scene)) {
      cancelAnimationFrame(frame);
      frame = 0;
      lastTime = 0;
      return;
    }
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function draw(now) {
    frame = 0;
    if (disposed || document.hidden || unavailable) { lastTime = 0; return; }
    const interval = lastTime ? now - lastTime : 0;
    const dt = Math.min(interval / 1000, .14);
    const views = [...byElement.values()].filter(view => view.scene && view.visible && eligible(view) && view.width && view.height);
    if (!views.length) { lastTime = 0; return; }
    const quality = modal ? modalResolution : cardResolution;
    const minimumInterval = quality.interval;
    if (lastTime && interval + 1 < minimumInterval) { wake(); return; }
    lastTime = now;
    const start = performance.now();
    const maxWidth = Math.max(...views.map(view => view.width));
    const maxHeight = Math.max(...views.map(view => view.height));
    const scale = quality.scale(maxWidth, maxHeight, views.reduce((sum, view) => sum + view.width * view.height, 0));
    for (const view of views) {
      const rotating = !isStill(view) && !view.dragging;
      if (view.controls) {
        view.controls.autoRotate = rotating;
        view.controls.update(dt);
      } else if (rotating) {
        if (view.spin < .999) view.spin += (1 - view.spin) * (1 - Math.exp(-dt * 5));
        view.yaw += dt * turnsPerSecond * view.spin;
        orient(view);
      }
      const width = Math.max(1, Math.round(view.width * scale));
      const height = Math.max(1, Math.round(view.height * scale));
      const output = view.priority ? buffer : view.canvas;
      const resized = output.width !== width || output.height !== height;
      if (!rotating && !view.dirty && !resized) continue;
      view.dirty = false;
      if (view.priority) {
        try {
          if (buffer.parentElement !== view.element) view.element.insertBefore(buffer, view.canvas);
          if (resized) renderer.setSize(width, height, false);
          renderer.setScissorTest(false);
          renderer.setViewport(0, 0, width, height);
          renderer.render(view.scene, view.camera);
        } catch {
          lost({ preventDefault() {} });
          return;
        }
      } else batch.add(view, width, height);
    }
    try {
      batch.present();
      for (const view of views) setState(view, "ready");
    } catch {
      lost({ preventDefault() {} });
      return;
    }
    if (views.some(view => !isStill(view) || view.dragging || view.dirty)) {
      quality.sample(interval, performance.now() - start);
      wake();
    } else lastTime = 0;
  }

  const near = new IntersectionObserver(entries => {
    for (const result of entries) {
      const view = byElement.get(result.target);
      if (!view) continue;
      view.near = result.isIntersecting || view.priority;
      if (!view.near) dropView(view);
    }
    trim();
    prepare();
    wake();
  }, { rootMargin: "140px" });
  const visibility = new IntersectionObserver(entries => {
    for (const result of entries) {
      const view = byElement.get(result.target);
      if (!view) continue;
      view.visible = result.isIntersecting || view.priority;
      view.dirty = true;
    }
    prepare();
    wake();
  }, { threshold: .05 });
  const sizes = new ResizeObserver(entries => entries.forEach(({ target }) => {
    const view = byElement.get(target);
    if (view) updateSize(view);
  }));
  function changed() { prepare(); wake(); }
  function redraw() { byElement.forEach(view => { view.dirty = true; }); wake(); }
  function lost(event) {
    event.preventDefault();
    unavailable = true;
    byElement.forEach(view => setState(view, "unavailable"));
    wake();
  }
  buffer.addEventListener("webglcontextlost", lost);
  document.addEventListener("visibilitychange", changed);
  window.addEventListener("resize", redraw);
  reducedMotion.addEventListener("change", redraw);

  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(idle);
    cancelAnimationFrame(frame);
    for (const view of byElement.values()) dropView(view);
    byElement.clear();
    for (const entry of objects.values()) {
      entry.controller.abort();
      entry.asset?.dispose();
    }
    objects.clear();
    visibility.disconnect();
    near.disconnect();
    sizes.disconnect();
    document.removeEventListener("visibilitychange", changed);
    window.removeEventListener("resize", redraw);
    reducedMotion.removeEventListener("change", redraw);
    buffer.removeEventListener("webglcontextlost", lost);
    shadowTexture.dispose();
    shadowGeometry.dispose();
    shadowMaterial.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }

  return {
    register({ element, canvas, model, owner, priority, onState, controls }) {
      clearTimeout(idle);
      const surface = canvas.getContext("2d");
      owner = owner && model.status !== "LIVE";
      const key = (owner ? "owner:" : "public:") + model.id + ":" + (model.updatedAt ?? "");
      const view = { element, canvas, model, owner, onState, key, surface, priority,
        near: priority, visible: priority, dirty: true, yaw: initialAzimuth, polar: initialPolar, spin: 1 };
      if (unavailable || !surface) {
        setState(view, "unavailable");
        return () => {};
      }
      byElement.set(element, view);
      sizes.observe(element);
      near.observe(element);
      visibility.observe(element);
      updateSize(view);
      const redraw = () => { view.dirty = true; wake(); };
      controls.current = {
        pause(paused) { view.paused = paused; redraw(); },
        drag(active) { view.dragging = active; view.spin = 0; redraw(); },
        orbit(dx, dy) {
          view.yaw -= dx * .012;
          view.polar = Math.max(.38, Math.min(2.55, view.polar - dy * .012));
          if (view.camera) orient(view);
          redraw();
        },
        zoom(factor) {
          if (!view.controls) return;
          const offset = view.camera.position.clone().sub(view.controls.target);
          const distance = Math.min(view.controls.maxDistance, Math.max(view.controls.minDistance, offset.length() * factor));
          view.camera.position.copy(view.controls.target).add(offset.setLength(distance));
          redraw();
        },
        reset() { view.yaw = initialAzimuth; view.polar = initialPolar; if (view.camera) orient(view); redraw(); },
      };
      prepare();
      wake();
      return () => {
        controls.current = null;
        sizes.unobserve(element);
        near.unobserve(element);
        visibility.unobserve(element);
        byElement.delete(element);
        dropView(view);
        trim();
        if (!byElement.size) idle = setTimeout(() => { dispose(); }, 2500);
      };
    },
    modal(open) { modal = open; lastTime = 0; prepare(); wake(); },
    dispose,
    get disposed() { return disposed; },
  };
}
