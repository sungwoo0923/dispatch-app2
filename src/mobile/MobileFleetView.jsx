// src/mobile/MobileFleetView.jsx — 지입차량 관제 (모바일)
import { FLEET_DARK_CSS } from "../fleetDarkTheme";
import { startFleetDarkGuard } from "../fleetDarkGuard";
import { useFleetLook, FleetLookSwitch } from "../fleetLook";
import DriverDayReplay from "../DriverDayReplay"; // 🛰 2026-11-26 다크 지킴이
import { makeTruckIcon, truckColor, headingFor, pathHeading, TRUCK_CSS } from "../fleetTruck"; // 🚚 2026-11-25 관제 지도 = 관제실 다크 · 위에서 본 트럭
import { isFleetGrade } from "../fleetGradesCore"; // 🚛 지입차 구분 한 곳
import { subscribeUsersLive } from "../usersLive"; // ⭐ 2026-11-02 속도 — 직원 명부 구독 공유
import React, { useEffect, useState, useMemo, useCallback, useRef } from "react";
import "leaflet/dist/leaflet.css";
import { db, auth } from "../firebase";
import {
  collection, onSnapshot, query, where, orderBy, limit, doc, updateDoc,
} from "firebase/firestore";
import {
  MapContainer, TileLayer, Marker, Popup, Polyline, CircleMarker, useMap,
} from "react-leaflet";
import L from "leaflet";
import { getDrivingRoute, geocodeAddress, haversineKm } from "../tmapFareCalc";
import { ShortAddr, DropEtaText, RemainText, RemainEtaText, FleetStepper, pickCurrentOrder, sortActiveOrders, computeFleetPhase, useFleetPhaseGeo, FLEET_PHASE_FILTERS, FLEET_PHASE_COLORS, isPickupVisited } from "../fleetGeo";
import { LeafletTrack, MapLegend } from "../mapLeaflet";
import { modificationStatus } from "../orderChange";
import VehicleCarePanel from "../VehicleCarePanel";
import { careSummary, vehicleDefaults } from "../vehicleCare";
import CustomDatePicker from "../CustomDatePicker"; // 📅 2026-11-07 날짜는 프로그램 달력으로
import MobileSelect from "./MobileSelect"; // 📱 2026-11-10 상태 필터 — 버튼 10개 대신 드롭다운
import { TrafficOverlay } from "../trafficLayer"; // 🚦 2026-11-22 교통 돌발상황(ITS)
import { ClientTag, LocHealthTag, locHealthOf, locFixStateOf } from "../driverClient"; // 📱 2026-11-26 기사앱 · 웹 구분 · 📍 위치 상태
import { sendLocFixRequest } from "../locFixSend"; // 📍 2026-11-26 [위치 설정 요청]

const NAVY = "#1B2B4B";
// 전화번호 하이픈 자동 포맷 (DispatchApp.jsx formatPhone과 동일 규칙)
function formatPhone(phone) {
  const p = String(phone ?? "").replace(/[^\d]/g, "");
  if (p.length === 11) return `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}`;
  if (p.length === 10) return `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`;
  return p;
}
const STATUS_COLORS = {
  운송중: "#1B2B4B", 출근: "#2D4C82", 상차중: "#4B6CB7",
  하차중: "#2D4C82", 대기: "#7A879C", 휴식: "#9AA9C3",
  퇴근: "#3A4A66", 복귀중: "#4B6CB7", 휴차: "#3A4A66",
};
const STATUS_ORDER = ["운송중", "상차중", "하차중", "복귀중", "출근", "대기", "휴식", "퇴근"];

// KPI 카드용 단색 라인 아이콘(path만) — 헤더의 알림벨/새로고침과 같은 톤.
// <svg stroke={accent}> 안에 그대로 끼워 쓴다.
const KPI_ICONS = {
  truck: <><rect x="1" y="5" width="14" height="10" rx="1.5" /><path d="M15 9h4l3 3v3h-7z" /><circle cx="6" cy="18" r="1.8" /><circle cx="18" cy="18" r="1.8" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" /></>,
  route: <><circle cx="6" cy="6" r="2.2" /><circle cx="18" cy="18" r="2.2" /><path d="M6 8.2V14a3 3 0 0 0 3 3h3a3 3 0 0 1 3 3v-2" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.5 2.5L16 9.5" /></>,
};

function resolveTs(ts) {
  if (!ts) return null;
  if (ts.toDate) return ts.toDate();
  if (ts.seconds) return new Date(ts.seconds * 1000);
  if (typeof ts === "number") return new Date(ts);
  return null;
}

function timeAgo(ts) {
  const d = resolveTs(ts);
  if (!d) return "-";
  const s = Math.floor((Date.now() - d.getTime()) / 1000);
  if (s < 30) return "방금";
  if (s < 60) return `${s}초 전`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}

function formatDateTime(ts) {
  const d = resolveTs(ts);
  if (!d) return "--";
  return `${String(d.getMonth()+1).padStart(2,"0")}.${String(d.getDate()).padStart(2,"0")} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
}

function statusPriority(d) {
  const bonus = d.active ? 0 : 1000;
  const idx = STATUS_ORDER.indexOf(d.상태);
  return bonus + (idx === -1 ? 999 : idx);
}

// ─── 요일 유틸 (PC 지입차관리와 동일) ──────────────────────────────────────────
const WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"];
function weekdayKoOf(dateStr) {
  const d = new Date(`${dateStr}T12:00:00+09:00`);
  return WEEKDAYS_KO[d.getDay()] || "";
}
function nowKstMinutes() {
  const d = new Date(Date.now() + 9 * 3600000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}
function parseTimeToMin(t) {
  const m = String(t || "").match(/(\d{1,2}):(\d{2})/);
  return m ? (+m[1]) * 60 + (+m[2]) : null;
}
function computeOrderProgress(order, selectedDate, todayStr) {
  if (selectedDate < todayStr) return "done";
  if (selectedDate > todayStr) return "scheduled";
  const nowMin = nowKstMinutes();
  const pickMin = parseTimeToMin(order.상차시간);
  const dropMin = parseTimeToMin(order.하차시간);
  const sameDay = !order.하차일 || order.하차일 === order.상차일;
  if (sameDay && dropMin != null && nowMin >= dropMin) return "done";
  if (pickMin != null && nowMin < pickMin) return "scheduled";
  return "progress";
}
// PC 지입차관리(FleetManagement.jsx)의 driverDispatchStatus 포팅 — ⭐ 사용자 피드백:
// 이미 오더를 수락해 운송중인 기사님이 카드엔 GPS/출퇴근 로그만 반영된 "출근"으로만
// 보여서, 기사확인상태(지입 기사 오더수락 플로우: 대기/수락/완료/거절)를 우선
// 반영하도록 맞춘다. 기사확인상태 플로우가 없는 일반 오더만 시간 기반 추정으로 폴백.
function driverDispatchStatus(orders, todayStr, driver) {
  if (driver?.상태 === "휴차") {
    return { label: "휴차", dot: "#3A4A66", bg: "#E3E8F0", color: "#3A4A66" };
  }
  if (!orders.length) return { label: "배차대기", dot: "#4B6CB7", bg: "#EEF3FB", color: "#1B2B4B" };
  const checkStates = orders.map(r => r.기사확인상태).filter(Boolean);
  if (checkStates.includes("수락")) return { label: "운송중", dot: "#2D4C82", bg: "#EEF3FB", color: "#1B2B4B" };
  if (checkStates.includes("대기")) return { label: "오더확인중", dot: "#4B6CB7", bg: "#EEF3FB", color: "#1B2B4B" };
  if (checkStates.length > 0 && checkStates.every(s => s === "완료" || s === "거절")) {
    return { label: "배차대기", dot: "#4B6CB7", bg: "#EEF3FB", color: "#1B2B4B" };
  }
  const progs = orders.map(r => computeOrderProgress(r, r.상차일, todayStr));
  if (progs.includes("progress")) return { label: "운송중", dot: "#2D4C82", bg: "#EEF3FB", color: "#1B2B4B" };
  if (progs.every(p => p === "done")) return { label: "배차완료", dot: "#1B2B4B", bg: "#EEF3FB", color: "#0F1A30" };
  return { label: "배차예정", dot: "#7A879C", bg: "#eef1f6", color: "#3A4A66" };
}

// ⭐ 사용자 요청 — 기사카드 오더목록의 개별 오더 상태를 운행중/운행완료/관리자취소/
// 기사거절 네 가지로만 보여준다. HandoverFareReport.jsx의 CANCELED_STATUSES와 동일.
const FM_CANCELED_STATUSES_MOBILE = ["취소", "배차취소", "오더취소", "취소됨"];
// ⭐ 사용자 요청 — 모바일 지입차관리 목록/지도에서 기사 현재 속도 표시.
// 마지막 위치 수신이 3분 넘게 지났으면 속도값을 믿을 수 없어 표시하지 않는다.
function SpeedBadge({ d, size = 12 }) {
  const t = d?.updatedAt;
  const ms = t?.toMillis ? t.toMillis() : (t?.seconds ? t.seconds * 1000 : null);
  if (!ms || Date.now() - ms > 3 * 60000) return null;
  const v = Math.round(d.speed || 0);
  const moving = v >= 3;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: size, fontWeight: 800, color: !moving ? "#5B6B85" : v > 80 ? "#0F1A30" : "#1B2B4B", whiteSpace: "nowrap" }}>
      {moving ? `${v} km/h` : "정차"}
    </span>
  );
}

// ⭐ 관리자가 수정한 오더를 기사님이 확인했는지 표시(PC 노선관리와 동일)
function ModBadge({ order }) {
  const ms = modificationStatus(order);
  if (!ms) return null;
  if (ms.kind === "pending") {
    return (
      <span title={`수정 항목: ${ms.labels.join(", ")}`} style={{ fontSize: 14, fontWeight: 800, color: "#0F1A30", border: "1px solid #C9D6EE", background: "#F5F8FD", borderRadius: 6, padding: "1px 6px", whiteSpace: "nowrap" }}>
        수정 미확인
      </span>
    );
  }
  // ⭐ 사용자 요청 — 수정 확인 완료 시 "기사 확인 HH:MM" 배지는 표시하지 않는다(타임라인에서 확인)
  return null;
}

// currentId — 지금 진행중인(먼저 수락한) 오더 id. 수락했지만 앞 오더가 아직 안 끝난 오더는 "운송대기".
function mobileOrderStatusMeta(r, currentId) {
  if (FM_CANCELED_STATUSES_MOBILE.includes(r.상태) || r.배차상태 === "배차취소") {
    return { label: "관리자취소", bg: "#EEF3FB", color: "#0F1A30" };
  }
  if (r.기사확인상태 === "거절") return { label: "기사거절", bg: "#EEF3FB", color: "#0F1A30" };
  if (r.기사확인상태 === "완료") return { label: "운행완료", bg: "#EEF3FB", color: "#0F1A30" };
  if (r.기사확인상태 === "대기") return { label: "확인대기", bg: "#EEF3FB", color: "#1B2B4B" };
  if (r.기사확인상태 === "수락" && currentId != null && (r._id ?? r.id) !== currentId) {
    return { label: "운송대기", bg: "#eef1f6", color: "#475569" };
  }
  return { label: "운행중", bg: "#EEF3FB", color: "#1B2B4B" };
}

// ⭐ 사용자 요청 — 기사 1명에게 오더가 여러 건이면 진행중 → 진행예정 → 완료 순으로
// 좌우 슬라이드(또는 탭/화살표)로 넘겨 본다(기사앱에서 오더를 넘겨보는 것과 같은 방식).
function orderSlideList(orders) {
  const live = (orders || []).filter(r => !(FM_CANCELED_STATUSES_MOBILE.includes(r.상태) || r.배차상태 === "배차취소") && r.기사확인상태 !== "거절");
  const accepted = sortActiveOrders(live);
  const byTime = (a, b) => `${a.상차일 || ""} ${a.상차시간 || ""}`.localeCompare(`${b.상차일 || ""} ${b.상차시간 || ""}`);
  const waiting = live.filter(r => r.기사확인상태 === "대기").sort(byTime);
  const plain = live.filter(r => !r.기사확인상태).sort(byTime);
  const done = live.filter(r => r.기사확인상태 === "완료").sort(byTime);
  const cur = accepted[0] || null;
  return [
    ...accepted.map((r, i) => ({ r, kind: i === 0 ? "current" : "next" })),
    ...waiting.map(r => ({ r, kind: "next" })),
    ...plain.map(r => ({ r, kind: cur ? "next" : "current" })),
    ...done.map(r => ({ r, kind: "done" })),
  ];
}
const SLIDE_KIND_META = {
  current: { label: "진행중", bg: NAVY, color: "#fff" },
  next: { label: "진행예정", bg: "#eef1f6", color: NAVY },
  done: { label: "운송완료", bg: "#EEF3FB", color: "#0F1A30" },
};

function OrderSlider({ orders, renderOrder }) {
  const list = useMemo(() => orderSlideList(orders), [orders]);
  const [idx, setIdx] = useState(0);
  const trackRef = useRef(null);
  const n = list.length;
  const safeIdx = Math.min(idx, Math.max(0, n - 1));
  const go = (i) => {
    const t = Math.max(0, Math.min(n - 1, i));
    setIdx(t);
    const el = trackRef.current;
    if (el) el.scrollTo({ left: t * el.clientWidth, behavior: "smooth" });
  };
  const onScroll = () => {
    const el = trackRef.current;
    if (!el || !el.clientWidth) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== idx) setIdx(i);
  };
  if (!n) return null;
  const curCount = list.filter(x => x.kind === "current").length;
  const nextCount = list.filter(x => x.kind === "next").length;
  const doneCount = list.filter(x => x.kind === "done").length;
  const firstOf = (k) => list.findIndex(x => x.kind === k);
  return (
    <div style={{ marginBottom: 8 }}>
      {n > 1 && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 7, minWidth: 0 }}>
          <div className="no-scrollbar" style={{ display: "flex", gap: 5, overflowX: "auto", minWidth: 0, flex: 1, scrollbarWidth: "none" }}>
          {[["current", "진행중", curCount], ["next", "진행예정", nextCount], ["done", "완료", doneCount]].filter(([, , c]) => c > 0).map(([k, l, c]) => {
            const on = list[safeIdx]?.kind === k;
            return (
              <button key={k} onClick={() => go(firstOf(k))}
                style={{ height: 28, padding: "0 10px", borderRadius: 99, border: "1px solid " + (on ? NAVY : "#d7deea"), background: on ? NAVY : "#fff", color: on ? "#fff" : NAVY, fontSize: 14, fontWeight: 800, cursor: "pointer", flexShrink: 0 }}>
                {l} {c}
              </button>
            );
          })}
          </div>
          <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
            <button onClick={() => go(safeIdx - 1)} disabled={safeIdx === 0}
              style={{ width: 28, height: 28, borderRadius: 8, border: "1px solid #E3E8F0", background: "#fff", color: safeIdx === 0 ? "#DCE3EE" : NAVY, fontSize: 15, fontWeight: 900, cursor: "pointer" }}>‹</button>
            <span style={{ fontSize: 14, fontWeight: 800, color: "#475569", minWidth: 30, textAlign: "center" }}>{safeIdx + 1}/{n}</span>
            <button onClick={() => go(safeIdx + 1)} disabled={safeIdx === n - 1}
              style={{ width: 28, height: 28, borderRadius: 8, border: "1px solid #E3E8F0", background: "#fff", color: safeIdx === n - 1 ? "#DCE3EE" : NAVY, fontSize: 15, fontWeight: 900, cursor: "pointer" }}>›</button>
          </span>
        </div>
      )}
      <div ref={trackRef} onScroll={onScroll}
        className="no-scrollbar" style={{ display: "flex", overflowX: n > 1 ? "auto" : "hidden", scrollSnapType: "x mandatory", WebkitOverflowScrolling: "touch", scrollbarWidth: "none", borderRadius: 9 }}>
        {list.map(({ r, kind }, i) => (
          <div key={r._id || r.id || i} style={{ flex: "0 0 100%", minWidth: 0, scrollSnapAlign: "start" }}>
            {renderOrder(r, kind, SLIDE_KIND_META[kind])}
          </div>
        ))}
      </div>
      {n > 1 && (
        <div style={{ display: "flex", justifyContent: "center", gap: 5, marginTop: 7 }}>
          {list.map((x, i) => (
            <span key={i} onClick={() => go(i)} style={{ width: i === safeIdx ? 16 : 6, height: 6, borderRadius: 99, background: i === safeIdx ? NAVY : "#cbd5e1", transition: "all .2s", cursor: "pointer" }} />
          ))}
        </div>
      )}
    </div>
  );
}
// ─── 이동거리/예상시간 뱃지 (PC RouteDistanceBadge 포팅, 모바일 폭에 맞춰 축소) ───
// ⭐ 버그수정 — PC와 동일하게 직선거리*1.25 근사치 대신 실제 도로경로 API
// (getDrivingRoute)로 통일 — 강/산업단지 우회 구간에서 거리가 너무 짧게
// 나오던 문제 수정.
const _routeDistCache = new Map();
let _routeDistQueue = [];
let _routeDistProcessing = false;
function enqueueRouteDist(fromAddr, toAddr, cb) {
  const key = `${fromAddr}→${toAddr}`;
  if (_routeDistCache.has(key)) { cb(_routeDistCache.get(key)); return; }
  _routeDistQueue.push({ fromAddr, toAddr, key, cb });
  _processRouteDistQueue();
}
async function _processRouteDistQueue() {
  if (_routeDistProcessing || _routeDistQueue.length === 0) return;
  _routeDistProcessing = true;
  const { fromAddr, toAddr, key, cb } = _routeDistQueue.shift();
  try {
    const result = await getDrivingRoute(fromAddr, toAddr);
    _routeDistCache.set(key, result);
    cb(result);
  } catch {
    cb(null);
  }
  await new Promise(r => setTimeout(r, 350));
  _routeDistProcessing = false;
  _processRouteDistQueue();
}
// 이름표 + 값 한 칸 (렌더 함수 밖에 둬야 안의 거리/시간 컴포넌트가 매번 새로 만들어지지 않는다)
function InfoCell({ label, children, span }) {
  return (
    <div style={{ gridColumn: span ? "1 / -1" : undefined, minWidth: 0 }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: "#5B6B85", marginBottom: 1 }}>{label}</div>
      <div style={{ fontSize: 14, fontWeight: 800, color: "#0F1A30", wordBreak: "break-word" }}>{children}</div>
    </div>
  );
}

function RouteDistanceBadge({ fromAddr, toAddr }) {
  const [info, setInfo] = useState(() =>
    fromAddr && toAddr ? _routeDistCache.get(`${fromAddr}→${toAddr}`) : null
  );
  useEffect(() => {
    if (!fromAddr || !toAddr) return;
    const key = `${fromAddr}→${toAddr}`;
    if (_routeDistCache.has(key)) { setInfo(_routeDistCache.get(key)); return; }
    setInfo(undefined);
    enqueueRouteDist(fromAddr, toAddr, setInfo);
  }, [fromAddr, toAddr]);
  // ⭐ 2026-11-05 이동정보 "-" 수정(PC와 같게) — 구간 거리를 못 구하면 "-" 대신 이유를 글자로
  if (!fromAddr || !toAddr) return <span style={{ fontSize: 14, color: "#5B6B85", fontWeight: 700 }}>주소 없음</span>;
  if (info === undefined) return <span style={{ fontSize: 14, color: "#5B6B85" }}>계산중…</span>;
  if (!info) return <span style={{ fontSize: 14, color: "#5B6B85", fontWeight: 700 }}>거리 정보 없음</span>;
  const timeLabel = info.minutes >= 60 ? `${Math.floor(info.minutes / 60)}시간 ${info.minutes % 60}분` : `${info.minutes}분`;
  return (
    <span style={{ fontSize: 14, color: "#0F1A30", fontWeight: 700, whiteSpace: "nowrap" }}>
      약 {info.km}km · {timeLabel}
    </span>
  );
}

// ─── "운송중" 세부 상태 (상차지진입/상차지도착/하차지진입/하차지도착) ─────────
// ⭐ 사용자 요청 — PC FleetManagement.jsx와 동일하게, "운송중" 라벨을 기사 실시간
// GPS와 지금 향하는 목적지(상차 전엔 상차지, 상차 후~하차 전엔 하차지) 간 거리로
// 세분화한다. 주소는 한 번만 지오코딩해 캐시(RouteDistanceBadge와 동일한 캐시+
// 순차처리 패턴)하고, 실패/위치없음이면 조용히 기존 "운송중" 라벨로 되돌아간다.
const _destGeoCache = new Map();
let _destGeoQueue = [];
let _destGeoProcessing = false;
function enqueueDestGeo(addr, cb) {
  if (_destGeoCache.has(addr)) { cb(_destGeoCache.get(addr)); return; }
  _destGeoQueue.push({ addr, cb });
  _processDestGeoQueue();
}
async function _processDestGeoQueue() {
  if (_destGeoProcessing || _destGeoQueue.length === 0) return;
  _destGeoProcessing = true;
  const { addr, cb } = _destGeoQueue.shift();
  let result = null;
  try {
    const g = await geocodeAddress(addr);
    result = g ? { lat: g.lat, lng: g.lon } : null;
  } catch { result = null; }
  // ⭐ 버그수정 — 실패(null)까지 캐시에 영구 저장해버리면, API가 한 번 일시적으로
  // (레이트리밋 등) 실패했을 때 그 주소는 영원히 "하차지진입/도착"으로 못 바뀌고
  // 계속 "이동중"에 멈춰 있었다. 성공한 결과만 캐시하고, 실패는 캐시하지 않아
  // 다음 요청 때 다시 시도되게 한다.
  if (result) _destGeoCache.set(addr, result);
  cb(result);
  await new Promise(r => setTimeout(r, 350));
  _destGeoProcessing = false;
  _processDestGeoQueue();
}
function useDestGeo(addr) {
  const [geo, setGeo] = useState(() => (addr ? _destGeoCache.get(addr) : null) ?? null);
  useEffect(() => {
    if (!addr) { setGeo(null); return; }
    let cancelled = false;
    let retryTimer = null;
    const attempt = () => {
      if (cancelled) return;
      if (_destGeoCache.has(addr)) { setGeo(_destGeoCache.get(addr)); return; }
      setGeo(undefined);
      enqueueDestGeo(addr, (result) => {
        if (cancelled) return;
        setGeo(result);
        // 실패(null)면 30초 뒤 자동 재시도 — API 레이트리밋/일시 오류로 인한
        // 실패가 화면에 영구히 남지 않도록 한다.
        if (!result) retryTimer = setTimeout(attempt, 30000);
      });
    };
    attempt();
    return () => { cancelled = true; if (retryTimer) clearTimeout(retryTimer); };
  }, [addr]);
  return geo; // undefined = 조회중, null = 실패/없음, {lat,lng} = 성공
}

function kstDateStrLocal(d = new Date()) {
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

// ⭐ 보강 — "상차지를 다녀왔다"는 기억이 화면을 보고 있는 동안의 세션 상태로만
// 있으면, 관리자가 기사 출발 이후에 새로고침/재진입할 때 다시 "상차지진입"으로
// 잘못 보일 수 있다. 오늘자 GPS 기록(gps_tracks)에 상차지 1km 이내로 찍힌 점이
// 하나라도 있으면 "다녀온 이력"으로 간주해, 새로고침해도 계속 정확하게 뜨게 한다.
function useVisitedPickup(driverId, pickupGeo) {
  const [visited, setVisited] = useState(false);
  useEffect(() => {
    setVisited(false);
    if (!driverId || !pickupGeo) return;
    const dateStr = kstDateStrLocal();
    const unsub = onSnapshot(
      query(collection(db, "gps_tracks"), where("driverId", "==", driverId), where("date", "==", dateStr)),
      (snap) => {
        const hit = snap.docs.some((d) => {
          const p = d.data();
          if (p.lat == null || p.lng == null) return false;
          return haversineKm(p.lat, p.lng, pickupGeo.lat, pickupGeo.lng) <= 1;
        });
        if (hit) setVisited(true);
      },
      () => {}
    );
    return () => unsub();
  }, [driverId, pickupGeo]);
  return visited;
}
// driverDispatchStatus가 "운송중"을 반환하게 만든 그 오더(상/하차지 주소가
// 필요하므로) — checkStates.includes("수락") 로직과 동일한 우선순위로 찾는다.
function findActiveTransitOrder(orders, todayStr) {
  return orders.find(r => {
    if (r.기사확인상태) return r.기사확인상태 === "수락";
    return computeOrderProgress(r, r.상차일, todayStr) === "progress";
  }) || null;
}
// "운송중" 라벨 하나를 세분화 라벨로 바꿔 보여준다 — 그 외엔 항상 fallback 그대로.
// ⭐ 버그수정 — 예전엔 기사님이 앱에서 "상차 시작/상차완료" 버튼을 직접 눌러야만
// (driver.상태가 "운송중"으로 바뀌어야만) 하차지 방향으로 인식했는데, 실제로는 버튼을
// 안 누르고 그냥 운전만 해도 상태가 갱신돼야 한다. 버튼 상태는 더 이상 보지 않고,
// 순수하게 GPS 거리만으로 판단한다: 상차지 1km 이내면 "상차지도착"(한 번이라도
// 들어왔었다는 걸 visitedPickup으로 기억해둔다), 그 뒤 상차지를 벗어나면(1km 초과)
// 하차지에 가까워지기 전까지 "이동중", 하차지 5km/1km 이내면 하차지진입/도착.
function TransitPhaseLabel({ order, driver, fallback }) {
  const pickupGeo = useDestGeo(order?.상차지주소 || null);
  const dropGeo = useDestGeo(order?.하차지주소 || null);
  const hasLoc = driver?.location?.lat != null && driver?.location?.lng != null;

  const pickupDist = (hasLoc && pickupGeo) ? haversineKm(driver.location.lat, driver.location.lng, pickupGeo.lat, pickupGeo.lng) : null;
  const dropDist = (hasLoc && dropGeo) ? haversineKm(driver.location.lat, driver.location.lng, dropGeo.lat, dropGeo.lng) : null;
  const visitedFromHistory = useVisitedPickup(driver?.id, pickupGeo);
  const visitedPickup = visitedFromHistory || isPickupVisited(order) || (pickupDist != null && pickupDist <= 1);

  if (pickupDist != null && pickupDist <= 1) return "상차지도착";
  if (dropDist != null && dropDist <= 1) return "하차지도착";
  if (dropDist != null && dropDist <= 5) return "하차지진입";
  if (!visitedPickup && pickupDist != null && pickupDist <= 5) return "상차지진입";
  if (visitedPickup) return "이동중";
  // ⭐ 버그수정 — 기사 앱을 막 켠 직후처럼 GPS 첫 위치가 아직 서버에 안 올라온
  // 순간엔 거리 계산 자체가 불가능해 조용히 "운송중"(기본값)으로 보였다. 이러면
  // "진짜 이동중"과 "위치를 아직 못 받음"이 똑같이 보여 혼동을 준다 — 구분해서 표시.
  if (!hasLoc) return "위치 확인중";
  return fallback;
}

// ─── 바로 전화 버튼 — ⭐ 사용자 요청: 원격 모니터링 중 상세진입 없이 바로 전화 ───
function CallButton({ phone, compact }) {
  const digits = String(phone || "").replace(/[^\d]/g, "");
  if (!digits) return null;
  return (
    <a
      href={`tel:${digits}`}
      onClick={(e) => e.stopPropagation()}
      style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5,
        width: compact ? 32 : undefined, height: compact ? 32 : undefined,
        padding: compact ? 0 : "7px 12px", borderRadius: compact ? "50%" : 8,
        background: NAVY, color: "#fff", fontSize: 14, fontWeight: 700,
        textDecoration: "none", flexShrink: 0,
      }}
    >
      <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
      </svg>
      {!compact && "전화"}
    </a>
  );
}

// ─── 지도 헬퍼 컴포넌트 ──────────────────────────────────────────────────────

function MapRecenter({ center }) {
  const map = useMap();
  const prev = useRef(null);
  useEffect(() => {
    if (!center) return;
    // 🛠 2026-11-26 _f(누른 시각)가 있으면 같은 좌표여도 다시 옮긴다
    const key = center._t || center._f ? `${center.lat},${center.lng},${center._t || center._f}` : `${center.lat},${center.lng}`;
    if (prev.current === key) return;
    prev.current = key;
    if (center._t) {
      // 실시간 추적: zoom 변경 없이 부드럽게 이동
      map.panTo([center.lat, center.lng], { animate: true, duration: 0.8 });
    } else {
      map.setView([center.lat, center.lng], 14, { animate: true });
    }
  }, [center, map]);
  return null;
}

function FitPath({ points, resetKey }) {
  const map = useMap();
  const fittedKeyRef = useRef(null);
  useEffect(() => {
    if (points.length < 2) return;
    if (fittedKeyRef.current === resetKey) return; // 같은 기사 선택 중엔 재조정 안 함
    fittedKeyRef.current = resetKey;
    const bounds = L.latLngBounds(points.map(p => [p.lat, p.lng]));
    map.fitBounds(bounds, { padding: [30, 50], maxZoom: 15, animate: true });
  }, [points, map, resetKey]);
  return null;
}

function makeIcon(color, active, name) {
  const ring1 = active ? `<div style="position:absolute;top:-7px;left:-7px;right:-7px;bottom:5px;border-radius:12px;background:${color};opacity:.22;animation:mfvRing 1.8s infinite ease-out;pointer-events:none;"></div>` : "";
  const ring2 = active ? `<div style="position:absolute;top:-4px;left:-4px;right:-4px;bottom:6px;border-radius:10px;background:${color};opacity:.15;animation:mfvRing 1.8s infinite ease-out;animation-delay:.5s;pointer-events:none;"></div>` : "";
  const label = name ? `<div style="position:absolute;top:-20px;left:50%;transform:translateX(-50%);white-space:nowrap;background:rgba(27,43,75,0.88);color:#fff;font-size:10px;font-weight:700;padding:2px 7px;border-radius:5px;pointer-events:none;letter-spacing:0.02em;box-shadow:0 1px 4px rgba(0,0,0,0.2);">${name}</div>` : "";
  const truckSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="14" viewBox="0 0 26 16"><rect x="1" y="1" width="16" height="11" rx="2" fill="white" opacity="0.95"/><path d="M17 4.5L23 7V14H17V4.5Z" fill="white" opacity="0.92"/><line x1="17" y1="8" x2="22" y2="9.5" stroke="${color}" stroke-width="1" opacity="0.6"/><circle cx="5" cy="14" r="2.2" fill="${color}" stroke="white" stroke-width="1.5"/><circle cx="20" cy="14" r="2.2" fill="${color}" stroke="white" stroke-width="1.5"/><rect x="3" y="3" width="5" height="4.5" rx="0.5" fill="${color}" opacity="0.35"/><rect x="9" y="3" width="5" height="4.5" rx="0.5" fill="${color}" opacity="0.35"/></svg>`;
  return L.divIcon({
    html: `<div style="position:relative;display:flex;flex-direction:column;align-items:center;width:44px;">${ring1}${ring2}${label}<div style="position:relative;width:44px;height:32px;background:${color};border-radius:10px;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(0,0,0,0.38);z-index:1;"><div style="display:flex;align-items:center;justify-content:center;">${truckSvg}</div></div><div style="width:0;height:0;border-left:8px solid transparent;border-right:8px solid transparent;border-top:9px solid ${color};z-index:1;margin-top:-1px;filter:drop-shadow(0 2px 3px rgba(0,0,0,0.25));"></div></div>`,
    className: "",
    iconSize: [44, 44],
    iconAnchor: [22, 44],
    popupAnchor: [0, -46],
  });
}

function getIcon(status, active, name) {
  return makeIcon(STATUS_COLORS[status] || "#9AA9C3", !!active, name);
}

// 담당자 표시 + 위임 — PC 지입차관리(FleetManagement.jsx)의 ManagerBadge와 동일한
// 역할. 모바일은 드롭다운 대신 탭하면 펼쳐지는 리스트로 보여준다.
function MobileManagerBadge({ driver, staff, canDelegate, onAssign }) {
  const [open, setOpen] = useState(false);
  const mgr = driver.담당자;
  return (
    <div style={{ background: "#F5F8FD", borderRadius: 9, padding: "10px 12px", marginBottom: 10 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: "#5B6B85", letterSpacing: ".06em", textTransform: "uppercase", marginBottom: 4 }}>담당자</div>
          <div style={{ fontSize: 14, fontWeight: 700, color: mgr ? NAVY : "#5B6B85" }}>{mgr ? mgr.name : "미지정"}</div>
        </div>
        {canDelegate && (
          <button onClick={(e) => { e.stopPropagation(); setOpen(v => !v); }}
            style={{ padding: "5px 10px", borderRadius: 6, border: "1px solid #DCE3EE", background: "#fff", color: "#5B6B85", fontSize: 14, fontWeight: 700 }}>
            위임
          </button>
        )}
      </div>
      {open && (
        <div style={{ marginTop: 8, borderTop: "1px solid #E3E8F0", paddingTop: 8, display: "flex", flexDirection: "column", gap: 2 }}>
          {staff.length === 0 && <div style={{ fontSize: 14, color: "#5B6B85", padding: "4px 2px" }}>배차자가 없습니다</div>}
          {staff.map(s => (
            <div key={s.id} onClick={(e) => { e.stopPropagation(); onAssign(driver.id, s); setOpen(false); }}
              style={{ padding: "7px 8px", borderRadius: 6, fontSize: 14, fontWeight: mgr?.uid === s.id ? 800 : 600, color: mgr?.uid === s.id ? NAVY : "#3A4A66", background: mgr?.uid === s.id ? "#eef1f6" : "transparent" }}>
              {s.name}
            </div>
          ))}
          {mgr && (
            <div onClick={(e) => { e.stopPropagation(); onAssign(driver.id, null); setOpen(false); }}
              style={{ padding: "7px 8px", fontSize: 14, color: "#0F1A30" }}>
              담당자 해제
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ⭐ 사용자 요청 — 모바일 오더목록에서 오더를 탭하면 오더상세내역처럼 해당 오더의
// 전체 정보(상/하차지·시간·거래처·화물정보·운임·상태)가 담긴 팝업이 떠야 한다.
function MobileOrderDetailModal({ order, currentId = null, onClose }) {
  if (!order) return null;
  const meta = mobileOrderStatusMeta(order, currentId);
  const row = (label, value) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 0", borderBottom: "1px solid #EEF2F8" }}>
      <span style={{ fontSize: 14, fontWeight: 700, color: "#5B6B85", flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: 14, fontWeight: 700, color: "#0F1A30", textAlign: "right" }}>{value || "-"}</span>
    </div>
  );
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 2000, display: "flex", alignItems: "flex-end" }}>
      <div onClick={e => e.stopPropagation()} style={{ width: "100%", maxHeight: "80vh", overflowY: "auto", background: "#fff", borderRadius: "16px 16px 0 0", padding: "16px 18px 24px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: NAVY }}>오더상세내역</div>
          <button onClick={onClose} style={{ border: "none", background: "transparent", fontSize: 20, color: "#5B6B85", cursor: "pointer", lineHeight: 1 }}>✕</button>
        </div>
        <div style={{ marginBottom: 10 }}>
          <span style={{ fontSize: 14, fontWeight: 800, padding: "3px 10px", borderRadius: 99, background: meta.bg, color: meta.color }}>{meta.label}</span>
        </div>
        {row("거래처", order.거래처명)}
        {row("상차지", `${order.상차지명 || "-"} (${order.상차지주소 || "-"})`)}
        {row("하차지", `${order.하차지명 || "-"} (${order.하차지주소 || "-"})`)}
        {row("상차일시", `${order.상차일 || "-"} ${order.상차시간 || "즉시"}`)}
        {row("하차일시", `${order.하차일 || order.상차일 || "-"} ${order.하차시간 || "즉시"}`)}
        {row("화물정보", [order.차량종류, order.차량톤수, order.화물내용].filter(Boolean).join(" · "))}
        {row("기사운임", order.기사운임 ? `${(Number(String(order.기사운임).replace(/[^\d-]/g, "")) || 0).toLocaleString()}원` : "-")}
        {order.기사확인상태 === "거절" && row("거절사유", order.기사거절사유 || "사유 없음")}
      </div>
    </div>
  );
}

// ─── 메인 컴포넌트 ────────────────────────────────────────────────────────────

function MobileVehicleCare({ drivers = [], driversRaw = [], by = "" }) {
  const rawMap = useMemo(() => Object.fromEntries(driversRaw.map((r) => [r.id, r])), [driversRaw]);
  const [sel, setSel] = useState(null);
  const [toast, setToast] = useState("");
  const rows = drivers.map((d) => { const raw = rawMap[d.id] || {}; const v = vehicleDefaults(raw); return { ...d, raw, v, cs: careSummary({ vehicle: v, care: raw.care || {} }) }; })
    .sort((a, b) => (b.cs.over * 10 + b.cs.soon) - (a.cs.over * 10 + a.cs.soon));
  const cur = rows.find((r) => r.id === sel);
  const showToast = (m) => { setToast(m); setTimeout(() => setToast(""), 2000); };
  if (cur) return (
    <div style={{ padding: "12px 16px 90px" }}>
      <button type="button" onClick={() => setSel(null)} style={{ border: "none", background: "none", color: "#4B6CB7", fontSize: 14, fontWeight: 800, padding: "4px 0", cursor: "pointer" }}>‹ 차량 목록</button>
      <div style={{ fontSize: 19, fontWeight: 900, color: "#0F1A30", whiteSpace: "nowrap" }}>{cur.차량번호}</div>
      <div style={{ fontSize: 14, color: "#5B6B85", marginBottom: 6, whiteSpace: "nowrap" }}>{cur.이름} · {[cur.v.톤, cur.v.적재함].filter(Boolean).join(" ")}</div>
      <VehicleCarePanel key={cur.id} driverId={cur.id} drv={cur.raw} by={by} staff onToast={showToast} />
      {toast && <div style={{ position: "fixed", bottom: 90, left: "50%", transform: "translateX(-50%)", background: "#0F1A30", color: "#fff", padding: "10px 16px", borderRadius: 12, fontSize: 14, fontWeight: 800, zIndex: 9999, whiteSpace: "nowrap" }}>{toast}</div>}
    </div>
  );
  return (
    <div style={{ padding: "12px 16px 90px", display: "flex", flexDirection: "column", gap: 8 }}>
      {rows.length === 0 && <div style={{ padding: 40, textAlign: "center", color: "#5B6B85", fontSize: 14 }}>지입·직영 차량이 없습니다</div>}
      {rows.map((r) => (
        <button key={r.id} type="button" onClick={() => setSel(r.id)} style={{ textAlign: "left", background: "#fff", border: `1px solid ${r.cs.over ? "#0F1A30" : "#E3E8F0"}`, borderRadius: 14, padding: "11px 13px", cursor: "pointer" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 15, fontWeight: 900, color: "#0F1A30", whiteSpace: "nowrap" }}>{r.차량번호}</span>
            <span style={{ fontSize: 14, color: "#5B6B85", minWidth: 0, overflowWrap: "anywhere" }}>{r.이름} · {[r.v.톤, r.v.적재함].filter(Boolean).join(" ") || "차종 미입력"}</span>
            <span style={{ marginLeft: "auto", fontVariantNumeric: "tabular-nums", fontSize: 14, fontWeight: 800, color: "#0F1A30", whiteSpace: "nowrap" }}>{r.cs.odometer ? `${r.cs.odometer.toLocaleString()}km` : "-"}</span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6, alignItems: "center", minWidth: 0 }}>
            {!r.cs.setupDone && <span style={{ padding: "1px 7px", borderRadius: 6, border: "1px solid #DCE3EF", fontSize: 14, fontWeight: 800, color: "#5B6B85", whiteSpace: "nowrap" }}>미설정</span>}
            {r.cs.over > 0 && <span style={{ padding: "1px 7px", borderRadius: 6, background: "#0F1A30", color: "#fff", fontSize: 14, fontWeight: 800, whiteSpace: "nowrap" }}>기한 경과 {r.cs.over}</span>}
            {r.cs.soon > 0 && <span style={{ padding: "1px 7px", borderRadius: 6, background: "#DCE6F7", color: "#1B2B4B", fontSize: 14, fontWeight: 800, whiteSpace: "nowrap" }}>기한 임박 {r.cs.soon}</span>}
            <span style={{ fontSize: 14, color: "#5B6B85", minWidth: 0, overflowWrap: "anywhere" }}>{r.cs.alerts.slice(0, 3).map((a) => a.label).join(" · ") || (r.cs.setupDone ? "모두 정상" : "기사 앱 미입력")}</span>
          </div>
        </button>
      ))}
    </div>
  );
}

export default function MobileFleetView({ dispatchData = [], userCompany = "", onRegisterBack }) {
  const lookB = useFleetLook() === "B"; // 🎨 2026-11-26 A 관제실 다크 · B 지도 중심 라이트
  const [replayFor, setReplayFor] = useState(null); // 🗺 2026-11-26 이동 기록 다시보기
  useEffect(() => (lookB ? undefined : startFleetDarkGuard()), [lookB]); // 🛰 2026-11-26 규칙이 못 잡은 흰 바탕 · 안 보이는 글씨를 화면에서 바로 고침
  const [driversRaw, setDriversRaw] = useState([]);
  const [usersMap, setUsersMap] = useState({});
  const [activityLogs, setActivityLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQ, setSearchQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("전체");
  const [expandedId, setExpandedId] = useState(null);
  const [detailOrder, setDetailOrder] = useState(null);
  const [activeSection, setActiveSection] = useState("drivers"); // "drivers" | "map" | "feed" | "attendance"
  // ⭐ 사용자 요청 — 배차자마다 담당 지입차가 따로 있어서 "내 차량"부터 기본으로
  // 보여준다. 전체 지입차 보기는 토글로 유지.
  const [scope, setScope] = useState("mine"); // "mine" | "all"
  const [companyStaffRaw, setCompanyStaffRaw] = useState([]);
  const myUid = auth.currentUser?.uid || null;
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  // ⭐ 버그수정 — UTC 기준 날짜를 썼더니 자정~오전 9시(KST) 사이엔 "오늘"이
  // 하루 전날로 잘못 계산됐다(그 시간대엔 UTC 날짜가 아직 안 넘어갔으므로).
  // KST 기준으로 변환해서 계산.
  const today = kstDateStrLocal();
  const [selectedDate, setSelectedDate] = useState(today);

  // 지도 관련 상태
  const [mapSelected, setMapSelected] = useState(null);
  const [selectedDriverLogs, setSelectedDriverLogs] = useState([]);
  const [gpsTracks, setGpsTracks] = useState([]);
  const [roadPath, setRoadPath] = useState([]);
  const [mapCenter, setMapCenter] = useState(null);
  const prevMapLocRef = useRef(null);
  const osrmKeyRef  = useRef(null);  // "<driverId>-<date>" — prevents OSRM re-run on GPS additions
  const osrmDoneRef = useRef(false); // true once OSRM succeeded for current key
  const lastMapRefreshRef = useRef(0); // throttle auto-pan to 1 minute

  // 기본 구독
  useEffect(() => {
    const subs = [];
    subs.push(onSnapshot(collection(db, "drivers"),
      (snap) => { setDriversRaw(snap.docs.map(d => ({ ...d.data(), id: d.id }))); setLoading(false); }, // 🛠 2026-12-04 실제 문서 이름이 우선
      () => setLoading(false)
    ));
    subs.push(onSnapshot(query(collection(db, "users"), where("role", "==", "driver")),
      (snap) => { const m = {}; snap.docs.forEach(d => { m[d.id] = d.data(); }); setUsersMap(m); }
    ));
    subs.push(subscribeUsersLive((all) => setCompanyStaffRaw(all.filter(u => ["totalMaster","admin","user"].includes(u.role))))); // ⭐ 2026-11-02 속도 — 앱 공용 users 구독 공유
    subs.push(onSnapshot(
      query(collection(db, "driver_logs"), orderBy("timestamp", "desc"), limit(30)),
      (snap) => setActivityLogs(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    ));
    subs.push(onSnapshot(
      query(collection(db, "driver_logs"), orderBy("timestamp", "desc"), limit(2000)),
      (snap) => setAttendanceLogs(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    ));
    return () => subs.forEach(u => u?.());
  }, []);

  // 선택 기사 로그 구독
  useEffect(() => {
    if (!mapSelected?.id) { setSelectedDriverLogs([]); return; }
    return onSnapshot(
      query(collection(db, "driver_logs"), where("uid", "==", mapSelected.id), orderBy("timestamp", "desc"), limit(30)),
      (snap) => setSelectedDriverLogs(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
      () => {}
    );
  }, [mapSelected?.id]);

  // GPS 트랙 구독 (선택 날짜, 클라이언트 필터)
  useEffect(() => {
    if (!mapSelected?.id) { setGpsTracks([]); return; }
    return onSnapshot(
      query(collection(db, "gps_tracks"), where("driverId", "==", mapSelected.id), limit(2000)),
      (snap) => {
        const tracks = snap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .filter(t => {
            const d = resolveTs(t.timestamp);
            return d && new Date(d.getTime() + 9 * 3600000).toISOString().slice(0, 10) === selectedDate;
          })
          .sort((a, b) => (resolveTs(a.timestamp)?.getTime() || 0) - (resolveTs(b.timestamp)?.getTime() || 0));
        setGpsTracks(tracks);
      },
      () => {}
    );
  }, [mapSelected?.id, selectedDate]);

  // selectedPath 계산 (출근 → 최종퇴근 구간, gpsTracks 우선)
  const selectedPath = useMemo(() => {
    // 출근 시각: driver.workStartAt 또는 오늘 "출근" 로그
    const checkInLog = selectedDriverLogs.find(l =>
      l.status === "출근" && (() => { const t = resolveTs(l.timestamp); return t && kstDateStrLocal(t) === selectedDate; })() // ⭐ 2026-11-07 한국 날짜로 비교(예전엔 UTC라 오전 9시 전 출근이 전날로 잡혔다)
    );
    const checkInTime = checkInLog
      ? resolveTs(checkInLog.timestamp)?.getTime()
      : (mapSelected?.workStartAt ? resolveTs(mapSelected.workStartAt)?.getTime() : null);
    // 최종퇴근 시각
    const checkOutLog = [...selectedDriverLogs].find(l =>
      l.status === "최종퇴근" && (() => { const t = resolveTs(l.timestamp); return t && kstDateStrLocal(t) === selectedDate; })()
    );
    const checkOutTime = checkOutLog ? resolveTs(checkOutLog.timestamp)?.getTime() : null;

    if (gpsTracks.length >= 2) {
      const sessionTracks = checkInTime
        ? gpsTracks.filter(t => {
            const ts = resolveTs(t.timestamp)?.getTime() || 0;
            return ts >= checkInTime && (checkOutTime == null || ts <= checkOutTime);
          })
        : gpsTracks;
      const tracks = sessionTracks.length >= 2 ? sessionTracks : gpsTracks;
      return tracks.map(t => ({ lat: t.lat, lng: t.lng, status: "운송중", timestamp: t.timestamp, accuracy: t.accuracy }));
    }
    const withLoc = selectedDriverLogs.filter(l => {
      if (!l.location?.lat) return false;
      const ts = resolveTs(l.timestamp)?.getTime();
      if (!ts) return false;
      if (checkInTime && ts < checkInTime) return false;
      if (checkOutTime && ts > checkOutTime) return false;
      return true;
    });
    if (withLoc.length === 0) return [];
    return [...withLoc].reverse().map(l => ({
      lat: l.location.lat, lng: l.location.lng,
      status: l.status, timestamp: l.timestamp,
    }));
  }, [selectedDriverLogs, gpsTracks, selectedDate, mapSelected?.workStartAt]);

  // OSRM 도로 경로 — 기사/날짜 변경 시에만 재계산 (30초 GPS 업데이트 때는 스킵)
  useEffect(() => {
    const key = `${mapSelected?.id ?? "none"}-${selectedDate}`;

    if (osrmKeyRef.current !== key) {
      osrmKeyRef.current = key;
      osrmDoneRef.current = false;
      setRoadPath([]);
    }

    if (osrmDoneRef.current) return;
    if (selectedPath.length < 2) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        let wps = selectedPath;
        if (selectedPath.length > 25) {
          const step = Math.ceil(selectedPath.length / 24);
          wps = selectedPath.filter((_, i) => i % step === 0);
          if (wps[wps.length - 1] !== selectedPath[selectedPath.length - 1]) {
            wps = [...wps, selectedPath[selectedPath.length - 1]];
          }
        }
        const coords = wps.map(p => `${p.lng},${p.lat}`).join(";");
        const res = await fetch(
          `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`,
          { signal: controller.signal }
        );
        const data = await res.json();
        const geometry = data.routes?.[0]?.geometry?.coordinates;
        if (geometry) {
          setRoadPath(geometry.map(([lng, lat]) => ({ lat, lng })));
          osrmDoneRef.current = true;
        }
      } catch (_) {}
    }, 800);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [selectedPath]);

  // drivers 합성 — PC 지입차관리(routeDrivers)와 동일하게 등급(지입/직영)만 기준으로
  // 삼는다. ⭐ 버그수정 — 예전엔 기사앱 가입+승인(usersMap)까지 요구해서, PC
  // 기사관리에서 "+ 기사 등록"으로 만든(아직 앱에 가입 안 한) 지입차는 모바일
  // 지입차관리에서 통째로 0건으로 보였다. 앱 가입 여부와 무관하게 목록엔 항상
  // 보이고, GPS/위치는 가입된 기사만 자연히 채워지는 식으로 둔다.
  const drivers = useMemo(() => {
    return driversRaw
      .filter(raw => isFleetGrade(raw.등급))
      .map(raw => {
        const u = usersMap[raw.id] || {};
        return {
          id: raw.id,
          이름: (u.name || raw.이름 || raw.name || "").trim() || "-",
          차량번호: (u.carNo || raw.차량번호 || raw.carNo || "").trim() || "-",
          vehicleType: u.vehicleType || raw.vehicleType || "-",
          phone: u.phone || raw.전화번호 || raw.phone || "-",
          상태: raw.status || raw.mainStatus || "대기",
          location: raw.location || null,
          총거리: raw.totalDistance || 0,
          updatedAt: raw.updatedAt,
          active: (() => { const ms = [raw.updatedAt, raw.heartbeatAt].map((t) => (t?.toMillis ? t.toMillis() : t?.seconds ? t.seconds * 1000 : 0)); return ms.some((m) => m && Date.now() - m < 10 * 60 * 1000); })(), // 🛠 2026-11-26 최근 10분 안에 위치 · 생존신호가 있을 때만 접속중(퇴근 뒤에도 접속중으로 남던 문제)
          speed: raw.speed || 0,
          workStartAt: raw.workStartAt || null,
          담당자: raw.담당자 || null,
          등급: raw.등급 || "",
          거주지: raw.거주지 || "",
          근무요일: raw.근무요일 || [],
          raw, // 📱 2026-11-26 기사앱 · 웹 구분(clientType · nativeTracking)
        };
      })
      .sort((a, b) => statusPriority(a) - statusPriority(b));
  }, [driversRaw, usersMap]);

  const driversMap = useMemo(() => {
    const m = {}; drivers.forEach(d => { m[d.id] = d; }); return m;
  }, [drivers]);

  // 위임 대상 배차자 목록 + 위임 권한(관리자 이상) — PC 지입차관리와 동일 기준.
  const companyStaff = useMemo(
    () => companyStaffRaw
      .filter(u => !userCompany || u.companyName === userCompany)
      .map(u => ({ id: u.id, name: u.name || u.email || "이름 없음" }))
      .sort((a, b) => a.name.localeCompare(b.name, "ko")),
    [companyStaffRaw, userCompany]
  );
  const canDelegate = ["admin", "totalMaster"].includes(
    companyStaffRaw.find(u => u.id === myUid)?.role
  );
  const assignDriverManager = useCallback(async (driverId, staff) => {
    try {
      await updateDoc(doc(db, "drivers", driverId), { 담당자: staff ? { uid: staff.id, name: staff.name } : null });
    } catch (e) { console.error("담당자 배정 실패:", e); alert("담당자 배정에 실패했습니다."); }
  }, []);

  // 오늘자 오더를 차량번호 우선, 없으면 이름으로 매칭 — PC 노선관리 탭과 동일한 방식.
  // ⭐ 버그수정 — UTC 기준이면 자정~오전 9시(KST) 사이에 todayStr이 하루 전날로
  // 계산돼, 당일 배차된 오더가 "오늘 배차된 오더가 없습니다"로 안 보였다.
  const todayStr = kstDateStrLocal();
  const ordersByPlate = useMemo(() => {
    const m = new Map();
    (dispatchData || []).forEach(r => {
      if ((r.상차일 || "") !== todayStr) return;
      const p = (r.차량번호 || "").trim();
      if (p) { if (!m.has(p)) m.set(p, []); m.get(p).push(r); }
    });
    return m;
  }, [dispatchData, todayStr]);
  const ordersByName = useMemo(() => {
    const m = new Map();
    (dispatchData || []).forEach(r => {
      if ((r.상차일 || "") !== todayStr) return;
      const n = (r.이름 || "").trim();
      if (n) { if (!m.has(n)) m.set(n, []); m.get(n).push(r); }
    });
    return m;
  }, [dispatchData, todayStr]);
  const ordersFor = useCallback((d) => {
    const plate = (d.차량번호 || "").trim();
    const name = (d.이름 || "").trim();
    return (plate && ordersByPlate.get(plate)) || (name && ordersByName.get(name)) || [];
  }, [ordersByPlate, ordersByName]);

  // ⭐ 사용자 요청 — 관리자가 모바일에서도 지입차별 오늘/누적 매출을 볼 수 있어야
  // 한다. ordersFor는 오늘 오더만 매칭하므로, 날짜 제한 없이 전체 이력에서
  // 직접 청구운임을 합산한다.
  // 🛠 2026-11-25 PC 지입차 상세(FleetManagement)와 같게 — 금액 읽기 = fkNum(마이너스 · 소수점) · 취소 · 화주사 전송 사본 제외
  const toWon = useCallback((v) => { if (v == null || v === "") return 0; if (typeof v === "number") return Number.isFinite(v) ? Math.round(v) : 0; const n = Number(String(v).replace(/[^\d.-]/g, "")); return Number.isFinite(n) ? Math.round(n) : 0; }, []);
  const revenueFor = useCallback((d) => {
    const plate = (d.차량번호 || "").trim();
    const name = (d.이름 || "").trim();
    const all = (dispatchData || []).filter(r => {
      if (r?.배차상태 === "배차취소" || ["취소", "배차취소", "오더취소", "취소됨"].includes(r?.상태) || r?.source === "transport_transmit") return false;
      const rPlate = (r.차량번호 || "").trim();
      const rName = (r.이름 || "").trim();
      return (!!plate && rPlate === plate) || (!!name && rName === name);
    });
    const today = all.filter(r => (r.상차일 || "") === todayStr).reduce((s, r) => s + toWon(r.청구운임), 0);
    const cumulative = all.reduce((s, r) => s + toWon(r.청구운임), 0);
    return { today, cumulative };
  }, [dispatchData, todayStr, toWon]);

  const scopedDrivers = useMemo(
    () => scope === "mine" ? drivers.filter(d => d.담당자?.uid === myUid) : drivers,
    [drivers, scope, myUid]
  );

  // ⭐ 지입 기사 통합 상태(PC 관제현황과 동일) — 목록 표시·필터 공통
  useFleetPhaseGeo(useMemo(() => scopedDrivers.flatMap(d => ordersFor(d)), [scopedDrivers, ordersFor]));
  const phaseOf = (d) => computeFleetPhase({ driverStatus: d.상태, orders: ordersFor(d), location: d.location });

  const filtered = useMemo(() => {
    const kw = searchQ.trim().replace(/\s/g, "");
    return scopedDrivers.filter(d => {
      const matchQ = !kw || (d.차량번호 || "").replace(/\s/g, "").includes(kw) || d.이름.includes(kw);
      const ph = phaseOf(d);
      const matchF = statusFilter === "전체" || ph === statusFilter || (statusFilter === "배차대기" && ph === "오더확인중");
      return matchQ && matchF;
    });
  });

  // ⭐ 사용자 요청 — 총 등록/접속중/운송중/근무중 대신 담당 기준으로 변경:
  // 총 등록기사, 내 담당차량, 내 담당차량 중 배차중, 내 담당차량 중 배차완료.
  const kpi = useMemo(() => {
    const mine = drivers.filter(d => d.담당자?.uid === myUid);
    const inProgress = mine.filter(d => ordersFor(d).some(r => r.배차상태 === "배차중")).length;
    const completed = mine.filter(d => ordersFor(d).some(r => r.배차상태 === "배차완료")).length;
    return { total: drivers.length, mine: mine.length, inProgress, completed };
  }, [drivers, myUid, ordersFor]);

  const filteredFeed = useMemo(() =>
    activityLogs.filter(l => {
      if (!driversMap[l.uid]) return false;
      const t = resolveTs(l.timestamp);
      return t && kstDateStrLocal(t) === selectedDate; // ⭐ 2026-11-07 한국 날짜 기준
    }),
    [activityLogs, driversMap, selectedDate]
  );

  // 🛠 2026-11-26 기사를 누르면 지도가 항상 그 기사로 간다(예전엔 한 번 따라간 위치가 남아 다른 기사를 눌러도 안 움직였다)
  const focusOn = useCallback((d) => { if (d?.location?.lat != null) setMapCenter({ lat: d.location.lat, lng: d.location.lng, _f: Date.now() }); }, []);
  const handleMapSelect = useCallback((d) => {
    focusOn(d);
    setMapSelected(prev => prev?.id === d.id ? null : d);
    setGpsTracks([]); setRoadPath([]); // 🛠 2026-11-26 고르든 풀든 이전 경로는 지운다(예전 if(함수)는 늘 참이었다)
  }, [focusOn]);

  // 기사 목록에서 "지도 보기" 클릭
  const handleViewOnMap = useCallback((d, e) => {
    e.stopPropagation();
    setMapSelected(d);
    focusOn(d);
    setActiveSection("map");
  }, [focusOn]);

  // ⭐ 버그수정 — "지도에서 경로 보기"로 들어간 뒤 뒤로가기를 누르면 MobileApp의
  // 전역 뒤로가기 핸들러가 무조건 배차내역(list)으로 보내버려서, 바로 전 화면(기사
  // 목록)으로 한 단계만 돌아가는 게 불가능했다. 현재 내부 화면 상태를 ref로 최신화해
  // 두고, MobileApp이 뒤로가기 시 먼저 이 콜백을 불러 내부에서 처리 가능하면(true)
  // list로 점프하지 않고 지도→목록, 펼친 카드→접힘 순으로 한 단계씩만 되돌린다.
  const navStateRef = useRef({ activeSection, mapSelected, expandedId });
  useEffect(() => {
    navStateRef.current = { activeSection, mapSelected, expandedId };
  });
  useEffect(() => {
    if (typeof onRegisterBack !== "function") return;
    onRegisterBack(() => {
      const { activeSection: sec, mapSelected: sel, expandedId: exp } = navStateRef.current;
      if (sec === "map" && sel) { setMapSelected(null); setGpsTracks([]); setRoadPath([]); return true; }
      if (sec !== "drivers") { setActiveSection("drivers"); return true; }
      if (exp) { setExpandedId(null); return true; }
      return false;
    });
    return () => onRegisterBack(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 지도에서 선택 기사 live 동기화 + 자동 추적 (1분 주기, 퇴근 시 중단)
  useEffect(() => {
    if (!mapSelected) return;
    const updated = drivers.find(d => d.id === mapSelected.id);
    if (!updated) return;
    setMapSelected(updated);
    const isCheckedOut = ["퇴근", "최종퇴근"].includes(updated.상태);
    if (updated.location && !isCheckedOut) {
      const locKey = `${updated.location.lat.toFixed(5)},${updated.location.lng.toFixed(5)}`;
      if (prevMapLocRef.current !== locKey) {
        prevMapLocRef.current = locKey;
        const now = Date.now();
        if (now - lastMapRefreshRef.current >= 60000) {
          lastMapRefreshRef.current = now;
          setMapCenter({ lat: updated.location.lat, lng: updated.location.lng, _t: Date.now() });
        }
      }
    }
  }, [drivers]); // eslint-disable-line

  const handleMapRefresh = useCallback(() => {
    const updated = mapSelected ? drivers.find(d => d.id === mapSelected.id) : null;
    const loc = updated?.location ?? mapSelected?.location;
    if (loc?.lat) {
      lastMapRefreshRef.current = Date.now();
      setMapCenter({ lat: loc.lat, lng: loc.lng, _t: Date.now() });
    }
  }, [mapSelected, drivers]);

  // ⭐ 사용자 요청 — 휴차(휴무) 기사를 따로 걸러볼 수 있는 칩이 빠져 있었다.
  const STATUS_OPTS = FLEET_PHASE_FILTERS;

  // 평균 속도 계산
  const avgSpeed = useMemo(() => {
    if (!mapSelected) return null;
    const dist = mapSelected.총거리 || 0;
    const startTs = resolveTs(mapSelected.workStartAt);
    if (dist > 0 && startTs) {
      const hrs = (Date.now() - startTs.getTime()) / 3600000;
      return hrs > 0 ? Math.round(dist / hrs) : 0;
    }
    return null;
  }, [mapSelected]);

  if (loading) {
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "60vh", flexDirection: "column", gap: 12 }}>
        <div style={{ width: 36, height: 36, border: `3px solid ${NAVY}`, borderTopColor: "transparent", borderRadius: "50%", animation: "spin .8s linear infinite" }} />
        <div style={{ fontSize: 14, color: "#5B6B85" }}>불러오는 중...</div>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      </div>
    );
  }

  const displayPath = roadPath.length >= 2 ? roadPath : selectedPath;

  return (
    <div className={lookB ? "mfv-root" : "mfv-root fm-dark fm-mob"} style={{ fontFamily: "'Noto Sans KR',sans-serif", paddingBottom: 24 }}>
      {!lookB && <style>{FLEET_DARK_CSS}</style>}
      {replayFor && <DriverDayReplay driver={replayFor} light={lookB} orders={(dispatchData || []).filter((r) => { const n = String(replayFor.이름 || "").trim(), pl = String(replayFor.차량번호 || "").trim(); return (n && n !== "-" && String(r.이름 || "").trim() === n) || (pl && pl !== "-" && String(r.차량번호 || "").trim() === pl); })} onClose={() => setReplayFor(null)} />}{/* 🛰 2026-11-25 휴대폰 지입차관리도 관제실 다크(PC와 같은 규칙) */}
      {/* ⭐ 폴더블 2분할처럼 폭이 좁아도 버튼·뱃지 글자가 세로로 줄바꿈되며 겹치지 않게 */}
      <style>{`.mfv-root{word-break:keep-all;} .mfv-root button{white-space:nowrap;} .mfv-nw{white-space:nowrap;} .mfv-ell{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;}`}</style>

      {/* KPI 2×2 그리드 — 담당 기준. 사용자 요청: 알록달록한 이모지 대신 헤더의
          알림벨/새로고침 아이콘과 같은 단색 라인 아이콘 스타일로 통일 */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, padding: "16px 16px 0" }}>
        {[
          { label: "총 등록기사", val: kpi.total, icon: KPI_ICONS.truck, accent: NAVY },
          { label: "내 담당차량", val: kpi.mine, icon: KPI_ICONS.user, accent: "#2D4C82" },
          { label: "내 담당 · 배차중", val: kpi.inProgress, icon: KPI_ICONS.route, accent: "#4B6CB7" },
          { label: "내 담당 · 배차완료", val: kpi.completed, icon: KPI_ICONS.check, accent: "#1B2B4B" },
        ].map(({ label, val, icon, accent }) => (
          <div key={label} style={{
            background: "white", borderRadius: 18, padding: "14px 16px",
            border: "1px solid #E3E8F0", position: "relative", overflow: "hidden", boxShadow: "0 1px 2px rgba(16,24,40,0.04), 0 8px 22px rgba(16,24,40,0.06)",
          }}>
            <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 4, background: accent }} />
            <div style={{ marginBottom: 8 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                {icon}
              </svg>
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#5B6B85", marginBottom: 2, letterSpacing: ".03em" }}>{label}</div>
            <div style={{ fontSize: 24, fontWeight: 900, color: "#0F1A30", lineHeight: 1 }}>{val}</div>
          </div>
        ))}
      </div>

      {/* 날짜 선택 */}
      <div style={{ display:"flex", alignItems:"center", gap:8, padding:"12px 16px 0" }}>
        <span style={{ fontSize:14, fontWeight:700, color:"#5B6B85", whiteSpace:"nowrap" }}>조회 날짜</span>
        <CustomDatePicker showIcon
          value={selectedDate}
          max={today}
          onChange={e => setSelectedDate(e.target.value)}
          style={{ flex:1, padding:"7px 10px", border:"1px solid #E3E8F0", borderRadius:8, fontSize:14, color:"#1B2B4B", background:"#F5F8FD", outline:"none" }}
        />
        {selectedDate !== today && (
          <button
            onClick={() => setSelectedDate(today)}
            style={{ padding:"7px 12px", border:"none", borderRadius:8, background:"#1B2B4B", color:"white", fontSize:14, fontWeight:700, cursor:"pointer", whiteSpace:"nowrap" }}
          >
            오늘
          </button>
        )}
      </div>

      {/* 섹션 탭 */}
      <div className="no-scrollbar" style={{ display: "flex", margin: "16px 16px 0", background: "#EEF2F8", border: "1px solid #E3E8F0", borderRadius: 14, padding: 4, flexWrap: "nowrap", overflowX: "auto", scrollbarWidth: "none" }}>
        {[["drivers", "기사 목록"], ["map", "지도"], ["vehicle", "차량"], ["feed", "상태 로그"], ["attendance", "기사 출근"]].map(([key, label]) => (
          <button key={key} onClick={() => setActiveSection(key)} style={{
            flex: 1, padding: "9px 10px", borderRadius: 10, border: "none", whiteSpace: "nowrap", minHeight: 40,
            background: activeSection === key ? "#0F1A30" : "transparent", boxShadow: activeSection === key ? "0 4px 12px rgba(15,26,48,0.25)" : "none",
            color: activeSection === key ? "#fff" : "#5B6B85",
            fontSize: 14, fontWeight: 700, cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center", gap: 3,
          }}>
            {label}
            {key === "feed" && filteredFeed.length > 0 && (
              <span style={{ background: activeSection === "feed" ? "rgba(255,255,255,.25)" : "#1B2B4B", color: "#fff", fontSize: 14, fontWeight: 800, padding: "1px 5px", borderRadius: 99 }}>
                {filteredFeed.length}
              </span>
            )}
            {key === "map" && drivers.filter(d => d.location).length > 0 && (
              <span style={{ background: activeSection === "map" ? "rgba(255,255,255,.25)" : "#1B2B4B", color: "#fff", fontSize: 14, fontWeight: 800, padding: "1px 5px", borderRadius: 99 }}>
                {drivers.filter(d => d.location).length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ═══ 기사 목록 ═══ */}
      {activeSection === "drivers" && (
        <div style={{ padding: "12px 16px 0" }}>
          {/* 내 차량 / 전체 토글 */}
          <div style={{ display: "flex", gap: 4, marginBottom: 10, background: "#EEF2F8", borderRadius: 8, padding: 3 }}>
            {[["mine", "내 담당 차량", drivers.filter(d => d.담당자?.uid === myUid).length], ["all", "전체 지입차", drivers.length]].map(([key, label, count]) => (
              <button key={key} onClick={() => setScope(key)} style={{
                flex: 1, padding: "7px 4px", minHeight: 38, borderRadius: 6, border: "none", fontSize: 14, fontWeight: 700, cursor: "pointer",
                background: scope === key ? NAVY : "transparent", color: scope === key ? "#fff" : "#5B6B85", transition: "all .12s",
                display: "flex", alignItems: "center", justifyContent: "center", gap: 5,
              }}>
                {label}
                <span style={{ fontSize: 14, fontWeight: 800, padding: "1px 5px", borderRadius: 99, background: scope === key ? "rgba(255,255,255,.22)" : "#E3E8F0", color: scope === key ? "#fff" : "#5B6B85" }}>{count}</span>
              </button>
            ))}
          </div>
          {/* 검색 */}
          <div style={{ position: "relative", marginBottom: 10 }}>
            <svg width="14" height="14" fill="none" stroke="#9AA9C3" strokeWidth="2.2" viewBox="0 0 24 24" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}>
              <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35" strokeLinecap="round"/>
            </svg>
            <input
              type="text" placeholder="기사명 / 차량번호" value={searchQ}
              onChange={e => setSearchQ(e.target.value)}
              style={{ width: "100%", paddingLeft: 36, paddingRight: 12, paddingTop: 10, paddingBottom: 10, border: "1px solid #E3E8F0", borderRadius: 10, fontSize: 14, outline: "none", background: "#F5F8FD", boxSizing: "border-box" }}
            />
          </div>
          {/* 상태 필터 — ⭐ 2026-11-10 버튼 10개가 두 줄로 깔려 정신없다는 의견 → 드롭다운 하나(상태마다 인원 수) + 표시 인원 */}
          {(() => {
            const kw = searchQ.trim().replace(/\s/g, "");
            const base = scopedDrivers.filter(d => !kw || (d.차량번호 || "").replace(/\s/g, "").includes(kw) || d.이름.includes(kw));
            const cnt = (opt) => opt === "전체" ? base.length : base.filter(d => { const ph = phaseOf(d); return ph === opt || (opt === "배차대기" && ph === "오더확인중"); }).length;
            return (
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: "#5B6B85", flexShrink: 0 }}>상태</span>
                <div style={{ flex: 1, minWidth: 0 }} data-kp="fleet-status">
                  <MobileSelect title="기사 상태" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="w-full h-10 px-3 rounded-[10px] border border-[#E3E8F0] bg-white text-[14px] font-bold text-[#0F1A30]">
                    {STATUS_OPTS.map(opt => <option key={opt} value={opt}>{`${opt} · ${cnt(opt)}명`}</option>)}
                  </MobileSelect>
                </div>
                <span style={{ fontSize: 14, color: "#5B6B85", fontWeight: 700, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{filtered.length}명 표시</span>
              </div>
            );
          })()}

          {filtered.length === 0 ? (
            <div style={{ padding: "32px 0", textAlign: "center", color: "#5B6B85", fontSize: 14 }}>
              {drivers.length === 0 ? "등록된 기사님이 없습니다"
                : scopedDrivers.length === 0 ? <>담당으로 지정된 차량이 없습니다.<br/>[전체 지입차]에서 담당자를 지정해 주세요.</>
                : "검색 결과가 없습니다"}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {filtered.map((d, idx) => {
                const todays = ordersFor(d);
                // ⭐ TASK1 — 카드 배지는 GPS/출퇴근 로그(d.상태)가 아니라 실제 오더
                // 진행상태(기사확인상태)를 우선 반영한다. 색상도 여기서 통일해 쓴다.
                const dispatchStatus = driverDispatchStatus(todays, todayStr, d);
                const color = dispatchStatus.dot;
                // 수락한 오더가 여러 건이면 먼저 수락한(진행중인) 오더를 보여준다
                const activeOrder = pickCurrentOrder(todays) || todays[0] || null;
                const expanded = expandedId === d.id;
                return (
                  <div
                    key={d.id}
                    onClick={() => setExpandedId(expanded ? null : d.id)}
                    style={{
                      background: "white", borderRadius: 18, padding: "14px 16px",
                      border: `1px solid ${expanded ? NAVY : "#E3E8F0"}`,
                      boxShadow: expanded ? "0 0 0 2px rgba(27,43,75,.14), 0 10px 24px rgba(15,26,48,.10)" : "0 1px 2px rgba(16,24,40,0.04), 0 8px 22px rgba(16,24,40,0.06)",
                      cursor: "pointer", transition: "all .15s",
                    }}
                  >
                    {/* 기본 행 */}
                    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                      <span style={{ fontSize: 14, fontWeight: 800, color: "#5B6B85", minWidth: 14, textAlign: "right", flexShrink: 0 }}>{idx + 1}</span>
                      <div style={{ width: 40, height: 40, borderRadius: 10, background: d.active ? "#F5F8FD" : "#F5F8FD", border: `1.5px solid ${d.active ? "#C9D6EE" : "#E3E8F0"}`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                        <div style={{ width: 12, height: 12, borderRadius: "50%", background: color }} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                          <span className="mfv-ell" style={{ fontSize: 15, fontWeight: 800, color: "#0F1A30", flexShrink: 1 }}>{d.이름}</span>
                          <span className="mfv-nw" style={{ fontSize: 14, color: "#3A4A66", fontWeight: 800, flexShrink: 0, padding: "0 6px", border: "1.5px solid #0F1A30", borderRadius: 4, background: "#fff" }}>{d.차량번호}</span>
                          <ClientTag d={d.raw || {}} size={12} />
                          <LocHealthTag d={d.raw || {}} size={12} />
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 5, minWidth: 0 }}>
                          <span className="mfv-nw" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 14, fontWeight: 700, color: dispatchStatus.color, background: dispatchStatus.bg, padding: "2px 8px", borderRadius: 99, flexShrink: 0 }}>
                            <span style={{ width: 6, height: 6, borderRadius: "50%", background: dispatchStatus.dot, display: "inline-block" }} />
                            {(() => {
                              const ph = phaseOf(d);
                              return <span style={{ color: FLEET_PHASE_COLORS[ph] || dispatchStatus.color }}>{ph}</span>;
                            })()}
                          </span>
                          {d.vehicleType !== "-" && (
                            <span className="mfv-ell" style={{ fontSize: 14, color: "#5B6B85", fontWeight: 600 }}>{d.vehicleType}</span>
                          )}
                        </div>
                      </div>
                      <div className="mfv-nw" style={{ textAlign: "right", flexShrink: 0, display: "flex", alignItems: "center", gap: 8 }}>
                        <div>
                          <div style={{ fontSize: 14, color: "#5B6B85" }}>{timeAgo(d.updatedAt)}</div>
                          <div style={{ marginTop: 2 }}><SpeedBadge d={d} /></div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: "#3A4A66", marginTop: 2 }}>{d.총거리.toFixed(1)} km</div>
                        </div>
                        {/* ⭐ TASK2 — 상세진입 없이 바로 전화할 수 있는 버튼 (PC엔 없음, 모바일 원격관제 요청) */}
                        <CallButton phone={d.phone} compact />
                      </div>
                    </div>

                    {/* 오늘 노선/거주지/근무요일 — ⭐ TASK2·3: 카드를 펼치지 않아도(탭 없이도)
                        바로 보여야 한다는 사용자 요청. 상/하차지·시간·화물정보·이동정보를
                        여기서 보여주고, 상세(매출/연료비 등)는 펼쳤을 때만 보여준다. */}
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid #EEF2F8" }} onClick={e => e.stopPropagation()}>
                      {activeOrder ? (
                        <OrderSlider orders={todays} renderOrder={(activeOrder, kind, km) => {
                        // ⭐ 사용자 요청 — PC 이동노선 사이드바와 같은 구성으로 정리:
                        // 머리줄(상태·거래처·운임) → 상차/하차 세로 노선 → 차량·화물·구간거리 → (진행중) 단계 진행선 + 남은거리·도착예상 한 줄
                        const ph = phaseOf(d);
                        const accepted = activeOrder.기사확인상태 === "수락" && kind === "current";
                        const fare = Number(String(activeOrder.기사운임 ?? "").replace(/[^\d-]/g, "")) || 0; // 🛠 2026-11-25 "-180,000"(기사 차감) 부호 유지
                        const hm = (v) => { const ms = v?.toMillis ? v.toMillis() : typeof v?.seconds === "number" ? v.seconds * 1000 : 0; if (!ms) return ""; const t = new Date(ms); return `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`; };
                        const when = (date, time) => {
                          const t = time || "즉시";
                          return date && date !== todayStr ? `${String(date).slice(5).replace("-", "/")} ${t}` : t;
                        };
                        const done = kind === "done";
                        const stops = [
                          { tag: "상차", name: activeOrder.상차지명, addr: activeOrder.상차지주소, time: when(activeOrder.상차일, activeOrder.상차시간), ev: [activeOrder.상차지도착일시 && `도착 ${hm(activeOrder.상차지도착일시)}`, activeOrder.상차완료일시 && `상차완료 ${hm(activeOrder.상차완료일시)}`].filter(Boolean), filled: false },
                          { tag: "하차", name: activeOrder.하차지명, addr: activeOrder.하차지주소, time: when(activeOrder.하차일 || activeOrder.상차일, activeOrder.하차시간), ev: [activeOrder.기사완료일시 && `운송완료 ${hm(activeOrder.기사완료일시)}`].filter(Boolean), filled: true },
                        ];
                        const line = done ? "#cbd5e1" : NAVY;
                        return (
                        <div style={{ background: "#fff", border: kind === "current" ? `1.5px solid ${NAVY}` : "1px solid #e2e7ef", boxShadow: kind === "current" ? "0 3px 12px rgba(27,43,75,.12)" : "none", borderRadius: 16, padding: "12px 14px", height: "100%", boxSizing: "border-box" }}>
                          {/* 머리줄 */}
                          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                            <span style={{ fontSize: 14, fontWeight: 800, padding: "2px 9px", borderRadius: 6, background: km.bg, color: km.color, flexShrink: 0 }}>{km.label}</span>
                            <span style={{ fontSize: 15, fontWeight: 800, color: "#0F1A30", minWidth: 0, flex: 1, overflowWrap: "anywhere", wordBreak: "keep-all" }}>{activeOrder.거래처명 || "-"}</span>{/* ⭐ 2026-11-06 거래처·상하차지명은 잘리지 않고 줄바꿈(전체 이름) */}
                            <ModBadge order={activeOrder} />
                            <span style={{ marginLeft: "auto", fontSize: 14, fontWeight: 800, color: NAVY, flexShrink: 0 }}>{fare ? `${fare.toLocaleString()}원` : ""}</span>
                          </div>
                          {(kind === "next" && activeOrder.기사확인상태 === "수락") && <div style={{ fontSize: 14, fontWeight: 700, color: "#475569", marginTop: 4 }}>앞 오더 완료 후 운송</div>}
                          {activeOrder.기사확인상태 === "대기" && <div style={{ fontSize: 14, fontWeight: 700, color: "#1B2B4B", marginTop: 4 }}>기사 확인대기</div>}

                          {/* 상차 → 하차 세로 노선 */}
                          <div style={{ position: "relative", paddingLeft: 22, marginTop: 11, opacity: done ? 0.75 : 1 }}>
                            <div style={{ position: "absolute", left: 7, top: 9, bottom: 9, width: 2.5, background: line, borderRadius: 2 }} />
                            {stops.map((st, k) => (
                              <div key={st.tag} style={{ position: "relative", paddingBottom: k === 0 ? 11 : 0 }}>
                                <span style={{ position: "absolute", left: -20, top: 3, width: 13, height: 13, borderRadius: "50%", background: st.filled ? line : "#fff", border: `2.5px solid ${line}`, boxSizing: "border-box" }} />
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                  <span style={{ fontSize: 14, fontWeight: 900, color: NAVY, background: "#eef1f6", borderRadius: 4, padding: "0 5px", flexShrink: 0 }}>{st.tag}</span>
                                  <span style={{ fontSize: 15, fontWeight: 800, color: "#0F1A30", minWidth: 0, flex: 1, overflowWrap: "anywhere", wordBreak: "keep-all" }}>{st.name || "-"}</span>
                                  <span style={{ marginLeft: "auto", fontSize: 14, fontWeight: 800, color: "#1F2A44", flexShrink: 0 }}>{st.time}</span>
                                </div>
                                <div style={{ fontSize: 14, fontWeight: 600, color: "#3A4A66", marginTop: 2, overflowWrap: "anywhere" }}>{st.addr || "-"}</div>
                                {st.ev.length > 0 && <div style={{ fontSize: 14, fontWeight: 800, color: "#0F1A30", marginTop: 1 }}>{st.ev.join(" · ")}</div>}
                              </div>
                            ))}
                          </div>

                          {/* 차량·화물 / 구간거리 */}
                          <div style={{ marginTop: 10, paddingTop: 9, borderTop: "1px dashed #e2e7ef", display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 700, color: "#3A4A66" }}>
                            <span style={{ minWidth: 0, flex: 1, overflowWrap: "anywhere" }}>{[activeOrder.차량종류, activeOrder.차량톤수, activeOrder.화물내용].filter(Boolean).join(" · ") || "-"}</span>
                            <span style={{ marginLeft: "auto", flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 4 }}>
                              <span style={{ color: "#5B6B85" }}>구간</span>
                              <RouteDistanceBadge fromAddr={activeOrder.상차지주소} toAddr={activeOrder.하차지주소} />
                            </span>
                          </div>

                          {/* 진행중 — 단계 진행선 + 남은 거리·시간(도착예상) 한 줄 */}
                          {accepted && (
                            <div style={{ marginTop: 10, background: "#f4f7fb", borderRadius: 10, padding: "11px 8px 10px" }}>
                              <FleetStepper order={activeOrder} phase={ph} large={13} />
                              {ph !== "하차지도착" && (
                                <div style={{ marginTop: 10, paddingTop: 9, borderTop: "1px solid #e2e7ef", padding: "9px 4px 0" }}>
                                  <div style={{ fontSize: 14, fontWeight: 700, color: "#5B6B85", marginBottom: 2 }}>남은 거리 · 시간 (현재 위치 기준)</div>
                                  <RemainEtaText order={activeOrder} driverId={d.id} location={d.location} phase={ph} style={{ fontSize: 14 }}
                                    fallback={<span style={{ fontSize: 14, color: "#5B6B85", fontWeight: 700 }}>위치 확인 후 계산됩니다</span>} />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        );
                        }} />
                      ) : (
                        <div style={{ fontSize: 14, color: "#5B6B85", marginBottom: 8 }}>오늘 배차된 오더가 없습니다</div>
                      )}
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                        <div style={{ background: "#F5F8FD", borderRadius: 9, padding: "10px 12px" }}>
                          <div style={{ fontSize: 14, fontWeight: 700, color: "#5B6B85", letterSpacing: ".06em", textTransform: "uppercase", marginBottom: 4 }}>거주지</div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: NAVY }}>{d.거주지 || "-"}</div>
                        </div>
                        <div style={{ background: "#F5F8FD", borderRadius: 9, padding: "10px 12px" }}>
                          <div style={{ fontSize: 14, fontWeight: 700, color: "#5B6B85", letterSpacing: ".06em", textTransform: "uppercase", marginBottom: 4 }}>근무가능요일</div>
                          {(d.근무요일 && d.근무요일.length) ? (
                            <span style={{ display: "inline-flex", gap: 3 }}>
                              {d.근무요일.map(w => {
                                const isToday = w === weekdayKoOf(todayStr);
                                return (
                                  <span key={w} style={{
                                    display: "inline-flex", alignItems: "center", justifyContent: "center",
                                    width: 18, height: 18, borderRadius: "50%", fontSize: 14, fontWeight: 800,
                                    color: isToday ? "#fff" : "#0F1A30",
                                    background: isToday ? "#0F1A30" : "transparent",
                                  }}>{w}</span>
                                );
                              })}
                            </span>
                          ) : <div style={{ fontSize: 14, fontWeight: 700, color: NAVY }}>전일 가능</div>}
                        </div>
                      </div>
                    </div>

                    {/* 확장 상세 */}
                    {expanded && (
                      <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid #EEF2F8" }}>
                        <MobileManagerBadge driver={d} staff={companyStaff} canDelegate={canDelegate} onAssign={assignDriverManager} />

                        {/* 오늘/누적 매출 */}
                        {(() => {
                          const rev = revenueFor(d);
                          return (
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
                              <div style={{ background: NAVY, borderRadius: 9, padding: "10px 12px" }}>
                                <div style={{ fontSize: 14, fontWeight: 700, color: "rgba(255,255,255,.85)", letterSpacing: ".06em", textTransform: "uppercase", marginBottom: 4 }}>오늘 매출</div>
                                <div style={{ fontSize: 15, fontWeight: 800, color: "#fff" }}>{rev.today.toLocaleString()}원</div>
                              </div>
                              <div style={{ background: "#F5F8FD", borderRadius: 9, padding: "10px 12px" }}>
                                <div style={{ fontSize: 14, fontWeight: 700, color: "#5B6B85", letterSpacing: ".06em", textTransform: "uppercase", marginBottom: 4 }}>누적 매출</div>
                                <div style={{ fontSize: 15, fontWeight: 800, color: NAVY }}>{rev.cumulative.toLocaleString()}원</div>
                              </div>
                            </div>
                          );
                        })()}

                        {/* 오늘 배차 노선 전체 — 첫 건은 카드 상단(탭 없이도 보임)에 이미 나오므로,
                            오더가 2건 이상일 때만 PC 노선표처럼 순번 목록으로 전부 보여준다.
                            ★ 사용자 요청 — 줄바꿈 블록 대신 가로형식 표, 중앙정렬, 탭하면
                            오더상세내역 팝업. */}
                        {(() => {
                          if (todays.length < 2) return null;
                          return (
                            <div style={{ marginBottom: 10, display: "flex", flexDirection: "column", gap: 6 }}>{/* ⭐ 2026-11-06 모바일 — 가로 표 대신 카드 목록(가로 스크롤 없음) */}
                              {todays.map((r, i) => {
                                const curO = pickCurrentOrder(todays);
                                const smeta = mobileOrderStatusMeta(r, curO ? (curO._id ?? curO.id) : null);
                                return (
                                  <div key={r._id || i} role="button" tabIndex={0}
                                    onClick={(e) => { e.stopPropagation(); setDetailOrder({ ...r, __currentId: curO ? (curO._id ?? curO.id) : null }); }}
                                    style={{ border: "1px solid #E3E8F0", borderRadius: 10, padding: "8px 10px", cursor: "pointer", background: "#fff" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                      <span style={{ fontSize: 14, fontWeight: 900, color: "#fff", background: NAVY, borderRadius: 6, padding: "0 7px" }}>{i + 1}</span>
                                      <span style={{ fontSize: 14, fontWeight: 700, color: "#3A4A66" }}>{r.상차일 || "-"} {r.상차시간 || "즉시"} → {r.하차일 || r.상차일 || "-"} {r.하차시간 || "즉시"}</span>
                                      <span style={{ marginLeft: "auto", fontSize: 14, fontWeight: 800, padding: "2px 8px", borderRadius: 99, background: smeta.bg, color: smeta.color }}>{smeta.label}</span>
                                      <ModBadge order={r} />
                                    </div>
                                    <div style={{ fontSize: 14, fontWeight: 700, color: NAVY, marginTop: 4, overflowWrap: "anywhere" }}>
                                      {r.상차지명 || "-"}(<ShortAddr addr={r.상차지주소} />) <span style={{ color: "#5B6B85" }}>→</span> {r.하차지명 || "-"}(<ShortAddr addr={r.하차지주소} />)
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}

                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
                          {(() => {
                            const km = d.총거리 || 0;
                            const vt = String(d.vehicleType || "").replace(/\s/g,"");
                            const eff = /25|28/.test(vt)?3.0:/11|15|18/.test(vt)?3.5:/1[^0-9]|2\.5|소형/.test(vt)?5.5:4.0;
                            const fuelCost = km > 0 ? Math.round(km/eff*1750) : 0;
                            return [
                              ["연락처", d.phone ? formatPhone(d.phone) : "-"],
                              ["차량종류", d.vehicleType || "-"],
                              ["이동거리", `${km.toFixed(2)} km`],
                              ["연료비 추정", km > 0 ? `${fuelCost.toLocaleString()}원` : "-"],
                            ];
                          })().map(([label, val]) => (
                            <div key={label} style={{ background: "#F5F8FD", borderRadius: 9, padding: "10px 12px" }}>
                              <div style={{ fontSize: 14, fontWeight: 700, color: "#5B6B85", letterSpacing: ".06em", textTransform: "uppercase", marginBottom: 4 }}>{label}</div>
                              <div style={{ fontSize: 14, fontWeight: 700, color: NAVY }}>{val}</div>
                            </div>
                          ))}
                        </div>
                        {d.location && (
                          <div style={{ marginTop: 0, background: "#F5F8FD", borderRadius: 9, padding: "10px 12px", display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                            <svg width="14" height="14" fill="none" stroke={NAVY} strokeWidth="2" viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>
                            <span style={{ fontSize: 14, color: NAVY, fontWeight: 600 }}>
                              {d.location.lat.toFixed(5)}, {d.location.lng.toFixed(5)}
                            </span>
                          </div>
                        )}
                        {/* 지도 보기 버튼 */}
                        <button
                          onClick={(e) => handleViewOnMap(d, e)}
                          style={{ width: "100%", padding: "10px", borderRadius: 10, border: "none", background: NAVY, color: "white", fontSize: 14, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 7 }}
                        >
                          <svg width="14" height="14" fill="none" stroke="white" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>
                          지도에서 경로 보기
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══ 지도 ═══ */}
      {/* 🛰 2026-11-25 관제 지도 = 관제실 다크(PC 관제현황과 같은 톤) · 위에서 본 트럭(운전석 색 = 통합 상태 · 머리 = 달리는 방향) */}
      {activeSection === "map" && (() => {
        const D = lookB // 🎨 2026-11-26 B 지도 중심 라이트
          ? { bg: "#F3F5F9", panel: "#FFFFFF", panel2: "#F7F9FC", line: "#E3E8F0", line2: "#DCE3EE", text: "#0F1A30", sub: "#5B6B85", dim: "#6B7A95", accent: "#0284C7", on: "#EAF1FF", soft: "#1B2B4B", body: "#3A4A66", float: "rgba(255,255,255,.96)", edge: "#C9D6EE", glow: "rgba(2,132,199,.12)", map: "#E9EDF3", blue2: "#2D4C82" }
          : { bg: "#070D1A", panel: "#0A1222", panel2: "#0E1A30", line: "#1A2742", line2: "#22345A", text: "#E6EDF8", sub: "#8796AE", dim: "#6B7A95", accent: "#38BDF8", on: "#11223F", soft: "#CFE0FF", body: "#C9D5E8", float: "rgba(10,18,34,.88)", edge: "#2B4F8C", glow: "rgba(56,189,248,.12)", map: "#08111F", blue2: "#7FA4E6" };
        const located = drivers.filter(d => d.location);
        const grp = (ph) => (ph === "운송중" ? "run" : /상차/.test(ph) ? "load" : /하차/.test(ph) ? "unload" : (ph === "배차대기" || ph === "오더확인중") ? "wait" : "rest");
        const cnt = { run: 0, load: 0, unload: 0, wait: 0, rest: 0 };
        drivers.forEach(d => { cnt[grp(phaseOf(d))] += 1; });
        const online = drivers.filter(d => d.active).length;
        const selPh = mapSelected ? phaseOf(mapSelected) : null;
        const selHint = pathHeading(displayPath);
        return (
        <div className="mfv-dark" style={{ background: D.bg, color: D.text, marginTop: 12 }}>
          <style>{TRUCK_CSS}</style>
          {/* 요약 줄 */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: `1px solid ${D.line}` }}>
            <span style={{ width: 9, height: 9, borderRadius: 99, background: "#34D399", boxShadow: "0 0 8px #34D399", animation: "mfvBlink 1.5s ease-in-out infinite", flexShrink: 0 }} />
            <div style={{ lineHeight: 1.15 }}><div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: ".2em", color: D.blue2 }}>FLEET CONTROL</div><div style={{ fontSize: 16, fontWeight: 900 }}>관제 지도</div></div>
            <div style={{ marginLeft: "auto", display: "flex", gap: 14, textAlign: "right" }}>
              {[["운행", cnt.run, lookB ? "#1D4ED8" : "#60A5FA"], ["상하차", cnt.load + cnt.unload, lookB ? "#7E22CE" : "#C084FC"], ["대기", cnt.wait, lookB ? "#B45309" : "#FBBF24"], ["접속", `${online}/${drivers.length}`, lookB ? "#15803D" : "#34D399"]].map(([l, v, c]) => (
                <div key={l}><div style={{ fontSize: 11, fontWeight: 700, color: D.sub }}>{l}</div><div style={{ fontSize: 17, fontWeight: 900, color: c, lineHeight: 1.15 }}>{v}</div></div>
              ))}
            </div>
          </div>

          <div style={{ padding: "10px 16px 0", display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 800, color: D.sub }}>화면</span>
            <FleetLookSwitch look={lookB ? "B" : "A"} size="sm" />
          </div>
          {/* 기사 고르기 칩 */}
          <div className="no-scrollbar" style={{ display: "flex", gap: 8, overflowX: "auto", padding: "10px 16px", scrollbarWidth: "none" }}>
            {drivers.map(d => {
              const color = truckColor(phaseOf(d));
              const sel = mapSelected?.id === d.id;
              return (
                <button key={d.id}
                  onClick={() => {
                    // 🛠 2026-11-26 이미 고른 기사 칩을 다시 누르면 지도만 그 기사로(선택 풀기는 아래 카드 [닫기])
                    if (sel) { focusOn(d); return; }
                    setMapSelected(d); focusOn(d);
                  }}
                  style={{
                    padding: "0 13px", height: 36, borderRadius: 99,
                    border: sel ? `1px solid ${D.accent}` : `1px solid ${D.line2}`,
                    background: sel ? D.on : D.panel2,
                    color: sel ? D.text : D.body, opacity: d.active ? 1 : 0.6,
                    fontSize: 14, fontWeight: 800, whiteSpace: "nowrap", cursor: "pointer", flexShrink: 0,
                    display: "flex", alignItems: "center", gap: 7,
                  }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: color, boxShadow: d.active ? `0 0 6px ${color}` : "none", display: "inline-block" }} />
                  {d.이름}
                </button>
              );
            })}
            {drivers.length === 0 && (
              <span style={{ fontSize: 14, color: D.sub, padding: "6px 0" }}>등록된 기사님이 없습니다</span>
            )}
          </div>

          {/* 지도 */}
          <div style={{ height: "64vh", minHeight: 380, position: "relative" }}>
            <MapContainer
              className={lookB ? "lw-light-map" : "lw-dark-map"}
              center={mapSelected?.location ? [mapSelected.location.lat, mapSelected.location.lng] : [37.5665, 126.9780]}
              zoom={mapSelected?.location ? 14 : 11}
              scrollWheelZoom
              style={{ height: "100%", width: "100%", background: D.map }}
            >
              <MapRecenter center={mapCenter || mapSelected?.location} />
              {displayPath.length >= 2 && <FitPath points={displayPath} resetKey={mapSelected?.id} />}
              <TileLayer key={lookB ? "tl-light" : "tl-dark"} className={lookB ? "lw-light-tiles" : "lw-dark-tiles"} tileSize={512} zoomOffset={-1} url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap" />
              <TrafficOverlay />{/* 🚦 2026-11-22 사고 · 공사 · 통제 */}

              {/* ⭐ 이동 동선 — 점 대신 매끈한 선 + 출발점/상태 변경 지점만 표시(PC와 동일) */}
              {selectedPath.length >= 2 && <LeafletTrack points={selectedPath} statusColors={STATUS_COLORS} />}

              {/* 기사 현재 위치 — 위에서 본 트럭 */}
              {located.map(d => {
                const sel = mapSelected?.id === d.id;
                const ph = phaseOf(d);
                const spd = Math.round(Number(d.speed) || 0);
                return (
                <Marker
                  key={d.id}
                  position={[d.location.lat, d.location.lng]}
                  icon={makeTruckIcon({
                    color: truckColor(ph),
                    heading: headingFor(d.id, d.location, sel ? selHint : null),
                    label: sel ? `${d.이름 || ""} · ${spd > 3 ? `${spd}km/h` : ph}` : [d.이름, String(d.차량번호 || "").replace(/\s/g, "").slice(-4)].filter(Boolean).join(" "),
                    selected: sel, offline: !d.active,
                  })}
                  zIndexOffset={sel ? 1000 : 0}
                  eventHandlers={{ click: () => setMapSelected(prev => prev?.id === d.id ? null : d) }}
                >
                  <Popup offset={[0, -24]}>
                    <div style={{ fontSize: 14, lineHeight: 1.8, minWidth: 140, fontFamily: "'Noto Sans KR',sans-serif" }}>
                      <div style={{ fontWeight: 800, color: NAVY, marginBottom: 3, fontSize: 14 }}>
                        {d.이름}
                        <span style={{ fontWeight: 600, color: "#5B6B85", fontSize: 14, marginLeft: 6 }}>{d.차량번호}</span>
                      </div>
                      <div style={{ fontWeight: 800, color: FLEET_PHASE_COLORS[ph] || NAVY, fontSize: 14 }}>{ph}</div>
                      <div style={{ color: "#5B6B85", fontSize: 14, marginTop: 2 }}>이동거리: {d.총거리.toFixed(1)} km</div>
                      <div style={{ color: "#5B6B85", fontSize: 14, marginTop: 1 }}>{timeAgo(d.updatedAt)} · <SpeedBadge d={d} size={11} /></div>
                    </div>
                  </Popup>
                </Marker>
                );
              })}
            </MapContainer>
            {selectedPath.length >= 2 && <MapLegend showTraffic={false} />}

            {/* 지도 위 버튼 */}
            <div style={{ position: "absolute", top: 10, left: 10, zIndex: 1000, display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ height: 34, padding: "0 11px", borderRadius: 9, background: D.float, border: `1px solid ${D.line2}`, fontSize: 13, fontWeight: 800, color: D.soft, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: D.accent, animation: "mfvBlink 1.5s ease-in-out infinite" }} />
                지도 {located.length}대
              </span>
              <button
                onClick={handleMapRefresh}
                title="위치 즉시 새로고침"
                style={{ height: 34, padding: "0 11px", borderRadius: 9, background: D.float, border: `1px solid ${D.line2}`, fontSize: 13, fontWeight: 800, color: D.soft, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}
              >
                <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                새로고침
              </button>
            </div>
            {/* 경로 로딩 표시 — 기사/날짜 변경 시에만 잠깐 표시(🗺 2026-12-03 오른쪽 위는 지도 도구 자리라 왼쪽 [지도 N대] 줄 아래로) */}
            {mapSelected && selectedPath.length >= 2 && roadPath.length < 2 && !osrmDoneRef.current && (
              <div style={{ position: "absolute", top: 50, left: 10, zIndex: 1000, background: D.float, border: `1px solid ${D.line2}`, borderRadius: 9, padding: "6px 11px", fontSize: 13, color: D.soft, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ width: 10, height: 10, border: `2px solid ${D.soft}`, borderTopColor: "transparent", borderRadius: "50%", animation: "spin .8s linear infinite" }} />
                경로 계산중...
              </div>
            )}
          </div>

          {/* 따라가는 차량 카드 */}
          {mapSelected ? (
            <div style={{ padding: "14px 16px 18px", background: D.panel, borderTop: `1px solid ${D.line}` }}>
              <div style={{ padding: "12px 14px", borderRadius: 14, background: D.panel2, border: `1px solid ${D.edge}`, boxShadow: `0 0 0 1px ${D.glow}` }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: ".18em", color: D.accent }}>따라가는 중</span>
                  <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: 700, color: D.sub }}>{timeAgo(mapSelected.updatedAt)}</span>
                  <button
                    onClick={() => { setMapSelected(null); setGpsTracks([]); setRoadPath([]); }}
                    style={{ height: 30, padding: "0 10px", border: `1px solid ${D.line2}`, background: "transparent", borderRadius: 8, fontSize: 13, color: D.sub, cursor: "pointer", fontWeight: 700 }}
                  >닫기</button>
                </div>
                <div style={{ marginTop: 4, display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                  <b style={{ fontSize: 17, fontWeight: 900 }}>{mapSelected.이름}</b>
                  <span style={{ fontSize: 13, fontWeight: 800, color: D.body }}>{mapSelected.차량번호}</span>
                  <span style={{ alignSelf: "center", display: "inline-flex", gap: 4 }}><ClientTag d={mapSelected.raw || {}} size={12} /><LocHealthTag d={mapSelected.raw || {}} size={12} /></span>
                  <span style={{ marginLeft: "auto", fontSize: 13, fontWeight: 900, color: truckColor(selPh) }}>{selPh}</span>
                </div>
                {(() => {
                  // 📍 2026-11-26 위치가 끊겼거나 휴대폰 설정 문제 → [위치 설정 요청](PC 관제현황과 같음)
                  const raw = mapSelected.raw || {};
                  const h = locHealthOf(raw);
                  const fix = locFixStateOf(raw);
                  const upMs = mapSelected.updatedAt?.toMillis ? mapSelected.updatedAt.toMillis() : mapSelected.updatedAt?.seconds ? mapSelected.updatedAt.seconds * 1000 : 0;
                  const live = !!mapSelected.active && upMs && Date.now() - upMs < 10 * 60 * 1000;
                  const stale = !!mapSelected.location && !live && !["퇴근", "최종퇴근", "휴차"].includes(mapSelected.상태);
                  // 🛠 2026-11-26 버튼은 항상 보인다(예전: 위치가 끊겼거나 문제가 있을 때만 → 정상 기사에게는 버튼이 안 보여 헷갈렸다)
                  const warn = !!(h && !h.ok) || stale;
                  const tone = fix?.key === "done" ? "#10B981" : "#F59E0B";
                  return (
                    <div style={{ marginTop: 8, padding: warn || fix ? "10px 12px" : 0, borderRadius: 10, background: warn || fix ? D.panel : "transparent", border: warn || fix ? `1px solid ${D.line2}` : 0 }}>
                      {warn && <div style={{ fontSize: 13, fontWeight: 800, lineHeight: 1.5, color: h && !h.ok ? "#EF4444" : tone }}>
                        {h && !h.ok ? h.probs.join(" · ") : "위치가 안 들어오고 있어요"}
                      </div>}
                      {fix && <div style={{ fontSize: 12.5, fontWeight: 800, color: tone, marginTop: 2 }}>{fix.key === "done" ? `기사님이 설정을 확인했어요 · ${timeAgo(fix.at)}` : `위치 설정 요청 보냄 · ${timeAgo(fix.at)} · 아직 확인 전`}</div>}
                      <button type="button" onClick={() => sendLocFixRequest(mapSelected)}
                        style={{ marginTop: warn || fix ? 8 : 0, width: "100%", height: 40, borderRadius: 10, border: `1px solid ${warn ? "#F59E0B" : D.line2}`, background: "transparent", color: warn ? "#F59E0B" : D.body, fontSize: 14.5, fontWeight: 900, cursor: "pointer" }}>
                        {fix?.key === "sent" ? "위치 설정 다시 요청" : "위치 설정 요청 보내기"}
                      </button>
                    </div>
                  );
                })()}
                {(() => {
                  const ao = pickCurrentOrder(ordersFor(mapSelected) || []);
                  if (!ao) return null;
                  return <div style={{ marginTop: 6, fontSize: 13, fontWeight: 700, color: D.body }}><RemainText order={ao} location={mapSelected.location} phase={selPh} /></div>;
                })()}
                <div style={{ marginTop: 10, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {[
                    { label: "이동거리", val: `${mapSelected.총거리.toFixed(1)} km` },
                    { label: "평균 속도", val: avgSpeed !== null ? `${avgSpeed} km/h` : "-" },
                    { label: "경로 점", val: gpsTracks.length > 0 ? `${gpsTracks.length}개` : `${selectedPath.length}개`, sub: gpsTracks.length > 0 ? "GPS" : "상태기록" },
                  ].map(({ label, val, sub }) => (
                    <div key={label} style={{ background: D.panel2, border: `1px solid ${D.line}`, borderRadius: 10, padding: "9px 10px" }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: D.dim, marginBottom: 3 }}>{label}</div>
                      <div style={{ fontSize: 15, fontWeight: 900 }}>{val}</div>
                      {sub && <div style={{ fontSize: 11.5, color: D.dim, marginTop: 1 }}>{sub}</div>}
                    </div>
                  ))}
                </div>
                {mapSelected.location && (
                  <div style={{ marginTop: 8, fontSize: 12.5, fontWeight: 700, color: D.dim }}>
                    현재 좌표 {mapSelected.location.lat.toFixed(5)}, {mapSelected.location.lng.toFixed(5)}
                  </div>
                )}
                <button type="button" onClick={() => setReplayFor(mapSelected)}
                  style={{ marginTop: 10, width: "100%", height: 44, borderRadius: 11, border: 0, background: lookB ? "#0F1A30" : "#38BDF8", color: lookB ? "#fff" : "#04111F", fontSize: 15, fontWeight: 900, cursor: "pointer" }}>
                  이동 기록 보기 · 출근부터 퇴근까지
                </button>
              </div>
            </div>
          ) : (
            <div style={{ padding: "16px", background: D.panel, borderTop: `1px solid ${D.line}`, textAlign: "center", fontSize: 14, fontWeight: 700, color: D.sub }}>
              위에서 기사를 고르면 따라가면서 이동 경로를 보여 줘요
            </div>
          )}
        </div>
        );
      })()}

      {/* ═══ 실시간 활동 피드 ═══ */}
      {activeSection === "feed" && (
        <div style={{ padding: "12px 16px 0" }}>
          {filteredFeed.length === 0 ? (
            <div style={{ padding: "40px 0", textAlign: "center", color: "#5B6B85", fontSize: 14 }}>
              기사님이 버튼을 누르면 여기에 표시됩니다
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
              {filteredFeed.map((log, i) => {
                const color = STATUS_COLORS[log.status] || "#9AA9C3";
                const name = log.driverName || driversMap[log.uid]?.이름 || "-";
                const carNo = log.carNo || driversMap[log.uid]?.차량번호 || "-";
                return (
                  <div key={log.id} style={{
                    display: "flex", alignItems: "flex-start", gap: 12,
                    padding: "13px 0", borderBottom: i < filteredFeed.length - 1 ? "1px solid #EEF2F8" : "none",
                  }}>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 3, flexShrink: 0 }}>
                      <div style={{ width: 10, height: 10, borderRadius: "50%", background: color, boxShadow: `0 0 0 3px ${color}22` }} />
                      {i < filteredFeed.length - 1 && (
                        <div style={{ width: 1, minHeight: 16, flex: 1, background: "#E3E8F0", marginTop: 4 }} />
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", marginBottom: 3 }}>
                        <span style={{ fontSize: 14, fontWeight: 800, color: "#0F1A30" }}>{name}</span>
                        <span style={{ fontSize: 14, color: "#5B6B85", fontWeight: 700, letterSpacing: "0.04em" }}>{carNo}</span>
                        <span style={{ fontSize: 14, fontWeight: 700, color, background: `${color}18`, padding: "2px 8px", borderRadius: 99 }}>{log.status}</span>
                      </div>
                      {log.location?.lat != null && (
                        <div style={{ fontSize: 14, color: "#5B6B85", marginBottom: 2 }}>
                          {log.location.lat.toFixed(5)}, {log.location.lng.toFixed(5)}
                        </div>
                      )}
                      <div style={{ fontSize: 14, color: "#5B6B85" }}>{formatDateTime(log.timestamp)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══ 차량 관리 — 기사앱에서 입력한 주행거리·정비·만기를 보고 같이 고친다 ═══ */}
      {activeSection === "vehicle" && (
        <MobileVehicleCare drivers={drivers} driversRaw={driversRaw} by={`${companyStaffRaw.find((u) => u.id === myUid)?.name || auth.currentUser?.email || "직원"}(직원)`} />
      )}

      {/* ═══ 출근기록 ═══ */}
      {activeSection === "attendance" && (
        <MobileAttendance logs={attendanceLogs} drivers={drivers} />
      )}

      {detailOrder && <MobileOrderDetailModal order={detailOrder} currentId={detailOrder.__currentId ?? null} onClose={() => setDetailOrder(null)} />}

      <style>{`
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes mfvRing{0%{transform:scale(1);opacity:.5}100%{transform:scale(2.2);opacity:0}}
        @keyframes mfvBlink{0%,100%{opacity:1}50%{opacity:.4}}
      `}</style>
    </div>
  );
}

// ─── MobileAttendance ─────────────────────────────────────────────────────────

function MobileAttendance({ logs, drivers }) {
  // ⭐ 버그수정 — UTC 기준 날짜 대신 KST 기준으로 "오늘"을 계산 (자정~오전 9시
  // 사이 하루 전날로 잘못 표시되던 문제).
  const todayStr = kstDateStrLocal();
  const [selectedDate, setSelectedDate] = useState(todayStr);

  const goDay = (delta) => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + delta);
    setSelectedDate(d.toISOString().slice(0, 10));
  };

  const { attendance, noShow } = useMemo(() => {
    const from = new Date(selectedDate + "T00:00:00");
    const to   = new Date(selectedDate + "T23:59:59");
    const byDriver = {};
    logs.forEach(log => {
      const t = resolveTs(log.timestamp);
      if (!t || t < from || t > to) return;
      if (!["출근", "퇴근", "최종퇴근"].includes(log.status)) return;
      const uid = log.uid;
      if (!byDriver[uid]) byDriver[uid] = { uid, name: log.driverName || "-", carNo: log.carNo || "-", checkIn: null, checkOut: null, isFinal: false, distance: null };
      const e = byDriver[uid];
      if (log.status === "출근" && (!e.checkIn || t < e.checkIn)) e.checkIn = t;
      if ((log.status === "퇴근" || log.status === "최종퇴근") && (!e.checkOut || t > e.checkOut)) {
        e.checkOut = t;
        if (log.status === "최종퇴근") { e.isFinal = true; e.distance = log.finalDistance ?? null; }
      }
    });
    const attendedUids = new Set(Object.keys(byDriver));
    const noShow = selectedDate === todayStr ? drivers.filter(d => !attendedUids.has(d.id)) : [];
    return {
      attendance: Object.values(byDriver).sort((a, b) => (a.checkIn?.getTime() || 0) - (b.checkIn?.getTime() || 0)),
      noShow,
    };
  }, [logs, selectedDate, drivers, todayStr]);

  const fmtT = (d) => d ? `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}` : "--";

  const dateLabel = (() => {
    const d = new Date(selectedDate);
    return `${d.getMonth()+1}/${d.getDate()} (${["일","월","화","수","목","금","토"][d.getDay()]})`;
  })();

  return (
    <div style={{ padding: "12px 16px 0" }}>
      {/* 날짜 네비 */}
      <div style={{ background: "#fff", border: "1px solid #E3E8F0", borderRadius: 16, boxShadow: "0 1px 2px rgba(16,24,40,0.04), 0 8px 22px rgba(16,24,40,0.06)", padding: "14px 16px", marginBottom: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <span style={{ fontSize: 15, fontWeight: 800, color: NAVY }}>기사 출근 현황</span>
          <span style={{ fontSize: 14, color: "#5B6B85", fontWeight: 600 }}>{dateLabel}</span>
          <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
            <button onClick={() => goDay(-1)} style={{ padding: "5px 11px", border: "1px solid #E3E8F0", borderRadius: 7, background: "#fff", fontSize: 14, fontWeight: 600, color: "#3A4A66", cursor: "pointer" }}>이전</button>
            <button onClick={() => goDay(1)} disabled={selectedDate >= todayStr}
              style={{ padding: "5px 11px", border: "1px solid #E3E8F0", borderRadius: 7, background: "#fff", fontSize: 14, fontWeight: 600, color: selectedDate >= todayStr ? "#DCE3EE" : "#3A4A66", cursor: selectedDate >= todayStr ? "default" : "pointer" }}>다음</button>
            {selectedDate !== todayStr && (
              <button onClick={() => setSelectedDate(todayStr)} style={{ padding: "5px 11px", border: "none", borderRadius: 7, background: NAVY, color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>오늘</button>
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: 16 }}>
          {[
            { label: "출근", val: attendance.length, color: NAVY },
            { label: "미출근", val: Math.max(0, drivers.length - attendance.length), color: attendance.length < drivers.length ? "#0F1A30" : "#3A4A66" },
            { label: "근무중", val: attendance.filter(r => !r.checkOut).length, color: "#1B2B4B" },
            { label: "전체", val: drivers.length, color: "#5B6B85" },
          ].map(({ label, val, color }) => (
            <div key={label} style={{ textAlign: "center" }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#5B6B85", letterSpacing: ".05em" }}>{label}</div>
              <div style={{ fontSize: 20, fontWeight: 900, color }}>{val}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 출근 목록 */}
      {attendance.length === 0 ? (
        <div style={{ padding: "30px", textAlign: "center", color: "#5B6B85", fontSize: 14 }}>출근 기록이 없습니다</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {attendance.map((row, i) => {
            const workMs = row.checkIn && row.checkOut ? row.checkOut.getTime() - row.checkIn.getTime() : null;
            const workStr = workMs ? (() => { const h = Math.floor(workMs/3600000), m = Math.floor((workMs%3600000)/60000); return h > 0 ? `${h}시간 ${m}분` : `${m}분`; })() : null;
            return (
              <div key={row.uid} style={{ background: "#fff", border: "1px solid #E3E8F0", borderRadius: 16, boxShadow: "0 1px 2px rgba(16,24,40,0.04), 0 8px 22px rgba(16,24,40,0.06)", padding: "14px 16px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 14, fontWeight: 600, color: "#5B6B85" }}>{i + 1}</span>
                    <span style={{ fontSize: 16, fontWeight: 800, color: "#0F1A30" }}>{row.name}</span>
                    <span style={{ fontSize: 14, color: NAVY, fontWeight: 700, letterSpacing: "0.04em" }}>{row.carNo}</span>
                  </div>
                  {!row.checkOut
                    ? <span style={{ fontSize: 14, color: "#1B2B4B", fontWeight: 700, background: "#EEF3FB", padding: "2px 9px", borderRadius: 99 }}>근무중</span>
                    : row.isFinal
                      ? <span style={{ fontSize: 14, color: "#3A4A66", background: "#EEF2F8", padding: "2px 9px", borderRadius: 99 }}>최종퇴근</span>
                      : <span style={{ fontSize: 14, color: "#5B6B85", background: "#EEF2F8", padding: "2px 9px", borderRadius: 99 }}>퇴근</span>
                  }
                </div>
                <div style={{ display: "flex", gap: 16, fontSize: 14 }}>
                  <div>
                    <span style={{ color: "#5B6B85", fontSize: 14, fontWeight: 700 }}>출근</span>
                    <div style={{ color: "#1B2B4B", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{fmtT(row.checkIn)}</div>
                  </div>
                  <div>
                    <span style={{ color: "#5B6B85", fontSize: 14, fontWeight: 700 }}>퇴근</span>
                    <div style={{ color: row.checkOut ? "#3A4A66" : "#5B6B85", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{fmtT(row.checkOut)}</div>
                  </div>
                  {workStr && (
                    <div>
                      <span style={{ color: "#5B6B85", fontSize: 14, fontWeight: 700 }}>근무시간</span>
                      <div style={{ color: "#3A4A66", fontWeight: 700 }}>{workStr}</div>
                    </div>
                  )}
                  {(() => {
                    const dist = row.distance != null ? row.distance : (drivers.find(d => d.id === row.uid)?.총거리 ?? null);
                    return dist != null ? (
                      <div>
                        <span style={{ color: "#5B6B85", fontSize: 14, fontWeight: 700 }}>이동거리</span>
                        <div style={{ color: "#3A4A66", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{dist.toFixed(1)} km</div>
                      </div>
                    ) : null;
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 미출근 기사 (오늘만) */}
      {selectedDate === todayStr && noShow.length > 0 && (
        <div style={{ background: "#fff", border: "1px solid #E3E8F0", borderRadius: 16, boxShadow: "0 1px 2px rgba(16,24,40,0.04), 0 8px 22px rgba(16,24,40,0.06)", padding: "14px 16px", marginTop: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: NAVY, marginBottom: 10 }}>미출근 기사 ({noShow.length}명)</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {noShow.map(d => (
              <div key={d.id} style={{ padding: "5px 12px", border: "1px solid #E3E8F0", borderRadius: 8, fontSize: 14, color: "#3A4A66", fontWeight: 600, display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#DCE3EE", display: "inline-block" }} />
                {d.이름} <span style={{ color: "#5B6B85", fontWeight: 500, fontSize: 14 }}>{d.차량번호}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
