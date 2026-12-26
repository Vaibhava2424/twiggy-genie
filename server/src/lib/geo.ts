export interface Coordinates {
  lat: number;
  lng: number;
}

export const CITY_CENTROIDS: Record<string, Coordinates & { defaultAddress: string }> = {
  Bengaluru: {
    lat: 12.968,
    lng: 77.5871,
    defaultAddress: '42 Indiranagar 100 Feet Road, Bengaluru 560038',
  },
  Chennai: {
    lat: 13.0689,
    lng: 80.2747,
    defaultAddress: '18 Anna Nagar 2nd Avenue, Chennai 600040',
  },
  Delhi: {
    lat: 28.6225,
    lng: 77.2146,
    defaultAddress: '24 Connaught Place Block B, New Delhi 110001',
  },
  Hyderabad: {
    lat: 17.3892,
    lng: 78.4804,
    defaultAddress: '11 Banjara Hills Road No 12, Hyderabad 500034',
  },
  Mumbai: {
    lat: 19.059,
    lng: 72.8782,
    defaultAddress: '7 Bandra West Linking Road, Mumbai 400050',
  },
  Pune: {
    lat: 18.5116,
    lng: 73.8745,
    defaultAddress: '15 Koregaon Park Lane 6, Pune 411001',
  },
};

export function normalizeCity(city?: string | null): string {
  if (!city) return 'Bengaluru';
  const cleaned = city.trim().toLowerCase();
  const map: Record<string, string> = {
    bengaluru: 'Bengaluru',
    bangalore: 'Bengaluru',
    blr: 'Bengaluru',
    chennai: 'Chennai',
    madras: 'Chennai',
    delhi: 'Delhi',
    'new delhi': 'Delhi',
    ncr: 'Delhi',
    hyderabad: 'Hyderabad',
    hyd: 'Hyderabad',
    mumbai: 'Mumbai',
    bombay: 'Mumbai',
    pune: 'Pune',
  };
  return map[cleaned] || Object.keys(CITY_CENTROIDS).find((c) => c.toLowerCase() === cleaned) || city.trim();
}

export function getCityCentroid(city: string): Coordinates & { defaultAddress: string } {
  const normalized = normalizeCity(city);
  return CITY_CENTROIDS[normalized] || CITY_CENTROIDS.Bengaluru;
}

/** Great-circle distance in kilometers using the Haversine formula. */
export function haversineKm(a: Coordinates, b: Coordinates): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Number((R * c).toFixed(2));
}

/** Estimated travel time in minutes for a city delivery rider (~17 km/h + pickup buffer). */
export function travelMinutes(distanceKm: number): number {
  return Math.max(5, Math.round(distanceKm * 3.5 + 2));
}

/** Total delivery ETA = prep_minutes + travel time from restaurant lat/lng to user address. */
export function computeEtaMinutes(prepMinutes: number, distanceKm: number): number {
  return Math.round(prepMinutes + travelMinutes(distanceKm));
}

/** Transparent delivery fee in INR. Free delivery above ₹499. */
export function computeDeliveryFee(subtotal: number, distanceKm: number): number {
  if (subtotal <= 0 || subtotal >= 500) return 0;
  return Math.round(25 + Math.max(0, distanceKm - 2) * 5);
}

/** GST at 5% rounded to nearest rupee. */
export function computeGst(subtotal: number): number {
  return Math.round(subtotal * 0.05);
}
