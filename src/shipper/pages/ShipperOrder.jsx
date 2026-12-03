import { loadTmap } from "../../tmapLoader";
import { attachTmapTraffic } from "../../trafficTmap"; // 🚦 2026-11-22 교통 돌발상황(ITS)
import { drawTmapViaMarkers, viaCoordsFor } from "../../mapStyle"; // 📍 2026-12-03 경유지 핀
import { drawTmapTrafficRoute } from "../../mapStyle";
import { useState, useEffect, useRef, useMemo } from "react";
import { db, auth } from "../../firebase";
import { readTransportListForShipper } from "../../publicCompanies"; // 🔒 2026-11-07 운송사 목록은 공개 목록 + 연동 운송사 코드만
import {
  addDoc,
  collection,
  serverTimestamp,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  limit,
  arrayUnion,
  deleteField,
} from "firebase/firestore";
import { updateDoc } from "../../orderWrite"; // ★ 오더 수정시각 자동 기록(여러 사용자 실시간 일치)
import { useNavigate, useSearchParams } from "react-router-dom";
import CustomDatePicker from "../../CustomDatePicker"; // 📅 2026-11-07 날짜는 프로그램 달력으로
import { kpConfirm } from "../../kpDialog";

// 운송사 프로그램(DispatchApp.jsx)의 등록일 컬럼은 별도 문자열 필드 "등록일"(YYYY-MM-DD)을
// 참조하는데, 화주사 등록 시 createdAt(serverTimestamp)만 기록하고 이 필드를 채우지 않아
// 운송사 화면에 등록일이 "-"로만 나오던 버그 — 등록 시 오늘 날짜를 함께 기록한다.
const todayStr = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

// 전화번호 하이픈 자동 포맷 (DispatchApp.jsx formatPhone과 동일 규칙)
const formatPhone = (phone) => {
  const p = String(phone ?? "").replace(/[^\d]/g, "");
  if (p.length === 11) return `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}`;
  if (p.length === 10) return `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`;
  return p;
};

// 경유지 목록은 정상적으로는 배열이지만, 다른 경로(전송하기/구버전 데이터 등)로
// 저장된 문서는 숫자키 맵 형태 등으로 들어올 수 있어 .filter() 호출 전 항상 배열로 정규화한다.
const safeStops = (v) => {
  if (Array.isArray(v)) return v;
  if (v && typeof v === "object") {
    const keys = Object.keys(v);
    if (keys.length > 0 && keys.every(k => /^\d+$/.test(k))) {
      return keys.sort((a, b) => Number(a) - Number(b)).map(k => v[k]);
    }
    if (v.업체명) return [v];
  }
  return [];
};

/* 시간 옵션 (오전/오후 형식) */
const timeOptions = Array.from({ length: 48 }, (_, i) => {
  const hour24 = Math.floor(i / 2);
  const minute = i % 2 === 0 ? "00" : "30";
  const isAM = hour24 < 12;
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return {
    value: `${String(hour24).padStart(2, "0")}:${minute}`,
    label: `${isAM ? "오전" : "오후"} ${hour12}시${minute === "30" ? " 30분" : ""}`,
  };
});

/* 24h → 오전/오후 변환 */
const fmt12 = (t) => {
  if (!t) return "-";
  const [h, m] = t.split(":").map(Number);
  const isAM = h < 12;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${isAM ? "오전" : "오후"} ${h12}시${m > 0 ? ` ${m}분` : ""}`;
};

const parseTonnage = (val = "") => {
  if (!val) return { num: "", unit: "톤" };
  const kg = val.match(/^([\d.]+)\s*kg$/i);
  if (kg) return { num: kg[1], unit: "kg" };
  const ton = val.match(/^([\d.]*)\s*톤?$/);
  if (ton) return { num: ton[1].replace("톤", ""), unit: "톤" };
  return { num: val, unit: "없음" };
};

// 수정이력 추적 대상 필드 (운송사 앱(DispatchApp.jsx)의 history 배열과 동일 포맷을 공유한다)
const HISTORY_TRACKED_FIELDS = [
  "상차지명", "상차지주소", "상차담당자명", "상차담당자번호",
  "하차지명", "하차지주소", "하차담당자명", "하차담당자번호",
  "차량종류", "차량톤수", "화물내용",
  "상차방법", "하차방법", "지급방식",
  "상차일", "상차시간", "하차일", "하차시간",
];
function buildHistoryEntries(prev, next, userEmail) {
  const entries = [];
  HISTORY_TRACKED_FIELDS.forEach((f) => {
    if (!(f in (next || {}))) return;
    const before = prev?.[f] ?? "";
    const after = next?.[f] ?? "";
    if (String(before) !== String(after)) {
      entries.push({ at: Date.now(), user: userEmail || "unknown", field: f, before, after });
    }
  });
  return entries;
}

// 배차상태는 저장된 값이 아니라 항상 실제 오더 데이터(차량번호/화주사확인대기/상태)로부터
// 계산한다 — ShipperStatus.jsx의 getStatus와 동일한 규칙 (배차완료 오더인데 폼에 저장된
// 값이 없어 "요청"으로 고정 표시되던 버그 수정).
const getDisplayStatus = (o) => {
  if (!o) return "요청";
  if (["취소", "배차취소", "오더취소", "취소됨"].includes(o.상태)) return "배차취소";
  if (o.차량번호 && String(o.차량번호).trim()) return "배차완료";
  if (o.화주사확인대기 === true) return "요청";
  return "배차중";
};

const getDate = (offset = 0) => { // ⭐ 2026-11-07 한국 날짜(예전엔 UTC라 오전 9시 전에 열면 어제 날짜가 기본값)
  const d = new Date(Date.now() + 9 * 3600e3);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

const ORDER_MONO = "'Noto Sans KR','Apple SD Gothic Neo','맑은 고딕','Malgun Gothic',sans-serif";
const SEARCH_TYPES = ["통합", "상차지명", "하차지명", "상차지주소", "하차지주소", "운송사명"];

const inputCls = "w-full border border-[#D5DEEC] rounded-[11px] px-3 h-11 text-sm text-[#0F1A30] font-semibold bg-white focus:ring-4 focus:ring-[#8FB0F0]/30 focus:border-[#2D4C82] outline-none transition";
const labelCls = "block text-[12px] font-extrabold text-[#5B6B85] mb-1.5 tracking-tight";

export default function ShipperOrder({ editData, onClose }) {
  const user = auth.currentUser;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editId = params.get("edit");

  const [company, setCompany] = useState("");
  const [linkedCo, setLinkedCo] = useState(""); // 🔒 2026-11-23 연동 운송사 — 같은 이름의 다른 화주사 오더가 섞이지 않게 오더 조회에 같이 건다
  const [loading, setLoading] = useState(!!editId);
  const [suggestions, setSuggestions] = useState([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [showDropdown, setShowDropdown] = useState(null);
  const [fixedTransport, setFixedTransport] = useState(null);
  const [transportList, setTransportList] = useState([]);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [coords, setCoords] = useState(null);
  const [routeInfo, setRouteInfo] = useState(null);
  const [companyEditable, setCompanyEditable] = useState(false);
  const [companyEdit, setCompanyEdit] = useState("");
  const [contactPicker, setContactPicker] = useState(null); // { field, item, contacts }
  const [contactQueue, setContactQueue] = useState([]); // 오더 불러오기 시 상/하차 모두 담당자 다중이면 순차 표시
  const [cargoRows, setCargoRows] = useState([{ qty: "", unit: "파레트", palletCo: "" }]);
  const [errors, setErrors] = useState({}); // { fieldKey: true }
  const [cargoRowErrors, setCargoRowErrors] = useState({}); // { rowIdx: true } — 파렛트사 미선택

  const updateCargoRow = (idx, key, value) => {
    setCargoRows(prev => prev.map((r, i) => i === idx ? { ...r, [key]: value } : r));
    if (key === "palletCo" && value) setCargoRowErrors(prev => (prev[idx] ? { ...prev, [idx]: false } : prev));
    if (key === "qty" && value) setErrors(prev => (prev.화물내용 ? { ...prev, 화물내용: false } : prev));
  };
  const addCargoRow = () => {
    setCargoRows(prev => prev.length >= 3 ? prev : [...prev, { qty: "", unit: "파레트", palletCo: "" }]);
  };
  const removeCargoRow = (idx) => {
    setCargoRows(prev => prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx));
  };
  const buildCargoSummary = (rows) => rows.filter(r => r.qty).map(r => `${r.qty}${r.unit}`).join("+");
  const buildPalletSummary = (rows) => {
    const totals = {};
    rows.forEach(r => {
      if (r.unit !== "파레트" || !r.qty || !r.palletCo) return;
      const label = r.palletCo === "KPP" ? "K" : r.palletCo === "아주" ? "AJ" : r.palletCo;
      totals[label] = (totals[label] || 0) + Number(r.qty);
    });
    return Object.entries(totals).map(([label, n]) => `${label} ${n}장`).join("+");
  };
  // 화물목록(배열) 없이 화물내용(문자열, 예: "1파레트")만 있는 오더 — 운송사에서 등록/전송된
  // 오더나 예전 방식으로 저장된 오더가 여기 해당한다. 문자열 전체를 그대로 qty에 넣으면
  // 수량 뒤에 단위가 그대로 붙어 있어, 다시 저장할 때 buildCargoSummary가 단위를 한 번 더
  // 붙여 "1파레트파레트"처럼 중복되는 원인이었다 — 알려진 단위 접미사를 분리해서 파싱한다.
  const CARGO_UNIT_SUFFIXES = ["파레트", "박스", "개"];
  const parseCargoSegment = (seg, fallbackUnit) => {
    const s = String(seg || "").trim();
    for (const u of CARGO_UNIT_SUFFIXES) {
      if (s.endsWith(u) && s.length > u.length) return { qty: s.slice(0, -u.length).trim(), unit: u, palletCo: "" };
    }
    return { qty: s, unit: fallbackUnit || "파레트", palletCo: "" };
  };
  const cargoRowsFromOrder = (item) =>
    Array.isArray(item?.화물목록) && item.화물목록.length
      ? item.화물목록.map(r => ({ qty: r.qty || "", unit: r.unit || "파레트", palletCo: r.palletCo || "" }))
      : item?.화물내용
        ? String(item.화물내용).split("+").map(seg => parseCargoSegment(seg, item?.화물단위))
        : [{ qty: "", unit: item?.화물단위 || "파레트", palletCo: "" }];

  const [viaModal, setViaModal] = useState(null); // { type: "상차" | "하차" }
  const emptyViaStop = () => ({ 업체명: "", 주소: "", 담당자: "", 담당자번호: "", 화물내용: "", 차량톤수: "", 상차시간: "", 하차시간: "", 방법: "" });

  // 오더 불러오기
  const [searchKeyword, setSearchKeyword] = useState("");
  const [searchType, setSearchType] = useState("통합");
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [loadedNotice, setLoadedNotice] = useState(false);

  const listRefTop = useRef(null);
  const listRefBottom = useRef(null);

  useEffect(() => {
  if (!previewOpen || !coords?.start || !coords?.end) return;
  let cancelled = false;
  const waitMapDiv = async () => {
    for (let i = 0; i < 20; i++) {
      const el = document.getElementById("shipper-map");
      if (el && el.offsetWidth > 0 && el.offsetHeight > 0) return el;
      await new Promise(r => setTimeout(r, 50));
    }
    return document.getElementById("shipper-map");
  };
  // 운송사 프로그램과 동일한 마커 아이콘(출발/도착 핀) — 디자인 일관성 유지
  const makePinIcon = (label, color) => {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="60" height="80" viewBox="0 0 60 80">
        <rect x="2" y="2" width="56" height="26" rx="13" ry="13" fill="${color}" stroke="white" stroke-width="2"/>
        <text x="30" y="20" text-anchor="middle" font-size="13" font-weight="bold" font-family="sans-serif" fill="white">${label}</text>
        <polygon points="25,26 35,26 30,36" fill="${color}"/>
        <circle cx="30" cy="60" r="9" fill="${color}" stroke="white" stroke-width="3"/>
        <line x1="30" y1="36" x2="30" y2="51" stroke="${color}" stroke-width="3"/>
      </svg>`;
    return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
  };
  const initMap = async () => {
    if (!window.Tmapv2?.Map) { loadTmap().catch(() => {}); setTimeout(initMap, 200); return; }
    const mapDiv = await waitMapDiv();
    if (!mapDiv || cancelled) return;
    mapDiv.innerHTML = "";
    const map = new window.Tmapv2.Map("shipper-map", {
      center: new window.Tmapv2.LatLng(coords.start.lat, coords.start.lon),
      width: "100%", height: "100%", zoom: 10,
    });
    attachTmapTraffic(map, "shipper-map"); // 🚦 2026-11-22 사고 · 공사 · 통제
    try {
      // 운송사 프로그램과 동일하게 서버 프록시(/api/route)를 통해 경로를 조회한다.
      // (Tmap API를 브라우저에서 직접 호출하면 CORS로 막혀 지도에 경로/마커가 전혀
      //  그려지지 않던 문제 — 운송사 화면은 이미 이 방식으로 정상 동작 중이었다.)
      const API_BASE = import.meta.env.VITE_API_BASE || "";
      const viaAddrs = [
        ...(form.경유상차목록 || []).filter(s => s.주소?.trim()).map(s => s.주소),
        ...(form.경유하차목록 || []).filter(s => s.주소?.trim()).map(s => s.주소),
      ];
      const res = await fetch(`${API_BASE}/api/route`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fromAddr: form.상차지주소, toAddr: form.하차지주소, viaPoints: viaAddrs }),
      });
      const data = await res.json();
      if (cancelled || !data?.path?.length) return;
      const linePath = data.path.map(([lng, lat]) => new window.Tmapv2.LatLng(lat, lng));
      drawTmapTrafficRoute(map, data);
      setRouteInfo({ distance: Number(data.distanceKm || 0).toFixed(1), time: Math.round(Number(data.durationMin || 0)) });

      const bounds = new window.Tmapv2.LatLngBounds();
      linePath.forEach((p) => { if (p) bounds.extend(p); });
      if (!bounds.isEmpty()) map.fitBounds(bounds);

      const markerStart = linePath[0];
      const markerEnd = linePath[linePath.length - 1];
      if (markerStart && markerEnd) {
        new window.Tmapv2.Marker({ position: markerStart, map, icon: makePinIcon("출발", "#2563eb"), iconSize: new window.Tmapv2.Size(60, 80), iconAnchor: new window.Tmapv2.Point(30, 80) });
        new window.Tmapv2.Marker({ position: markerEnd, map, icon: makePinIcon("도착", "#dc2626"), iconSize: new window.Tmapv2.Size(60, 80), iconAnchor: new window.Tmapv2.Point(30, 80) });
      }
      // 📍 2026-12-03 경유지 핀(경유1 상 · 경유2 하 …) — 경로 응답의 좌표(stops.vias) 순서 그대로
      const viaStops = [
        ...(form.경유상차목록 || []).filter(s => s.주소?.trim()).map(s => ({ kind: "pickup", name: s.업체명 || "", addr: s.주소 })),
        ...(form.경유하차목록 || []).filter(s => s.주소?.trim()).map(s => ({ kind: "drop", name: s.업체명 || "", addr: s.주소 })),
      ].map((v, i) => ({ ...v, n: i + 1 }));
      if (viaStops.length) {
        const placed = await viaCoordsFor(viaStops, data);
        if (cancelled) return;
        drawTmapViaMarkers(map, placed);
        placed.forEach((v) => bounds.extend(new window.Tmapv2.LatLng(v.lat, v.lon)));
        if (placed.length) map.fitBounds(bounds);
      }
    } catch (e) {
      console.error("경로 지도 실패:", e);
    }
  };
  initMap();
  return () => { cancelled = true; };
  }, [previewOpen, coords]);

  // 배차요청 확인 팝업: Enter=배차요청 전송, ESC=닫기
  useEffect(() => {
    if (!previewOpen) return;
    const handler = (e) => {
      if (e.key === "Enter") { e.preventDefault(); submit().then((ok) => { if (ok !== false) setPreviewOpen(false); }); }
      if (e.key === "Escape") setPreviewOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [previewOpen]);

  // 다른 화주사 계정으로 로그인했을 때 이전 계정의 데이터가 남아있지 않도록,
  // 계정 구분 없이 공용으로 저장되던 예전 방식의 키는 최초 마운트 시 제거한다.
  useEffect(() => {
    try {
      localStorage.removeItem("shipperOrderDraft");
      localStorage.removeItem("fixedTransport");
    } catch {}
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    const saved = localStorage.getItem(`fixedTransport_${user.uid}`);
    if (saved) {
      const parsed = JSON.parse(saved);
      setFixedTransport(parsed);
      setForm(p => ({ ...p, 운송사명: parsed.name, 운송사코드: parsed.code }));
    }
  }, [user]);

  useEffect(() => {
    // 🔒 2026-11-07 보안 점검 — 모든 운송사 신청서(회사 코드 포함) 대신 공개 목록 + 연동 운송사 코드만
    readTransportListForShipper(auth.currentUser?.uid).then((l) => setTransportList(l)).catch(() => setTransportList([]));
  }, []);

  useEffect(() => {
    if (!user) return;
    getDoc(doc(db, "users", user.uid)).then((snap) => {
      if (snap.exists()) {
        const d = snap.data();
        const name = d.companyName || d.회사명 || d.company || d.거래처명 || "";
        setCompany(name);
        setCompanyEdit(name);
        setLinkedCo(d.linkedTransportCompany?.companyName || "");
      } else {
        setCompany(`(주)${user.email?.split("@")[0] || "화주사"}`);
      }
    });
  }, [user]);

  const [form, setForm] = useState({
    청구운임: "",
    상차지명: "", 상차지주소: "", 상차담당자명: "", 상차담당자번호: "", 상차메모: "",
    하차지명: "", 하차지주소: "", 하차담당자명: "", 하차담당자번호: "", 하차메모: "",
    상차일: getDate(0), 상차시간: "08:00", 상차시간구분: "이후",
    하차일: getDate(0), 하차시간: "12:00", 하차시간구분: "이후",
    차량종류: "", 차량톤수: "", 차량톤수단위: "톤", 상차방법: "", 하차방법: "", 지급방식: "", 화물내용: "", 화물단위: "파레트",
    운송사명: "", 운송사코드: "",
    경유상차목록: [], 경유하차목록: [],
    독차: true, 혼적: false, 긴급: false,
  });

  const onChange = (k, v) => {
    setForm(p => ({ ...p, [k]: v }));
    setErrors(prev => (prev[k] ? { ...prev, [k]: false } : prev));
  };

  useEffect(() => {
    if (!editId) return;
    getDoc(doc(db, "shipperOrders", `orders__${editId}`)).then(snap => { // 🔒 2026-11-23 화주용 사본(청구운임만) — 원본은 운송사만 읽는다
      if (snap.exists()) {
        const data = snap.data();
        const { num, unit } = parseTonnage(data.차량톤수 || "");
        setForm(p => ({
          ...p, ...data, 차량톤수: num, 차량톤수단위: unit,
          경유상차목록: safeStops(data.경유상차목록),
          경유하차목록: safeStops(data.경유하차목록),
        }));
        setCargoRows(cargoRowsFromOrder(data));
      }
      setLoading(false);
    });
  }, [editId]);

  useEffect(() => {
    if (!editData) return;
    const { num, unit } = parseTonnage(editData.차량톤수 || "");
    setForm(p => ({
      ...p, ...editData, 차량톤수: num, 차량톤수단위: unit,
      경유상차목록: safeStops(editData.경유상차목록),
      경유하차목록: safeStops(editData.경유하차목록),
    }));
    setCargoRows(cargoRowsFromOrder(editData));
    setLoading(false);
  }, [editData]);

  const resetForm = () => {
    setForm({
      청구운임: "",
      상차지명: "", 상차지주소: "", 상차담당자명: "", 상차담당자번호: "", 상차메모: "",
      하차지명: "", 하차지주소: "", 하차담당자명: "", 하차담당자번호: "", 하차메모: "",
      상차일: getDate(0), 상차시간: "08:00", 상차시간구분: "이후",
      하차일: getDate(0), 하차시간: "12:00", 하차시간구분: "이후",
      차량종류: "", 차량톤수: "", 차량톤수단위: "톤", 상차방법: "", 하차방법: "", 지급방식: "", 화물내용: "", 화물단위: "파레트",
      운송사명: "", 운송사코드: "",
      경유상차목록: [], 경유하차목록: [],
      독차: true, 혼적: false, 긴급: false,
    });
    setCargoRows([{ qty: "", unit: "파레트", palletCo: "" }]);
    setSuggestions([]); setShowDropdown(null); setActiveIndex(-1);
    setErrors({}); setCargoRowErrors({});
    try { if (user?.uid) localStorage.removeItem(`shipperOrderDraft_${user.uid}`); } catch {}
  };

  /* 임시저장 (탭 이동/새로고침에도 작성 중이던 내용 유지) — 수정 모드에서는 사용 안 함.
     각 화주사 계정(uid)마다 완전히 분리된 key를 사용해, 다른 화주사 계정으로 로그인했을 때
     이전 계정이 작성 중이던 임시저장 내용이 절대 노출되지 않도록 한다. */
  useEffect(() => {
    if (editId || editData) return;
    if (!user?.uid) return;
    try {
      const saved = localStorage.getItem(`shipperOrderDraft_${user.uid}`);
      if (saved) {
        const draft = JSON.parse(saved);
        if (draft.form) setForm(p => ({ ...p, ...draft.form }));
        if (Array.isArray(draft.cargoRows) && draft.cargoRows.length) setCargoRows(draft.cargoRows);
        if (draft.companyEdit) { setCompanyEdit(draft.companyEdit); setCompanyEditable(true); }
      }
    } catch {}
  }, [user]);

  const skipFirstDraftSaveRef = useRef(true);
  useEffect(() => {
    if (editId || editData) return;
    if (!user?.uid) return;
    if (skipFirstDraftSaveRef.current) { skipFirstDraftSaveRef.current = false; return; }
    const hasContent = form.상차지명 || form.하차지명 || form.상차지주소 || form.하차지주소 || cargoRows.some(r => r.qty);
    try {
      if (hasContent) localStorage.setItem(`shipperOrderDraft_${user.uid}`, JSON.stringify({ form, cargoRows, companyEdit: companyEditable ? companyEdit : "" }));
      else localStorage.removeItem(`shipperOrderDraft_${user.uid}`);
    } catch {}
  }, [form, cargoRows, companyEdit, companyEditable, editId, editData, user]);

  const upsertPlace = async (data, type) => {
    const currentCompany = companyEditable ? companyEdit : company;
    const q = query(
      collection(db, "places"),
      where("userId", "==", user.uid),
      where("name", "==", data.name),
      where("type", "==", type)
    );
    const snap = await getDocs(q);
    const newContact = (data.담당자명 || data.담당자번호) ? { name: data.담당자명 || "", phone: data.담당자번호 || "" } : null;
    if (!snap.empty) {
      const existing = snap.docs[0].data();
      const prevContacts = Array.isArray(existing.contacts) ? existing.contacts : (
        (existing.담당자명 || existing.담당자번호) ? [{ name: existing.담당자명 || "", phone: existing.담당자번호 || "" }] : []
      );
      let contacts = prevContacts;
      if (newContact) {
        const dupIdx = prevContacts.findIndex(c => c.name === newContact.name && c.phone === newContact.phone);
        contacts = dupIdx >= 0 ? prevContacts : [newContact, ...prevContacts].slice(0, 5);
      }
      await updateDoc(doc(db, "places", snap.docs[0].id), {
        address: data.address, 담당자명: data.담당자명, 담당자번호: data.담당자번호,
        메모: data.메모, company: currentCompany, contacts, updatedAt: serverTimestamp(),
      });
    } else {
      await addDoc(collection(db, "places"), {
        ...data, type, userId: user.uid, company: currentCompany,
        contacts: newContact ? [newContact] : [],
        createdAt: serverTimestamp(),
      });
    }
  };

  const getCoords = async (addr) => {
    if (!addr) return null;
    try {
      const res = await fetch(
        `https://apis.openapi.sk.com/tmap/geo/fullAddrGeo?version=1&format=json&fullAddr=${encodeURIComponent(addr)}`,
        { headers: { Accept: "application/json", appKey: "rmzwkLwH9N4i9ayxDj9GR6l8hyFDaEk52ZQs4yer" } }
      );
      const data = await res.json();
      const coord = data?.coordinateInfo?.coordinate?.[0];
      if (!coord) return null;
      return { lat: Number(coord.lat), lon: Number(coord.lon) };
    } catch { return null; }
  };

  const validate = () => {
    const errs = {};
    const effectiveCompany = companyEditable ? companyEdit : company;
    if (!effectiveCompany?.trim()) errs.거래처명 = true;
    if (!form.상차지명?.trim()) errs.상차지명 = true;
    if (!form.상차지주소?.trim()) errs.상차지주소 = true;
    if (!form.하차지명?.trim()) errs.하차지명 = true;
    if (!form.하차지주소?.trim()) errs.하차지주소 = true;
    if (!form.차량종류) errs.차량종류 = true;
    if (!form.차량톤수?.toString().trim()) errs.차량톤수 = true;
    if (!form.상차방법) errs.상차방법 = true;
    if (!form.하차방법) errs.하차방법 = true;
    if (!form.지급방식) errs.지급방식 = true;
    if (!cargoRows.some(r => r.qty)) errs.화물내용 = true;
    // ⭐ 2026-11-02 점검 — 신규 오더는 운송사명 필수 + 승인된 운송사 목록과 정확히 일치해야 함
    //   (빈 값이면 기본회사로, 오타면 어느 운송사에도 안 보이는 문제). 목록 로드 실패(빈 목록) 시엔 빈 값만 막음.
    //   수정 모드는 companyName 을 바꾸지 않으므로 기존 오더 수정을 막지 않도록 신규 등록에만 적용.
    if (!editId && !editData?.id) {
      const tName = form.운송사명?.trim() || "";
      if (!tName || (transportList.length > 0 && !transportList.some(t => t.name === tName))) errs.운송사명 = true;
    }

    const rowErrs = {};
    cargoRows.forEach((r, idx) => {
      if (r.unit === "파레트" && r.qty && !r.palletCo) rowErrs[idx] = true;
    });

    setErrors(errs);
    setCargoRowErrors(rowErrs);

    if (Object.keys(errs).length > 0 || Object.keys(rowErrs).length > 0) {
      alert("필수 항목을 입력/선택해주세요. (빨간색 테두리로 표시된 항목을 확인하세요)");
      return false;
    }
    return true;
  };

  const submit = async () => {
    if (!validate()) return;
    // ✅ 2026-11-23 오더 수정 저장 전에 한 번 묻기(사용자 요청) — 새 오더 등록은 묻지 않는다 · 취소하면 false(미리보기 창은 그대로)
    if ((editId || editData?.id) && !(await kpConfirm("수정하시겠습니까?", { okText: "저장" }))) return false;
    const effectiveCompany = companyEditable ? companyEdit : company;
    if (!(editId || editData) && !linkedCo) { alert("연동된 운송사가 없어서 오더를 보낼 수 없어요. 운송사 연동을 먼저 해 주세요."); return false; }
    await upsertPlace({ name: form.상차지명, address: form.상차지주소, 담당자명: form.상차담당자명, 담당자번호: form.상차담당자번호, 메모: form.상차메모 }, "상차");
    await upsertPlace({ name: form.하차지명, address: form.하차지주소, 담당자명: form.하차담당자명, 담당자번호: form.하차담당자번호, 메모: form.하차메모 }, "하차");

    const 차량톤수Combined = form.차량톤수단위 === "없음" ? "" : form.차량톤수 ? `${form.차량톤수}${form.차량톤수단위}` : "";
    // 🔒 2026-11-23 화주용 사본에서 불러온 칸(사본 번호 · 원본 위치 · 소속)은 원본에 다시 쓰지 않는다
    const { id: _sid, _id: _sid2, orderId: _soid, col: _scol, mirroredAt: _smat, shipperUid: _suid, companyName: _sco, ...formOnly } = form; // eslint-disable-line no-unused-vars
    const saveForm = {
      ...formOnly,
      차량톤수: 차량톤수Combined,
      화물내용: buildCargoSummary(cargoRows),
      화물목록: cargoRows,
      파렛트사요약: buildPalletSummary(cargoRows),
    };
    if (editId || editData?.id) {
      const isDispatched = !!editData?.차량번호;
      if (isDispatched) {
        await updateDoc(doc(db, "orders", editId || editData.id), {
          수정요청: true,
          수정요청데이터: saveForm,
          수정요청일시: serverTimestamp(),
          수정요청자: user?.email || "",
          수정거절: false,
        });
      } else {
        const historyEntries = buildHistoryEntries(editData, saveForm, user?.email);
        await updateDoc(doc(db, "orders", editId || editData.id), {
          ...saveForm,
          ...(historyEntries.length > 0 ? { history: arrayUnion(...historyEntries) } : {}),
          updatedAt: serverTimestamp(),
          최종수정출처: "shipper",
          최종수정일시: serverTimestamp(),
          // 새로 수정할 때마다 운송사의 이전 확인 여부를 초기화해, 운송사 화면의
          // "수정" 배지가 이번 수정 건에 대해 다시 뜨도록 한다.
          최종수정확인: deleteField(),
        });
      }
    } else {
      await addDoc(collection(db, "orders"), {
        ...saveForm,
        shipperUid: user.uid,
        작성자: user.email,
        거래처명: effectiveCompany,
        shipperCompany: company, // 🔒 2026-11-23 화주사 이름은 내 계정 회사 그대로(거래처명만 바꿔 적을 수 있다 — 서버 규칙도 같다)
        배차상태: "배차중",
        업체전달상태: "미전달",
        화주사확인대기: true,
        createdAt: serverTimestamp(),
        등록일: todayStr(),
        role: "shipper",
        source: "shipper",
        // ⭐ 2026-11-02 점검 — 운송사명 앞뒤 공백 제거 후 저장(운송사 매칭 정확도)
        // 🔒 2026-11-23 받는 운송사는 연동된 운송사로만(다른 운송사 오더 목록에 끼워 넣지 못하게 — 서버 규칙도 같다)
        company: linkedCo || form.운송사명?.trim() || "",
        companyName: linkedCo || form.운송사명?.trim() || "", // ◆ 받는 운송사(운송사 화면이 회사별로 거름)
        companyCode: form.운송사코드 || "",
      });
    }

    if (editId || editData) {
      alert(editData?.차량번호 ? "수정요청을 전송했습니다. 운송사 승인 후 반영됩니다." : "수정 완료");
      onClose ? onClose() : navigate("/shipper/status");
    } else {
      try { if (user?.uid) localStorage.removeItem(`shipperOrderDraft_${user.uid}`); } catch {}
      navigate("/shipper/status");
    }
  };

  /* 오더 불러오기 검색 */
  const handleSearch = async () => {
    if (!user) return;
    setSearchLoading(true);
    try {
      // 오더등록자(shipperUid) 기준으로 찾으면 다른 담당자가 등록한 오더나 전송받은 오더가
      // 전부 빠져 검색결과가 비어있던 문제 — 화주사(회사) 전체 오더를 대상으로 검색한다.
      const q = query(
        collection(db, "shipperOrders"),
        where("shipperCompany", "==", company),
        where("companyName", "==", linkedCo || "(연동없음)"),
        limit(200)
      );
      const snap = await getDocs(q);
      // 지급방식이 "손실"인 오더는 화주사에게 청구하지 않는 건이라 화주사 화면에서는
      // 완전히 보이지 않아야 하므로, 오더 불러오기 검색결과에서도 제외한다.
      let list = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .filter(item => item.지급방식 !== "손실")
        .sort((a, b) => (b.createdAt?.seconds || b.createdAt || 0) - (a.createdAt?.seconds || a.createdAt || 0));

      if (searchKeyword.trim()) {
        const kw = searchKeyword.trim().toLowerCase();
        list = list.filter(item => {
          switch (searchType) {
            case "상차지명": return (item.상차지명 || "").toLowerCase().includes(kw);
            case "하차지명": return (item.하차지명 || "").toLowerCase().includes(kw);
            case "상차지주소": return (item.상차지주소 || "").toLowerCase().includes(kw);
            case "하차지주소": return (item.하차지주소 || "").toLowerCase().includes(kw);
            case "운송사명": return (item.운송사명 || "").toLowerCase().includes(kw);
            default:
              return (
                (item.상차지명 || "").toLowerCase().includes(kw) ||
                (item.하차지명 || "").toLowerCase().includes(kw) ||
                (item.거래처명 || "").toLowerCase().includes(kw) ||
                (item.화물내용 || "").toLowerCase().includes(kw) ||
                (item.운송사명 || "").toLowerCase().includes(kw)
              );
          }
        });
      }
      setSearchResults(list);
    } catch (e) {
      console.error(e);
      setSearchResults([]);
    }
    setSearchLoading(false);
  };

  // 운송사 프로그램의 "오더복사" 기능과 동일한 규칙: 날짜는 오늘로, 상하차시간은 원본과 동일하게,
  // 화물내용/톤수/파렛트사는 새로 입력하도록 비워둔다.
  // ⭐ 오른쪽 정보 패널용 — 우리 회사 최근 오더(오더 불러오기와 같은 조회, 화면을 열 때 1번)
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  useEffect(() => {
    if (onClose || !company) return;
    let alive = true;
    setHistoryLoading(true);
    getDocs(query(collection(db, "shipperOrders"), where("shipperCompany", "==", company), where("companyName", "==", linkedCo || "(연동없음)"), limit(200)))
      .then((snap) => {
        if (!alive) return;
        setHistory(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((o) => o.지급방식 !== "손실")
          .sort((a, b) => ((b.createdAt?.seconds || b.createdAt || 0) - (a.createdAt?.seconds || a.createdAt || 0)) || String(b.등록일 || b.상차일 || "").localeCompare(String(a.등록일 || a.상차일 || ""))));
      })
      .catch(() => alive && setHistory([]))
      .finally(() => alive && setHistoryLoading(false));
    return () => { alive = false; };
  }, [company, linkedCo, onClose]);
  // 자주 쓰는 상/하차지 한 번 누르면 이름·주소·담당자를 채운다
  const pickPlace = (type, p) => {
    setForm((f) => ({
      ...f,
      [`${type}지명`]: p.name, [`${type}지주소`]: p.addr,
      [`${type}담당자명`]: p.manager || f[`${type}담당자명`] || "", [`${type}담당자번호`]: p.phone || f[`${type}담당자번호`] || "",
    }));
    setErrors((e) => ({ ...e, [`${type}지명`]: false, [`${type}지주소`]: false }));
  };

  const applyOrder = async (item) => {
    setForm(p => ({
      ...p,
      상차지명: item.상차지명 || "", 상차지주소: item.상차지주소 || "",
      상차담당자명: item.상차담당자명 || item.상차지담당자 || "", 상차담당자번호: item.상차담당자번호 || item.상차지담당자번호 || "",
      하차지명: item.하차지명 || "", 하차지주소: item.하차지주소 || "",
      하차담당자명: item.하차담당자명 || item.하차지담당자 || "", 하차담당자번호: item.하차담당자번호 || item.하차지담당자번호 || "",
      상차일: getDate(0), 상차시간: item.상차시간 || "08:00", 상차시간구분: item.상차시간구분 || "이후",
      하차일: getDate(0), 하차시간: item.하차시간 || "12:00", 하차시간구분: item.하차시간구분 || "이후",
      차량종류: item.차량종류 || "", 차량톤수: "", 차량톤수단위: "톤",
      상차방법: item.상차방법 || "", 하차방법: item.하차방법 || "",
      지급방식: item.지급방식 || "", 화물내용: "",
      화물단위: "파레트",
      // 복사할 오더 자체에는 운송사코드가 비어있어도, 같은 운송사명으로 등록된 코드가
      // 있으면(운송사 목록) 그 코드를 자동으로 채워준다.
      운송사명: item.운송사명 || "",
      운송사코드: item.운송사코드 || transportList.find(t => t.name === item.운송사명)?.code || "",
      경유상차목록: Array.isArray(item.경유상차목록) ? item.경유상차목록 : [],
      경유하차목록: Array.isArray(item.경유하차목록) ? item.경유하차목록 : [],
    }));
    setCargoRows([{ qty: "", unit: "파레트", palletCo: "" }]);
    setLoadedNotice(true);
    setTimeout(() => setLoadedNotice(false), 1800);

    // 불러온 상/하차지에 저장된 담당자가 여러 명이면, 어느 담당자를 쓸지 순차적으로 선택받는다.
    if (!user?.uid) return;
    const lookups = [
      { field: "상차지명", name: item.상차지명, type: "상차" },
      { field: "하차지명", name: item.하차지명, type: "하차" },
    ].filter(l => l.name?.trim());
    if (!lookups.length) return;
    try {
      const queue = [];
      for (const l of lookups) {
        const snap = await getDocs(query(
          collection(db, "places"),
          where("userId", "==", user.uid),
          where("name", "==", l.name),
          where("type", "==", l.type),
        ));
        if (snap.empty) continue;
        const place = snap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.updatedAt?.seconds || b.createdAt?.seconds || 0) - (a.updatedAt?.seconds || a.createdAt?.seconds || 0))[0];
        const contacts = Array.isArray(place.contacts) ? place.contacts.filter(c => c.name || c.phone) : [];
        if (contacts.length > 1) queue.push({ field: l.field, item: place, contacts });
      }
      if (queue.length) {
        setContactPicker(queue[0]);
        setContactQueue(queue.slice(1));
      }
    } catch {}
  };

  /* 주소록 자동완성 */
  const searchTransport = (value) => {
    if (!value) { setSuggestions([]); return; }
    const list = transportList.filter(item => (item.name || "").toLowerCase().includes(value.toLowerCase()));
    setSuggestions(list.slice(0, 10));
    setShowDropdown("운송사명");
    setActiveIndex(-1);
  };

  const searchPlaces = async (value, field) => {
    if (!value) { setSuggestions([]); return; }
    const q = query(collection(db, "places"), where("userId", "==", user.uid));
    const snap = await getDocs(q);
    const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const filtered = list.filter(item => (item.name || "").toLowerCase().includes(value.toLowerCase()));
    const map = new Map();
    filtered.forEach(item => {
      const key = (item.name || "").toLowerCase().replace(/\s/g, "");
      if (!map.has(key) || (item.createdAt?.seconds || 0) > (map.get(key).createdAt?.seconds || 0)) {
        map.set(key, item);
      }
    });
    setSuggestions(Array.from(map.values()).slice(0, 10));
    setShowDropdown(field);
    setActiveIndex(-1);
  };

  const handleKeyDown = (e, field) => {
    if (!showDropdown || showDropdown !== field) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActiveIndex(p => Math.min(p + 1, suggestions.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActiveIndex(p => Math.max(p - 1, 0)); }
    if (e.key === "Enter") { e.preventDefault(); if (activeIndex >= 0) selectSuggestion(suggestions[activeIndex], field); }
  };

  const applyPlaceContact = (item, field, contact) => {
    const name = contact?.name || item.담당자명 || "";
    const phone = contact?.phone || item.담당자번호 || "";
    if (field === "상차지명") {
      setForm(p => ({ ...p, 상차지명: item.name || "", 상차지주소: item.address || "", 상차담당자명: name, 상차담당자번호: phone, 상차메모: item.메모 || "" }));
    }
    if (field === "하차지명") {
      setForm(p => ({ ...p, 하차지명: item.name || "", 하차지주소: item.address || "", 하차담당자명: name, 하차담당자번호: phone, 하차메모: item.메모 || "" }));
    }
  };

  const selectSuggestion = (item, field) => {
    if (field === "상차지명" || field === "하차지명") {
      const contacts = Array.isArray(item.contacts) ? item.contacts.filter(c => c.name || c.phone) : [];
      if (contacts.length > 1) {
        setContactPicker({ field, item, contacts });
        setShowDropdown(null);
        return;
      }
      applyPlaceContact(item, field, contacts[0]);
    }
    if (field === "운송사명") {
      setForm(p => ({ ...p, 운송사명: item.name, 운송사코드: item.code || "" }));
      if (fixedTransport && user?.uid) { setFixedTransport({ name: item.name, code: item.code || "" }); localStorage.setItem(`fixedTransport_${user.uid}`, JSON.stringify({ name: item.name, code: item.code || "" })); }
    }
    setShowDropdown(null);
  };

  if (loading) return <div className="py-20 text-center text-gray-400">불러오는 중...</div>;

  const errCls = (key) => (errors[key] ? " border-red-500 ring-2 ring-red-200" : "");

  const timeLabel = (time, dir) => {
    const t = fmt12(time);
    return dir && dir !== "정각" ? `${t} ${dir}` : t;
  };

  return (
    <div className={onClose ? "flex gap-5 w-full p-6 max-w-[1200px]" : "grid grid-cols-1 xl:grid-cols-2 gap-5 w-full items-start"}>

      {/* 왼쪽: 입력 폼 */}
      <div className="flex-1 min-w-0 bg-white rounded-[22px] border border-[#E3E8F0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_10px_28px_rgba(16,24,40,0.06)] overflow-hidden">

        {/* 헤더 */}
        <div className="relative overflow-hidden flex justify-between items-center px-6 h-[68px] text-white" style={{ background: "linear-gradient(135deg,#0F1A30 0%,#1B2B4B 55%,#2D4C82 100%)" }}>
          <span className="absolute inset-0 opacity-[0.08]" style={{ backgroundImage: "linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)", backgroundSize: "18px 18px" }} />
          <div className="relative">
            <div className="text-[10px] font-extrabold tracking-[0.26em] text-[#8FB0F0]" style={{ fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>ORDER CONSOLE</div>
            <h2 className="text-[18px] font-black tracking-tight">{editId || editData ? "오더 수정" : "일반배차 등록"}</h2>
          </div>
          <button onClick={async () => { if ((await kpConfirm("입력값을 초기화하시겠습니까?"))) resetForm(); }}
            className="relative px-4 h-9 text-[13px] bg-white/10 hover:bg-white/20 ring-1 ring-white/25 text-white font-extrabold rounded-[10px]">
            초기화
          </button>
        </div>
        <div className="p-6 space-y-6">

        {/* 운송의뢰사 */}
        <div>
          <div className="mb-3 flex items-center gap-2.5"><span className="inline-flex items-center justify-center w-7 h-7 rounded-[9px] text-[11px] font-black text-white" style={{ background: "linear-gradient(135deg,#1B2B4B,#2D4C82)", fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>01</span><span className="text-[15px] font-black text-[#0F1A30]">운송의뢰사</span></div>
          <div className="bg-[#F7F9FC] border border-[#E9EEF5] rounded-[16px] p-4 space-y-3">
            <div className="relative">
              <label className={labelCls}>운송사명</label>
              <input
                disabled={!!fixedTransport}
                value={form.운송사명 || ""}
                onChange={e => { onChange("운송사명", e.target.value); searchTransport(e.target.value); }}
                onFocus={() => setShowDropdown("운송사명")}
                onBlur={() => setTimeout(() => setShowDropdown(null), 150)}
                className={inputCls + (fixedTransport ? " bg-gray-100 cursor-not-allowed" : "") + errCls("운송사명") /* ⭐ 2026-11-02 점검 — 운송사명 미선택/불일치 시 빨간 테두리 */}
                placeholder="운송사명 입력"
              />
              {showDropdown === "운송사명" && suggestions.length > 0 && (
                <div className="absolute z-50 bg-white border rounded-lg w-full mt-1 max-h-60 overflow-y-auto shadow-lg">
                  {suggestions.map((item, idx) => (
                    <div key={idx} className={`px-3 py-2 text-sm cursor-pointer ${idx === activeIndex ? "bg-[#eef1f7]" : "hover:bg-gray-50"}`}
                      onMouseDown={() => selectSuggestion(item, "운송사명")}>{item.name}</div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className={labelCls}>운송사코드</label>
              <input value={form.운송사코드 || ""} readOnly className={inputCls + " bg-gray-100 text-gray-500"} placeholder="자동 입력" />
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input type="checkbox" checked={!!fixedTransport}
                onChange={e => {
                  if (e.target.checked) {
                    if (!form.운송사명) { alert("운송사를 먼저 선택하세요"); return; }
                    if (!user?.uid) return;
                    const data = { name: form.운송사명, code: form.운송사코드 };
                    setFixedTransport(data);
                    localStorage.setItem(`fixedTransport_${user.uid}`, JSON.stringify(data));
                  } else {
                    setFixedTransport(null);
                    if (user?.uid) localStorage.removeItem(`fixedTransport_${user.uid}`);
                  }
                }}
              />
              <span className="font-semibold">운송사 고정</span>
            </label>
          </div>
        </div>

        {/* 거래처 정보 */}
        <div>
          <div className="mb-3 flex items-center gap-2.5"><span className="inline-flex items-center justify-center w-7 h-7 rounded-[9px] text-[11px] font-black text-white" style={{ background: "linear-gradient(135deg,#1B2B4B,#2D4C82)", fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>02</span><span className="text-[15px] font-black text-[#0F1A30]">거래처 정보</span></div>
          <div className="bg-[#F7F9FC] border border-[#E9EEF5] rounded-[16px] p-4">
            <label className={labelCls}>거래처명</label>
            <div className="flex gap-2">
              {companyEditable ? (
                <>
                  <input value={companyEdit} onChange={e => { setCompanyEdit(e.target.value); setErrors(prev => (prev.거래처명 ? { ...prev, 거래처명: false } : prev)); }} className={inputCls + errCls("거래처명")} />
                  <button onClick={() => setCompanyEditable(false)} className="px-3 py-2 text-sm bg-[#1B2B4B] text-white rounded-lg font-semibold whitespace-nowrap">확인</button>
                  <button onClick={() => { setCompanyEditable(false); setCompanyEdit(company); }} className="px-3 py-2 text-sm bg-gray-200 rounded-lg whitespace-nowrap">취소</button>
                </>
              ) : (
                <>
                  <input value={company} disabled className={inputCls + " bg-gray-100 font-semibold text-gray-800" + errCls("거래처명")} />
                  <button onClick={() => setCompanyEditable(true)} className="px-3 py-2 text-sm bg-gray-600 text-white rounded-lg font-semibold whitespace-nowrap">변경</button>
                </>
              )}
            </div>
            {(editId || editData) && (
              <div className="grid grid-cols-2 gap-3 mt-3">
                <div>
                  <label className={labelCls}>배차상태</label>
                  <div className="p-2.5 bg-white border rounded-lg font-semibold text-gray-800 text-sm">{getDisplayStatus(editData)}</div>
                </div>
                <div>
                  <label className={labelCls}>청구운임</label>
                  <div className="p-2.5 bg-white border rounded-lg font-semibold text-gray-800 text-sm">
                    {form.청구운임 ? `${Number(form.청구운임).toLocaleString()}원` : "-"}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 운송 일정 */}
        <div>
          <div className="mb-3 flex items-center gap-2.5"><span className="inline-flex items-center justify-center w-7 h-7 rounded-[9px] text-[11px] font-black text-white" style={{ background: "linear-gradient(135deg,#1B2B4B,#2D4C82)", fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>03</span><span className="text-[15px] font-black text-[#0F1A30]">운송 일정</span></div>
          <div className="bg-[#F7F9FC] border border-[#E9EEF5] rounded-[16px] p-4 space-y-4">

            {/* 상차 */}
            <div>
              <label className={labelCls}>상차</label>
              <div className="flex gap-2 items-center flex-wrap">
                <CustomDatePicker showIcon className={inputCls + " flex-1"} value={form.상차일} onChange={e => onChange("상차일", e.target.value)} />
                <select className={inputCls + " flex-1"} value={form.상차시간} onChange={e => onChange("상차시간", e.target.value)}>
                  {timeOptions.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <select className={inputCls + " w-20"} value={form.상차시간구분 || "이후"} onChange={e => onChange("상차시간구분", e.target.value)}>
                  <option value="이전">이전</option>
                  <option value="이후">이후</option>
                  <option value="정각">정각</option>
                </select>
                <button type="button" onClick={() => onChange("상차일", getDate(0))}
                  className={`px-3 py-2 rounded-lg border text-sm font-semibold ${form.상차일 === getDate(0) ? "bg-[#1B2B4B] text-white border-[#1B2B4B]" : "bg-white text-gray-700 border-gray-300"}`}>
                  당일
                </button>
                <button type="button" onClick={() => onChange("상차일", getDate(1))}
                  className={`px-3 py-2 rounded-lg border text-sm font-semibold ${form.상차일 === getDate(1) ? "bg-[#1B2B4B] text-white border-[#1B2B4B]" : "bg-white text-gray-700 border-gray-300"}`}>
                  내일
                </button>
              </div>
              {form.상차시간 && (
                <div className="mt-1 text-xs text-[#1B2B4B] font-semibold">
                  {timeLabel(form.상차시간, form.상차시간구분)}
                </div>
              )}
            </div>

            {/* 하차 */}
            <div>
              <label className={labelCls}>하차</label>
              <div className="flex gap-2 items-center flex-wrap">
                <CustomDatePicker showIcon className={inputCls + " flex-1"} value={form.하차일} onChange={e => onChange("하차일", e.target.value)} />
                <select className={inputCls + " flex-1"} value={form.하차시간} onChange={e => onChange("하차시간", e.target.value)}>
                  {timeOptions.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <select className={inputCls + " w-20"} value={form.하차시간구분 || "이후"} onChange={e => onChange("하차시간구분", e.target.value)}>
                  <option value="이전">이전</option>
                  <option value="이후">이후</option>
                  <option value="정각">정각</option>
                </select>
                <button type="button" onClick={() => onChange("하차일", getDate(0))}
                  className={`px-3 py-2 rounded-lg border text-sm font-semibold ${form.하차일 === getDate(0) ? "bg-[#1B2B4B] text-white border-[#1B2B4B]" : "bg-white text-gray-700 border-gray-300"}`}>
                  당일
                </button>
                <button type="button" onClick={() => onChange("하차일", getDate(1))}
                  className={`px-3 py-2 rounded-lg border text-sm font-semibold ${form.하차일 === getDate(1) ? "bg-[#1B2B4B] text-white border-[#1B2B4B]" : "bg-white text-gray-700 border-gray-300"}`}>
                  내일
                </button>
              </div>
              {form.하차시간 && (
                <div className="mt-1 text-xs text-[#1B2B4B] font-semibold">
                  {timeLabel(form.하차시간, form.하차시간구분)}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 상·하차 정보 */}
        <div>
          <div className="mb-3 flex items-center gap-2.5"><span className="inline-flex items-center justify-center w-7 h-7 rounded-[9px] text-[11px] font-black text-white" style={{ background: "linear-gradient(135deg,#1B2B4B,#2D4C82)", fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>04</span><span className="text-[15px] font-black text-[#0F1A30]">상·하차 정보</span></div>
          <div className="bg-[#F7F9FC] border border-[#E9EEF5] rounded-[16px] p-4 grid grid-cols-2 gap-4">
            {/* 상차지 */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-gray-700 mb-2 border-b pb-1">상차지</div>
              <div className="relative">
                <label className={labelCls}>상차지명</label>
                <input className={inputCls + errCls("상차지명")} placeholder="상차지명" value={form.상차지명}
                  onChange={e => { onChange("상차지명", e.target.value); searchPlaces(e.target.value, "상차지명"); }}
                  onKeyDown={e => handleKeyDown(e, "상차지명")}
                  onFocus={() => setShowDropdown("상차지명")}
                  onBlur={() => setTimeout(() => setShowDropdown(null), 150)}
                />
                {showDropdown === "상차지명" && suggestions.length > 0 && (
                  <div ref={listRefTop} className="absolute z-50 bg-white border rounded-lg w-full mt-1 max-h-60 overflow-y-auto shadow-lg">
                    {suggestions.map((item, idx) => (
                      <div key={idx} className={`px-3 py-2 text-sm cursor-pointer ${idx === activeIndex ? "bg-[#eef1f7]" : "hover:bg-gray-50"}`}
                        onMouseDown={() => selectSuggestion(item, "상차지명")}>
                        <div className="font-semibold text-gray-900">{item.name}</div>
                        {item.address && <div className="text-xs text-gray-500 mt-0.5">{item.address}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div><label className={labelCls}>상차지주소</label><input className={inputCls + errCls("상차지주소")} placeholder="상차지주소" value={form.상차지주소} onChange={e => onChange("상차지주소", e.target.value)} /></div>
              <div><label className={labelCls}>담당자명</label><input className={inputCls} placeholder="담당자명" value={form.상차담당자명} onChange={e => onChange("상차담당자명", e.target.value)} /></div>
              <div><label className={labelCls}>담당자번호</label><input className={inputCls} placeholder="담당자번호" value={form.상차담당자번호} onChange={e => onChange("상차담당자번호", formatPhone(e.target.value))} /></div>
              <div><label className={labelCls}>메모</label><input className={inputCls} placeholder="메모" value={form.상차메모} onChange={e => onChange("상차메모", e.target.value)} /></div>
              <div className="pt-1">
                {(form.경유상차목록 || []).filter(s => s.업체명?.trim()).length > 0 ? (
                  <button type="button" onClick={() => setViaModal({ type: "상차" })}
                    className="px-3 py-1.5 text-[12px] font-bold rounded-full bg-[#1B2B4B] text-white hover:opacity-90">
                    경유+{(form.경유상차목록 || []).filter(s => s.업체명?.trim()).length} · 수정
                  </button>
                ) : (
                  <button type="button" onClick={() => setViaModal({ type: "상차" })}
                    className="w-full py-2.5 rounded-lg border-2 border-dashed border-[#1B2B4B]/50 text-[#1B2B4B] text-sm font-bold hover:bg-[#eef1f7] transition">
                    + 경유지 추가
                  </button>
                )}
              </div>
            </div>

            {/* 하차지 */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-gray-700 mb-2 border-b pb-1">하차지</div>
              <div className="relative">
                <label className={labelCls}>하차지명</label>
                <input className={inputCls + errCls("하차지명")} placeholder="하차지명" value={form.하차지명}
                  onChange={e => { onChange("하차지명", e.target.value); searchPlaces(e.target.value, "하차지명"); }}
                  onKeyDown={e => handleKeyDown(e, "하차지명")}
                  onFocus={() => setShowDropdown("하차지명")}
                  onBlur={() => setTimeout(() => setShowDropdown(null), 150)}
                />
                {showDropdown === "하차지명" && suggestions.length > 0 && (
                  <div ref={listRefBottom} className="absolute z-50 bg-white border rounded-lg w-full mt-1 max-h-60 overflow-y-auto shadow-lg">
                    {suggestions.map((item, idx) => (
                      <div key={idx} className={`px-3 py-2 text-sm cursor-pointer ${idx === activeIndex ? "bg-[#eef1f7]" : "hover:bg-gray-50"}`}
                        onMouseDown={() => selectSuggestion(item, "하차지명")}>
                        <div className="font-semibold text-gray-900">{item.name}</div>
                        {item.address && <div className="text-xs text-gray-500 mt-0.5">{item.address}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div><label className={labelCls}>하차지주소</label><input className={inputCls + errCls("하차지주소")} placeholder="하차지주소" value={form.하차지주소} onChange={e => onChange("하차지주소", e.target.value)} /></div>
              <div><label className={labelCls}>담당자명</label><input className={inputCls} placeholder="담당자명" value={form.하차담당자명} onChange={e => onChange("하차담당자명", e.target.value)} /></div>
              <div><label className={labelCls}>담당자번호</label><input className={inputCls} placeholder="담당자번호" value={form.하차담당자번호} onChange={e => onChange("하차담당자번호", formatPhone(e.target.value))} /></div>
              <div><label className={labelCls}>메모</label><input className={inputCls} placeholder="메모" value={form.하차메모} onChange={e => onChange("하차메모", e.target.value)} /></div>
              <div className="pt-1">
                {(form.경유하차목록 || []).filter(s => s.업체명?.trim()).length > 0 ? (
                  <button type="button" onClick={() => setViaModal({ type: "하차" })}
                    className="px-3 py-1.5 text-[12px] font-bold rounded-full bg-[#1B2B4B] text-white hover:opacity-90">
                    경유+{(form.경유하차목록 || []).filter(s => s.업체명?.trim()).length} · 수정
                  </button>
                ) : (
                  <button type="button" onClick={() => setViaModal({ type: "하차" })}
                    className="w-full py-2.5 rounded-lg border-2 border-dashed border-[#1B2B4B]/50 text-[#1B2B4B] text-sm font-bold hover:bg-[#eef1f7] transition">
                    + 경유지 추가
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 화물 정보 */}
        <div>
          <div className="mb-3 flex items-center gap-2.5"><span className="inline-flex items-center justify-center w-7 h-7 rounded-[9px] text-[11px] font-black text-white" style={{ background: "linear-gradient(135deg,#1B2B4B,#2D4C82)", fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>05</span><span className="text-[15px] font-black text-[#0F1A30]">화물 정보</span></div>
          <div className="bg-[#F7F9FC] border border-[#E9EEF5] rounded-[16px] p-4 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>차량종류</label>
                <select className={inputCls + errCls("차량종류")} value={form.차량종류} onChange={e => onChange("차량종류", e.target.value)}>
                  <option value="">선택</option>
                  {["라보/다마스","카고","윙/카고","윙바디","탑차","냉장탑","냉동탑","냉장윙","냉동윙","냉장/냉동탑","냉장/냉동윙","리프트","오토바이"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className={labelCls}>톤수</label>
                <div className="flex gap-1.5">
                  <input className={inputCls + errCls("차량톤수")} style={{ flex: 2 }} placeholder="숫자" value={form.차량톤수}
                    inputMode="decimal"
                    onChange={e => onChange("차량톤수", e.target.value.replace(/[^0-9.]/g, ""))} />
                  <select className={inputCls} style={{ flex: 1, minWidth: 0 }} value={form.차량톤수단위} onChange={e => onChange("차량톤수단위", e.target.value)}>
                    <option>톤</option><option>kg</option><option>없음</option>
                  </select>
                </div>
              </div>
            </div>
            <div>
              <label className={labelCls}>화물내용 (최대 3개까지 추가 가능)</label>
              <div className="space-y-2">
                {cargoRows.map((row, idx) => (
                  <div key={idx} className="flex gap-1.5 items-center">
                    <input className={inputCls + errCls("화물내용")} style={{ flex: 1 }} placeholder="수량" value={row.qty}
                      onChange={e => updateCargoRow(idx, "qty", e.target.value.replace(/[^0-9.]/g, ""))} />
                    <select className={inputCls} style={{ flex: 1, minWidth: 0 }} value={row.unit}
                      onChange={e => updateCargoRow(idx, "unit", e.target.value)}>
                      {["파레트","박스","없음","개"].map(v => <option key={v}>{v}</option>)}
                    </select>
                    {row.unit === "파레트" && (
                      <select className={inputCls + (cargoRowErrors[idx] ? " border-red-500 ring-2 ring-red-200" : "")} style={{ flex: 1, minWidth: 0 }} value={row.palletCo}
                        onChange={e => updateCargoRow(idx, "palletCo", e.target.value)}>
                        <option value="">파렛트사</option>
                        <option value="아주">아주</option>
                        <option value="KPP">KPP</option>
                      </select>
                    )}
                    {cargoRows.length > 1 && (
                      <button type="button" onClick={() => removeCargoRow(idx)}
                        className="w-8 h-8 flex items-center justify-center rounded-lg border border-gray-300 text-gray-400 hover:text-red-500 hover:border-red-300 shrink-0">×</button>
                    )}
                  </div>
                ))}
                {cargoRows.length < 3 && (
                  <button type="button" onClick={addCargoRow}
                    className="w-full py-2 rounded-lg border border-dashed border-gray-300 text-gray-500 text-sm font-semibold hover:border-[#1B2B4B] hover:text-[#1B2B4B] transition">
                    + 화물 추가 ({cargoRows.length}/3)
                  </button>
                )}
              </div>
              {cargoRows.some(r => r.qty) && (
                <div className="mt-2 text-xs text-[#1B2B4B] font-semibold">{buildCargoSummary(cargoRows)}</div>
              )}
            </div>
          </div>
        </div>

        {/* 배차옵션 */}
        <div>
          <div className="mb-3 flex items-center gap-2.5"><span className="inline-flex items-center justify-center w-7 h-7 rounded-[9px] text-[11px] font-black text-white" style={{ background: "linear-gradient(135deg,#1B2B4B,#2D4C82)", fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>06</span><span className="text-[15px] font-black text-[#0F1A30]">배차옵션</span></div>
          <div className="bg-[#F7F9FC] border border-[#E9EEF5] rounded-[16px] p-4 flex gap-2">
            <button type="button"
              onClick={() => setForm(p => ({ ...p, 독차: true, 혼적: false }))}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold border transition-all ${form.독차 ? "bg-[#1B2B4B] text-white border-[#1B2B4B]" : "bg-white text-gray-600 border-gray-300 hover:bg-gray-50"}`}>
              독차
            </button>
            <button type="button"
              onClick={() => setForm(p => ({ ...p, 혼적: true, 독차: false }))}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold border transition-all ${form.혼적 ? "bg-[#1B2B4B] text-white border-[#1B2B4B]" : "bg-white text-gray-600 border-gray-300 hover:bg-gray-50"}`}>
              혼적
            </button>
            <button type="button"
              onClick={() => onChange("긴급", !form.긴급)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold border transition-all ${form.긴급 ? "bg-red-600 text-white border-red-600" : "bg-white text-gray-600 border-gray-300 hover:bg-gray-50"}`}>
              긴급
            </button>
          </div>
        </div>

        {/* 상하차방법 / 결제방식 */}
        <div>
          <div className="mb-3 flex items-center gap-2.5"><span className="inline-flex items-center justify-center w-7 h-7 rounded-[9px] text-[11px] font-black text-white" style={{ background: "linear-gradient(135deg,#1B2B4B,#2D4C82)", fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>07</span><span className="text-[15px] font-black text-[#0F1A30]">상하차방법 / 결제방식</span></div>
          <div className="bg-[#F7F9FC] border border-[#E9EEF5] rounded-[16px] p-4 grid grid-cols-3 gap-4">
            <div>
              <label className={labelCls}>상차방법</label>
              <select className={inputCls + errCls("상차방법")} value={form.상차방법} onChange={e => onChange("상차방법", e.target.value)}>
                <option value="">선택</option>
                {["지게차","수도움","수작업","크레인"].map(v => <option key={v}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>하차방법</label>
              <select className={inputCls + errCls("하차방법")} value={form.하차방법} onChange={e => onChange("하차방법", e.target.value)}>
                <option value="">선택</option>
                {["지게차","수도움","수작업","크레인"].map(v => <option key={v}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>지급방식</label>
              <select className={inputCls + errCls("지급방식")} value={form.지급방식} onChange={e => onChange("지급방식", e.target.value)}>
                <option value="">선택</option>
                {["계산서","선불","착불","계좌이체"].map(v => <option key={v}>{v}</option>)}
              </select>
            </div>
          </div>
        </div>

        {/* 버튼 */}
        <div className="flex justify-end gap-3 pt-5 border-t border-[#EEF1F6]">
          <button onClick={() => onClose ? onClose() : navigate(-1)}
            className="px-6 h-11 rounded-[12px] bg-white border border-[#C9D4E6] hover:bg-[#F5F8FD] text-[#1B2B4B] font-extrabold text-sm">
            취소
          </button>
          <button
            onClick={async () => {
              if (!validate()) return;
              if (!form.상차지주소 || !form.하차지주소) {
                if ((await kpConfirm("주소가 없어 경로 미리보기 없이 등록합니다. 계속하시겠습니까?"))) await submit();
                return;
              }
              const start = await getCoords(form.상차지주소);
              const end = await getCoords(form.하차지주소);
              if (!start || !end) {
                if ((await kpConfirm("좌표 변환 실패. 미리보기 없이 등록하시겠습니까?"))) await submit();
                return;
              }
              setCoords({ start, end });
              setPreviewOpen(true);
            }}
            className="px-10 h-11 rounded-[12px] hover:opacity-90 text-white font-black text-sm shadow-[0_8px_20px_rgba(27,43,75,0.3)]" style={{ background: "linear-gradient(135deg,#0F1A30,#1B2B4B 55%,#2D4C82)" }}
          >
            {editId || editData ? "저장" : "오더 등록"}
          </button>
        </div>
        </div>
      </div>

      {/* 오른쪽(2026-10-29 50:50) — 등록 체크리스트·최근 등록·자주 쓰는 상/하차지 + 오더 불러오기 */}
      <div className={onClose ? "contents" : "min-w-0 space-y-4 xl:sticky xl:top-[84px]"}>
      {!onClose && (
        <OrderSidePanel form={form} cargoRows={cargoRows} company={companyEditable ? companyEdit : company}
          history={history} historyLoading={historyLoading} onApply={applyOrder} onPickPlace={pickPlace} />
      )}
      {/* 오더 불러오기 */}
      <div className={`${onClose ? "w-[420px] shrink-0 self-start sticky top-[84px]" : "w-full"} bg-white rounded-[22px] border border-[#E3E8F0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_10px_28px_rgba(16,24,40,0.06)] p-5 flex flex-col`}>
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#EEF1F6]">
          <span className="w-1.5 h-1.5 rotate-45 bg-[#2D4C82]" />
          <span className="text-[10px] font-extrabold tracking-[0.22em] text-[#9AA9C3]" style={{ fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>HISTORY</span>
          <span className="text-[15.5px] font-black text-[#0F1A30]">오더 불러오기</span>
        </div>

        {/* 검색 필터 */}
        <div className="space-y-2 mb-3">
          <select className={inputCls} value={searchType} onChange={e => setSearchType(e.target.value)}>
            {SEARCH_TYPES.map(t => <option key={t}>{t}</option>)}
          </select>
          <div className="flex gap-2">
            <input value={searchKeyword} onChange={e => setSearchKeyword(e.target.value)}
              onKeyUp={e => { if (e.key === "Enter") handleSearch(); }}
              placeholder="검색어 입력 (Enter)"
              className={inputCls + " flex-1"} />
            <button onClick={handleSearch}
              className="px-4 py-2 bg-[#1B2B4B] text-white rounded-lg text-sm font-semibold whitespace-nowrap">
              {searchLoading ? "검색중..." : "조회"}
            </button>
          </div>
        </div>

        {searchResults.length === 0 && !searchLoading && (
          <div className="text-center py-8 text-gray-400 text-sm">
            <div>조회 버튼을 눌러 과거 오더를 불러오세요</div>
            <div className="text-xs mt-1 text-gray-300">검색어 없으면 최근 200건 표시</div>
          </div>
        )}

        <div className="space-y-2 flex-1 overflow-y-auto max-h-[680px]">
          {searchResults.map(item => (
            <div key={item.id} className="border border-[#E3E8F0] rounded-[14px] p-3.5 hover:bg-[#F5F8FD] hover:border-[#8FB0F0] transition cursor-pointer"
              onClick={() => applyOrder(item)}>
              <div className="font-bold text-sm text-gray-900">
                {item.상차지명 || "-"} → {item.하차지명 || "-"}
              </div>
              <div className="text-xs text-gray-600 mt-0.5">
                {item.거래처명 && <span className="mr-2">{item.거래처명}</span>}
                {item.차량종류 && <span className="mr-2">{item.차량종류}</span>}
                {item.차량톤수 && <span>{item.차량톤수}</span>}
              </div>
              <div className="text-xs text-gray-400 mt-0.5">
                {item.상차일} {item.상차시간 ? `${fmt12(item.상차시간)}${item.상차시간구분 && item.상차시간구분 !== "정각" ? ` ${item.상차시간구분}` : ""}` : "즉시"}
              </div>
              {item.화물내용 && <div className="text-xs text-gray-500 truncate mt-0.5">{item.화물내용}</div>}
              <div className="mt-2">
                <button className="w-full py-1 text-xs bg-[#1B2B4B] text-white rounded-lg font-semibold hover:opacity-90">
                  이 오더 불러오기
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      </div>

      {/* 경로 미리보기 팝업 */}
      {previewOpen && (
        <div className="fixed inset-0 bg-black/40 z-[999] flex items-center justify-center">
          <div className="bg-white w-[980px] h-[620px] rounded-2xl overflow-hidden flex shadow-2xl">
            <div id="shipper-map" className="flex-1 h-full" />
            <div className="w-[360px] p-6 flex flex-col justify-between border-l bg-white overflow-y-auto">
              <div>
                <h2 className="text-lg font-bold mb-1 text-gray-900">배차요청 확인</h2>
                <div className="text-[12px] text-[#1B2B4B] font-bold mb-4">
                  운송사: {form.운송사명 || "미지정"}
                </div>
                {routeInfo && (
                  <div className="bg-[#eef1f7] rounded-xl p-3 mb-4 grid grid-cols-2 gap-2">
                    <div className="text-center">
                      <div className="text-xs text-gray-500">거리</div>
                      <div className="font-bold text-[#1B2B4B]">{routeInfo.distance} km</div>
                    </div>
                    <div className="text-center">
                      <div className="text-xs text-gray-500">소요시간</div>
                      <div className="font-bold text-[#1B2B4B]">{routeInfo.time} 분</div>
                    </div>
                  </div>
                )}
                <div className="space-y-3">
                  <div className="bg-gray-50 rounded-lg p-3">
                    <div className="text-xs text-gray-400 mb-1">상차지</div>
                    <div className="font-semibold text-gray-900">{form.상차지명}</div>
                    <div className="text-xs text-gray-500">{form.상차지주소}</div>
                  </div>
                  <div className="bg-gray-50 rounded-lg p-3">
                    <div className="text-xs text-gray-400 mb-1">하차지</div>
                    <div className="font-semibold text-gray-900">{form.하차지명}</div>
                    <div className="text-xs text-gray-500">{form.하차지주소}</div>
                  </div>
                  <div className="bg-gray-50 rounded-lg p-3 grid grid-cols-2 gap-y-2 gap-x-2 text-[13px]">
                    <div>
                      <div className="text-xs text-gray-400">화물내용</div>
                      <div className="font-semibold text-gray-900">{buildCargoSummary(cargoRows) || "-"}</div>
                    </div>
                    <div>
                      <div className="text-xs text-gray-400">파렛트사</div>
                      <div className="font-semibold text-gray-900">{buildPalletSummary(cargoRows) || "-"}</div>
                    </div>
                    <div>
                      <div className="text-xs text-gray-400">차량종류</div>
                      <div className="font-semibold text-gray-900">{form.차량종류 || "-"}</div>
                    </div>
                    <div>
                      <div className="text-xs text-gray-400">톤수</div>
                      <div className="font-semibold text-gray-900">{form.차량톤수단위 === "없음" ? "-" : (form.차량톤수 ? `${form.차량톤수}${form.차량톤수단위}` : "-")}</div>
                    </div>
                    <div>
                      <div className="text-xs text-gray-400">상차방법</div>
                      <div className="font-semibold text-gray-900">{form.상차방법 || "-"}</div>
                    </div>
                    <div>
                      <div className="text-xs text-gray-400">하차방법</div>
                      <div className="font-semibold text-gray-900">{form.하차방법 || "-"}</div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="flex gap-2 pt-4">
                <button onClick={() => setPreviewOpen(false)} className="flex-1 py-2.5 bg-gray-100 hover:bg-gray-200 rounded-lg font-semibold text-sm">취소</button>
                <button onClick={async () => { if ((await submit()) !== false) setPreviewOpen(false); }}
                  className="flex-1 py-2.5 bg-[#1B2B4B] hover:opacity-90 text-white rounded-lg font-bold text-sm">배차요청</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 담당자 선택 팝업 */}
      {contactPicker && (
        <div className="fixed inset-0 bg-black/40 z-[9999] flex items-center justify-center" onClick={() => { setContactPicker(contactQueue[0] || null); setContactQueue(prev => prev.slice(1)); }}>
          <div className="bg-white rounded-2xl shadow-2xl w-[380px] overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="bg-[#1B2B4B] px-5 py-4">
              <h3 className="text-white font-bold text-[15px]">{contactPicker.item.name} 담당자 선택</h3>
              <p className="text-white/60 text-[12px] mt-0.5">저장된 담당자가 여러 명입니다. 사용할 담당자를 선택하세요.</p>
            </div>
            <div className="p-4 space-y-2">
              {contactPicker.contacts.map((c, i) => (
                <button
                  key={i}
                  onClick={() => {
                    applyPlaceContact(contactPicker.item, contactPicker.field, c);
                    setContactPicker(contactQueue[0] || null);
                    setContactQueue(prev => prev.slice(1));
                  }}
                  className="w-full text-left px-4 py-3 rounded-xl border border-gray-200 hover:border-[#1B2B4B] hover:bg-[#eef1f7] transition"
                >
                  <div className="font-bold text-[14px] text-gray-900">{c.name || "(이름 없음)"}</div>
                  <div className="text-[12px] text-gray-500 mt-0.5">{c.phone ? formatPhone(c.phone) : "-"}</div>
                </button>
              ))}
            </div>
            <div className="border-t border-gray-100 px-4 py-3 flex justify-end">
              <button onClick={() => { setContactPicker(contactQueue[0] || null); setContactQueue(prev => prev.slice(1)); }} className="px-4 py-2 text-[13px] font-semibold text-gray-500 hover:text-gray-700">취소</button>
            </div>
          </div>
        </div>
      )}

      {/* 경유지 추가/수정 팝업 */}
      {viaModal && (
        <ViaStopModal
          type={viaModal.type}
          list={viaModal.type === "상차" ? form.경유상차목록 : form.경유하차목록}
          onSave={(newList) => onChange(viaModal.type === "상차" ? "경유상차목록" : "경유하차목록", newList)}
          onClose={() => setViaModal(null)}
          orderDate={viaModal.type === "상차" ? form.상차일 : form.하차일}
        />
      )}

      {/* 오더 불러오기 완료 안내 팝업 */}
      {loadedNotice && (
        <div className="fixed inset-0 bg-black/30 z-[999999] flex items-center justify-center" onClick={() => setLoadedNotice(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-[300px] overflow-hidden text-center" onClick={e => e.stopPropagation()}>
            <div className="pt-6 pb-4 px-5">
              <div className="w-11 h-11 rounded-full bg-[#eef1f7] flex items-center justify-center mx-auto mb-3">
                <span className="text-[#1B2B4B] text-xl font-bold">✓</span>
              </div>
              <div className="font-bold text-gray-900 text-[15px]">오더를 불러왔습니다</div>
              <div className="text-gray-500 text-[12px] mt-1">선택한 오더 내용이 입력되었습니다</div>
            </div>
            <button onClick={() => setLoadedNotice(false)}
              className="w-full py-3 border-t border-gray-100 text-[#1B2B4B] font-semibold text-sm hover:bg-[#eef1f7]">
              확인
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ViaStopModal({ type, list, onSave, onClose, orderDate = "" }) {
  const dateKey = type === "상차" ? "상차일" : "하차일";
  const emptyStop = () => ({ 업체명: "", 주소: "", 담당자: "", 담당자번호: "", 화물내용: "", 차량톤수: "", 상차일: "", 상차시간: "", 하차일: "", 하차시간: "", 시간구분: "", 방법: "" });
  // ⚠️ 경유지 자체 날짜 없는 예전 데이터는 오더 본 상차일/하차일로 대체 표시한다 — 당일상차→당일하차→
  // 익일상차→익일하차처럼 경유지마다 날짜가 갈리는 경우만 직접 바꾸면 된다.
  const [rows, setRows] = useState(() => {
    const init = (list || []).filter(s => s?.업체명?.trim());
    const withDefaults = init.map(s => ({ ...emptyStop(), ...s, [dateKey]: s[dateKey] || orderDate || "" }));
    return withDefaults.length ? withDefaults : [{ ...emptyStop(), [dateKey]: orderDate || "" }];
  });
  const label = type === "상차" ? "상차경유지" : "하차경유지";
  const timeKey = type === "상차" ? "상차시간" : "하차시간";

  const [allPlaces, setAllPlaces] = useState([]);
  const [placeDropdownIdx, setPlaceDropdownIdx] = useState(null);
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    getDocs(query(collection(db, "places"), where("userId", "==", uid)))
      .then(snap => setAllPlaces(snap.docs.map(d => ({ id: d.id, ...d.data() }))))
      .catch(() => {});
  }, []);
  const filterPlaces = (v) => {
    if (!v.trim()) return [];
    const lq = v.toLowerCase();
    return allPlaces.filter(p => (p.name || "").toLowerCase().includes(lq)).slice(0, 8);
  };

  const update = (idx, key, v) => setRows(prev => prev.map((r, i) => i === idx ? { ...r, [key]: v } : r));
  const applyPlaceToRow = (idx, p) => {
    const contacts = Array.isArray(p.contacts) ? p.contacts.filter(c => c.name || c.phone) : [];
    const first = contacts[0];
    setRows(prev => prev.map((r, i) => i === idx ? {
      ...r,
      업체명: p.name || "",
      주소: p.address || "",
      담당자: first?.name || p.담당자명 || "",
      담당자번호: first?.phone || p.담당자번호 || "",
    } : r));
    setPlaceDropdownIdx(null);
  };
  const addRow = () => setRows(prev => [...prev, { ...emptyStop(), [dateKey]: orderDate || "" }]);
  const removeRow = (idx) => setRows(prev => prev.filter((_, i) => i !== idx));
  const handleSave = () => { onSave(rows.filter(s => s.업체명?.trim())); onClose(); };

  return (
    <div className="fixed inset-0 bg-black/40 z-[99999] flex items-center justify-center" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-[520px] max-h-[85vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="bg-[#1B2B4B] px-6 py-4 flex items-center justify-between shrink-0">
          <h3 className="text-white font-bold text-[15px]">{label} 추가/수정</h3>
          <button onClick={onClose} className="text-white/70 hover:text-white text-xl leading-none">✕</button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {rows.map((stop, idx) => (
            <div key={idx} className="border border-gray-200 rounded-xl p-4 space-y-2 bg-gray-50">
              <div className="relative">
                <input className={inputCls} placeholder="경유지명" value={stop.업체명}
                  onChange={e => { update(idx, "업체명", e.target.value); setPlaceDropdownIdx(idx); }}
                  onFocus={() => setPlaceDropdownIdx(idx)}
                  onBlur={() => setTimeout(() => setPlaceDropdownIdx(null), 150)}
                />
                {placeDropdownIdx === idx && filterPlaces(stop.업체명).length > 0 && (
                  <div className="absolute z-50 bg-white border rounded-lg w-full mt-1 max-h-48 overflow-y-auto shadow-lg">
                    {filterPlaces(stop.업체명).map((p, pi) => (
                      <div key={p.id || pi} className="px-3 py-2 text-sm cursor-pointer hover:bg-[#eef1f7]"
                        onMouseDown={() => applyPlaceToRow(idx, p)}>
                        <div className="font-semibold text-gray-900">{p.name}</div>
                        {p.address && <div className="text-xs text-gray-500 mt-0.5">{p.address}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <input className={inputCls} placeholder="주소" value={stop.주소} onChange={e => update(idx, "주소", e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <input className={inputCls} placeholder="담당자명" value={stop.담당자} onChange={e => update(idx, "담당자", e.target.value)} />
                <input className={inputCls} placeholder="담당자번호" value={stop.담당자번호} onChange={e => update(idx, "담당자번호", formatPhone(e.target.value))} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input className={inputCls} placeholder="화물내용 (예: 2파레트)" value={stop.화물내용} onChange={e => update(idx, "화물내용", e.target.value)} />
                {/* ⭐ 2026-11-07 톤수 — 자주 쓰는 톤수에서 고르기(직접 입력도 그대로) */}
                <datalist id="kp-shp-ton-list">{["1톤", "1.4톤", "2.5톤", "3.5톤", "5톤", "5톤축", "8톤", "11톤", "14톤", "18톤", "25톤"].map((t) => <option key={t} value={t} />)}</datalist>
                <input className={inputCls} placeholder="톤수 (예: 1톤)" list="kp-shp-ton-list" autoComplete="off" value={stop.차량톤수} onChange={e => update(idx, "차량톤수", e.target.value)} />
              </div>
              {/* 경유지 자체 날짜 — 오더 본 상차일/하차일은 전체 구간 날짜라, 당일상차→당일하차→
                  익일상차→익일하차처럼 경유지마다 날짜가 갈리는 경우를 표현 못 하던 문제 */}
              <CustomDatePicker showIcon className={inputCls} value={stop[dateKey] || ""} onChange={e => update(idx, dateKey, e.target.value)} />
              <div className="grid grid-cols-2 gap-2">
                <select className={inputCls} value={stop[timeKey]} onChange={e => update(idx, timeKey, e.target.value)}>
                  <option value="">{type}시간 선택</option>
                  {timeOptions.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <select className={inputCls} value={stop.방법} onChange={e => update(idx, "방법", e.target.value)}>
                  <option value="">방법 선택</option>
                  {["지게차", "수도움", "수작업", "크레인"].map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div className="flex gap-2">
                <button type="button"
                  onClick={() => update(idx, "시간구분", stop.시간구분 === "이전" ? "" : "이전")}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition-all ${stop.시간구분 === "이전" ? "bg-[#1B2B4B] text-white border-[#1B2B4B]" : "bg-white text-gray-600 border-gray-300 hover:bg-gray-50"}`}>
                  이전
                </button>
                <button type="button"
                  onClick={() => update(idx, "시간구분", stop.시간구분 === "이후" ? "" : "이후")}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition-all ${stop.시간구분 === "이후" ? "bg-[#1B2B4B] text-white border-[#1B2B4B]" : "bg-white text-gray-600 border-gray-300 hover:bg-gray-50"}`}>
                  이후
                </button>
              </div>
              <div className="text-right">
                <button type="button" onClick={() => removeRow(idx)} className="text-[11px] text-red-500 hover:text-red-700 font-semibold">경유지 삭제</button>
              </div>
            </div>
          ))}
          <button type="button" onClick={addRow}
            className="w-full py-2 rounded-lg border border-dashed border-gray-300 text-gray-500 text-sm font-semibold hover:border-[#1B2B4B] hover:text-[#1B2B4B] transition">
            + 경유지 추가
          </button>
        </div>
        <div className="border-t border-gray-100 px-5 py-3 flex justify-end gap-2 shrink-0">
          <button onClick={onClose} className="px-4 py-2 text-sm rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold">취소</button>
          <button onClick={handleSave} className="px-4 py-2 text-sm rounded-lg bg-[#1B2B4B] text-white font-bold hover:opacity-90">저장</button>
        </div>
      </div>
    </div>
  );
}


// ─────────────────────────── 오른쪽 정보 패널(2026-10-29) ───────────────────────────
// 꾸밈 없이 바로 쓰는 것만: ① 등록 체크리스트(필수 항목 진행) ② 진행 단계 안내 ③ 최근 등록 ④ 자주 쓰는 상·하차지
const SIDE_CARD = "bg-white rounded-[22px] border border-[#E3E8F0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_10px_28px_rgba(16,24,40,0.06)]";
function SideHead({ code, title, right }) {
  return (
    <div className="flex items-center gap-2 px-5 h-[50px] border-b border-[#EEF1F6]">
      <span className="w-1.5 h-1.5 rotate-45 bg-[#2D4C82]" />
      <span className="text-[10px] font-extrabold tracking-[0.22em] text-[#9AA9C3]" style={{ fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>{code}</span>
      <span className="text-[15px] font-black text-[#0F1A30]">{title}</span>
      <span className="ml-auto">{right}</span>
    </div>
  );
}
function OrderSidePanel({ form, cargoRows, company, history, historyLoading, onApply, onPickPlace }) {
  const [placeTab, setPlaceTab] = useState("상차");
  const checks = [
    ["운송사", !!form.운송사명?.trim()],
    ["거래처", !!company?.trim()],
    ["상차지", !!(form.상차지명?.trim() && form.상차지주소?.trim())],
    ["하차지", !!(form.하차지명?.trim() && form.하차지주소?.trim())],
    ["일정", !!(form.상차일 && form.하차일)],
    ["차량", !!(form.차량종류 && String(form.차량톤수 || "").trim())],
    ["화물", cargoRows.some((r) => r.qty)],
    ["상하차·결제", !!(form.상차방법 && form.하차방법 && form.지급방식)],
  ];
  const done = checks.filter(([, ok]) => ok).length;
  const pct = Math.round((done / checks.length) * 100);
  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const active = history.filter((o) => String(o.상차일 || "").slice(0, 10) >= today && !["취소", "배차취소"].includes(o.상태));
  const stat = {
    요청: active.filter((o) => o.화주사확인대기 && !(o.차량번호 || "").trim()).length,
    배차완료: active.filter((o) => (o.차량번호 || "").trim()).length,
  };
  stat.배차중 = active.length - stat.요청 - stat.배차완료;
  const places = useMemo(() => {
    const agg = (type) => {
      const m = new Map();
      history.forEach((o) => {
        const name = (o[`${type}지명`] || "").trim(); if (!name) return;
        const addr = (o[`${type}지주소`] || "").trim();
        const k = `${name}|${addr}`;
        const e = m.get(k) || { name, addr, cnt: 0, manager: o[`${type}담당자명`] || "", phone: o[`${type}담당자번호`] || "" };
        e.cnt += 1; m.set(k, e);
      });
      return [...m.values()].sort((a, b) => b.cnt - a.cnt).slice(0, 6);
    };
    return { 상차: agg("상차"), 하차: agg("하차") };
  }, [history]);
  const recent = history.slice(0, 5);
  return (
    <>
      <div className={SIDE_CARD}>
        <SideHead code="CHECK" title="등록 체크리스트" right={<span className="text-[12px] font-extrabold text-[#5B6B85]" style={{ fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>{done}/{checks.length}</span>} />
        <div className="p-5">
          <div className="h-2 rounded-full bg-[#EEF2F8] overflow-hidden mb-3.5">
            <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: "linear-gradient(90deg,#2D4C82,#1B2B4B)" }} />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {checks.map(([l, ok]) => (
              <div key={l} className={`flex items-center gap-1.5 h-9 px-2.5 rounded-[10px] text-[12.5px] font-bold border ${ok ? "bg-[#1B2B4B] text-white border-[#1B2B4B]" : "bg-white text-[#7A89A3] border-[#E3E8F0]"}`}>
                <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] ${ok ? "bg-white/20" : "border border-[#C9D4E6]"}`}>{ok ? "✓" : ""}</span>{l}
              </div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-4 gap-1.5 text-center">
            {[["요청", "운송사 확인 대기"], ["배차중", "차량 배정 중"], ["배차완료", "차량 배정됨"], ["운송", "상차~하차"]].map(([l, d], i) => (
              <div key={l} className="relative">
                <div className={`mx-auto w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-black ${i === 0 ? "bg-[#1B2B4B] text-white" : "bg-[#EEF2F8] text-[#1B2B4B]"}`} style={{ fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>{i + 1}</div>
                <div className="text-[12.5px] font-black text-[#0F1A30] mt-1">{l}</div>
                <div className="text-[10.5px] text-[#9AA9C3] leading-tight">{d}</div>
                {stat[l] != null && <div className="mt-1 text-[12px] font-extrabold text-[#2D4C82]" style={{ fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>{stat[l]}건</div>}
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11.5px] text-[#7A89A3] leading-relaxed">등록하면 운송사에 바로 전달되고, 차량이 배정되면 운송목록과 알림으로 기사·차량번호를 알려드립니다. (숫자: 오늘 이후 상차 오더)</p>
        </div>
      </div>

      <div className={SIDE_CARD}>
        <SideHead code="PLACES" title="자주 쓰는 상·하차지" right={
          <div className="inline-flex p-0.5 rounded-[9px] bg-[#EEF2F8]">
            {["상차", "하차"].map((t) => (
              <button key={t} type="button" onClick={() => setPlaceTab(t)} className={`h-7 px-3 rounded-[7px] text-[12px] font-extrabold ${placeTab === t ? "bg-[#1B2B4B] text-white" : "text-[#3A4A66]"}`}>{t}지</button>
            ))}
          </div>
        } />
        <div className="p-3">
          {historyLoading ? <div className="py-6 text-center text-[13px] text-[#9AA9C3]">불러오는 중…</div>
            : places[placeTab].length === 0 ? <div className="py-6 text-center text-[13px] text-[#9AA9C3]">아직 등록 기록이 없습니다</div>
            : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {places[placeTab].map((p) => (
                  <button key={`${p.name}|${p.addr}`} type="button" onClick={() => onPickPlace(placeTab, p)} title={`${placeTab}지로 넣기`}
                    className="text-left px-3 py-2.5 rounded-[12px] border border-[#E3E8F0] hover:border-[#4B6CB7] hover:bg-[#F5F8FD] transition">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-black text-[#0F1A30] truncate">{p.name}</span>
                      <span className="shrink-0 text-[11px] font-extrabold text-[#5B6B85]" style={{ fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>{p.cnt}회</span>
                    </div>
                    <div className="text-[11.5px] text-[#7A89A3] truncate">{p.addr || "주소 없음"}</div>
                  </button>
                ))}
              </div>
            )}
          <div className="px-2 pt-2 text-[11px] text-[#9AA9C3]">누르면 왼쪽 {placeTab}지 이름·주소·담당자가 채워집니다</div>
        </div>
      </div>

      <div className={SIDE_CARD}>
        <SideHead code="RECENT" title="최근 등록" right={<span className="text-[11.5px] text-[#9AA9C3]">누르면 내용 복사</span>} />
        <div className="p-3">
          {historyLoading ? <div className="py-6 text-center text-[13px] text-[#9AA9C3]">불러오는 중…</div>
            : recent.length === 0 ? <div className="py-6 text-center text-[13px] text-[#9AA9C3]">최근 등록한 오더가 없습니다</div>
            : (
              <div className="divide-y divide-[#EEF1F6]">
                {recent.map((o) => {
                  const ok = (o.차량번호 || "").trim();
                  return (
                    <button key={o.id} type="button" onClick={() => onApply(o)} className="w-full flex items-center gap-3 px-2 py-2.5 text-left hover:bg-[#F5F8FD] rounded-[10px]">
                      <span className="shrink-0 w-[74px] text-[12px] font-bold text-[#5B6B85]" style={{ fontFamily: ORDER_MONO, fontVariantNumeric: "tabular-nums" }}>{String(o.상차일 || "").slice(5, 10).replace("-", "/") || "-"}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[13.5px] font-black text-[#0F1A30] truncate">{o.상차지명 || "-"} → {o.하차지명 || "-"}</span>
                        <span className="block text-[11.5px] text-[#7A89A3] truncate">{[o.차량톤수, o.차량종류, o.운송사명].filter(Boolean).join(" · ")}</span>
                      </span>
                      <span className={`shrink-0 px-2 py-0.5 rounded-md text-[11px] font-extrabold ${ok ? "bg-[#1B2B4B] text-white" : "bg-[#DCE6F7] text-[#1B2B4B]"}`}>{ok ? "배차완료" : "배차중"}</span>
                    </button>
                  );
                })}
              </div>
            )}
        </div>
      </div>
    </>
  );
}
