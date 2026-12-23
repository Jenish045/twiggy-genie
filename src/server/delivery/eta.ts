export const DEFAULT_TRAVEL_SPEED_KMH = 22;
export const CITY_COORDINATES: Record<string, { latitude: number; longitude: number }> = {
  Bengaluru: { latitude: 12.9716, longitude: 77.5946 },
  Mumbai: { latitude: 19.076, longitude: 72.8777 },
  Delhi: { latitude: 28.6139, longitude: 77.209 },
  Hyderabad: { latitude: 17.385, longitude: 78.4867 },
  Chennai: { latitude: 13.0827, longitude: 80.2707 },
  Pune: { latitude: 18.5204, longitude: 73.8567 },
};

export function haversineKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = radians(b.latitude - a.latitude);
  const dLng = radians(b.longitude - a.longitude);
  const arc = Math.sin(dLat / 2) ** 2 + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc));
}

export function estimateEtaMinutes(prepMinutes: number, restaurant: { lat: number; lng: number }, delivery: { latitude: number; longitude: number }, travelSpeedKmh = Number(process.env.DELIVERY_SPEED_KMH) || DEFAULT_TRAVEL_SPEED_KMH) {
  if (!Number.isFinite(travelSpeedKmh) || travelSpeedKmh <= 0) travelSpeedKmh = DEFAULT_TRAVEL_SPEED_KMH;
  const distanceKm = haversineKm({ latitude: restaurant.lat, longitude: restaurant.lng }, delivery);
  return Math.max(0, prepMinutes) + Math.ceil((distanceKm / travelSpeedKmh) * 60);
}
