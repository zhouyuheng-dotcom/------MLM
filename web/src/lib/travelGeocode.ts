import type { TravelPoint } from "./travelTypes";

const GEOCODE_CACHE_KEY = "mlm.geocodeCache.v1";

type CacheEntry = {
  lat: number;
  lng: number;
  displayName?: string;
  countryCode?: string;
};

let lastNominatimAt = 0;
const MIN_INTERVAL_MS = 1100;

function normQuery(q: string): string {
  return q.trim().toLowerCase();
}

function loadCache(): Record<string, CacheEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(GEOCODE_CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, CacheEntry>;
  } catch {
    return {};
  }
}

function saveCache(cache: Record<string, CacheEntry>) {
  try {
    localStorage.setItem(GEOCODE_CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* ignore quota */
  }
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Geocode a place name via OSM Nominatim (client-side; rate-limited).
 * Results are cached in localStorage under mlm.geocodeCache.v1
 */
export async function geocodePlace(query: string): Promise<TravelPoint | null> {
  const q = query.trim();
  if (!q) return null;

  const key = normQuery(q);
  const cache = loadCache();
  const hit = cache[key];
  if (hit && typeof hit.lat === "number" && typeof hit.lng === "number") {
    return {
      lat: hit.lat,
      lng: hit.lng,
      displayName: hit.displayName,
      countryCode: hit.countryCode,
    };
  }

  const now = Date.now();
  const wait = lastNominatimAt + MIN_INTERVAL_MS - now;
  if (wait > 0) await sleep(wait);
  lastNominatimAt = Date.now();

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", q);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "1");
  url.searchParams.set("addressdetails", "1");

  const res = await fetch(url.toString(), {
    headers: {
      Accept: "application/json",
      "Accept-Language": "zh-CN,en",
    },
  });

  if (!res.ok) return null;

  const data = (await res.json()) as Array<{
    lat: string;
    lon: string;
    display_name?: string;
    address?: { country_code?: string };
  }>;

  const first = data[0];
  if (!first) return null;

  const lat = parseFloat(first.lat);
  const lng = parseFloat(first.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const countryCode = first.address?.country_code?.toLowerCase();
  const entry: CacheEntry = {
    lat,
    lng,
    displayName: first.display_name,
    countryCode,
  };
  cache[key] = entry;
  saveCache(cache);

  return {
    lat,
    lng,
    displayName: first.display_name,
    countryCode,
  };
}
