/** LocalStorage key for travel trips (must match Home page persist key). */
export const TRAVEL_TRIPS_STORAGE_KEY = "mlm.travelTrips.v1";

export type TravelPoint = {
  lat: number;
  lng: number;
  displayName?: string;
  countryCode?: string; // lowercase e.g. cn
};

/** 去过的地方（纯文字记录，无地图） */
export type TravelVisitedPlace = {
  id: string;
  country: string;
  /** 省 / 直辖市 / 自治区（国内选填；用于按省聚类） */
  province?: string;
  city: string;
  memo?: string;
  createdAt: string;
};

export type TravelTrip = {
  id: string;
  code: string;
  mode: "flight" | "train";
  fromLabel: string;
  toLabel: string;
  from: TravelPoint | null;
  to: TravelPoint | null;
  /** 出行/搭乘时间，ISO 8601，可选（旧数据无此字段） */
  travelAt?: string;
  createdAt: string;
};
