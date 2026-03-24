"use client";

import { readTravelTripsFromStorage } from "@/lib/travelStorage";
import type { TravelTrip } from "@/lib/travelTypes";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

const TravelFootprintMaps = dynamic(
  () => import("@/components/TravelFootprintMaps"),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-3xl border border-dashed border-black/15 bg-white/20 p-12 text-center text-sm text-black/55">
        地图载入中…
      </div>
    ),
  },
);

export default function ChinaMapView() {
  const searchParams = useSearchParams();
  const chinaMapDomesticOnly = useMemo(() => {
    const v = searchParams.get("domestic");
    if (v === "0") return false;
    return true;
  }, [searchParams]);

  const [trips, setTrips] = useState<TravelTrip[]>([]);

  useEffect(() => {
    function load() {
      setTrips(readTravelTripsFromStorage());
    }
    load();
    window.addEventListener("storage", load);
    return () => window.removeEventListener("storage", load);
  }, []);

  return (
    <div className="min-h-screen bg-[#F5F2E9] p-4 text-[#2C2C2C] md:p-6">
      <header className="mx-auto mb-4 flex max-w-5xl flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs tracking-[0.2em] text-black/55">帝王起居录 · 万里行</div>
          <h1 className="mt-1 font-serif text-lg tracking-wide">
            中国地图
            {chinaMapDomesticOnly ? "（仅国内段）" : ""}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/"
            className="rounded-2xl border border-black/10 bg-white/40 px-4 py-2 text-sm text-black/80 transition hover:bg-black/5"
          >
            返回起居录
          </Link>
          <Link
            href={chinaMapDomesticOnly ? "/travel/china?domestic=0" : "/travel/china?domestic=1"}
            className="rounded-2xl border border-black/10 bg-white/25 px-4 py-2 text-sm text-black/70 transition hover:bg-black/5"
          >
            {chinaMapDomesticOnly ? "显示全部线段" : "仅国内段"}
          </Link>
        </div>
      </header>
      <div className="mx-auto max-w-5xl">
        <TravelFootprintMaps
          trips={trips}
          variant="china"
          chinaMapDomesticOnly={chinaMapDomesticOnly}
        />
      </div>
    </div>
  );
}
