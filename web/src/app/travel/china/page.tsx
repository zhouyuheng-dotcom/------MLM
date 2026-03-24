import { Suspense } from "react";
import ChinaMapView from "./ChinaMapView";

export default function TravelChinaPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F5F2E9] text-sm text-black/55">
          地图页加载中…
        </div>
      }
    >
      <ChinaMapView />
    </Suspense>
  );
}
