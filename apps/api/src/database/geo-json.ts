import type { GeoPoint } from '@tea/shared';

export const toGeoJson = ({ lat, lng }: GeoPoint) => ({ type: 'Point' as const, coordinates: [lng, lat] });
export const fromGeoJson = (point: { coordinates: number[] }): GeoPoint => ({
  lat: point.coordinates[1]!,
  lng: point.coordinates[0]!,
});
