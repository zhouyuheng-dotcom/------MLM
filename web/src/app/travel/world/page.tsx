"use client";

import { readTravelTripsFromStorage } from "@/lib/travelStorage";
import type { TravelTrip } from "@/lib/travelTypes";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";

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

export default function TravelWorldPage() {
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
          <h1 className="mt-1 font-serif text-lg tracking-wide">世界地图</h1>
        </div>
        <Link
          href="/"
          className="rounded-2xl border border-black/10 bg-white/40 px-4 py-2 text-sm text-black/80 transition hover:bg-black/5"
        >
          返回起居录
        </Link>
      </header>
      <div className="mx-auto max-w-5xl">
        <TravelFootprintMaps trips={trips} variant="world" chinaMapDomesticOnly={false} />
      </div>
    </div>
  );
}
