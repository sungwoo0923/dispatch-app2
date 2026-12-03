// ======================= src/mapTools.js =======================
// 🗺 2026-12-03 사용자 요청 — 프로그램 모든 지도(티맵 · Leaflet)에 네이버 지도처럼 같은 도구 모음
//  지도 오른쪽 위 세로 도구: [+][−] 확대 · 축소 / 현재 위치 / 위성(지원하는 지도만) / 도로상황 / CCTV / 거리 / 로드뷰 / 전체
//  · 전부 꺼진 채 시작한다(켜 둔 것을 기억하지 않음 — 지도를 새로 열면 다시 꺼짐).
//  · 지도 종류마다 다른 부분은 "어댑터" 하나로 감싼다 — 티맵: trafficTmap.js(tmapToolsAdapter) · Leaflet: trafficLayer.jsx(leafletToolsAdapter)
//  · 도로상황 = 국가교통정보센터(ITS) 실시간 돌발(사고 · 공사 · 통제) — trafficCore.js 를 그대로 쓴다
//  · CCTV = 지도에 보이는 범위의 도로 CCTV 위치 → 누르면 실시간 영상(trafficCctv.jsx openCctv)
//  · 로드뷰 = 켜고 지도를 누르면 그 자리 로드뷰(roadview.jsx openRoadviewAt) · 끄면 지도 누르기가 원래대로
//
// 어댑터 모양
//  { el, zoomBy(d), getZoom(), panTo(lat, lng, zoom?), getBounds() → {north,south,east,west},
//    onClick(fn({lat,lng})) → off, onView(fn) → off, marker({lat,lng,html,w,h,ax,ay,title,onClick,z}) → { remove },
//    line([[lat,lng]...], {color,weight,dash}) → { remove }, satellite: null | (on) => void, resize(), guard?(el), setPick?(on) }
import { subscribeIncidents, getIncidentState, visibleIncidents, kindMeta, isLongWork, eventTitle, eventTimeText, prettyMessage, fetchCctvInBox, distKm } from "./trafficCore";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ─── 돌발(사고 · 공사 · 통제) 아이콘 · 설명 카드 ────────────────────────────────
export function incidentIconHtml(ev, big = false) {
  const m = kindMeta(ev);
  const s = big ? 34 : 28;
  return `<div style="width:${s}px;height:${s}px;border-radius:50%;background:#fff;border:3px solid ${m.color};box-shadow:0 3px 10px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font-size:${big ? 17 : 14}px;line-height:1;cursor:pointer;box-sizing:border-box">${m.icon}</div>`;
}
export function incidentPopupHtml(ev) {
  const m = kindMeta(ev);
  const pm = prettyMessage(ev.msg, ev.road);
  const when = [eventTimeText(ev), pm.org].filter(Boolean).join(" · ");
  const lanes = pm.lanes || (ev.lanes ? `${ev.lanes} 차단` : "");
  return `<div style="position:relative;min-width:230px;max-width:280px;background:#fff;border-radius:12px;padding:10px 12px;box-shadow:0 8px 24px rgba(0,0,0,.25);font-family:'Noto Sans KR',system-ui,sans-serif;">
<button type="button" data-kp-trf-close style="position:absolute;right:6px;top:4px;border:none;background:none;font-size:16px;cursor:pointer;color:#64748B">×</button>
<div><span style="font-size:11px;font-weight:900;color:#fff;background:${m.color};border-radius:6px;padding:2px 7px">${m.icon} ${esc(m.label)}</span>${isLongWork(ev) ? `<span style="margin-left:6px;font-size:10.5px;font-weight:800;color:#64748B">장기 공사</span>` : ""}</div>
<div style="margin-top:6px;font-size:14px;font-weight:900;color:#111827;line-height:1.35;padding-right:12px">${esc(pm.where || ev.road || eventTitle(ev))}</div>
${lanes ? `<div style="margin-top:2px;font-size:12px;font-weight:800;color:${m.color}">${esc(lanes)}</div>` : ""}
${pm.lines.slice(0, 4).map((l) => `<div style="margin-top:3px;font-size:12px;font-weight:600;color:#374151;line-height:1.45">· ${esc(l)}</div>`).join("")}
${when ? `<div style="margin-top:6px;font-size:11px;font-weight:700;color:#6B7280">${esc(when)}</div>` : ""}
<button type="button" data-kp-cctv="${esc(ev.id)}" style="margin-top:8px;width:100%;height:30px;border-radius:8px;border:none;background:#1B2B4B;color:#fff;font-size:12px;font-weight:800;cursor:pointer">📹 근처 CCTV 보기</button></div>`;
}
const CCTV_ICON = `<div style="width:26px;height:26px;border-radius:50%;background:#1B2B4B;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;cursor:pointer;box-sizing:border-box"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h12v10H3z"/><path d="M15 10l6-3v10l-6-3"/></svg></div>`;
const DOT = (c = "#1B2B4B") => `<div style="width:12px;height:12px;border-radius:50%;background:#fff;border:3px solid ${c};box-shadow:0 1px 4px rgba(0,0,0,.35);box-sizing:border-box"></div>`;
const ME = `<div style="position:relative;width:22px;height:22px"><span style="position:absolute;inset:-8px;border-radius:50%;background:rgba(37,99,235,.18)"></span><span style="position:absolute;inset:0;border-radius:50%;background:#2563EB;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)"></span></div>`;
const kmText = (km) => (km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(km < 10 ? 2 : 1)}km`);

// ─── 버튼 아이콘(선 하나 · 글자색 따라감) ─────────────────────────────────────
const svg = (d, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS = {
  zin: svg('<path d="M12 5v14M5 12h14"/>'),
  zout: svg('<path d="M5 12h14"/>'),
  locate: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  sat: svg('<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>'),
  traffic: svg('<rect x="8" y="2.5" width="8" height="19" rx="3"/><circle cx="12" cy="7" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="17" r="1.3"/>'),
  cctv: svg('<path d="M3 7h12v10H3z"/><path d="M15 10l6-3v10l-6-3"/>'),
  measure: svg('<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>'),
  roadview: svg('<circle cx="12" cy="5" r="2.2"/><path d="M9 21v-6l-2-1 1.5-5h7L17 14l-2 1v6"/>'),
  full: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  tools: svg('<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="8" cy="18" r="1.6"/>'),
  unfull: svg('<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>'),
};

let _styled = false;
export function ensureMapToolStyles() {
  if (_styled || typeof document === "undefined") return;
  _styled = true;
  const st = document.createElement("style");
  st.setAttribute("data-kp", "map-tools-style");
  st.textContent = `
.kp-mt{position:absolute;z-index:1000;display:flex;flex-direction:row-reverse;align-items:flex-start;gap:8px;pointer-events:none;font-family:'Noto Sans KR',system-ui,sans-serif}
.kp-mt-bar{display:flex;flex-direction:column;gap:6px;pointer-events:auto}
.kp-mt-grp{display:flex;flex-direction:column;background:#fff;border:1px solid #D5DDEA;border-radius:12px;box-shadow:0 4px 14px rgba(15,26,48,.16);overflow:hidden}
.kp-mt-b{all:unset;box-sizing:border-box;width:42px;min-height:38px;padding:5px 0 4px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;color:#1B2B4B;cursor:pointer;background:#fff;-webkit-tap-highlight-color:transparent}
.kp-mt-b + .kp-mt-b{border-top:1px solid #EEF2F8}
.kp-mt-b:hover{background:#F1F5FB}
.kp-mt-b.on{background:#1B2B4B;color:#fff}
.kp-mt-b.on:hover{background:#24365C}
.kp-mt-b.z{min-height:34px;padding:0}
.kp-mt-b .t{font-size:9.5px;font-weight:800;letter-spacing:-.02em;line-height:1.15;white-space:nowrap}
.kp-mt-b:focus-visible{outline:2px solid #4B6CB7;outline-offset:-2px}
.kp-mt-side{display:flex;flex-direction:column;align-items:flex-end;gap:6px;max-width:300px}
.kp-mt-chip{pointer-events:auto;display:inline-flex;align-items:center;gap:6px;min-height:30px;padding:5px 10px;border-radius:10px;background:rgba(15,26,48,.92);color:#fff;font-size:12px;font-weight:800;line-height:1.3;box-shadow:0 4px 14px rgba(15,26,48,.25)}
.kp-mt-chip .dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}
.kp-mt-chip button{all:unset;cursor:pointer;padding:2px 7px;border-radius:7px;background:rgba(255,255,255,.14);font-size:11px;font-weight:800;white-space:nowrap}
.kp-mt-chip button:hover{background:rgba(255,255,255,.26)}
.kp-mt-chip button.on{background:#8FB0F0;color:#0B1428}
.kp-mt-pop{pointer-events:auto}
.kp-mt-pick,.kp-mt-pick *{cursor:crosshair !important}
.kp-mt-pick .kp-mt *{cursor:pointer !important}
.kp-mt-fs{background:#E9EDF3}
.kp-mt.compact .kp-mt-b{width:34px;min-height:31px;padding:0}.kp-mt.compact .kp-mt-b .t{display:none}.kp-mt.compact .kp-mt-b svg{width:16px;height:16px}
.kp-mt-fold{display:none;pointer-events:auto}
.kp-mt.fold .kp-mt-fold{display:flex}.kp-mt.fold .kp-mt-bar{display:none}
.kp-mt.fold.open .kp-mt-bar{display:flex;flex-direction:row}.kp-mt.fold.open .kp-mt-grp{flex-direction:row}
.kp-mt.fold.open .kp-mt-bar .kp-mt-b + .kp-mt-b{border-top:0;border-left:1px solid #EEF2F8}
.kp-mt-fold .kp-mt-b.lit:not(.on){box-shadow:inset 0 0 0 2px #4B6CB7}
/* 🛰 지입차관리 어두운 화면(.fm-dark) — 어두운 바탕에 밝은 아이콘(어두운 화면 규칙이 바탕만 바꿔 아이콘이 안 보이던 것) */
.fm-dark .kp-mt-grp{background:#0E1A30 !important;border-color:#2A3F66 !important;box-shadow:0 4px 14px rgba(0,0,0,.45) !important}
.fm-dark .kp-mt-b{background:#0E1A30 !important;color:#E6EDF8 !important}
.fm-dark .kp-mt-b + .kp-mt-b{border-color:#1E2E4E !important}
.fm-dark .kp-mt-b:hover{background:#17284A !important}
.fm-dark .kp-mt-b.on{background:#3B63B0 !important;color:#fff !important}
@media (max-width:640px){.kp-mt-b{width:38px;min-height:36px}.kp-mt-b .t{font-size:9px}.kp-mt-side{max-width:210px}}
`;
  document.head.appendChild(st);
}

export const MAP_TOOLS_ALL = ["zoom", "locate", "maptype", "traffic", "cctv", "measure", "roadview", "fullscreen"];

/**
 * 지도 도구 붙이기. 같은 칸에 두 번 붙이지 않는다.
 * opts: { tools: MAP_TOOLS_ALL 일부, position: { right, top, bottom, left }, highlight: Set(돌발 id), fullscreenEl }
 * 반환: { destroy, setOptions({ highlight }) }
 */
export function createMapTools(ad, opts = {}) {
  const el = ad?.el;
  if (!el || typeof document === "undefined") return { destroy() {}, setOptions() {} };
  ensureMapToolStyles();
  if (getComputedStyle(el).position === "static") el.style.position = "relative";
  const tools = new Set(opts.tools || MAP_TOOLS_ALL);
  if (!ad.satellite) tools.delete("maptype");
  if (!(document.fullscreenEnabled || el.requestFullscreen)) tools.delete("fullscreen");
  if (typeof navigator === "undefined" || !navigator.geolocation) tools.delete("locate");
  let highlight = opts.highlight || null;
  let dead = false;

  const root = document.createElement("div");
  root.className = "kp-mt";
  root.setAttribute("data-kp", "map-tools");
  const pos = { right: 10, top: 10, ...(opts.position || {}) };
  Object.entries(pos).forEach(([k, v]) => { root.style[k] = typeof v === "number" ? `${v}px` : v; });
  const bar = document.createElement("div"); bar.className = "kp-mt-bar";
  const side = document.createElement("div"); side.className = "kp-mt-side";
  // 지도 칸이 낮아 세로 도구가 다 안 들어가면 [도구] 버튼 하나로 접는다(누르면 옆으로 펼침) — 지도 위 다른 글 · 카드를 가리지 않게
  const foldG = document.createElement("div"); foldG.className = "kp-mt-grp kp-mt-fold";
  root.appendChild(foldG); root.appendChild(bar); root.appendChild(side);
  // 도구를 눌러도 지도가 끌리거나 지도 클릭으로 잡히지 않게
  ["mousedown", "pointerdown", "touchstart", "dblclick", "wheel", "click", "contextmenu"].forEach((t) => root.addEventListener(t, (e) => e.stopPropagation(), { passive: t === "touchstart" || t === "wheel" }));
  try { ad.guard?.(root); } catch { /* 무시 */ }
  el.appendChild(root);

  const st = { traffic: false, longWork: false, cctv: false, sat: false, measure: false, roadview: false, full: false };
  const chips = {};
  const setChip = (name, html, onBind) => {
    let c = chips[name];
    if (!html) { if (c) { c.remove(); delete chips[name]; } return; }
    if (!c) { c = document.createElement("div"); c.className = "kp-mt-chip"; c.setAttribute("data-kp-chip", name); chips[name] = c; side.appendChild(c); }
    c.innerHTML = html;
    onBind?.(c);
  };
  const btns = {};
  const mkGroup = () => { const g = document.createElement("div"); g.className = "kp-mt-grp"; bar.appendChild(g); return g; };
  const mkBtn = (g, key, icon, label, title, onClick, extra = "") => {
    const b = document.createElement("button");
    b.type = "button"; b.tabIndex = -1;
    b.className = `kp-mt-b ${extra}`;
    b.setAttribute("data-kp-tool", key);
    b.title = title; b.setAttribute("aria-label", title);
    b.innerHTML = `${icon}${label ? `<span class="t">${label}</span>` : ""}`;
    b.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
    g.appendChild(b);
    btns[key] = { b, title };
    return b;
  };
  const setOn = (key, on, titleOn) => {
    const x = btns[key]; if (!x) return;
    x.b.classList.toggle("on", !!on);
    x.b.setAttribute("aria-pressed", on ? "true" : "false");
    x.b.title = on && titleOn ? titleOn : x.title;
    if (key !== "fold" && btns.fold) litFold();
  };

  const foldBtn = mkBtn(foldG, "fold", ICONS.tools, "도구", "지도 도구를 펼칩니다", () => {
    const open = !root.classList.contains("open");
    root.classList.toggle("open", open);
    setOn("fold", open, "지도 도구를 접습니다");
  });
  // 접힌 상태에서 켜 둔 도구가 있으면 [도구] 버튼 테두리로 알린다
  function litFold() { foldBtn.classList.toggle("lit", !!(st.traffic || st.cctv || st.sat || st.measure || st.roadview)); }

  // ── 레이어 공용: 그린 것 지우기 ──
  const clearList = (arr) => { arr.forEach((m) => { try { m.remove(); } catch { /* 무시 */ } }); arr.length = 0; };

  // ── ① 확대 · 축소 ──
  if (tools.has("zoom")) {
    const g = mkGroup();
    mkBtn(g, "zoom-in", ICONS.zin, "", "지도를 확대합니다", () => ad.zoomBy(1), "z");
    mkBtn(g, "zoom-out", ICONS.zout, "", "지도를 축소합니다", () => ad.zoomBy(-1), "z");
  }
  const g2 = mkGroup();

  // ── ② 현재 위치 ──
  let meMk = null;
  if (tools.has("locate")) {
    mkBtn(g2, "locate", ICONS.locate, "내 위치", "현재 위치로 이동합니다", () => {
      setChip("locate", `<span class="dot" style="background:#2563EB"></span>현재 위치를 확인하는 중입니다`);
      navigator.geolocation.getCurrentPosition((p) => {
        if (dead) return;
        const { latitude: lat, longitude: lng } = p.coords;
        try { meMk?.remove(); } catch { /* 무시 */ }
        meMk = ad.marker({ lat, lng, html: ME, w: 22, h: 22, ax: 11, ay: 11, title: "현재 위치", z: 900 });
        ad.panTo(lat, lng, Math.max(ad.getZoom() || 0, 14));
        setChip("locate", "");
      }, () => {
        if (dead) return;
        setChip("locate", `<span class="dot" style="background:#F59E0B"></span>현재 위치를 확인할 수 없습니다<button type="button" data-x>닫기</button>`, (c) => c.querySelector("[data-x]").onclick = () => setChip("locate", ""));
      }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
    });
  }

  // ── ③ 위성 ──
  if (tools.has("maptype")) {
    mkBtn(g2, "maptype", ICONS.sat, "위성", "위성 지도로 전환합니다", () => {
      st.sat = !st.sat;
      try { ad.satellite(st.sat); } catch { st.sat = false; }
      setOn("maptype", st.sat, "일반 지도로 전환합니다");
    });
  }

  // ── ④ 도로상황(ITS 돌발) ──
  const trfMarkers = [];
  let unInc = null, popEl = null;
  const byId = new Map();
  const closePop = () => { if (popEl) { popEl.remove(); popEl = null; } };
  const showPop = (ev) => {
    closePop();
    popEl = document.createElement("div");
    popEl.className = "kp-mt-pop";
    popEl.setAttribute("data-kp", "traffic-popup");
    popEl.innerHTML = incidentPopupHtml(ev);
    popEl.addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.target.closest("[data-kp-trf-close]")) { closePop(); return; }
      if (e.target.closest("[data-kp-cctv]")) import("./trafficCctv").then((m) => m.openCctv(ev));
    });
    side.appendChild(popEl);
  };
  const renderTraffic = () => {
    if (dead) return;
    clearList(trfMarkers); byId.clear();
    if (!st.traffic) { setChip("traffic", ""); closePop(); return; }
    const s = getIncidentState();
    const list = visibleIncidents(s.items, ad.getBounds(), ad.getZoom(), { longWork: st.longWork });
    for (const ev of list) {
      byId.set(ev.id, ev);
      const big = !!(highlight && highlight.has && highlight.has(ev.id));
      try {
        trfMarkers.push(ad.marker({ lat: ev.lat, lng: ev.lng, html: incidentIconHtml(ev, big), w: big ? 34 : 28, h: big ? 34 : 28, ax: big ? 17 : 14, ay: big ? 17 : 14, title: eventTitle(ev), z: ev.kind === "accident" || ev.blocked ? 700 : 600, onClick: () => showPop(ev) }));
      } catch { /* 아이콘 하나 실패해도 계속 */ }
    }
    const msg = {
      "no-key": ["#F59E0B", "도로상황 연결 전입니다(ITS 인증키 필요)"],
      unavailable: ["#94A3B8", "이 화면에서는 도로상황을 받을 수 없습니다"],
      error: ["#F59E0B", "도로상황을 받지 못했습니다. 잠시 후 다시 받습니다"],
      loading: ["#94A3B8", "도로상황을 불러오는 중입니다"],
      idle: ["#94A3B8", "도로상황을 불러오는 중입니다"],
    }[s.status];
    if (msg) setChip("traffic", `<span class="dot" style="background:${msg[0]}"></span>${msg[1]}`);
    else setChip("traffic", `<span class="dot" style="background:#EF4444"></span>도로상황 ${list.length}건<button type="button" data-lw class="${st.longWork ? "on" : ""}" title="${st.longWork ? "장기 공사를 숨깁니다" : "몇 달째 이어지는 부분통제 공사도 표시합니다"}">장기 공사 ${st.longWork ? "숨기기" : "보기"}</button>`,
      (c) => { const b = c.querySelector("[data-lw]"); if (b) b.onclick = (e) => { e.stopPropagation(); st.longWork = !st.longWork; renderTraffic(); }; });
  };
  if (tools.has("traffic")) {
    mkBtn(g2, "traffic", ICONS.traffic, "도로상황", "실시간 도로상황(사고 · 공사 · 통제)을 표시합니다", () => {
      st.traffic = !st.traffic;
      setOn("traffic", st.traffic, "도로상황 표시를 끕니다");
      if (st.traffic && !unInc) unInc = subscribeIncidents(renderTraffic);
      if (!st.traffic && unInc) { unInc(); unInc = null; }
      renderTraffic();
    });
  }

  // ── ⑤ CCTV ──
  const camMarkers = [];
  let camSeq = 0, camTimer = null;
  const renderCctv = async () => {
    if (dead) return;
    const seq = ++camSeq;
    if (!st.cctv) { clearList(camMarkers); setChip("cctv", ""); return; }
    const b = ad.getBounds();
    if (!camMarkers.length) setChip("cctv", `<span class="dot" style="background:#94A3B8"></span>CCTV 위치를 불러오는 중입니다`);
    let v;
    try { v = await fetchCctvInBox(b); } catch { v = { ok: false, reason: "error", items: [] }; }
    if (dead || seq !== camSeq || !st.cctv) return;
    clearList(camMarkers);
    if (!v.ok) {
      const m = {
        "too-wide": ["#94A3B8", "지도를 더 확대하면 CCTV가 표시됩니다"],
        "no-key": ["#F59E0B", "CCTV 연결 전입니다(ITS 인증키 필요)"],
        unavailable: ["#94A3B8", "이 화면에서는 CCTV를 받을 수 없습니다"],
      }[v.reason] || ["#F59E0B", "CCTV 위치를 받지 못했습니다"];
      setChip("cctv", `<span class="dot" style="background:${m[0]}"></span>${m[1]}`);
      return;
    }
    for (const c of v.items) {
      try {
        camMarkers.push(ad.marker({ lat: c.lat, lng: c.lng, html: CCTV_ICON, w: 26, h: 26, ax: 13, ay: 13, title: `CCTV · ${c.name}`, z: 650,
          onClick: () => import("./trafficCctv").then((m) => m.openCctv({ id: `cctv-${c.id}`, lat: c.lat, lng: c.lng, cctv: c })) }));
      } catch { /* 계속 */ }
    }
    setChip("cctv", `<span class="dot" style="background:#8FB0F0"></span>CCTV ${v.items.length}대 · 아이콘을 누르면 영상을 봅니다`);
  };
  if (tools.has("cctv")) {
    mkBtn(g2, "cctv", ICONS.cctv, "CCTV", "도로 CCTV 위치를 표시합니다(누르면 실시간 영상)", () => {
      st.cctv = !st.cctv;
      setOn("cctv", st.cctv, "CCTV 표시를 끕니다");
      renderCctv();
    });
  }

  // ── ⑥ 거리 재기 · ⑦ 로드뷰 (지도 누르기를 쓰는 도구 — 하나만 켜진다) ──
  const mPts = [], mDraw = [];
  const renderMeasure = () => {
    clearList(mDraw);
    if (!st.measure) { setChip("measure", ""); return; }
    let km = 0;
    for (let i = 1; i < mPts.length; i++) km += distKm(mPts[i - 1][0], mPts[i - 1][1], mPts[i][0], mPts[i][1]);
    if (mPts.length >= 2) {
      try { mDraw.push(ad.line(mPts, { color: "#fff", weight: 7 })); } catch { /* 무시 */ }
      try { mDraw.push(ad.line(mPts, { color: "#1B2B4B", weight: 4, dash: true })); } catch { /* 무시 */ }
    }
    mPts.forEach(([lat, lng], i) => {
      try { mDraw.push(ad.marker({ lat, lng, html: DOT(i === 0 ? "#2D4C82" : "#1B2B4B"), w: 12, h: 12, ax: 6, ay: 6, z: 800 })); } catch { /* 무시 */ }
    });
    if (mPts.length >= 2) {
      const [lat, lng] = mPts[mPts.length - 1];
      const html = `<div style="transform:translate(10px,-50%);white-space:nowrap;padding:3px 8px;border-radius:8px;background:#1B2B4B;color:#fff;font:800 12px 'Noto Sans KR',system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.3)">${kmText(km)}</div>`;
      try { mDraw.push(ad.marker({ lat, lng, html, w: 1, h: 1, ax: 0, ay: 0, z: 850 })); } catch { /* 무시 */ }
    }
    setChip("measure", mPts.length < 2
      ? `<span class="dot" style="background:#8FB0F0"></span>${mPts.length ? "다음 지점을 누릅니다" : "지도에서 시작 지점을 누릅니다"}`
      : `<span class="dot" style="background:#8FB0F0"></span>직선거리 <b data-km>${kmText(km)}</b><button type="button" data-undo>되돌리기</button><button type="button" data-clear>지우기</button>`,
    (c) => {
      const u = c.querySelector("[data-undo]"); if (u) u.onclick = (e) => { e.stopPropagation(); mPts.pop(); renderMeasure(); };
      const x = c.querySelector("[data-clear]"); if (x) x.onclick = (e) => { e.stopPropagation(); mPts.length = 0; renderMeasure(); };
    });
  };
  const syncPick = () => {
    const on = st.measure || st.roadview;
    el.classList.toggle("kp-mt-pick", on);
    try { ad.setPick?.(on); } catch { /* 무시 */ }
    setChip("roadview", st.roadview ? `<span class="dot" style="background:#8FB0F0"></span>지도에서 로드뷰를 볼 곳을 누릅니다` : "");
  };
  const offClick = ad.onClick(({ lat, lng }) => {
    if (dead) return;
    if (st.measure) { mPts.push([lat, lng]); renderMeasure(); return; }
    if (st.roadview) import("./roadview.jsx").then((m) => m.openRoadviewAt(lat, lng));
  });
  if (tools.has("measure")) {
    mkBtn(g2, "measure", ICONS.measure, "거리", "지도를 눌러 직선거리를 잽니다", () => {
      st.measure = !st.measure;
      if (st.measure && st.roadview) { st.roadview = false; setOn("roadview", false); }
      if (!st.measure) mPts.length = 0;
      setOn("measure", st.measure, "거리 재기를 끝냅니다");
      syncPick(); renderMeasure();
    });
  }
  if (tools.has("roadview")) {
    mkBtn(g2, "roadview", ICONS.roadview, "로드뷰", "지도를 누른 곳의 로드뷰(거리 사진)를 봅니다", () => {
      st.roadview = !st.roadview;
      if (st.roadview && st.measure) { st.measure = false; mPts.length = 0; setOn("measure", false); renderMeasure(); }
      setOn("roadview", st.roadview, "로드뷰 보기를 끝냅니다");
      syncPick();
    });
  }

  // ── ⑧ 전체화면 ──
  const fsEl = opts.fullscreenEl || el;
  const onFs = () => {
    st.full = document.fullscreenElement === fsEl;
    fsEl.classList.toggle("kp-mt-fs", st.full);
    const x = btns.fullscreen;
    if (x) { setOn("fullscreen", st.full, "전체화면을 끝냅니다"); x.b.innerHTML = `${st.full ? ICONS.unfull : ICONS.full}<span class="t">${st.full ? "작게" : "전체"}</span>`; }
    [60, 300].forEach((ms) => setTimeout(() => { try { ad.resize(); } catch { /* 무시 */ } }, ms));
  };
  if (tools.has("fullscreen")) {
    mkBtn(g2, "fullscreen", ICONS.full, "전체", "지도를 전체화면으로 봅니다", () => {
      try {
        if (document.fullscreenElement === fsEl) document.exitFullscreen();
        else fsEl.requestFullscreen?.();
      } catch { /* 무시 */ }
    });
    document.addEventListener("fullscreenchange", onFs);
  }
  if (!g2.children.length) g2.remove();

  // 지도를 움직이면 도로상황 · CCTV 다시
  const offView = ad.onView(() => {
    if (dead) return;
    if (st.traffic) renderTraffic();
    if (st.cctv) { clearTimeout(camTimer); camTimer = setTimeout(renderCctv, 350); }
  });

  // 지도 칸이 화면에서 사라지면 스스로 정리
  // 지도 칸이 낮으면(약 460px 미만) 글자 없이 아이콘만 — 도구가 지도 높이를 넘지 않게(글자는 마우스를 올리면 보임)
  //  그래도 세로로 다 안 들어가면(지도가 아주 낮을 때) 위쪽에 가로 한 줄로 눕힌다
  const fit = () => {
    const h = el.clientHeight; if (!(h > 0)) return;
    const wasFold = root.classList.contains("fold");
    root.classList.remove("fold");
    root.classList.toggle("compact", h < 460);
    if (root.offsetTop + bar.offsetHeight + 6 > h) { root.classList.add("fold", "compact"); }
    else if (wasFold) { root.classList.remove("open"); setOn("fold", false); }
    litFold();
  };
  fit();
  const watch = setInterval(() => { if (!root.isConnected || !el.isConnected) { destroy(); return; } fit(); }, 1000);
  function destroy() {
    if (dead) return;
    dead = true;
    clearInterval(watch); clearTimeout(camTimer);
    if (unInc) { unInc(); unInc = null; }
    clearList(trfMarkers); clearList(camMarkers); clearList(mDraw);
    try { meMk?.remove(); } catch { /* 무시 */ }
    try { offClick?.(); } catch { /* 무시 */ }
    try { offView?.(); } catch { /* 무시 */ }
    try { ad.setPick?.(false); } catch { /* 무시 */ }
    document.removeEventListener("fullscreenchange", onFs);
    el.classList.remove("kp-mt-pick");
    if (root.parentNode) root.parentNode.removeChild(root);
  }
  return {
    destroy,
    root,
    setOptions(o = {}) { if ("highlight" in o) { highlight = o.highlight; if (st.traffic) renderTraffic(); } },
  };
}
