import { useEffect } from "react";
import { ACESFilmicToneMapping, Vector3, WebGLRenderer } from "three";
import { createPreviewFrame } from "../../lib/previewFrame";
import { adaptiveResolution, renderingDevice } from "../../lib/renderQuality";
import { createWorkflowScenes, gearHeight, setOrbit } from "./workflowScenes";
import { ease, liftHeight, workflowState } from "./workflowTimeline";

const initialAngle = .52;
const initialPitch = .53;
const radiansPerSecond = .26;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export default function WorkflowRenderer({ host, settings, actions, onState }) {
  useEffect(() => {
    const root = host.current;
    const outputs = [...root.querySelectorAll(".market-stage-canvas")].map(canvas => ({
      canvas, surface: canvas.getContext("2d"), viewport: canvas.parentElement, card: canvas.closest(".market-step"),
      visible: true, width: 0, height: 0, cardWidth: 0,
    }));
    const progress = root.querySelector(".market-stage-progress");
    const indicator = progress.querySelector("span");
    const track = progress.querySelector("progress");
    const flows = [...root.querySelectorAll(".market-step-pulse")];
    const flightCanvas = root.querySelector(".market-transfer-canvas");
    const trail = root.querySelector(".market-transfer-trail");
    const flightOutput = flightCanvas.getContext("2d");
    const buffer = document.createElement("canvas");
    const attributes = { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "low-power" };
    const context = buffer.getContext("webgl2", attributes);
    if (!context || !flightOutput || outputs.some(output => !output.surface)) {
      context?.getExtension("WEBGL_lose_context")?.loseContext();
      onState("unavailable");
      return;
    }
    const device = renderingDevice(context);
    const quality = adaptiveResolution(device, "hero");

    let renderer;
    let views;
    let batch;
    let flightTile;
    const point = new Vector3();
    const cameraPoint = new Vector3();
    let frame = 0;
    let time = 0;
    let lastTime = 0;
    let lastReport = "";
    let dragging = false;
    let angle = initialAngle;
    let pitch = initialPitch;
    let targetAngle = angle;
    let targetPitch = pitch;
    let spin = 1;
    let failed = false;
    let ready = false;
    let previewOpen = false;

    function visible() {
      return !document.hidden && !previewOpen && outputs.some(output => output.visible);
    }

    function wake() {
      if (!visible() || failed) {
        cancelAnimationFrame(frame);
        frame = 0;
        lastTime = 0;
      } else if (!frame) frame = requestAnimationFrame(draw);
    }

    function loseContext(event) {
      event.preventDefault();
      failed = true;
      wake();
      for (const { canvas } of outputs) canvas.removeAttribute("data-ready");
      flightCanvas.removeAttribute("data-active");
      trail.removeAttribute("data-active");
      onState("unavailable");
    }

    function drawTransfer(state, side, pixels, flying) {
      flightCanvas.toggleAttribute("data-active", flying);
      trail.toggleAttribute("data-active", flying && state.phase === "transferring");
      if (!flying) {
        if (flightCanvas.width > 1) flightCanvas.width = flightCanvas.height = 1;
        return;
      }
      const center = gearHeight / 2;
      function project(index, y) {
        const output = outputs[index];
        const rect = output.rect;
        const { camera } = views.stages[index];
        point.set(0, y, 0);
        const depth = -cameraPoint.copy(point).applyMatrix4(camera.matrixWorldInverse).z;
        point.project(camera);
        return {
          x: rect.left + (point.x + 1) * rect.width / 2,
          y: rect.top + (1 - point.y) * rect.height / 2,
          scale: rect.height / (2 * Math.tan(camera.fov * Math.PI / 360) * depth),
        };
      }
      const start = project(1, center + liftHeight);
      const destination = project(2, center);
      const stacked = Math.abs(destination.y - start.y) > Math.abs(destination.x - start.x);
      const t = state.phase === "transferring" ? ease(state.progress) : 1;
      const landing = state.phase === "arriving" ? ease(state.progress) : 0;
      const arc = Math.sin(Math.PI * t);
      const x = start.x + (destination.x - start.x) * t + (stacked ? 28 * arc : 0);
      const y = start.y + (destination.y - 17 - start.y) * t - (stacked ? 0 : 35 * arc) + 17 * landing;
      flightCanvas.style.width = flightCanvas.style.height = side + "px";
      flightCanvas.style.transform = `translate3d(${x - side / 2}px,${y - side / 2}px,0)`;
      trail.style.transform = `translate3d(${x}px,${y}px,0) rotate(${Math.atan2(destination.y - start.y, destination.x - start.x)}rad)`;
      trail.style.opacity = String(Math.sin(Math.PI * t) * .75);
      const scale = start.scale + (destination.scale - start.scale) * t;
      const camera = views.flight.camera;
      const distance = side / (2 * Math.tan(camera.fov * Math.PI / 360) * scale);
      camera.position.set(Math.sin(angle) * Math.cos(pitch) * distance, center + Math.sin(pitch) * distance,
        Math.cos(angle) * Math.cos(pitch) * distance);
      camera.lookAt(0, center, 0);
      batch.add(flightTile, pixels, pixels);
    }

    function draw(now) {
      frame = 0;
      if (!visible() || failed) { lastTime = 0; return; }
      const from = performance.now();
      const interval = lastTime ? now - lastTime : 0;
      if (lastTime && !dragging && !settings.current.paused && interval + 1 < quality.interval) { wake(); return; }
      const dt = Math.min(interval / 1000, .14);
      lastTime = now;
      const advancing = !settings.current.paused;
      const settling = Math.abs(targetAngle - angle) > .0005 || Math.abs(targetPitch - pitch) > .0005;
      if (advancing) {
        time += dt;
        spin += ((dragging ? 0 : 1) - spin) * (1 - Math.exp(-dt * 4.5));
        if (!dragging) targetAngle += dt * radiansPerSecond * settings.current.speed * spin;
      }
      const damping = dragging ? .64 : (1 - Math.exp(-Math.max(dt, .016) * 12));
      angle += (targetAngle - angle) * damping;
      pitch += (targetPitch - pitch) * damping;
      if (!advancing && !settling) { angle = targetAngle; pitch = targetPitch; }

      const state = workflowState(time);
      views.stages[1].update(state);
      views.stages[0].update(time);
      views.stages[2].update(state);
      const percent = state.phase === "printing" ? Math.min(99, Math.floor(state.printed * 100)) : 100;
      const report = `${state.phase} ${percent}`;
      if (report !== lastReport) {
        indicator.textContent = state.phase === "printing" ? `Print simulation · ${percent}%`
          : state.phase === "resetting" ? "Print simulation · Resetting" : "Print Complete · 100%";
        track.value = percent;
        root.dataset.printPhase = state.phase;
        lastReport = report;
      }
      for (const [index, flow] of flows.entries()) {
        const pulse = (time * .58 + index * .39) % 1;
        flow.style.transform = `translateX(${(pulse - .5) * 29}px)`;
        const handoff = state.phase === "transferring" && index === 1;
        flow.style.opacity = (Math.sin(Math.PI * pulse) * (handoff ? .96 : .44)).toFixed(3);
      }

      try {
        const flightSide = Math.max(1, Math.min(430, root.clientWidth - 54, Math.max(outputs[1].cardWidth, outputs[2].cardWidth) * 1.09));
        const inFlight = (state.phase === "transferring" || state.phase === "arriving") && (outputs[1].visible || outputs[2].visible);
        const visibleOutputs = outputs.filter(output => output.visible);
        const maxWidth = Math.max(...visibleOutputs.map(output => output.width), inFlight ? flightSide : 1);
        const maxHeight = Math.max(...visibleOutputs.map(output => output.height), inFlight ? flightSide : 1);
        const pixels = visibleOutputs.reduce((sum, output) => sum + output.width * output.height, inFlight ? flightSide ** 2 : 0);
        const scale = quality.scale(maxWidth, maxHeight, pixels);
        outputs.forEach((output, index) => {
          const { visible: showing, width: viewportWidth, height: viewportHeight, cardWidth } = output;
          if (!viewportWidth || !viewportHeight || !cardWidth) return;
          const stage = views.stages[index];
          setOrbit(stage, angle, pitch, viewportWidth, viewportHeight, cardWidth);
          stage.camera.updateMatrixWorld();
          if (!showing) return;
          const width = Math.max(1, Math.round(viewportWidth * scale));
          const height = Math.max(1, Math.round(viewportHeight * scale));
          batch.add(output, width, height);
        });
        drawTransfer(state, flightSide, Math.max(1, Math.round(flightSide * scale)), inFlight);
        batch.present();
        for (const output of visibleOutputs) {
          if (output.canvas.width > 1 && !("ready" in output.canvas.dataset)) output.canvas.dataset.ready = "";
        }
      } catch {
        loseContext({ preventDefault() {} });
        return;
      }
      if (!ready) { ready = true; onState("ready"); }
      if (advancing || dragging) quality.sample(interval, performance.now() - from);
      if (advancing || dragging || settling) wake();
      else lastTime = 0;
    }

    try {
      renderer = new WebGLRenderer({ canvas: buffer, context, ...attributes });
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.localClippingEnabled = true;
      views = createWorkflowScenes(renderer, device.software);
      batch = createPreviewFrame(renderer, device);
      outputs.forEach((output, index) => {
        const { camera, scene } = views.stages[index];
        Object.assign(output, { camera, scene });
      });
      flightTile = { canvas: flightCanvas, surface: flightOutput, ...views.flight };
    } catch {
      renderer?.dispose();
      context.getExtension("WEBGL_lose_context")?.loseContext();
      onState("unavailable");
      return;
    }

    const intersect = typeof IntersectionObserver === "function" ? new IntersectionObserver(entries => {
      for (const entry of entries) {
        outputs.find(output => output.viewport === entry.target).visible = entry.isIntersecting;
      }
      wake();
    }) : null;
    function layout() {
      const origin = root.getBoundingClientRect();
      for (const output of outputs) {
        const { left, top, width, height } = output.viewport.getBoundingClientRect();
        output.rect = { left: left - origin.left, top: top - origin.top, width, height };
        output.width = output.viewport.clientWidth;
        output.height = output.viewport.clientHeight;
        output.cardWidth = output.card.clientWidth;
      }
      wake();
    }
    const resize = new ResizeObserver(layout);
    for (const { viewport } of outputs) {
      intersect?.observe(viewport);
      resize.observe(viewport);
    }
    buffer.addEventListener("webglcontextlost", loseContext);
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("resize", layout);
    const modalChanged = event => { previewOpen = event.detail; wake(); };
    window.addEventListener("polyhubpreviewchange", modalChanged);
    actions.current = {
      wake,
      drag(active) {
        dragging = active;
        if (active) spin = 0;
        wake();
      },
      orbit(dx, dy) {
        targetAngle -= dx * .010;
        targetPitch = clamp(targetPitch + dy * .009, .26, 1.05);
        wake();
      },
      reset() {
        angle = targetAngle = initialAngle;
        pitch = targetPitch = initialPitch;
        spin = 0;
        wake();
      },
    };
    layout();
    return () => {
      actions.current = null;
      failed = true;
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("resize", layout);
      window.removeEventListener("polyhubpreviewchange", modalChanged);
      buffer.removeEventListener("webglcontextlost", loseContext);
      intersect?.disconnect();
      resize.disconnect();
      views.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      for (const { canvas } of outputs) {
        canvas.width = canvas.height = 1;
        canvas.removeAttribute("data-ready");
      }
    };
  }, [host, settings, actions, onState]);
  return null;
}
