import { distanceKm, type LatLng } from './geo'

/**
 * Towns and villages across the Maritimes, for the area buyers see on a
 * seller's pin ("Near Shediac"). Picked from the pin's location, and offered
 * as a list when the seller types their own.
 */
export const PLACES: Array<{ name: string } & LatLng> = [
  // New Brunswick: southeast
  { name: 'Moncton', lat: 46.0878, lng: -64.7782 },
  { name: 'Dieppe', lat: 46.0984, lng: -64.7242 },
  { name: 'Riverview', lat: 46.0613, lng: -64.8053 },
  { name: 'Shediac', lat: 46.2196, lng: -64.544 },
  { name: 'Cap-Pelé', lat: 46.2167, lng: -64.2833 },
  { name: 'Cocagne', lat: 46.3333, lng: -64.6167 },
  { name: 'Bouctouche', lat: 46.4719, lng: -64.7369 },
  { name: 'Richibucto', lat: 46.6806, lng: -64.8728 },
  { name: 'Memramcook', lat: 46.0019, lng: -64.5486 },
  { name: 'Sackville', lat: 45.8961, lng: -64.3683 },
  { name: 'Port Elgin', lat: 46.05, lng: -64.0833 },
  { name: 'Salisbury', lat: 46.0378, lng: -65.0453 },
  { name: 'Petitcodiac', lat: 45.9333, lng: -65.1667 },
  { name: 'Hillsborough', lat: 45.9236, lng: -64.6467 },
  { name: 'Alma', lat: 45.6, lng: -64.95 },
  // New Brunswick: south and the Fundy coast
  { name: 'Sussex', lat: 45.7243, lng: -65.5106 },
  { name: 'Hampton', lat: 45.5333, lng: -65.85 },
  { name: 'Saint John', lat: 45.2733, lng: -66.0633 },
  { name: 'St. Martins', lat: 45.3567, lng: -65.5367 },
  { name: 'St. George', lat: 45.13, lng: -66.83 },
  { name: 'St. Andrews', lat: 45.0739, lng: -67.0531 },
  { name: 'St. Stephen', lat: 45.1942, lng: -67.2756 },
  { name: 'Grand Manan', lat: 44.7639, lng: -66.7486 },
  // New Brunswick: the river valley and the north
  { name: 'Fredericton', lat: 45.9636, lng: -66.6431 },
  { name: 'Oromocto', lat: 45.8486, lng: -66.4789 },
  { name: 'Woodstock', lat: 46.1525, lng: -67.6 },
  { name: 'Grand Falls', lat: 47.0469, lng: -67.7394 },
  { name: 'Edmundston', lat: 47.3737, lng: -68.3251 },
  { name: 'Miramichi', lat: 47.0287, lng: -65.5019 },
  { name: 'Neguac', lat: 47.2433, lng: -65.0675 },
  { name: 'Tracadie', lat: 47.5122, lng: -64.9175 },
  { name: 'Shippagan', lat: 47.7439, lng: -64.7078 },
  { name: 'Lamèque', lat: 47.795, lng: -64.653 },
  { name: 'Caraquet', lat: 47.7942, lng: -64.9386 },
  { name: 'Bathurst', lat: 47.6186, lng: -65.6513 },
  { name: 'Dalhousie', lat: 48.0658, lng: -66.3736 },
  { name: 'Campbellton', lat: 48.0075, lng: -66.6728 },
  // Nova Scotia
  { name: 'Amherst', lat: 45.8167, lng: -64.2167 },
  { name: 'Pugwash', lat: 45.85, lng: -63.6667 },
  { name: 'Tatamagouche', lat: 45.7167, lng: -63.3 },
  { name: 'Pictou', lat: 45.6769, lng: -62.7086 },
  { name: 'Truro', lat: 45.3647, lng: -63.28 },
  { name: 'Antigonish', lat: 45.6167, lng: -61.9833 },
  { name: 'Halifax', lat: 44.6488, lng: -63.5752 },
  { name: 'Lunenburg', lat: 44.3772, lng: -64.3092 },
  { name: 'Wolfville', lat: 45.0917, lng: -64.3639 },
  { name: 'Digby', lat: 44.6211, lng: -65.7606 },
  { name: 'Yarmouth', lat: 43.8375, lng: -66.1174 },
  { name: 'Sydney', lat: 46.1368, lng: -60.1942 },
  // Prince Edward Island
  { name: 'Charlottetown', lat: 46.2382, lng: -63.1311 },
  { name: 'Summerside', lat: 46.3959, lng: -63.7876 },
  { name: 'Montague', lat: 46.1667, lng: -62.65 },
  { name: 'Souris', lat: 46.3547, lng: -62.2489 },
  { name: 'Tignish', lat: 46.95, lng: -64.0333 },
]

/**
 * Local Root's own hub, shown on the shop map as "coming later": a small licensed
 * space where food from farms and wharves is gathered for bulk orders to
 * restaurants and stores, and where our van starts. Not open, and the exact
 * building isn't chosen; the pin sits between the wharves and the city.
 */
export const HUB = {
  id: 'hub',
  name: 'Local Root hub',
  place: 'Between Moncton and Shediac',
  lat: 46.1545,
  lng: -64.6615,
} as const

/** Every choice the area box offers: "Shediac", "Near Shediac", … */
export const AREA_CHOICES = PLACES.flatMap((p) => [p.name, `Near ${p.name}`])

/** The area for a spot: the town itself when it's in town, otherwise "Near" the closest one. */
export function areaFor(spot: LatLng) {
  let best = PLACES[0]
  let bestKm = Infinity
  for (const p of PLACES) {
    const km = distanceKm(spot, p)
    if (km < bestKm) [best, bestKm] = [p, km]
  }
  return bestKm <= 3 ? best.name : `Near ${best.name}`
}

/** The same box the server accepts for a pin (roughly the Maritimes). */
export function inMaritimes(lat: number | null, lng: number | null) {
  return lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng) && lat >= 40 && lat <= 52 && lng >= -72 && lng <= -56
}
