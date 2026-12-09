import React, { Suspense, useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { OrbitControls, Html } from "@react-three/drei";
import { Box3, LoadingManager, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { adaptiveResolution, renderingDevice, sharpenTextures } from "../lib/renderQuality";
import StatusPanel from "./StatusPanel";

class LocalModelLoader extends GLTFLoader {
  constructor() {
    super(new LoadingManager());
  }

  load(url, resolve, progress, reject) {
    const origin = new URL(url, window.location.href).origin;
    this.manager.setURLModifier(resource => {
      const resolved = new URL(resource, url);
      return ["blob:", "data:"].includes(resolved.protocol) || resolved.origin === origin
        ? resource : "data:application/octet-stream,";
    });
    return super.load(url, resolve, progress, reject);
  }
}

function layout(box) {
  const center = box.getCenter(new Vector3()).multiplyScalar(-1);
  const largest = Math.max(...box.getSize(new Vector3()).toArray());
  if (!(Number.isFinite(largest) && largest > 0)) throw new Error("Model geometry is empty");
  return { center, scale: 3 / largest };
}

function SceneModel({ source, format }) {
  const file = useLoader(format === "obj" ? OBJLoader : LocalModelLoader, source);
  const scene = format === "obj" ? file : file.scene;
  const fit = useMemo(() => layout(new Box3().setFromObject(scene)), [scene]);
  const gl = useThree(state => state.gl);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    const textures = new Set();
    scene.traverse(object => {
      for (const material of [object.material].flat().filter(Boolean)) {
        for (const property of Object.values(material)) if (property?.isTexture) textures.add(property);
      }
    });
    if (textures.size) { sharpenTextures(textures, gl, renderingDevice(gl.getContext())); invalidate(); }
  }, [scene, gl, invalidate]);
  return <group scale={fit.scale}><group position={fit.center}><primitive object={scene} /></group></group>;
}

function StlModel({ source }) {
  const geometry = useLoader(STLLoader, source);
  const fit = useMemo(() => {
    geometry.computeBoundingBox();
    return layout(geometry.boundingBox);
  }, [geometry]);
  const vertexColors = geometry.hasAttribute("color");
  return <group rotation={[-Math.PI / 2, 0, 0]} scale={fit.scale}>
    <mesh geometry={geometry} position={fit.center}>
      <meshStandardMaterial color={vertexColors ? "#ffffff" : "#8ad5cb"} vertexColors={vertexColors} roughness={0.5} metalness={0.15} />
    </mesh>
  </group>;
}

function DetailResolution() {
  const gl = useThree(state => state.gl);
  const size = useThree(state => state.size);
  const setDpr = useThree(state => state.setDpr);
  const resolution = useMemo(() => adaptiveResolution(renderingDevice(gl.getContext()), "large"), [gl]);

  useLayoutEffect(() => {
    if (!size.width || !size.height) return;
    const resize = () => setDpr(resolution.scale(size.width, size.height));
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [resolution, setDpr, size.width, size.height]);

  useFrame((state, delta) => {
    if (!state.size.width || !state.size.height) return;
    resolution.sample(delta * 1000, 0);
    const ratio = resolution.scale(state.size.width, state.size.height);
    if (Math.abs(state.viewport.dpr - ratio) >= .01) state.setDpr(ratio);
  });
  return null;
}

class ViewerBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed
      ? <StatusPanel title="This file could not be rendered" detail="Check that the file is supported and try again." kind="error" action={this.props.retry} />
      : this.props.children;
  }
}

const initialCamera = [4, 2.6, 5];
export default function ModelViewer3D({ modelUrl, fileFormat, onRetry }) {
  const controls = useRef(null);
  const format = fileFormat?.toLowerCase();
  function zoom(multiplier) {
    const view = controls.current;
    if (!view) return;
    const offset = view.object.position.clone().sub(view.target);
    const distance = Math.min(18, Math.max(2, offset.length() * multiplier));
    view.object.position.copy(view.target).add(offset.setLength(distance));
    view.update();
  }
  return <ViewerBoundary key={modelUrl} retry={onRetry}>
    <div className="relative h-full min-h-64 overflow-hidden rounded-xl bg-zinc-950">
      <div className="absolute inset-0 touch-none">
        <Canvas camera={{ position: initialCamera, fov: 42 }} frameloop="demand" dpr={1} gl={{ antialias: true }}
          fallback={<StatusPanel kind="error" title="3D rendering is unavailable on this device" />}>
          <DetailResolution />
          <ambientLight intensity={1.2} />
          <directionalLight position={[5, 7, 5]} intensity={2.2} />
          <directionalLight position={[-4, -1, -3]} intensity={1} />
          <Suspense fallback={<Html center><p role="status" className="w-max rounded-lg bg-zinc-900 px-4 py-2 text-sm text-teal-200">Loading model…</p></Html>}>
            {format === "stl" ? <StlModel source={modelUrl} /> : <SceneModel source={modelUrl} format={format} />}
          </Suspense>
          <OrbitControls ref={controls} makeDefault minDistance={2} maxDistance={18} enablePan />
        </Canvas>
      </div>
      <div className="absolute left-2 top-2 flex gap-1" aria-label="3D view controls">
        <button type="button" className="button-secondary" aria-label="Zoom in" onClick={() => zoom(.8)}><Plus size={16} /></button>
        <button type="button" className="button-secondary" aria-label="Zoom out" onClick={() => zoom(1.25)}><Minus size={16} /></button>
        <button type="button" className="button-secondary" aria-label="Reset 3D view" onClick={() => controls.current?.reset()}><RotateCcw size={16} /></button>
      </div>
      <p className="pointer-events-none absolute bottom-2 right-2 rounded bg-zinc-900/85 px-2 py-1 text-xs text-zinc-300">Drag to rotate · scroll or pinch to zoom</p>
    </div>
  </ViewerBoundary>;
}
