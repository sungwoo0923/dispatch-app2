// ======================= src/trafficTmap.js =======================
// 🚦 2026-11-22 관제센터 1단계 — Tmap 지도(배차 경로 보기 · 위치 보기 · 화주 화면) 교통정보 레이어
// 🗺 2026-12-03 사용자 요청 — 예전 [교통정보] 알약 버튼 대신 공용 지도 도구(mapTools.js)를 붙인다
//  사용법: 지도를 만든 바로 뒤에 attachTmapTraffic(map, 지도칸 id 또는 요소[, { position, tools }]) 한 줄(이름은 예전 그대로).
//  · 지도칸 오른쪽 위 세로 도구: 확대 · 축소 / 내 위치 / 위성(SDK가 지원할 때) / 도로상황 / CCTV / 거리 / 로드뷰 / 전체 — 모두 꺼진 채 시작
//  · 같은 지도에 두 번 불러도 한 번만 붙는다. 지도칸이 화면에서 사라지면 스스로 정리한다.
import { createMapTools } from "./mapTools";

const llOf = (p) => (p ? { lat: typeof p.lat === "function" ? p.lat() : (p._lat ?? p.lat), lng: typeof p.lng === "function" ? p.lng() : (p._lng ?? p.lng) } : null);

function boundsOf(map) {
  try {
    const b = map.getBounds();
    const ne = llOf(b.getNorthEast ? b.getNorthEast() : b._ne), sw = llOf(b.getSouthWest ? b.getSouthWest() : b._sw);
    if (!ne || !sw || !Number.isFinite(ne.lat) || !Number.isFinite(sw.lat)) return null;
    return { north: ne.lat, south: sw.lat, east: ne.lng, west: sw.lng };
  } catch { return null; }
}

// 티맵 지도 → 지도 도구 어댑터
export function tmapToolsAdapter(map, el) {
  const T = window.Tmapv2;
  const on = (name, fn) => {
    // 티맵 SDK는 리스너 떼기가 버전마다 달라, 한 번 붙이고 안에서 켜기/끄기로 막는다
    let alive = true;
    try { map.addListener(name, (e) => { if (alive) fn(e); }); } catch { /* 무시 */ }
    return () => { alive = false; };
  };
  const MT = T?.Map?.MapType;
  const canType = !!(MT && typeof map.setMapType === "function" && (MT.SATELLITE != null || MT.HYBRID != null));
  return {
    el,
    zoomBy: (d) => { try { map.setZoom(map.getZoom() + d); } catch { /* 무시 */ } },
    getZoom: () => { try { return map.getZoom(); } catch { return null; } },
    panTo: (lat, lng, zoom) => {
      try { if (zoom != null) map.setZoom(zoom); } catch { /* 무시 */ }
      try { (map.panTo || map.setCenter).call(map, new T.LatLng(lat, lng)); } catch { try { map.setCenter(new T.LatLng(lat, lng)); } catch { /* 무시 */ } }
    },
    getBounds: () => boundsOf(map),
    onClick: (fn) => on("click", (e) => { const p = llOf(e?.latLng); if (p && Number.isFinite(p.lat)) fn(p); }),
    onView: (fn) => { const a = on("dragend", fn), b = on("zoom_changed", fn); return () => { a(); b(); }; },
    marker: ({ lat, lng, html, w, h, ax, ay, title, onClick, z }) => {
      const mk = new T.Marker({ position: new T.LatLng(lat, lng), map, iconHTML: html, iconSize: new T.Size(w, h), iconAnchor: new T.Point(ax ?? w / 2, ay ?? h / 2), title: title || "", ...(z ? { zIndex: z } : {}) });
      if (onClick) { try { mk.addListener("click", onClick); } catch { /* 무시 */ } }
      return { remove: () => { try { mk.setMap(null); } catch { /* 무시 */ } } };
    },
    line: (pts, { color, weight = 4, dash = false }) => {
      const pl = new T.Polyline({ path: pts.map(([a, b]) => new T.LatLng(a, b)), strokeColor: color, strokeWeight: weight, strokeOpacity: 1, ...(dash ? { strokeStyle: "dash" } : {}), map });
      return { remove: () => { try { pl.setMap(null); } catch { /* 무시 */ } } };
    },
    satellite: canType ? (v) => map.setMapType(v ? (MT.HYBRID ?? MT.SATELLITE) : (MT.ROAD ?? 0)) : null,
    resize: () => {
      const w = el.clientWidth, h = el.clientHeight;
      try { if (typeof map.resize === "function") map.resize(w, h); } catch { /* 무시 */ }
    },
  };
}

export function attachTmapTraffic(map, elOrId, opts = {}) {
  const T = typeof window !== "undefined" ? window.Tmapv2 : null;
  const el = typeof elOrId === "string" ? document.getElementById(elOrId) : elOrId;
  if (!T || !map || !el) return () => {};
  if (map.__kpTraffic) return map.__kpTraffic;
  // 같은 칸에 새 지도를 다시 만든 경우(예: 주소를 바꿔 다시 그림) 예전 도구는 떼어 낸다
  el.querySelectorAll(":scope > [data-kp='map-tools']").forEach((n) => n.remove());
  const tools = createMapTools(tmapToolsAdapter(map, el), opts);
  const detach = () => { tools.destroy(); delete map.__kpTraffic; };
  map.__kpTraffic = detach;
  return detach;
}
export const attachMapTools = attachTmapTraffic;
