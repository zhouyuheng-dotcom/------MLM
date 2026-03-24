import type { TravelTrip } from "./travelTypes";
import { TRAVEL_TRIPS_STORAGE_KEY } from "./travelTypes";

export function readTravelTripsFromStorage(): TravelTrip[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(TRAVEL_TRIPS_STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw) as unknown;
    return Array.isArray(data) ? (data as TravelTrip[]) : [];
  } catch {
    return [];
  }
}
