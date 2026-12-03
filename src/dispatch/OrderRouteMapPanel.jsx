// ======================= src/dispatch/OrderRouteMapPanel.jsx =======================
// 🗺 2026-11-27 시안 L(사용자 확정) — 오더등록 오른쪽에 늘 떠 있는 실시간 경로 지도(티맵)
//  · 상차지 · 하차지 주소가 둘 다 들어오면 0.7초 뒤 경로를 바로 그린다(구간별 교통 색) · 주소가 바뀌면 다시
//  · 아래: 거리 · 예상 시간(상차시간 기준 도착 예상) · 예상 유류비(톤수별 연비 × 오늘 경유값) · 통행료(티맵)
//  · 📍 2026-12-03 경유지(경유 상차 · 경유 하차)도 주황 핀(경유1 상 …)으로 표시하고, 경로도 그 순서로 지나간다
//  · 🗺 2026-12-03 오른쪽 위 지도 도구(확대 · 축소 / 내 위치 / 도로상황 / CCTV / 거리 / 로드뷰 / 전체) — 모두 꺼진 채 시작
import React from "react";
import L from "leaflet";
import { loadTmap } from "../tmapLoader";
import { drawTmapTrafficRoute, clearTmapOverlays, TRAFFIC_LEGEND, routeSegments, routeViaStops, viaCoordsFor, drawTmapViaMarkers, viaPinIcon, viaTitle } from "../mapStyle";
import { MapContainer, TileLayer, CircleMarker, Marker, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { LeafletTrafficRoute } from "../mapLeaflet";
import { attachTmapTraffic } from "../trafficTmap";
import { MapTools } from "../trafficLayer";

// 티맵을 못 불러올 때 쓰는 기본 지도(오픈스트리트맵) — 경로가 있으면 그 범위로 맞춘다
function FitRoute({ route, vias }) {
  const map = useMap();
  React.useEffect(() => {
    const pts = [...routeSegments(route).flatMap((x) => x.points), ...(vias || []).map((v) => [v.lat, v.lon])];
    if (pts.length >= 2) { try { map.fitBounds(pts, { padding: [40, 40] }); } catch { /* 무시 */ } }
  }, [route, vias, map]);
  React.useEffect(() => { const t = setTimeout(() => { try { map.invalidateSize(); } catch { /* 무시 */ } }, 200); return () => clearTimeout(t); });
  return null;
}

const NUM = { fontVariantNumeric: "tabular-nums" };
// 톤수별 기준 연비(km/L) — 회사 값이 따로 없을 때 쓰는 보통 값
export const FUEL_EFF = [[1, 9], [1.4, 8], [2.5, 7], [3.5, 6.5], [5, 4.5], [8, 4], [11, 3.5], [18, 3], [99, 2.8]];
const effOf = (ton) => { const t = parseFloat(String(ton || "").replace(/[^\d.]/g, "")); if (!t) return null; return (FUEL_EFF.find(([max]) => t <= max) || FUEL_EFF[FUEL_EFF.length - 1])[1]; };
const dieselPrice = () => {
  try {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith("fuelCache_"));
    for (const k of ["fuelCache_01", ...keys]) {
      const arr = JSON.parse(localStorage.getItem(k) || "null");
      const d = Array.isArray(arr) ? arr.find((o) => String(o?.PRODNM || "").includes("경유")) : null;
      const v = Number(String(d?.PRICE ?? "").replace(/,/g, ""));
      if (v > 0) return v;
    }
  } catch { /* 무시 */ }
  return null;
};
// "오전 9시 30분" · "09:30" → 분
const minOf = (t) => {
  const s = String(t || ""); const m = /(\d{1,2})\s*(?::|시)\s*(\d{1,2})?/.exec(s); if (!m) return null;
  let h = +m[1]; const mi = +(m[2] || 0); if (/오후/.test(s) && h < 12) h += 12; if (/오전/.test(s) && h === 12) h = 0; return h * 60 + mi;
};
const hm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""}` : `${m}분`);
const won = (n) => `₩${Math.round(n).toLocaleString("ko-KR")}`;
const pin = (label, color) => "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="44" height="54" viewBox="0 0 44 54"><path d="M22 52s-18-16-18-30a18 18 0 1 1 36 0c0 14-18 30-18 30z" fill="${color}" stroke="#fff" stroke-width="3"/><text x="22" y="27" font-family="Noto Sans KR,Arial" font-size="15" font-weight="900" fill="#fff" text-anchor="middle">${label}</text></svg>`);

export default function OrderRouteMapPanel({ form, onOpenBig, height }) {
  const mapId = React.useRef(`order-route-map-${Math.random().toString(36).slice(2)}`).current;
  const mapRef = React.useRef(null);
  const overlays = React.useRef([]);
  const [ready, setReady] = React.useState(false);
  const [engine, setEngine] = React.useState("loading"); // loading | tmap | basic(오픈스트리트맵)
  const [route, setRoute] = React.useState(null);
  const [state, setState] = React.useState("idle"); // idle | loading | ready | error
  const [info, setInfo] = React.useState(null);
  const from = String(form?.상차지주소 || "").trim(), to = String(form?.하차지주소 || "").trim();
  // 📍 경유지 — 상차 → 경유 상차… → 경유 하차… → 하차 순서(주소가 있는 것만)
  const viaStops = React.useMemo(() => routeViaStops(form), [form?.경유상차목록, form?.경유하차목록, form?.경유지_상차, form?.경유지_하차]); // eslint-disable-line react-hooks/exhaustive-deps
  const viaKey = viaStops.map((v) => `${v.kind}:${v.addr}`).join("|");
  const [vias, setVias] = React.useState([]); // 지도에 찍을 경유지(좌표 있는 것)

  // 지도는 늘 띄워 둔다(주소가 없어도 수도권 지도) — 티맵이 늦으면 끝까지 기다리고(최대 약 10초 · 한 번 더 시도), 그래도 안 되면 기본 지도
  React.useEffect(() => {
    let off = false;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      for (let tryN = 0; tryN < 2 && !off; tryN++) {
        try { await Promise.race([loadTmap(), wait(6000)]); } catch { /* 다시 */ }
        for (let i = 0; i < 80 && !off && !(window.Tmapv2?.Map && document.getElementById(mapId)); i++) await wait(60);
        if (off) return;
        if (window.Tmapv2?.Map && document.getElementById(mapId)) {
          try {
            mapRef.current = new window.Tmapv2.Map(mapId, { center: new window.Tmapv2.LatLng(37.45, 127.05), width: "100%", height: "100%", zoom: 9 });
            attachTmapTraffic(mapRef.current, mapId); // 🗺 2026-12-03 지도 도구(도로상황 · CCTV 등 — 꺼진 채 시작)
            setEngine("tmap"); setReady(true); return;
          } catch { /* 다시 */ }
        }
        await wait(1500);
      }
      if (!off) setEngine("basic");
    })();
    return () => { off = true; };
  }, [mapId]);
  // 패널 크기가 바뀌면 지도 크기도
  React.useEffect(() => { try { mapRef.current?.resize?.(); } catch { /* 무시 */ } }, [height]);

  // ① 경로 찾기 — 지도 종류와 상관없이(주소가 바뀌면 0.7초 뒤)
  React.useEffect(() => {
    if (!from || !to) { setState("idle"); setInfo(null); setRoute(null); setVias([]); return undefined; }
    setState("loading");
    let off = false;
    const t = setTimeout(async () => {
      let r = null;
      try {
        const API_BASE = import.meta.env.VITE_API_BASE || "";
        const res = await fetch(`${API_BASE}/api/route`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fromAddr: from, toAddr: to, viaPoints: viaStops.map((v) => v.addr) }) });
        r = await res.json();
      } catch { r = null; }
      if (off) return;
      if (!r?.path?.length) { setState("error"); setInfo(null); setRoute(null); setVias([]); return; }
      const placed = viaStops.length ? await viaCoordsFor(viaStops, r) : [];
      if (off) return;
      setVias(placed);
      setRoute(r);
      setInfo({ km: Number(r.distanceKm) || 0, min: Number(r.durationMin) || 0, toll: r.tollFare });
      setState("ready");
    }, 700);
    return () => { off = true; clearTimeout(t); };
  }, [from, to, viaKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ② 티맵에 그리기(교통 색 · 상 · 하 표시 · 경로에 맞춰 확대)
  React.useEffect(() => {
    const map = mapRef.current; if (!ready || !map || engine !== "tmap") return;
    clearTmapOverlays(overlays.current); overlays.current = [];
    if (!route?.path?.length) return;
    const T = window.Tmapv2;
    overlays.current = drawTmapTrafficRoute(map, route, { weight: 7 }) || [];
    const path = route.path.map(([lng, lat]) => new T.LatLng(lat, lng));
    overlays.current.push(new T.Marker({ position: path[0], map, icon: pin("상", "#1B2B4B"), iconSize: new T.Size(44, 54), iconAnchor: new T.Point(22, 54) }));
    overlays.current.push(new T.Marker({ position: path[path.length - 1], map, icon: pin("하", "#2D4C82"), iconSize: new T.Size(44, 54), iconAnchor: new T.Point(22, 54) }));
    overlays.current.push(...drawTmapViaMarkers(map, vias, 0.82)); // 📍 경유지
    const bd = new T.LatLngBounds(); path.forEach((p) => bd.extend(p)); vias.forEach((v) => bd.extend(new T.LatLng(v.lat, v.lon))); try { map.fitBounds(bd, 60); } catch { map.fitBounds(bd); }
  }, [ready, engine, route, vias]);

  const startMin = minOf(form?.상차시간);
  const eta = info ? hm((startMin ?? (new Date().getHours() * 60 + new Date().getMinutes())) + info.min) : "";
  const eff = effOf(form?.차량톤수);
  const [fetchedPrice, setFetchedPrice] = React.useState(null);
  const cachedPrice = dieselPrice();
  // 오늘 경유값이 아직 없으면(유가 카드보다 먼저 열림 등) 직접 한 번 불러온다
  React.useEffect(() => {
    if (cachedPrice) return;
    let off = false;
    (async () => {
      try {
        const API_BASE = import.meta.env.VITE_API_BASE || "";
        const d = await (await fetch(`${API_BASE}/api/fuel?area=01`)).json();
        const oil = Array.isArray(d?.RESULT?.OIL) ? d.RESULT.OIL : [];
        const x = oil.find((o) => String(o?.PRODNM || "").includes("경유") || o?.PRODCD === "D047");
        const v = Number(String(x?.PRICE ?? "").replace(/,/g, ""));
        if (!off && v > 0) setFetchedPrice(v);
      } catch { /* 무시 */ }
    })();
    return () => { off = true; };
  }, [cachedPrice]);
  const price = cachedPrice || fetchedPrice;
  const fuel = info && eff && price ? (info.km / eff) * price : null;

  const Stat = ({ lbl, val, sub, dark }) => (
    <div className="rounded-[14px] px-3.5 py-3" style={dark ? { background: "linear-gradient(135deg,#0F1A30,#1B2B4B 60%,#2D4C82)", color: "#fff" } : { background: "#F4F7FB" }}>
      <div className={`text-[11.5px] font-extrabold ${dark ? "text-[#8FB0F0]" : "text-[#5E6B82]"}`}>{lbl}</div>
      <div className={`${dark ? "text-[23px]" : "text-[20px]"} font-black tracking-tight mt-0.5`} style={NUM}>{val}</div>
      <div className={`text-[11.5px] font-bold mt-0.5 ${dark ? "text-[#C9D3E3]" : "text-[#6B7890]"}`}>{sub}</div>
    </div>
  );
  return (
    <aside data-kp="order-route-map" className="flex flex-col bg-white border border-[#E1E7F0] rounded-[20px] overflow-hidden shadow-[0_1px_2px_rgba(16,24,40,0.04),0_18px_40px_rgba(16,24,40,0.08)]" style={{ height }}>
      <div className="px-4 py-3 flex items-center gap-2.5 border-b border-[#EEF2F8]">
        <span className="w-[26px] h-[26px] rounded-[8px] grid place-items-center shadow-[0_3px_8px_rgba(15,26,48,0.25)]" style={{ background: "linear-gradient(135deg,#0F1A30,#2D4C82)" }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="19" r="2" /><circle cx="18" cy="5" r="2" /><path d="M8 19h8a3 3 0 000-6H8a3 3 0 010-6h8" /></svg>
        </span>
        <div className="leading-tight"><div className="text-[10px] font-extrabold tracking-[0.22em] text-[#2D4C82]">LIVE ROUTE</div><div className="text-[15px] font-black text-[#0F1A30]">실시간 경로</div></div>
        <span className="ml-auto h-[26px] inline-flex items-center gap-1.5 px-2.5 rounded-[8px] bg-[#EEF3FB] text-[11.5px] font-black text-[#1B2B4B]"><span className="w-[7px] h-[7px] rounded-full bg-[#2EB67D]" />{engine === "basic" ? "실시간 교통 경로" : "TMAP 실시간 교통"}</span>
      </div>
      <div className="relative flex-1 min-h-0 bg-[#EEF2F7]">
        <div id={mapId} className="absolute inset-0" style={{ visibility: engine === "basic" ? "hidden" : "visible" }} />
        {engine === "basic" && (
          <MapContainer center={[37.45, 127.05]} zoom={9} zoomControl={false} attributionControl={false} style={{ position: "absolute", inset: 0 }}>
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {route && <LeafletTrafficRoute routeData={route} weight={7} />}
            {route?.path?.length > 1 && <CircleMarker center={[route.path[0][1], route.path[0][0]]} radius={8} pathOptions={{ color: "#fff", weight: 3, fillColor: "#1B2B4B", fillOpacity: 1 }} />}
            {route?.path?.length > 1 && <CircleMarker center={[route.path[route.path.length - 1][1], route.path[route.path.length - 1][0]]} radius={8} pathOptions={{ color: "#fff", weight: 3, fillColor: "#2D4C82", fillOpacity: 1 }} />}
            {route && vias.map((v) => { const ic = viaPinIcon(v, 0.82); return <Marker key={`${v.n}-${v.addr}`} position={[v.lat, v.lon]} title={viaTitle(v)} icon={L.icon({ iconUrl: ic.url, iconSize: [ic.w, ic.h], iconAnchor: [ic.ax, ic.ay] })} zIndexOffset={500} />; })}
            <FitRoute route={route} vias={vias} />
            <MapTools />
          </MapContainer>
        )}
        {engine === "loading" && <div className="absolute inset-0 grid place-items-center text-[13px] font-bold text-[#5E6B82] bg-[#EEF2F7]" style={{ zIndex: 4 }}>지도를 불러오는 중…</div>}
        {(form?.상차지명 || from) && (
          <div className="absolute left-3 right-[62px] top-3 flex flex-col gap-1.5 pointer-events-none" style={{ zIndex: 5 }}>
            {[["상", form?.상차지명 || from, form?.상차시간 || "", false], ["하", form?.하차지명 || to, info ? `도착 예상 ${eta}` : form?.하차시간 || "", true]].filter(([, n]) => n).map(([t, n, r, o]) => (
              <div key={t} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/95 shadow-[0_6px_16px_rgba(15,26,48,0.12)] text-[12.5px]">
                <span className={`text-[11px] font-black rounded-md px-1.5 py-0.5 ${o ? "bg-white text-[#1B2B4B] shadow-[inset_0_0_0_1.5px_#1B2B4B]" : "bg-[#1B2B4B] text-white"}`}>{t}</span>
                <b className="truncate text-[#0F1A30]">{n}</b><span className="ml-auto text-[#5E6B82] whitespace-nowrap">{r}</span>
              </div>))}
          </div>
        )}
        {state !== "ready" && (
          <div className="absolute left-3 bottom-3 h-[30px] inline-flex items-center px-3 rounded-[10px] bg-[#0F1A30]/90 text-white text-[12px] font-extrabold" style={{ zIndex: 5 }}>
            {state === "loading" ? "경로를 찾는 중…" : state === "error" ? "경로를 못 찾았어요 · 주소를 확인해 주세요" : "주소를 넣으면 경로가 바로 그려져요"}
          </div>
        )}
        {state === "ready" && (
          <div className="absolute left-3 bottom-3 bg-white/95 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-[#3A4A66] flex items-center gap-2.5 shadow" style={{ zIndex: 5 }}>
            {TRAFFIC_LEGEND.map((x) => <span key={x.c} className="flex items-center gap-1"><span className="inline-block w-4 h-1.5 rounded" style={{ background: x.color }} />{x.label}</span>)}
          </div>
        )}
      </div>
      <div className="p-3.5 grid grid-cols-2 gap-2.5 border-t border-[#EEF2F8]">
        <Stat dark lbl="거리" val={info ? `${info.km.toFixed(1)}km` : "—"} sub="실제 도로 기준" />
        <Stat dark lbl="예상 시간" val={info ? dur(info.min) : "—"} sub={info ? `${startMin != null ? `${form.상차시간} 출발` : "지금 출발"} → 도착 ${eta}` : "상 · 하차 주소를 넣어요"} />
        <Stat lbl="예상 유류비" val={fuel ? won(fuel) : "—"} sub={eff ? `${form?.차량톤수 || ""} · ${eff}km/L · 경유 ${price ? `${Math.round(price).toLocaleString()}원/L` : "-"}` : "차량톤수를 넣으면 계산해요"} />
        <Stat lbl="통행료" val={info ? (info.toll ? won(info.toll) : info.toll === 0 ? "없음" : "—") : "—"} sub="티맵 경로 기준" />
        <button type="button" tabIndex={-1} onClick={onOpenBig} disabled={!from || !to}
          className="col-span-2 h-10 rounded-[11px] border border-[#DCE2EC] bg-white text-[13px] font-extrabold text-[#1B2B4B] hover:bg-[#F3F6FB] disabled:opacity-50 inline-flex items-center justify-center gap-1.5">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>경로 크게 보기 · 경유지 포함
        </button>
      </div>
    </aside>
  );
}
