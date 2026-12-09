export function parsePoint(point) {
  if (![point.latitude, point.longitude].every(value => /^-?\d+(?:\.\d{1,6})?$/.test(value.trim()))) return null;
  const latitude = Number(point.latitude);
  const longitude = Number(point.longitude);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude };
}

export function deliveryPayload(point) {
  const coordinates = parsePoint(point);
  return coordinates ? { deliveryLatitude: coordinates.latitude, deliveryLongitude: coordinates.longitude } : {};
}
