import {
  AmbientLight, BoxGeometry, BufferGeometry, CanvasTexture, CylinderGeometry, DirectionalLight, EdgesGeometry,
  ExtrudeGeometry, Group, Line, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshPhongMaterial, MeshStandardMaterial,
  Path, PerspectiveCamera, Plane, PlaneGeometry, RingGeometry, Scene, Shape, ShapeGeometry, Vector3, WireframeGeometry,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { PMREMGenerator } from "three";
import { ease, liftHeight } from "./workflowTimeline";

const TAU = 2 * Math.PI;
const layer = 0.029;
const bodyHeight = 0.46;
export const gearHeight = bodyHeight + 0.23;
const polar = (radius, angle) => [radius * Math.cos(angle), radius * Math.sin(angle)];
const ring = (radius, segments = 64) => Array.from({ length: segments }, (_, i) => polar(radius, i * TAU / segments));
const arc = (radius, start, end) => Array.from({ length: 9 }, (_, i) => polar(radius, start + i * (end - start) / 8));

function outline(points, path) {
  path.moveTo(...points[0]);
  for (const point of points.slice(1)) path.lineTo(...point);
  path.closePath();
  return path;
}

function gearProfiles() {
  const teeth = 24;
  const tooth = [[1.29, -.5], [1.29, -.32], [1.36, -.25], [1.55, -.17], [1.61, -.10],
    [1.61, .10], [1.55, .17], [1.36, .25], [1.29, .32]];
  const rim = Array.from({ length: teeth }, (_, i) => tooth.map(([radius, flank]) => polar(radius, (i + flank) * TAU / teeth))).flat();
  const bore = ring(.34).reverse();
  const windows = Array.from({ length: 6 }, (_, i) => {
    const centre = i * TAU / 6;
    return [...arc(1.04, centre + .35, centre - .35), ...arc(.68, centre - .26, centre + .26)];
  });
  const shape = (outer, holes) => {
    const profile = outline(outer, new Shape());
    profile.holes = holes.map(hole => outline(hole, new Path()));
    return profile;
  };
  return [{ shape: shape(rim, [bore, ...windows]), contours: [rim, ...windows, bore], bottom: 0, height: bodyHeight },
    { shape: shape(ring(.61), [bore]), contours: [ring(.61), bore], bottom: bodyHeight, height: .23 }];
}

function toolpath(contours) {
  const segments = [];
  let distance = 0;
  function connect(a, b, deposits) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < .001) return;
    segments.push({ a, b, offset: distance, length, deposits });
    distance += length;
  }
  for (const contour of contours) {
    if (segments.length) connect(segments.at(-1).b, contour[0], false);
    for (let i = 0; i < contour.length; i++) {
      connect(contour[i], contour[(i + 1) % contour.length], true);
    }
  }
  connect(segments.at(-1).b, contours[0][0], false);
  return proportion => {
    const at = proportion * distance;
    const { a, b, offset, length, deposits } = segments.find(segment => at < segment.offset + segment.length) ?? segments.at(-1);
    const mix = (at - offset) / length;
    return [a[0] + (b[0] - a[0]) * mix, -a[1] - (b[1] - a[1]) * mix, deposits];
  };
}

function addMesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function cameraStage(scene, aim, width, height) {
  return { scene, camera: new PerspectiveCamera(37, 1, .1, 40), aim, width, height };
}

function addLights(scene, environment, warm = false) {
  scene.environment = environment;
  scene.environmentIntensity = warm ? .67 : .48;
  scene.add(new AmbientLight("#9ed2dd", .52));
  const key = new DirectionalLight(warm ? "#fff0db" : "#d5edf6", 1.95);
  key.position.set(1.4, 6, 4.2);
  const rim = new DirectionalLight("#2df4da", 1.9);
  rim.position.set(-2, 2.4, -3.8);
  const fill = new DirectionalLight("#a2bccd", 1.0);
  fill.position.set(4, 1.3, -1);
  scene.add(key, rim, fill);
}

export function createWorkflowScenes(renderer, software) {
  const resources = new Set();
  const keep = resource => { resources.add(resource); return resource; };
  const standard = ({ metalness = 0, roughness = 1, ...options }) => keep(software
    ? new MeshPhongMaterial({ ...options, shininess: 8 + (1 - roughness) * 65, specular: metalness > .4 ? "#9cb4b1" : "#47716d" })
    : new MeshStandardMaterial({ ...options, metalness, roughness }));
  const basic = options => keep(new MeshBasicMaterial(options));
  const line = options => keep(new LineBasicMaterial(options));
  const boxGeometry = keep(new BoxGeometry(1, 1, 1));
  const cylinder = keep(new CylinderGeometry(1, 1, 1, 48));
  const flat = keep(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const box = (parent, material, size, position) => {
    const mesh = addMesh(parent, boxGeometry, material, ...position);
    mesh.scale.set(...size);
    return mesh;
  };
  const drum = (parent, material, radius, depth, y) => {
    const mesh = addMesh(parent, cylinder, material, 0, y, 0);
    mesh.scale.set(radius, depth, radius);
    return mesh;
  };
  const toolGeometry = keep(new CylinderGeometry(.047, .015, .11, 12));
  let environment = null;
  if (!software) {
    const room = new RoomEnvironment();
    const generator = new PMREMGenerator(renderer);
    environment = keep(generator.fromScene(room, .045, .1, 20, { size: 64 })).texture;
    room.dispose();
    generator.dispose();
  }

  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = shadowCanvas.height = 64;
  const context = shadowCanvas.getContext("2d");
  const gradient = context.createRadialGradient(32, 32, 4, 32, 32, 31);
  gradient.addColorStop(0, "#010708dd");
  gradient.addColorStop(.5, "#01070888");
  gradient.addColorStop(1, "#01070800");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const shadowMap = keep(new CanvasTexture(shadowCanvas));
  const shadowInk = basic({ map: shadowMap, transparent: true, depthWrite: false });
  function shadow(parent, width, height, y) {
    const mesh = addMesh(parent, flat, shadowInk, 0, y, 0);
    mesh.scale.set(width, 1, height);
    return mesh;
  }

  const profiles = gearProfiles().map(profile => ({
    ...profile,
    geometry: keep(new ExtrudeGeometry(profile.shape, { depth: profile.height, bevelEnabled: true,
      bevelSegments: 1, bevelThickness: .022, bevelSize: .021, steps: 1 })
      .rotateX(-Math.PI / 2).translate(0, profile.bottom, 0)),
    cap: keep(new ShapeGeometry(profile.shape).rotateX(-Math.PI / 2)),
    path: toolpath(profile.contours),
  }));

  function addGear(scene, material) {
    const model = new Group();
    for (const { geometry } of profiles) addMesh(model, geometry, material);
    scene.add(model);
    return model;
  }

  function printedFinish(color, clippingPlanes = []) {
    const material = standard({ color, roughness: .47, metalness: .18, clippingPlanes });
    material.onBeforeCompile = shader => {
      shader.vertexShader = "varying float polyhubLayerHeight;\n" + shader.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\npolyhubLayerHeight = position.y;");
      shader.fragmentShader = "varying float polyhubLayerHeight;\n" + shader.fragmentShader.replace("#include <color_fragment>",
        "#include <color_fragment>\nfloat extrusionBand = sin(polyhubLayerHeight * 216.66);\n" +
        "diffuseColor.rgb *= mix(0.79, 1.06, smoothstep(-0.75, 0.85, extrusionBand));");
    };
    return material;
  }

  function designStage() {
    const scene = new Scene();
    addLights(scene, environment);
    const gear = addGear(scene, basic({ color: "#07303b" }));
    const edges = line({ color: "#50f0e4", transparent: true, opacity: .86 });
    const meshLines = line({ color: "#51f9f0", transparent: true, opacity: .17 });
    for (const { geometry } of profiles) {
      gear.add(new LineSegments(keep(new EdgesGeometry(geometry, 18)), edges));
      gear.add(new LineSegments(keep(new WireframeGeometry(geometry)), meshLines));
    }
    const gridInk = line({ color: "#287d81", transparent: true, opacity: .36 });
    const grid = [];
    for (let i = -8; i <= 8; i++) {
      const at = i * .33;
      grid.push(new Vector3(-2.64, -.18, at), new Vector3(2.64, -.18, at),
        new Vector3(at, -.18, -2.64), new Vector3(at, -.18, 2.64));
    }
    const segmentGeometry = points => keep(new BufferGeometry().setFromPoints(points));
    scene.add(new LineSegments(segmentGeometry(grid), gridInk));
    const dimensionInk = line({ color: "#75aead", transparent: true, opacity: .70 });
    const dimensions = [
      [-1.61, -.11, -1.69], [-1.61, -.11, -2.0], [1.61, -.11, -1.69], [1.61, -.11, -2.0],
      [-1.61, -.11, -1.90], [1.61, -.11, -1.90], [-1.68, -.11, -1.84], [-1.54, -.11, -1.96],
      [1.54, -.11, -1.84], [1.68, -.11, -1.96], [1.83, 0, 0], [1.83, .69, 0],
      [1.73, 0, 0], [1.96, 0, 0], [1.74, .69, 0], [1.96, .69, 0],
    ];
    scene.add(new LineSegments(segmentGeometry(dimensions.map(point => new Vector3(...point))), dimensionInk));
    const scan = box(scene, basic({ color: "#5eeed9", transparent: true, opacity: .14, depthWrite: false }),
      [.032, .84, 3.1], [0, .33, 0]);
    const scanner = new Line(segmentGeometry([new Vector3(0, -.14, -1.75), new Vector3(0, -.14, 1.75)]),
      line({ color: "#56f9e9", transparent: true, opacity: .66 }));
    scene.add(scanner);
    return { ...cameraStage(scene, .28, 4.23, 3.45), update(time) {
      const shift = Math.sin(time * .53) * 1.64;
      scan.position.x = shift;
      scanner.position.x = shift;
    } };
  }

  function manufactureStage() {
    const scene = new Scene();
    addLights(scene, environment);
    const housing = standard({ color: "#263841", metalness: .66, roughness: .32 });
    const aluminium = standard({ color: "#839a9e", metalness: .74, roughness: .32 });
    const rubber = standard({ color: "#172328", roughness: .78 });
    const plate = standard({ color: "#294648", roughness: .58, metalness: .35 });
    const diode = standard({ color: "#6debd9", emissive: "#25e0b7", emissiveIntensity: .55 });
    const brass = standard({ color: "#dab790", metalness: .80, roughness: .28 });
    const baseY = -.49;
    box(scene, housing, [4.03, .27, 3.88], [0, baseY, 0]);
    box(scene, diode, [.18, .034, .018], [1.43, baseY, 1.954]);
    for (const x of [-1.72, 1.72]) for (const z of [-1.64, 1.64]) {
      box(scene, rubber, [.34, .25, .35], [x, -.66, z]);
      box(scene, housing, [.15, 2.42, .15], [x, .92, z]);
      box(scene, aluminium, [.029, 2.18, .032], [x, .98, z + .08]);
    }
    box(scene, housing, [3.59, .14, .14], [0, 2.18, -1.64]);
    for (const x of [-1.72, 1.72]) box(scene, housing, [.14, .15, 3.45], [x, 2.18, 0]);
    for (const x of [-1.64, 1.64]) box(scene, aluminium, [.057, .05, 3.62], [x, 1.97, 0]);
    for (const x of [-.98, .98]) box(scene, aluminium, [.080, .08, 4.20], [x, -.29, 0]);
    shadow(scene, 5.2, 4.8, -.79);

    const bed = new Group();
    const cleanBed = new Group();
    scene.add(bed, cleanBed);
    for (const carrier of [bed, cleanBed]) {
      box(carrier, rubber, [3.60, .12, 3.57], [0, -.19, 0]);
      box(carrier, plate, [3.56, .09, 3.53], [0, -.072, 0]);
      box(carrier, aluminium, [.5, .045, .2], [0, -.13, 1.83]);
    }
    const heightClip = new Plane(new Vector3(0, -1, 0), 0);
    const printed = addGear(bed, printedFinish("#148b7d", [heightClip]));
    const material = standard({ color: "#208f80", roughness: .59, metalness: .13 });
    const caps = profiles.map(profile => addMesh(bed, profile.cap, material));
    shadow(bed, 3.72, 3.58, -.022);

    const gantry = new Group();
    scene.add(gantry);
    box(gantry, aluminium, [3.47, .12, .09], [0, 0, -.13]);
    box(gantry, housing, [3.53, .07, .09], [0, .16, -.13]);
    for (const x of [-1.68, 1.68]) box(gantry, rubber, [.18, .18, .33], [x, .03, -.045]);
    const head = new Group();
    gantry.add(head);
    box(head, housing, [.48, .48, .32], [0, -.11, .04]);
    box(head, rubber, [.38, .11, .27], [0, -.39, .05]);
    const fan = addMesh(head, cylinder, rubber, 0, -.12, .205);
    fan.rotation.x = Math.PI / 2;
    fan.scale.set(.15, .035, .15);
    const hub = addMesh(head, cylinder, aluminium, 0, -.12, .225);
    hub.rotation.x = Math.PI / 2;
    hub.scale.set(.07, .025, .07);
    box(head, diode, [.09, .021, .009], [.13, .064, .204]);
    addMesh(head, toolGeometry, brass, 0, -.475, 0);
    const tip = box(head, diode, [.024, .048, .024], [0, -.536, 0]);

    return { ...cameraStage(scene, .73, 5.06, 4.25), update(state) {
      const { phase, progress, printed: fraction } = state;
      const printing = phase === "printing";
      const resetting = phase === "resetting";
      const exit = resetting ? Math.min(1, progress * 1.9) : 0;
      const enter = resetting ? Math.max(0, (progress - .38) / .62) : 0;
      const lift = phase === "lifting" ? ease(progress) * liftHeight : 0;
      const layerCount = Math.ceil(gearHeight / layer);
      const layerOffset = fraction * layerCount;
      const height = printing ? Math.min(gearHeight, (Math.floor(layerOffset) + .74) * layer) : gearHeight + .025;
      const k = height >= bodyHeight ? 1 : 0;
      const [x, z, deposits] = profiles[k].path(layerOffset % 1);
      heightClip.constant = height + lift;
      printed.position.y = lift;
      printed.visible = printing || phase === "completed" || phase === "lifting";
      caps.forEach((cap, i) => {
        cap.visible = printing && i === k;
        cap.position.y = height - .001;
      });
      bed.position.z = 5.5 * ease(exit);
      bed.visible = exit < 1;
      cleanBed.position.z = -5.5 * (1 - ease(enter));
      cleanBed.visible = enter > 0;
      const park = printing ? 0 : phase === "completed" ? ease(progress) : 1;
      const [lastX, lastZ] = profiles[1].path(.999);
      const settle = ease(enter);
      const [startX, startZ] = profiles[0].path(0);
      head.position.x = printing ? x : (lastX * (1 - park) + 1.38 * park) * (1 - settle) + startX * settle;
      gantry.position.z = printing ? z : (lastZ * (1 - park) - 1.25 * park) * (1 - settle) + startZ * settle;
      gantry.position.y = (height + .565 + .18 * park) * (1 - settle) + (.565 + .74 * layer) * settle;
      tip.visible = printing && deposits;
    } };
  }

  function deliverStage() {
    const scene = new Scene();
    addLights(scene, environment, true);
    const pedestal = standard({ color: "#1d323c", metalness: .75, roughness: .40 });
    const top = standard({ color: "#273e46", metalness: .34, roughness: .45 });
    const edge = standard({ color: "#24695e", emissive: "#087161", emissiveIntensity: .30, roughness: .45 });
    drum(scene, pedestal, 1.98, .29, -.31);
    drum(scene, edge, 1.955, .025, -.167);
    drum(scene, top, 1.916, .105, -.103);
    shadow(scene, 5.2, 4.5, -.48);
    shadow(scene, 3.67, 3.66, -.047);
    const finish = printedFinish("#087b71");
    finish.transparent = true;
    const gear = addGear(scene, finish);
    const halo = addMesh(scene, keep(new RingGeometry(.86, .94, 56).rotateX(-Math.PI / 2)),
      basic({ color: "#60fbe5", transparent: true, depthWrite: false }), 0, -.045, 0);
    return { ...cameraStage(scene, .24, 3.96, 3.4), update({ phase, progress }) {
      gear.visible = phase === "showcase" || phase === "resetting";
      finish.opacity = phase === "resetting" ? 1 - ease(Math.min(1, progress * 1.53)) : 1;
      gear.position.y = phase === "resetting" ? -.09 * ease(progress) : 0;
      const pulse = phase === "arriving" ? .65 + progress * .35 : phase === "showcase" ? 1 + progress * 4.6 : 0;
      halo.visible = pulse > .9 && pulse < 1.65;
      halo.scale.setScalar(1.12 + pulse * .55);
      halo.material.opacity = .5 * (1 - Math.min(1, Math.abs(pulse - 1.08) / .58));
    } };
  }

  const transfer = new Scene();
  addLights(transfer, environment, true);
  addGear(transfer, printedFinish("#087b71"));
  const flight = { scene: transfer, camera: new PerspectiveCamera(37, 1, .1, 40) };
  const stages = [designStage(), manufactureStage(), deliverStage()];
  return { stages, flight, dispose: () => resources.forEach(resource => resource.dispose()) };
}

export function setOrbit(stage, angle, pitch, width, height, visibleWidth) {
  const { camera } = stage;
  const aspect = width / height;
  if (camera.aspect !== aspect || camera.view?.fullWidth !== width) {
    camera.setViewOffset(width, height, 0, Math.round(height * .065), width, height);
  }
  const distance = Math.max(stage.height, stage.width * height / visibleWidth) / (2 * Math.tan(camera.fov * Math.PI / 360));
  const horizontal = Math.cos(pitch) * distance;
  camera.position.set(Math.sin(angle) * horizontal, stage.aim + Math.sin(pitch) * distance, Math.cos(angle) * horizontal);
  camera.lookAt(0, stage.aim, 0);
}
