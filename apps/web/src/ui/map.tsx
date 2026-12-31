import type { GeoPoint } from '@tea/shared';
import 'leaflet/dist/leaflet.css';
import { useEffect } from 'react';
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet';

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

export interface Marker extends MapPoint {
  id: string;
  kind: 'collector' | 'stop' | 'done';
}

/** Zooms to fit when the set of places changes, but not on every move, so staff can look around. */
function Fit({ markers }: { markers: Marker[] }) {
  const map = useMap();
  const places = markers.map((m) => m.id).join();
  useEffect(() => {
    if (markers.length > 0) {
      map.fitBounds(markers.map((m) => [m.location.lat, m.location.lng]), { padding: [45, 45], maxZoom: 15 });
    }
    // oxlint-disable-next-line react/exhaustive-deps -- positions are left out on purpose
  }, [map, places]);
  return null;
}

export default function LiveMap({ centre, markers }: { centre: GeoPoint; markers: Marker[] }) {
  const style = getComputedStyle(document.documentElement);
  const color = (kind: Marker['kind']) =>
    style.getPropertyValue({ collector: '--brand-info', stop: '--brand-primary', done: '--brand-text-muted' }[kind]);
  return (
    <MapContainer center={centre} zoom={12} className="z-0 h-96 rounded-lg border border-line">
      <TileLayer url={TILES} attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
      <Fit markers={markers} />
      {markers.map((m) => (
        <CircleMarker
          // Leaflet does not restyle a marker, so a stop that is done gets a new one.
          key={m.id + m.kind}
          center={m.location}
          radius={m.kind === 'collector' ? 13 : 8}
          pathOptions={{ color: color(m.kind), fillOpacity: 0.9 }}
        >
          <Tooltip permanent direction="top" offset={[0, -8]}>
            {m.name}
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
