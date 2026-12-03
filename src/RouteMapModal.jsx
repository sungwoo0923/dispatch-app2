import React from "react";
import { db } from "./firebase";
import { collection, doc, onSnapshot, query, where, orderBy } from "firebase/firestore";
import { normalizeAddrSpacing, pickTmapCoord, geoDebugLog } from "./tmapFareCalc";
import { drawTmapTrafficRoute, drawTmapTrack, clearTmapOverlays, TRAFFIC_LEGEND, TRACK_COLOR, drawTmapViaMarkers, VIA_COLOR } from "./mapStyle";
import { loadTmap } from "./tmapLoader";
import { attachTmapTraffic } from "./trafficTmap"; // 🚦 2026-11-22 교통 돌발상황(ITS) · 🗺 2026-12-03 공용 지도 도구

function kstDateStr(d = new Date()) {
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

// ⭐ 주소 → 좌표 변환 — PC(배차관리 3파트 배차요청장)와 모바일에서 공용으로 쓰는
// Tmap 지오코딩 헬퍼. 원본 주소 → 지번 변환 → 주소 축소 순으로 재시도해서
// 도로명 주소도 최대한 좌표로 바꿔낸다.
const TMAP_KEY = "rmzwkLwH9N4i9ayxDj9GR6l8hyFDaEk52ZQs4yer";

function cleanAddrForGeo(a) {
  return String(a || "").replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim();
}

async function geocodeOnce(address) {
  try {
    const url = "https://apis.openapi.sk.com/tmap/geo/fullAddrGeo?version=1&format=json&fullAddr=" + encodeURIComponent(address);
    const res = await fetch(url, { method: "GET", headers: { Accept: "application/json", appKey: TMAP_KEY } });
    const data = await res.json();
    return pickTmapCoord(data?.coordinateInfo?.coordinate?.[0]);
  } catch {
    return null;
  }
}

async function convertToJibun(address) {
  try {
    const res = await fetch("https://apis.openapi.sk.com/tmap/geo/convertAddress?version=1&format=json", {
      method: "POST",
      headers: { appKey: TMAP_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ address, coordType: "WGS84GEO" }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data?.addressInfo?.fullAddress || null;
  } catch {
    return null;
  }
}

function shortenAddress(address) {
  const parts = address.split(" ");
  const results = [];
  for (let i = parts.length; i >= 2; i--) results.push(parts.slice(0, i).join(" "));
  return results;
}

export async function geocodeTmapAddr(addr) {
  if (!addr || !addr.trim()) return null;
  try {
    // ⭐ 버그수정 — "김포한강5로385"/"신곡리123"처럼 번지수가 붙어있는 주소는
    // 띄어쓰기 정규화(normalizeAddrSpacing)한 주소로 먼저, 실패하면 원본으로 재시도.
    const raw = cleanAddrForGeo(addr);
    const cleaned = normalizeAddrSpacing(addr);
    let result = await geocodeOnce(cleaned);
    if (result) { geoDebugLog(addr, "→", cleaned, result); return result; }
    if (raw !== cleaned) {
      result = await geocodeOnce(raw);
      if (result) { geoDebugLog(addr, "→(원본)", raw, result); return result; }
    }
    const jibun = await convertToJibun(cleaned);
    if (jibun) {
      result = await geocodeOnce(jibun);
      if (result) return result;
    }
    for (const shortAddr of shortenAddress(cleaned)) {
      result = await geocodeOnce(shortAddr);
      if (result) return result;
    }
    return null;
  } catch {
    return null;
  }
}

// ⭐ 사용자 요청 — 경로보기에 "예정 경로"뿐 아니라 기사의 실제 GPS 이동 동선과
// 현재 위치도 같이 보여준다. 이모지 대신 프로그램 전체에서 쓰는 네이비 톤
// 트럭 아이콘(FleetManagement.jsx KPI_ICONS.truck과 동일한 선 모양)으로 통일하고,
// "지금 실시간"이라는 의미는 범례와 같은 초록색 펄스 링으로만 표현한다.
function makeLiveIcon() {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 40 40">
      <circle cx="20" cy="20" r="18" fill="#16a34a" opacity="0.18"/>
      <circle cx="20" cy="20" r="14" fill="#1B2B4B" stroke="white" stroke-width="3"/>
      <g transform="translate(8,8)" fill="white">
        <rect x="1" y="5" width="14" height="10" rx="1.5" />
        <path d="M15 9h4l3 3v3h-7z" />
        <circle cx="6" cy="18" r="1.8" fill="#1B2B4B" stroke="white" stroke-width="1.2"/>
        <circle cx="18" cy="18" r="1.8" fill="#1B2B4B" stroke="white" stroke-width="1.2"/>
      </g>
    </svg>
  `;
  return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
}

function makePinIcon(label, color) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="60" height="80" viewBox="0 0 60 80">
      <rect x="2" y="2" width="56" height="26" rx="13" ry="13" fill="${color}" stroke="white" stroke-width="2"/>
      <text x="30" y="20" text-anchor="middle" font-size="13" font-weight="bold" font-family="sans-serif" fill="white">${label}</text>
      <polygon points="25,26 35,26 30,36" fill="${color}"/>
      <circle cx="30" cy="60" r="9" fill="${color}" stroke="white" stroke-width="3"/>
      <line x1="30" y1="36" x2="30" y2="51" stroke="${color}" stroke-width="3"/>
    </svg>
  `;
  return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
}

// ⭐ 경로보기 팝업 — 오더정보/등록화면 등 어디서든 상/하차지 주소만 넘기면 Tmap
// 위에 실제 도로 경로(폴리라인)와 출발/도착(+경유) 마커를 그려준다. PC/모바일 공용.
// 디자인은 프로그램 전체 톤(네이비 헤더 + 무채색)에 맞춰 알록달록한 색 없이 구성.
export default function RouteMapModal({ pickupAddr, dropAddr, pickupName, dropName, viaPickup = [], viaDrop = [], driverId, orderDate, onClose, inline = false, className = "" }) {
  const mapId = React.useRef(`route-map-modal-${Math.random().toString(36).slice(2)}`).current;
  const [status, setStatus] = React.useState("loading"); // loading | ready | error
  const [info, setInfo] = React.useState(null); // { distanceKm, durationMin }
  const mapObjRef = React.useRef(null);
  const driverMarkerRef = React.useRef(null);
  const driverPolylineRef = React.useRef(null);
  const [driverTrack, setDriverTrack] = React.useState([]);
  const [liveLoc, setLiveLoc] = React.useState(null);
  const [viaCount, setViaCount] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;

    const run = async () => {
      // Tmap 스크립트(필요할 때만 불러옴) + 지도 DOM이 준비될 때까지 대기
      await loadTmap().catch(() => {});
      for (let i = 0; i < 40; i++) {
        if (window.Tmapv2?.Map && document.getElementById(mapId)) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      if (cancelled) return;
      if (!window.Tmapv2 || !document.getElementById(mapId)) { setStatus("error"); return; }

      const start = await geocodeTmapAddr(pickupAddr);
      if (cancelled) return;
      const end = await geocodeTmapAddr(dropAddr);
      if (cancelled) return;
      if (!start || !end) { setStatus("error"); return; }

      { const old = document.getElementById(mapId); if (old) old.innerHTML = ""; } // 경유지 · 주소가 바뀌어 다시 그릴 때 예전 지도 위에 겹쳐 만들지 않게
      const map = new window.Tmapv2.Map(mapId, {
        center: new window.Tmapv2.LatLng(start.lat, start.lon),
        width: "100%",
        height: "100%",
        zoom: 11,
      });
      mapObjRef.current = map;
      attachTmapTraffic(map, mapId); // 🚦 2026-11-22 사고 · 공사 · 통제

      const API_BASE = import.meta.env.VITE_API_BASE || "";
      // 📍 2026-12-03 경유지 — 상차 → 경유 상차… → 경유 하차… → 하차 순서(번호는 전체 순번)
      const viaStops = [
        ...viaPickup.filter(Boolean).map((addr) => ({ kind: "pickup", addr: String(addr).trim() })),
        ...viaDrop.filter(Boolean).map((addr) => ({ kind: "drop", addr: String(addr).trim() })),
      ].filter((v) => v.addr).map((v, i) => ({ ...v, n: i + 1, name: "" }));
      const viaAddrs = viaStops.map((v) => v.addr);
      let routeData = null;
      try {
        const res = await fetch(`${API_BASE}/api/route`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fromAddr: pickupAddr, toAddr: dropAddr, viaPoints: viaAddrs }),
        });
        routeData = await res.json();
      } catch {}
      if (cancelled) return;

      if (!routeData?.path?.length) { setStatus("error"); return; }

      const linePath = routeData.path.map(([lng, lat]) => new window.Tmapv2.LatLng(lat, lng));
      if (!linePath.length) { setStatus("error"); return; }

      // ⭐ 티맵처럼 두꺼운 선 + 구간별 교통상황 색(원활/서행/지체/정체)
      drawTmapTrafficRoute(map, routeData);

      const bounds = new window.Tmapv2.LatLngBounds();
      linePath.forEach((p) => { if (p) bounds.extend(p); });
      // 🗺 2026-12-03 가장자리 핀이 위 거리 카드 · 오른쪽 지도 도구에 가리지 않게 여백을 두고 맞춘다
      const fitAll = () => { try { map.fitBounds(bounds, 80); } catch { try { map.fitBounds(bounds); } catch { /* 무시 */ } } };
      if (!bounds.isEmpty()) fitAll();

      const markerStart = linePath[0];
      const markerEnd = linePath[linePath.length - 1];
      if (markerStart && markerEnd) {
        new window.Tmapv2.Marker({ position: markerStart, map, icon: makePinIcon("출발", "#1B2B4B"), iconSize: new window.Tmapv2.Size(60, 80), iconAnchor: new window.Tmapv2.Point(30, 80) });
        new window.Tmapv2.Marker({ position: markerEnd, map, icon: makePinIcon("도착", "#374151"), iconSize: new window.Tmapv2.Size(60, 80), iconAnchor: new window.Tmapv2.Point(30, 80) });
      }

      // 경유지 핀 — 경로 응답의 좌표(stops.vias)를 먼저 쓰고, 없으면 주소로 찾는다
      const gotVias = Array.isArray(routeData?.stops?.vias) && routeData.stops.vias.length === viaStops.length ? routeData.stops.vias : null;
      const placed = [];
      for (let vi = 0; vi < viaStops.length; vi++) {
        const c = gotVias?.[vi] || await geocodeTmapAddr(viaStops[vi].addr);
        if (cancelled) return;
        if (c && Number.isFinite(Number(c.lat))) placed.push({ ...viaStops[vi], lat: Number(c.lat), lon: Number(c.lon) });
      }
      drawTmapViaMarkers(map, placed);
      if (placed.length) { placed.forEach((v) => bounds.extend(new window.Tmapv2.LatLng(v.lat, v.lon))); fitAll(); }
      setViaCount(placed.length);

      setInfo({ distanceKm: Number(routeData.distanceKm) || 0, durationMin: Number(routeData.durationMin) || 0 });
      setStatus("ready");
    };

    run();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickupAddr, dropAddr, [...viaPickup, "|", ...viaDrop].join("\n")]);

  // ⭐ 사용자 요청 — 기사의 실제 이동 동선(오늘자 gps_tracks)과 현재 위치(drivers/{id}.location)를
  // 실시간 구독한다. driverId가 없으면(다른 화면에서 호출된 예정경로 전용 사용) 아무것도 하지 않는다.
  React.useEffect(() => {
    if (!driverId) { setDriverTrack([]); setLiveLoc(null); return; }
    const dateStr = orderDate || kstDateStr();
    const unsubTrack = onSnapshot(
      query(collection(db, "gps_tracks"), where("driverId", "==", driverId), where("date", "==", dateStr), orderBy("timestamp", "asc")),
      (snap) => {
        const pts = snap.docs
          .map((d) => d.data())
          .filter((p) => p.lat != null && p.lng != null)
          .map((p) => ({ lat: p.lat, lng: p.lng, timestamp: p.timestamp, accuracy: p.accuracy }));
        setDriverTrack(pts);
      },
      () => setDriverTrack([])
    );
    const unsubLive = onSnapshot(
      doc(db, "drivers", driverId),
      (snap) => {
        const loc = snap.exists() ? snap.data()?.location : null;
        setLiveLoc(loc && loc.lat != null && loc.lng != null ? { lat: loc.lat, lng: loc.lng } : null);
      },
      () => setLiveLoc(null)
    );
    return () => { unsubTrack(); unsubLive(); };
  }, [driverId, orderDate]);

  // 지도가 준비된 뒤(status==="ready") 또는 새 GPS 데이터가 들어올 때마다 실제 이동
  // 경로(녹색 점선)와 현재 위치 마커를 다시 그린다.
  React.useEffect(() => {
    const map = mapObjRef.current;
    if (!map || !window.Tmapv2 || status !== "ready") return;

    // ⭐ 실제 이동 동선 — GPS 튐 제거 후 매끈한 보라색 선 + 출발점
    clearTmapOverlays(driverPolylineRef.current);
    driverPolylineRef.current = drawTmapTrack(map, driverTrack);

    if (driverMarkerRef.current) { driverMarkerRef.current.setMap(null); driverMarkerRef.current = null; }
    if (liveLoc) {
      driverMarkerRef.current = new window.Tmapv2.Marker({
        position: new window.Tmapv2.LatLng(liveLoc.lat, liveLoc.lng),
        map,
        icon: makeLiveIcon(),
        iconSize: new window.Tmapv2.Size(40, 40),
        iconAnchor: new window.Tmapv2.Point(20, 20),
      });
    }
  }, [driverTrack, liveLoc, status]);

  // inline: 오더정보 팝업처럼 다른 창 안에 지도만 바로 넣어 보여줄 때(헤더/배경 없이)
  const mapArea = (
        <div className="flex-1 relative bg-gray-100">
          <div id={mapId} className="w-full h-full" />
          {status === "loading" && (
            <div className="absolute inset-0 flex items-center justify-center text-[13px] font-semibold text-gray-500 bg-white/80">경로를 불러오는 중...</div>
          )}
          {status === "error" && (
            <div className="absolute inset-0 flex items-center justify-center text-[13px] font-semibold text-gray-500 bg-white/80">경로 정보를 가져올 수 없습니다</div>
          )}
          {/* ⭐ 사용자 요청 — 이동거리/예상시간이 지도 아래에 있어 잘려서 안 보였다 → 지도 위에 고정 표시 */}
          {status === "ready" && info && (
            <div className="absolute left-3 top-3 bg-white/95 rounded-xl shadow-lg px-4 py-2.5 flex items-center gap-4" style={{ zIndex: 10 }}>
              <div>
                <div className="text-[11px] font-bold text-gray-500">이동거리</div>
                <div className="text-[18px] font-black text-[#1B2B4B] leading-tight">{info.distanceKm.toFixed(1)}<span className="text-[12px] font-bold text-gray-500 ml-0.5">km</span></div>
              </div>
              <div className="w-px h-8 bg-gray-200" />
              <div>
                <div className="text-[11px] font-bold text-gray-500">예상시간</div>
                <div className="text-[18px] font-black text-[#1B2B4B] leading-tight">
                  {info.durationMin >= 60 ? `${Math.floor(info.durationMin / 60)}시간 ${info.durationMin % 60}분` : `${info.durationMin}분`}
                </div>
              </div>
              <div className="w-px h-8 bg-gray-200" />
              <div>
                <div className="text-[11px] font-bold text-gray-500">지금 출발 시 도착</div>
                <div className="text-[18px] font-black text-[#2D4C82] leading-tight">
                  {(() => { const d = new Date(Date.now() + info.durationMin * 60000); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; })()}
                </div>
              </div>
            </div>
          )}
          {status === "ready" && (
            <div className="absolute left-3 bottom-3 bg-white/95 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-gray-600 flex items-center gap-2.5 shadow">
              {TRAFFIC_LEGEND.map((t) => (
                <span key={t.c} className="flex items-center gap-1"><span className="inline-block w-4 h-1.5 rounded" style={{ background: t.color }} />{t.label}</span>
              ))}
              {driverId && <span className="flex items-center gap-1"><span className="inline-block w-4 h-1.5 rounded" style={{ background: TRACK_COLOR }} />실제 이동</span>}
              {viaCount > 0 && <span className="flex items-center gap-1"><span className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: VIA_COLOR }} />경유지 {viaCount}곳</span>}
            </div>
          )}
        </div>
  );
  if (inline) return <div className={`relative flex flex-col w-full h-full ${className}`}>{mapArea}</div>;
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999999] p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-[720px] max-w-full h-[560px] max-h-[88vh] overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="bg-[#1B2B4B] px-5 py-3.5 flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <div className="text-white font-bold text-[14px]">경로보기</div>
            <div className="text-white/60 text-[11px] mt-0.5 truncate">
              {pickupName || pickupAddr || "-"} → {dropName || dropAddr || "-"}
            </div>
          </div>
          <button onClick={onClose} className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white text-base flex items-center justify-center shrink-0">×</button>
        </div>
        {mapArea}
      </div>
    </div>
  );
}
