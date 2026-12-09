function parseCoordinate(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const coordinate = Number(value);
    if (Number.isFinite(coordinate)) return coordinate;
  }
}

export function readCoordinates(address: unknown) {
  if (!address || typeof address !== 'object' || Array.isArray(address)) return {};
  const { latitude, longitude } = address as Record<string, unknown>;
  return { latitude: parseCoordinate(latitude), longitude: parseCoordinate(longitude) };
}

export function distanceKm(
  lat1: number | null | undefined,
  lon1: number | null | undefined,
  lat2: number | null | undefined,
  lon2: number | null | undefined,
): number | null {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  if (![lat1, lon1, lat2, lon2].every(Number.isFinite)) return null;

  const radians = Math.PI / 180;
  const dLat = (lat2 - lat1) * radians;
  const dLon = (lon2 - lon1) * radians;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin(dLon / 2) ** 2;

  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}
