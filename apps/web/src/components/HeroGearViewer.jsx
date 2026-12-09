import { Component, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import { Minus, Pause, Play, Plus, RotateCcw } from "lucide-react";
import { Box3, MathUtils, PCFShadowMap, PMREMGenerator, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import assetUrl from "../assets/hero/planetary-gear-assembly.glb?url";

const cameraDirection = new Vector3(0.72, 0.92, 1.1).normalize();
const initialAngle = 0.21;
const reducedMotion = "(prefers-reduced-motion: reduce)";

function StudioReflections() {
  const { gl, scene, invalidate } = useThree();

  useLayoutEffect(() => {
    const room = new RoomEnvironment();
    const generator = new PMREMGenerator(gl);
    const reflections = generator.fromScene(room, 0.035, 0.1, 100, { size: 128 });
    const previous = scene.environment;
    const previousIntensity = scene.environmentIntensity;
    scene.environment = reflections.texture;
    scene.environmentIntensity = 0.85;
    room.dispose();
    generator.dispose();
    invalidate();
    return () => {
      scene.environment = previous;
      scene.environmentIntensity = previousIntensity;
      reflections.dispose();
    };
  }, [gl, scene, invalidate]);

  return null;
}

function GearAssembly({ controls, assembly, spinning, onReady }) {
  const gltf = useLoader(GLTFLoader, assetUrl);
  const { camera, size, invalidate } = useThree();
  const model = useMemo(() => {
    const object = gltf.scene.clone(true);
    const bounds = new Box3().setFromObject(object);
    const dimensions = bounds.getSize(new Vector3());
    const center = bounds.getCenter(new Vector3()).negate();
    const scale = 4 / Math.max(dimensions.x, dimensions.z);
    const vertex = new Vector3();
    let radiusSquared = 0;
    object.traverse(child => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      const positions = child.geometry.getAttribute("position");
      for (let i = 0; i < positions.count; i++) {
        vertex.fromBufferAttribute(positions, i).applyMatrix4(child.matrixWorld).add(center);
        radiusSquared = Math.max(radiusSquared, vertex.lengthSq());
      }
    });
    return {
      object,
      scale,
      center,
      radius: Math.sqrt(radiusSquared) * scale,
      floor: -dimensions.y * scale / 2 - 0.014,
    };
  }, [gltf]);

  useLayoutEffect(() => {
    const view = controls.current;
    if (!view || !size.width || !size.height) return;
    const vertical = MathUtils.degToRad(camera.fov / 2);
    const horizontal = Math.atan(Math.tan(vertical) * size.width / size.height);
    const distance = model.radius / Math.sin(Math.min(vertical, horizontal)) * 1.1;
    view.target.set(0, 0, 0);
    camera.position.copy(cameraDirection).multiplyScalar(distance);
    view.minDistance = distance * 0.72;
    view.maxDistance = distance * 1.75;
    view.update();
    view.saveState();
    onReady();
    invalidate();
  }, [camera, controls, invalidate, model, onReady, size.width, size.height]);

  useFrame((_, delta) => {
    if (spinning && assembly.current) assembly.current.rotation.y += Math.min(delta, 0.05) * 0.19;
  });

  return <>
    <group ref={assembly} rotation-y={initialAngle}>
      <group scale={model.scale}>
        <primitive object={model.object} position={model.center} />
      </group>
    </group>
    <mesh receiveShadow position-y={model.floor} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[20, 20]} />
      <shadowMaterial color="#020708" opacity={0.68} />
    </mesh>
  </>;
}

class GearViewBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <div className="hero-gear-message" role="alert">
        <p>Could not load the planetary gear assembly.</p>
        <button type="button" className="button-secondary" onClick={this.props.onRetry}>Try again</button>
      </div>;
    }
    return this.props.children;
  }
}

function GearStage() {
  const stage = useRef(null);
  const controls = useRef(null);
  const assembly = useRef(null);
  const resumeTimer = useRef(null);
  const renderFrame = useRef(null);
  const [ready, setReady] = useState(false);
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(!document.hidden);
  const [prefersMotion, setPrefersMotion] = useState(() => !window.matchMedia(reducedMotion).matches);
  const [motionOverride, setMotionOverride] = useState(null);
  const [interacting, setInteracting] = useState(false);
  const [revision, setRevision] = useState(0);
  const autoRotate = motionOverride ?? prefersMotion;
  const spinning = ready && autoRotate && inView && pageVisible && !interacting;
  const markReady = useCallback(() => setReady(true), []);

  useEffect(() => {
    if (!("IntersectionObserver" in window)) {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.05 });
    if (stage.current) observer.observe(stage.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const preference = window.matchMedia(reducedMotion);
    const updateMotion = () => setPrefersMotion(!preference.matches);
    const updateVisibility = () => setPageVisible(!document.hidden);
    preference.addEventListener("change", updateMotion);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      preference.removeEventListener("change", updateMotion);
      document.removeEventListener("visibilitychange", updateVisibility);
      clearTimeout(resumeTimer.current);
    };
  }, []);

  function holdRotation() {
    clearTimeout(resumeTimer.current);
    setInteracting(true);
  }

  function resumeAfterInteraction() {
    resumeTimer.current = setTimeout(() => setInteracting(false), 2200);
  }

  function zoom(factor) {
    const view = controls.current;
    if (!view) return;
    const offset = view.object.position.clone().sub(view.target);
    const distance = MathUtils.clamp(offset.length() * factor, view.minDistance, view.maxDistance);
    view.object.position.copy(view.target).add(offset.setLength(distance));
    view.update();
    renderFrame.current?.();
  }

  function reset() {
    controls.current?.reset();
    if (assembly.current) assembly.current.rotation.y = initialAngle;
    renderFrame.current?.();
  }

  function retry() {
    useLoader.clear(GLTFLoader, assetUrl);
    setReady(false);
    setRevision(current => current + 1);
  }

  return <div ref={stage} className="hero-gear-stage">
    <div className="hero-gear-canvas">
      <GearViewBoundary key={revision} onRetry={retry}>
        <Canvas
          camera={{ position: [4, 4, 6], fov: 37, near: 0.05, far: 40 }}
          dpr={[1, 1.5]}
          frameloop={spinning ? "always" : "demand"}
          gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
          shadows={{ type: PCFShadowMap }}
          onCreated={({ invalidate }) => { renderFrame.current = invalidate; }}
          fallback={<p className="hero-gear-message">Interactive 3D requires WebGL.</p>}
        >
          <StudioReflections />
          <ambientLight intensity={0.3} />
          <directionalLight
            castShadow position={[4, 7, 3.5]} color="#edf5ff" intensity={2.1}
            shadow-mapSize-width={512} shadow-mapSize-height={512}
            shadow-camera-left={-3} shadow-camera-right={3}
            shadow-camera-top={3} shadow-camera-bottom={-3}
            shadow-camera-near={0.2} shadow-camera-far={16} shadow-normalBias={0.02}
          />
          <directionalLight position={[-4, 2, 2]} color="#67e8d6" intensity={0.68} />
          <directionalLight position={[1, 3, -5]} color="#c3d9f1" intensity={0.82} />
          <OrbitControls
            ref={controls} makeDefault enableDamping dampingFactor={0.09} enablePan={false}
            minPolarAngle={0.18} maxPolarAngle={Math.PI / 2.15} rotateSpeed={0.7} zoomSpeed={0.7}
            onStart={holdRotation} onEnd={resumeAfterInteraction}
          />
          <Suspense fallback={<Html center><p className="hero-gear-loading" role="status">Loading 3D model…</p></Html>}>
            <GearAssembly controls={controls} assembly={assembly} spinning={spinning} onReady={markReady} />
          </Suspense>
        </Canvas>
      </GearViewBoundary>
    </div>
    <p className="hero-gear-name">Planetary gear assembly</p>
    {ready && <div className="hero-gear-controls">
      <p>Drag to orbit · Scroll or pinch to zoom</p>
      <div role="group" aria-label="Planetary gear viewer controls">
        <button type="button" onClick={() => setMotionOverride(!autoRotate)} aria-label={autoRotate ? "Pause automatic rotation" : "Play automatic rotation"} title={autoRotate ? "Pause rotation" : "Play rotation"}>
          {autoRotate ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
        </button>
        <button type="button" onClick={() => zoom(0.84)} aria-label="Zoom in on assembly" title="Zoom in"><Plus size={17} aria-hidden="true" /></button>
        <button type="button" onClick={() => zoom(1.19)} aria-label="Zoom out from assembly" title="Zoom out"><Minus size={17} aria-hidden="true" /></button>
        <button type="button" onClick={reset} aria-label="Reset assembly view" title="Reset view"><RotateCcw size={16} aria-hidden="true" /></button>
      </div>
    </div>}
  </div>;
}

export default GearStage;
