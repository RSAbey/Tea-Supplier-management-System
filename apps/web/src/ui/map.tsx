import type { GeoPoint } from '@tea/shared';
import 'leaflet/dist/leaflet.css';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMapEvents } from 'react-leaflet';

/** OpenStreetMap needs no key. Set VITE_MAP_TILES to use another provider. */
const TILES = (import.meta.env['VITE_MAP_TILES'] as string | undefined) ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

function Clicks({ onPick }: { onPick: (point: GeoPoint) => void }) {
  useMapEvents({
    click: ({ latlng }) => onPick({ lat: Number(latlng.lat.toFixed(6)), lng: Number(latlng.lng.toFixed(6)) }),
  });
  return null;
}

export interface MapPoint {
  name: string;
  location: GeoPoint;
}

export function MapPicker({
  centre,
  points,
  route = false,
  onPick,
}: {
  centre: GeoPoint;
  points: MapPoint[];
  route?: boolean;
  onPick: (point: GeoPoint) => void;
}) {
  const style = getComputedStyle(document.documentElement);
  const color = style.getPropertyValue('--brand-primary');
  return (
    <MapContainer center={centre} zoom={12} className="z-0 h-72 rounded-lg border border-line">
      <TileLayer url={TILES} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
      <Clicks onPick={onPick} />
      {route && <Polyline positions={points.map((p) => p.location)} pathOptions={{ color, weight: 5 }} />}
      {points.map((point, index) => (
        <CircleMarker key={index} center={point.location} radius={9} pathOptions={{ color, fillOpacity: 0.9 }}>
          <Tooltip permanent direction="top" offset={[0, -8]}>
            {route ? `${index + 1}. ${point.name}` : point.name}
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
