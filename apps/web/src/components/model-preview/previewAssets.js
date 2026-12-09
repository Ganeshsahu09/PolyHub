import { Box3, Group, LoadingManager, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { api } from "../../lib/api";

const byteLimit = 48 * 1024 * 1024;
export const previewFormats = ["stl", "obj", "glb"];

async function readBytes(response) {
  if (!response.ok || Number(response.headers.get("Content-Length")) > byteLimit || !response.body) throw new Error("Preview unavailable");
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > byteLimit) throw new Error("Preview exceeds the rendering limit");
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes.buffer;
}

function resourcesOf(object) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  object.traverse(child => {
    if (child.geometry) geometries.add(child.geometry);
    for (const material of [child.material].flat().filter(Boolean)) {
      materials.add(material);
      for (const property of Object.values(material)) if (property?.isTexture) textures.add(property);
    }
  });
  return { geometries, materials, textures, dispose() {
    for (const collection of [geometries, materials, textures]) collection.forEach(item => item.dispose());
    const images = new Set([...textures].map(texture => texture.image));
    images.forEach(image => image?.close?.());
  } };
}

export async function loadPreview(model, owner, signal) {
  const format = model.fileFormat?.toLowerCase();
  if (!previewFormats.includes(format)) throw new Error("Unsupported preview format");
  const endpoint = "/catalog/" + (owner ? "my-models/" : "models/") + encodeURIComponent(model.id) + "/view-url";
  const { url } = await (owner ? api.get(endpoint) : api.getPublic(endpoint));
  const bytes = await readBytes(await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer" }));
  let object;
  if (format === "stl") {
    const geometry = new STLLoader().parse(bytes);
    const vertexColors = geometry.hasAttribute("color");
    const material = new MeshStandardMaterial({
      color: vertexColors ? "#ffffff" : "#67a99f", vertexColors, roughness: .55, metalness: .12,
    });
    object = new Mesh(geometry, material);
    object.rotation.x = -Math.PI / 2;
  } else if (format === "obj") {
    object = new OBJLoader().parse(new TextDecoder().decode(bytes));
  } else {
    const manager = new LoadingManager();
    // GLB previews use their embedded resources. The model cannot initiate external requests.
    manager.setURLModifier(resource => /^(blob:|data:)/.test(resource) ? resource : "data:application/octet-stream,");
    object = (await new GLTFLoader(manager).parseAsync(bytes, "")).scene;
  }
  const resources = resourcesOf(object);
  try {
    signal.throwIfAborted();
    const box = new Box3().setFromObject(object);
    const size = box.getSize(new Vector3());
    const largest = Math.max(size.x, size.y, size.z);
    if (!(largest > 0 && Number.isFinite(largest))) throw new Error("Empty preview");
    const shift = new Group();
    shift.add(object);
    shift.position.copy(box.getCenter(new Vector3()).negate());
    const modelRoot = new Group();
    modelRoot.add(shift);
    modelRoot.scale.setScalar(2.75 / largest);
    const height = size.y * modelRoot.scale.x;
    const radius = size.length() * modelRoot.scale.x / 2;
    const textureBytes = [...resources.textures].reduce((total, texture) => total + (texture.image?.width ?? 0) * (texture.image?.height ?? 0) * 4, 0);
    return { object: modelRoot, radius, height, textures: resources.textures,
      bytes: bytes.byteLength * 2 + textureBytes, dispose: resources.dispose };
  } catch (error) {
    resources.dispose();
    throw error;
  }
}
