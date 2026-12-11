import { MapContainer, TileLayer, CircleMarker, Circle } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

export default function MiniMap({ lat, lng, accuracy, height = 220 }) {
  if (lat == null || lng == null) return null;
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200" style={{ height }}>
      <MapContainer center={[lat, lng]} zoom={16} style={{ height: '100%', width: '100%' }} scrollWheelZoom={false}>
        <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {accuracy ? <Circle center={[lat, lng]} radius={accuracy} pathOptions={{ color: '#14a39a', weight: 1, fillOpacity: 0.12 }} /> : null}
        <CircleMarker center={[lat, lng]} radius={8} pathOptions={{ color: '#fff', weight: 2, fillColor: '#10274d', fillOpacity: 1 }} />
      </MapContainer>
    </div>
  );
}
