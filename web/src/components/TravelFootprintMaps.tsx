"use client";

import type { TravelTrip } from "@/lib/travelTypes";
import L from "leaflet";
import { useEffect, useMemo, useState } from "react";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  TileLayer,
  useMap,
} from "react-leaflet";

export type TravelFootprintMapsProps = {
  trips: TravelTrip[];
  /** When true, China map only draws segments with both endpoints in CN */
  chinaMapDomesticOnly?: boolean;
  /** Embed both maps, or a single full-page style map */
  variant?: "both" | "world" | "china";
};

const CHINA_BOUNDS: L.LatLngBoundsExpression = [
  [17.5, 72],
  [54.5, 136],
];

/* OSM 官方瓦片，各地可达性通常优于 Carto；与宣纸底色较搭 */
const tileUrl = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const tileAttribution =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

function lineColor(mode: TravelTrip["mode"]): string {
  return mode === "flight" ? "rgba(178, 58, 58, 0.75)" : "rgba(44, 44, 44, 0.55)";
}

function tripsWithCoords(trips: TravelTrip[]) {
  return trips.filter(
    (t): t is TravelTrip & { from: NonNullable<TravelTrip["from"]>; to: NonNullable<TravelTrip["to"]> } =>
      t.from !== null && t.to !== null,
  );
}

function boundsFromTrips(trips: TravelTrip[]): L.LatLngBounds | null {
  const withC = tripsWithCoords(trips);
  if (withC.length === 0) return null;
  const b = L.latLngBounds([]);
  for (const t of withC) {
    b.extend([t.from.lat, t.from.lng]);
    b.extend([t.to.lat, t.to.lng]);
  }
  return b.isValid() ? b : null;
}

function FitBounds({ bounds }: { bounds: L.LatLngBounds | null }) {
  const map = useMap();
  useEffect(() => {
    if (!bounds || !bounds.isValid()) return;
    map.fitBounds(bounds, { padding: [28, 28], maxZoom: 8 });
  }, [bounds, map]);
  return null;
}

/** 动态挂载 / 弹窗 / vh 变化时容器尺寸为 0，必须 invalidateSize 才出瓦片 */
function MapResizeFix() {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    const rerender = () => {
      map.invalidateSize();
    };
    rerender();
    const t1 = window.setTimeout(rerender, 100);
    const t2 = window.setTimeout(rerender, 400);
    const ro = new ResizeObserver(() => rerender());
    ro.observe(el);
    return () => {
      ro.disconnect();
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [map]);
  return null;
}

function WorldMapCard({
  worldSegments,
  worldBounds,
  mapHeightPx,
}: {
  worldSegments: ReturnType<typeof tripsWithCoords>;
  worldBounds: L.LatLngBounds | null;
  mapHeightPx: number;
}) {
  return (
    <div className="overflow-hidden rounded-3xl border border-black/10 bg-[#F5F2E9]/50">
      <div className="border-b border-black/10 px-4 py-2 text-xs font-serif tracking-wide text-black/65">
        世界
      </div>
      <div
        className="relative w-full"
        style={{ height: mapHeightPx, minHeight: mapHeightPx }}
      >
        <MapContainer
          center={[20, 0]}
          zoom={2}
          minZoom={2}
          maxBounds={[
            [-85, -200],
            [85, 200],
          ]}
          maxBoundsViscosity={0.85}
          className="z-0 size-full"
          style={{ height: "100%", width: "100%" }}
          scrollWheelZoom
        >
          <TileLayer attribution={tileAttribution} url={tileUrl} />
          <MapResizeFix />
          {worldBounds && <FitBounds bounds={worldBounds} />}
          {worldSegments.map((t) => (
            <Polyline
              key={t.id}
              positions={[
                [t.from!.lat, t.from!.lng],
                [t.to!.lat, t.to!.lng],
              ]}
              pathOptions={{
                color: lineColor(t.mode),
                weight: 2,
                opacity: 0.9,
              }}
            />
          ))}
          {worldSegments.flatMap((t) => [
            <CircleMarker
              key={`${t.id}-a`}
              center={[t.from!.lat, t.from!.lng]}
              radius={4}
              pathOptions={{
                color: lineColor(t.mode),
                fillColor: "#F5F2E9",
                fillOpacity: 0.95,
                weight: 1.5,
              }}
            />,
            <CircleMarker
              key={`${t.id}-b`}
              center={[t.to!.lat, t.to!.lng]}
              radius={4}
              pathOptions={{
                color: lineColor(t.mode),
                fillColor: "#F5F2E9",
                fillOpacity: 0.95,
                weight: 1.5,
              }}
            />,
          ])}
        </MapContainer>
      </div>
    </div>
  );
}

function ChinaMapCard({
  chinaSegments,
  chinaBounds,
  chinaMapDomesticOnly,
  mapHeightPx,
}: {
  chinaSegments: ReturnType<typeof tripsWithCoords>;
  chinaBounds: L.LatLngBounds | null;
  chinaMapDomesticOnly: boolean;
  mapHeightPx: number;
}) {
  return (
    <div className="overflow-hidden rounded-3xl border border-black/10 bg-[#F5F2E9]/50">
      <div className="border-b border-black/10 px-4 py-2 text-xs font-serif tracking-wide text-black/65">
        中国{chinaMapDomesticOnly ? "（仅国内段）" : ""}
      </div>
      <div
        className="relative w-full"
        style={{ height: mapHeightPx, minHeight: mapHeightPx }}
      >
        <MapContainer
          center={[35, 105]}
          zoom={4}
          minZoom={3}
          maxBounds={CHINA_BOUNDS}
          maxBoundsViscosity={0.9}
          className="z-0 size-full"
          style={{ height: "100%", width: "100%" }}
          scrollWheelZoom
        >
          <TileLayer attribution={tileAttribution} url={tileUrl} />
          <MapResizeFix />
          {chinaBounds && <FitBounds bounds={chinaBounds} />}
          {chinaSegments.map((t) => (
            <Polyline
              key={t.id}
              positions={[
                [t.from!.lat, t.from!.lng],
                [t.to!.lat, t.to!.lng],
              ]}
              pathOptions={{
                color: lineColor(t.mode),
                weight: 2,
                opacity: 0.9,
              }}
            />
          ))}
          {chinaSegments.flatMap((t) => [
            <CircleMarker
              key={`${t.id}-a-cn`}
              center={[t.from!.lat, t.from!.lng]}
              radius={4}
              pathOptions={{
                color: lineColor(t.mode),
                fillColor: "#F5F2E9",
                fillOpacity: 0.95,
                weight: 1.5,
              }}
            />,
            <CircleMarker
              key={`${t.id}-b-cn`}
              center={[t.to!.lat, t.to!.lng]}
              radius={4}
              pathOptions={{
                color: lineColor(t.mode),
                fillColor: "#F5F2E9",
                fillOpacity: 0.95,
                weight: 1.5,
              }}
            />,
          ])}
        </MapContainer>
      </div>
    </div>
  );
}

export default function TravelFootprintMaps({
  trips,
  chinaMapDomesticOnly = false,
  variant = "both",
}: TravelFootprintMapsProps) {
  const worldSegments = useMemo(() => tripsWithCoords(trips), [trips]);

  const chinaSegments = useMemo(() => {
    if (!chinaMapDomesticOnly) return worldSegments;
    return worldSegments.filter(
      (t) => t.from.countryCode === "cn" && t.to.countryCode === "cn",
    );
  }, [chinaMapDomesticOnly, worldSegments]);

  const worldBounds = useMemo(() => boundsFromTrips(worldSegments), [worldSegments]);
  const chinaBounds = useMemo(() => boundsFromTrips(chinaSegments), [chinaSegments]);

  /* 固定 CSS 像素高度，避免 Leaflet 父级高度为 0 */
  const embedPx = 320;
  const [pageMapPx, setPageMapPx] = useState(560);

  useEffect(() => {
    if (variant === "both") return;
    function sync() {
      setPageMapPx(Math.min(Math.round(window.innerHeight * 0.72), 880));
    }
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [variant]);

  const tallPx = variant === "both" ? embedPx : pageMapPx;

  if (variant === "world") {
    return (
      <WorldMapCard
        worldSegments={worldSegments}
        worldBounds={worldBounds}
        mapHeightPx={tallPx}
      />
    );
  }

  if (variant === "china") {
    return (
      <ChinaMapCard
        chinaSegments={chinaSegments}
        chinaBounds={chinaBounds}
        chinaMapDomesticOnly={chinaMapDomesticOnly}
        mapHeightPx={tallPx}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <WorldMapCard
        worldSegments={worldSegments}
        worldBounds={worldBounds}
        mapHeightPx={embedPx}
      />
      <ChinaMapCard
        chinaSegments={chinaSegments}
        chinaBounds={chinaBounds}
        chinaMapDomesticOnly={chinaMapDomesticOnly}
        mapHeightPx={embedPx}
      />
    </div>
  );
}
