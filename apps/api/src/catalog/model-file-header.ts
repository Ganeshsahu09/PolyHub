export function validModelHeader(format: string, bytes: Buffer, total: number): boolean {
  if (!Number.isSafeInteger(total) || total <= 0 || bytes.length > total) return false;

  if (format === 'glb') {
    if (bytes.length < 24 || bytes.toString('ascii', 0, 4) !== 'glTF' || bytes.readUInt32LE(4) !== 2 ||
        bytes.readUInt32LE(8) !== total || bytes.toString('ascii', 16, 20) !== 'JSON') return false;
    const jsonSize = bytes.readUInt32LE(12);
    if (jsonSize === 0 || jsonSize % 4 !== 0 || 20 + jsonSize > total) return false;
    const json = bytes.toString('utf8', 20, Math.min(bytes.length, 20 + jsonSize)).trimStart();
    if (20 + jsonSize > bytes.length) return json.startsWith('{');
    try { return JSON.parse(json)?.asset?.version === '2.0'; } catch { return false; }
  }

  if (format === 'stl' && bytes.length >= 134) {
    const triangles = bytes.readUInt32LE(80);
    if (triangles > 0 && 84 + triangles * 50 === total) {
      for (let offset = 84; offset < 132; offset += 4) if (!Number.isFinite(bytes.readFloatLE(offset))) return false;
      return true;
    }
  }

  const text = bytes.toString('utf8');
  if (text.includes('\0')) return false;
  if (format === 'stl') {
    return /^\s*solid(?:\s|$)/i.test(text) && /^\s*facet\s+normal\s/m.test(text) && /^\s*vertex\s+[-+\d.]/m.test(text) &&
      (bytes.length < total || /^\s*endsolid(?:\s|$)/m.test(text));
  }
  if (format === 'obj') {
    const vertices = text.match(/^\s*v[ \t]+(?:[-+\d.eE]+[ \t]+){2}[-+\d.eE]+/gm);
    return Boolean(vertices && vertices.length >= 3 && (bytes.length < total || /^\s*f[ \t]+-?\d+/m.test(text)));
  }
  return false;
}
