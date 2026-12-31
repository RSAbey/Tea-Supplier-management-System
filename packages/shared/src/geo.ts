export interface GeoPoint {
  lat: number;
  lng: number;
}

const METRES_PER_DEGREE = 111_320;

export const distanceBetween = (a: GeoPoint, b: GeoPoint): number => distanceToRoute(a, [b]);

/**
 * Shortest straight-line distance in metres from a point to a route.
 * Uses a flat projection around the point, which is accurate at the scale of a
 * collection round (tens of kilometres).
 */
export function distanceToRoute(point: GeoPoint, route: readonly GeoPoint[]): number {
  if (route.length === 0) return Infinity;
  const lngScale = METRES_PER_DEGREE * Math.cos((point.lat * Math.PI) / 180);
  const flat = route.map((stop) => ({
    x: (stop.lng - point.lng) * lngScale,
    y: (stop.lat - point.lat) * METRES_PER_DEGREE,
  }));

  let best = Math.hypot(flat[0]!.x, flat[0]!.y);
  for (let i = 1; i < flat.length; i++) {
    const a = flat[i - 1]!;
    const b = flat[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / lengthSquared));
    best = Math.min(best, Math.hypot(a.x + t * dx, a.y + t * dy));
  }
  return best;
}
