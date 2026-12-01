// ======================= src/PhotoOrderImport.jsx =======================
// 📸 2026-11-30 사진으로 등록(사용자 요청) — 배차현황 › [대용량 업로드] › 세 번째 칸
//  기사님이 종이에 적은 운행기록 · 다른 배차 프로그램 화면을 찍은 사진을 여러 장 넣으면
//   ① 사진마다 글자 인식(서버 orderScanOcr — Google Vision) → ② 오더 칸 정리(서버 orderScanExtract · 여러 건 — 사진 한 장 최대 40건)
//   ③ 고칠 수 있는 표(원본 사진을 옆에 띄워 대조) — 확신이 낮은 칸 · 비어 있는 꼭 필요한 칸은 노란색, 이미 있는 오더와 같으면 [중복]
//   ④ [N건 등록] → 엑셀 대용량 업로드와 같은 방법으로 저장(onRegister — DispatchStatus.registerPhotoRows)
//  · 기사를 고르면 모든 줄에 그 기사(차량번호 · 이름 · 전화번호)가 들어가 배차완료로 등록된다(안 고르면 줄마다 읽은 차량번호, 없으면 배차중)
//  · 서버 AI 가 꺼져 있거나 한도를 넘으면 그 사진만 [실패]로 표시하고 다른 사진은 계속한다
//  · ⚡ 2026-11-30 표 사진(운행내역서)은 낱말 위치로 줄 · 칸을 바로 맞춘다(src/photoTable.js) — AI 를 거치지 않아 몇 초면 끝나고,
//    Vision 이 세로 칸 단위로 읽어 상차지가 빠지던 문제도 없다. 머리글을 못 찾는 사진만 AI(줄을 나눠 여러 번 동시에)
//  · 읽는 동안 오더 스캔처럼 사진 위로 스캔 빛줄기가 지나가고, 읽은 글자에 칸 색 상자가 붙는다
import React from "react";
import { createPortal } from "react-dom";
import { Camera, Check, X, AlertTriangle } from "lucide-react";
import { normalizeAiFields, kstToday } from "./orderScanAi";
import { mainScanAi } from "./orderScanApi";
import { readPhotoTable, ordersFromRows, rowsText } from "./photoTable";
import { matchDriver } from "./driverMatch";

const MONO = "'Noto Sans KR','Apple SD Gothic Neo','맑은 고딕','Malgun Gothic',sans-serif";
const NUM = { fontFamily: MONO, fontVariantNumeric: "tabular-nums" };
// 표에 보이는 칸(순서대로) — [키, 머리글, 너비, 꼭 필요한 칸]
//  📐 2026-11-30 좌우 스크롤 없이 한눈에(사용자 요청) — 너비 0 = 남는 폭을 나눠 쓰는 칸 · 주소 칸은 주소가 있는 줄이 있을 때만
const COLS = [
  ["상차일", "상차일", 96, true], ["거래처명", "거래처", 0, true],
  ["상차지명", "상차지", 0, true], ["상차지주소", "상차지 주소", 0, false],
  ["하차지명", "하차지", 0, true], ["하차지주소", "하차지 주소", 0, false],
  ["화물내용", "화물", 92, false], ["차량번호", "차량번호", 84, false], ["이름", "기사", 66, false], ["차량톤수", "톤수", 50, false],
  ["청구운임", "청구운임", 84, false], ["기사운임", "기사운임", 84, false], ["메모", "메모", 0, false],
];
const ADDR = new Set(["상차지주소", "하차지주소"]);
// 스캔 상자 색(칸 종류)
const KIND_COLOR = { from: "#2D4C82", to: "#067647", date: "#5B6B85", qty: "#B54708", kind: "#B54708", weight: "#B54708", invoice: "#9AA9C3", memo: "#9AA9C3", client: "#7A3FB8" };
const MONEY = new Set(["청구운임", "기사운임"]);
const LOW = 0.6; // 이보다 확신이 낮으면 노란색
// 운행기록 사진이라는 것을 AI 에 알려 준다(서버 지시문은 그대로 — 글 앞에 붙는 안내)
const PHOTO_HINT = [
  "[참고] 아래 글은 기사가 직접 적은 운행기록(운행일지) 또는 배차 프로그램 화면을 찍은 사진에서 읽은 글자다.",
  "- 표 한 줄(또는 한 칸 묶음)이 오더 1건이다. 날짜가 위에만 한 번 적혀 있으면 아래 줄에 같은 날짜를 채운다.",
  "- 연도가 없으면 [오늘] 기준으로 가장 가까운 지난 날짜로 본다(운행이 끝난 기록이다).",
  "- 손글씨라 글자가 틀렸을 수 있다. 확실하지 않은 칸은 c(확신도)를 낮게 둔다.",
  // 📸 2026-11-30 운행내역서 양식(NO · 운행일자 · 송장번호 · 출발지 · 도착지 · 구분 · 수량 · 원료 · 비고) — 사용자 요청
  "- 운행일자 = 상차일. 출발지(발신창고) = 상차지명, 도착지(수신창고) = 하차지명. 이름은 적힌 그대로 쓴다(주소 칸은 비운다).",
  "- 수량은 화물수량. 구분이 비어 있으면 파렛트로 본다(화물내용 '14파렛트', 화물단위 파렛트). 구분이 원료 · 원료처럼 적혀 있으면 화물내용 '원료 6', 원료(KG) 칸의 무게는 중량(예: 5748kg).",
  "- 송장번호는 메모에 '송장 792'처럼 넣는다. 비고 칸 글씨도 메모에 덧붙인다.",
  "- 〃 · ″ · 11 · \" 처럼 '위와 같음' 표시는 바로 위 줄의 같은 칸 값을 쓴다.",
  "- 머리글 줄 · '예시' 줄(인쇄된 보기)은 오더가 아니다. 빈 줄도 버린다.",
  "- 맨 위 차량번호 · 기사정보는 프로그램이 따로 읽는다. 거래처명은 사진에 없으면 비운다(추측 금지).",
  "",
].join("\n");

const uid = () => (crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`);
const toInt = (v) => Number(String(v ?? "").replace(/[^\d-]/g, "")) || 0;
const fmtMoney = (n) => (n ? Number(n).toLocaleString() : "");
const norm = (s) => String(s || "").replace(/\s+/g, "").toLowerCase();
const carKey = (s) => String(s || "").replace(/\s+/g, "");
// 📸 2026-11-30 운행내역서 맨 위 "차량번호 : 3859 · 기사정보 : 안영상" → 모든 줄에 넣는다(사진마다)
export function headOf(text) {
  const t = String(text || "");
  const car = (t.match(/차\s*량\s*번\s*호\s*[:：]?\s*([0-9가-힣][0-9가-힣\s]{2,12}?\d{4})/) || [])[1] || (t.match(/차\s*량\s*번\s*호\s*[:：]?\s*(\d{4})/) || [])[1] || "";
  const name = (t.match(/기\s*사\s*(?:정\s*보|명|이\s*름)?\s*[:：]\s*([가-힣](?:[ \t]?[가-힣]){1,3})(?![가-힣])/) || [])[1] || "";
  return { car: car.replace(/\s+/g, ""), name: name.replace(/\s+/g, "") };
}
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// 사진 → 서버로 보낼 JPEG(긴 쪽 2000px · base64) + 미리보기 주소
async function prepImage(file) {
  const url = URL.createObjectURL(file);
  const heic = /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name || "");
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { URL.revokeObjectURL(url); no(new Error(heic ? "아이폰 HEIC 사진은 열 수 없어요 — 화면을 캡처하거나 JPG로 올려 주세요" : "사진을 열지 못했어요 — JPG · PNG로 올려 주세요")); }; i.src = url; });
  const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  const b64 = c.toDataURL("image/jpeg", 0.85).split(",")[1];
  return { url, b64, w: c.width, h: c.height };
}

// 서버 결과 한 건 → 표 한 줄
function rowFrom(raw, photoId, today, head = {}) {
  const f = normalizeAiFields(raw, { today });
  const row = { _id: uid(), _photo: photoId, _on: true, _conf: {} };
  COLS.forEach(([k]) => {
    const x = f[k];
    row[k] = x ? (MONEY.has(k) ? toInt(x.value) : String(x.value ?? "")) : (MONEY.has(k) ? 0 : "");
    row._conf[k] = x ? x.conf : 0;
  });
  ["상차시간", "하차일", "하차시간", "차량종류", "지급방식"].forEach((k) => { if (f[k]) row[k] = String(f[k].value ?? ""); });
  if (head.car) { row.차량번호 = head.car; row._conf.차량번호 = 0.7; }
  if (head.name) { row.이름 = head.name; row._conf.이름 = 0.7; }
  const via = raw?.경유하차?.v ? String(raw.경유하차.v).trim() : "";
  if (via) row.메모 = [row.메모, `경유: ${via}`].filter(Boolean).join(" · ");
  return row;
}

// 표 맞추기(photoTable) 한 줄 → 표 한 줄
function rowFromTable(o, photoId, head = {}) {
  const row = { _id: uid(), _photo: photoId, _on: true, _conf: {} };
  COLS.forEach(([k]) => { row[k] = MONEY.has(k) ? 0 : String(o[k] ?? ""); row._conf[k] = o._conf?.[k] ?? 1; });
  if (o.중량) row.메모 = [row.메모, `중량 ${o.중량}`].filter(Boolean).join(" · ");
  if (head.car) { row.차량번호 = head.car; row._conf.차량번호 = 0.7; }
  if (head.name) { row.이름 = head.name; row._conf.이름 = 0.7; }
  return row;
}

// 오더 스캔처럼 — 사진 위 스캔 빛줄기 + 읽은 글자 상자(칸 색)
function PhotoScan({ p, fit = "width" }) {
  if (!p?.url) return null;
  const scanning = p.status === "ocr" || p.status === "ai";
  const W = p.w || 1, H = p.h || 1;
  const head = p.table?.head;
  const kindOf = (w) => {
    if (!head) return "";
    const x = (w.b[0] + w.b[2]) / 2; const y = (w.b[1] + w.b[3]) / 2 - head.slope * x;
    if (y < head.headY + head.headH * 0.8) return "";
    return head.cols.find((c) => x >= c.x0 && x < c.x1)?.kind || "";
  };
  return (
    <div className="relative" style={fit === "height" ? { height: "100%", aspectRatio: `${W} / ${H}`, maxWidth: "100%" } : { width: "100%" }}>
      <img src={p.url} alt="원본 사진" className="block w-full h-full object-contain select-none" draggable={false} />
      {(p.words || []).slice(0, 1500).map((w, i) => {
        const k = kindOf(w); const col = KIND_COLOR[k] || "#8FB0F0";
        return <span key={i} className="absolute rounded-[3px] pointer-events-none" style={{
          left: `${(w.b[0] / W) * 100}%`, top: `${(w.b[1] / H) * 100}%`, width: `${((w.b[2] - w.b[0]) / W) * 100}%`, height: `${((w.b[3] - w.b[1]) / H) * 100}%`,
          border: `1.5px solid ${col}`, background: `${col}22`, animation: `poTag .3s ease ${Math.min(i, 300) * 0.004}s both`,
        }} />;
      })}
      {scanning && <>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-full overflow-hidden">
          <div className="absolute inset-x-0 h-[38%]" style={{ animation: "poBeam 1.8s linear infinite", background: "linear-gradient(180deg, rgba(143,176,240,0) 0%, rgba(143,176,240,0.16) 92%, rgba(230,238,252,0.95) 99%, rgba(143,176,240,0) 100%)" }} />
        </div>
        <div className="absolute left-1/2 -translate-x-1/2 bottom-4 px-3.5 h-8 rounded-full bg-[#0F1A30]/85 text-white text-[12px] font-bold flex items-center gap-2 whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-[#8FB0F0]" style={{ animation: "poPulse 1s infinite" }} />{p.status === "ocr" ? "글자를 읽고 있어요" : "오더로 정리하고 있어요"}
        </div>
      </>}
    </div>
  );
}

export default function PhotoOrderImport({ ai = mainScanAi, drivers = [], existing = [], onRegister, onClose }) {
  const [photos, setPhotos] = React.useState([]); // { id, name, url, b64, status: wait|ocr|ai|done|fail, n, err }
  const [rows, setRows] = React.useState([]);
  const [driverQ, setDriverQ] = React.useState("");
  const [clientDefault, setClientDefault] = React.useState("");
  const [viewPhoto, setViewPhoto] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const fileRef = React.useRef(null);
  const today = React.useMemo(() => kstToday(), []);

  // 기사 고르기 — "12가3456 홍길동" 처럼 입력 · 목록에서 고르기
  const driverOpts = React.useMemo(() => drivers.filter((d) => d && (d.차량번호 || d.이름)).map((d) => ({ d, label: `${d.차량번호 || ""} ${d.이름 || ""}`.trim() })), [drivers]);
  const driver = React.useMemo(() => {
    const q = norm(driverQ);
    if (!q) return null;
    const exact = driverOpts.find((o) => norm(o.label) === q)?.d || driverOpts.find((o) => carKey(o.d.차량번호) && q.includes(norm(o.d.차량번호)))?.d;
    if (exact) return exact;
    // 🚚 2026-11-30 뒷번호 + 이름("3859 안영상")이면 기사관리의 같은 기사(경기12가3859 안영상)로
    const parts = String(driverQ).trim().split(/\s+/).filter(Boolean);
    return matchDriver({ car: parts.filter((x) => /\d/.test(x)).join(""), name: parts.filter((x) => !/\d/.test(x)).join("") }, drivers) || null;
  }, [driverQ, driverOpts, drivers]);

  // 📸 2026-11-30 목록에 없는 기사(아직 기사 등록 전)도 적은 그대로 — "3859 안영상" → 차량번호 3859 · 기사 안영상
  const typed = React.useMemo(() => {
    if (driver) return {};
    const parts = String(driverQ || "").trim().split(/\s+/).filter(Boolean);
    return { car: parts.filter((x) => /\d/.test(x)).join(""), name: parts.filter((x) => !/\d/.test(x)).join(" ") };
  }, [driver, driverQ]);

  // 사진 넣기(고르기 · 끌어 놓기 · Ctrl+V)
  const addFiles = React.useCallback(async (files) => {
    // 📸 2026-11-30 종류(type)가 비어 오는 사진(윈도우의 HEIC 등)도 확장자로 받는다 · 못 받는 파일은 조용히 넘기지 않고 알린다
    const all = [...(files || [])];
    const list = all.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(f.name || ""));
    if (all.length > list.length) setNotice(`사진이 아닌 파일 ${all.length - list.length}개는 뺐어요(JPG · PNG 사진만 올릴 수 있어요)`);
    if (!list.length) return;
    const prepped = [];
    for (const f of list.slice(0, 30)) {
      try { const p = await prepImage(f); prepped.push({ id: uid(), name: f.name || "붙여넣은 사진", ...p, status: "wait", n: 0, err: "" }); }
      catch (e) { prepped.push({ id: uid(), name: f.name || "사진", url: "", b64: "", status: "fail", n: 0, err: e.message }); }
    }
    setPhotos((ps) => [...ps, ...prepped]);
    if (!viewPhoto && prepped[0]?.url) setViewPhoto(prepped[0].id);
  }, [viewPhoto]);
  React.useEffect(() => {
    const onPaste = (e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); addFiles(fs); } };
    const onKey = (e) => { if (e.key === "Escape" && !saving) onClose?.(); };
    window.addEventListener("paste", onPaste); window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("paste", onPaste); window.removeEventListener("keydown", onKey); };
  }, [addFiles, onClose, saving]);
  React.useEffect(() => () => photos.forEach((p) => p.url && URL.revokeObjectURL(p.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const setPhoto = (id, patch) => setPhotos((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  // 사진 하나 읽기
  const readOne = async (p) => {
    try {
      setPhoto(p.id, { status: "ocr", err: "" });
      setViewPhoto(p.id);
      const o = await ai.ocr(p.b64);
      const text = (o?.lines?.length ? o.lines.map((l) => l.text).join("\n") : String(o?.text || "")).trim();
      if (!text) throw new Error("글자를 찾지 못했어요");
      const head = headOf(text);
      const words = Array.isArray(o?.words) ? o.words : [];
      const table = words.length ? readPhotoTable(words, ymd(today)) : null;
      // 🔎 2026-11-30 사진을 AI(Claude)가 직접 보고 표를 한 줄씩 옮겨 적는다 — 글자 인식만으로는 칸이 섞이고 없는 글자가 생겼다(사용자 확인)
      //  읽는 동안 사진에는 글자 인식 상자가 먼저 붙는다(스캔 화면). 실패하면 아래 예전 방법(위치로 맞추기 → 글 AI)으로
      setPhoto(p.id, { words, table, status: "ai" });
      if (ai.photoTable) {
        try {
          const hint = (words.length ? rowsText(words) : text.split("\n")).join("\n").slice(0, 5000);
          const r = await ai.photoTable(p.b64, hint);
          const rows = (r?.rows || []).map((x) => ({ label: x.no || "", cells: Object.fromEntries(["date", "invoice", "from", "to", "kind", "qty", "weight", "client", "memo"].map((k) => [k, { t: String(x[k] || ""), c: (x.unclear || []).includes(k) ? 0.4 : 0.95 }])) }));
          const orders = ordersFromRows(rows, ymd(today));
          if (orders.length) {
            const h2 = { car: String(r.car || "").replace(/\s+/g, "") || head.car, name: String(r.driver || "").replace(/\s+/g, "") || head.name };
            if (h2.car || h2.name) setDriverQ((q) => q || `${h2.car} ${h2.name}`.trim());
            const add = orders.map((x) => rowFromTable(x, p.id, h2));
            setRows((rs) => [...rs.filter((x) => x._photo !== p.id), ...add]);
            setPhoto(p.id, { status: "done", n: add.length });
            return;
          }
        } catch (e) { console.warn("[사진으로 등록] 사진 직접 읽기 실패 → 예전 방법으로:", e?.message || e); }
      }
      if (head.car || head.name) setDriverQ((q) => q || `${head.car} ${head.name}`.trim());
      // ⚡ 표로 읽히면 AI 없이 바로(몇 초)
      if (table?.head && table.orders.length) {
        const add = table.orders.map((x) => rowFromTable(x, p.id, head));
        setPhoto(p.id, { status: "done", n: add.length });
        setRows((rs) => [...rs.filter((x) => x._photo !== p.id), ...add]);
        return;
      }
      // 표 머리글을 못 찾은 사진 — 줄로 묶은 글을 12줄씩 나눠 AI 에 동시에(긴 답 하나를 기다리지 않게)
      const lines = table?.lines?.length ? table.lines : text.split("\n");
      const top = lines.slice(0, 3).join("\n");
      const chunks = [];
      for (let i = 0; i < lines.length; i += 12) chunks.push(lines.slice(i, i + 12).join("\n"));
      const results = await Promise.all(chunks.map((c, i) => ai.extract(PHOTO_HINT + (i ? `[표 맨 위 참고 — 오더 아님]\n${top}\n[여기부터 정리]\n` : "") + c, [], { multi: true })));
      const orders = results.flatMap((r) => (Array.isArray(r?.orders) ? r.orders : r?.fields ? [r.fields] : []));
      const add = orders.map((x) => rowFrom(x, p.id, today, head)).filter((x) => x.상차지명 || x.하차지명 || x.상차지주소 || x.하차지주소);
      setRows((rs) => [...rs.filter((x) => x._photo !== p.id), ...add]);
      setPhoto(p.id, { status: "done", n: add.length });
    } catch (e) {
      setPhoto(p.id, { status: "fail", err: String(e?.message || e).slice(0, 80) });
    }
  };
  const readAll = async () => {
    const todo = photos.filter((p) => p.b64 && (p.status === "wait" || p.status === "fail"));
    if (!todo.length) return;
    setBusy(true);
    for (let i = 0; i < todo.length; i += 2) await Promise.all(todo.slice(i, i + 2).map(readOne)); // 두 장씩
    setBusy(false);
  };
  const removePhoto = (id) => { setPhotos((ps) => ps.filter((p) => p.id !== id)); setRows((rs) => rs.filter((r) => r._photo !== id)); if (viewPhoto === id) setViewPhoto(null); };

  // 줄 고치기 — 고친 칸은 확신도 1(노란색 해제)
  const edit = (id, k, v) => setRows((rs) => rs.map((r) => (r._id === id ? { ...r, [k]: MONEY.has(k) ? toInt(v) : v, _conf: { ...r._conf, [k]: 1 } } : r)));
  // 📸 2026-11-30 거래처는 사진에 없다 — 한 줄에 적고 칸을 나가면 같은 상차지의 빈 거래처에 똑같이 채운다
  const spreadClient = (id) => setRows((rs) => {
    const src = rs.find((r) => r._id === id); const c = String(src?.거래처명 || "").trim(); const at = norm(src?.상차지명);
    if (!c || !at) return rs;
    return rs.map((r) => (r._id !== id && !String(r.거래처명 || "").trim() && norm(r.상차지명) === at ? { ...r, 거래처명: c, _conf: { ...r._conf, 거래처명: 1 } } : r));
  });
  const toggle = (id) => setRows((rs) => rs.map((r) => (r._id === id ? { ...r, _on: !r._on } : r)));
  const addBlank = () => setRows((rs) => [...rs, { _id: uid(), _photo: viewPhoto, _on: true, _conf: {}, ...Object.fromEntries(COLS.map(([k]) => [k, MONEY.has(k) ? 0 : ""])), 상차일: ymd(today) }]);
  const delRow = (id) => setRows((rs) => rs.filter((r) => r._id !== id));

  // 완성된 줄(기본 거래처 · 기사 반영)
  const finalOf = React.useCallback((r) => {
    const out = { ...r };
    if (!out.거래처명 && clientDefault.trim()) out.거래처명 = clientDefault.trim();
    if (driver) { out.차량번호 = driver.차량번호 || ""; out.이름 = driver.이름 || ""; out.전화번호 = driver.전화번호 || ""; }
    else if (typed.car || typed.name) { out.차량번호 = typed.car || out.차량번호; out.이름 = typed.name || out.이름; }
    return out;
  }, [clientDefault, driver, typed]);

  // 중복 — 같은 상차일 + 상차지 + 하차지(+ 같은 차량)인 오더가 이미 있거나 표 안에 두 번
  const dupOf = React.useMemo(() => {
    const keyOf = (o) => [o.상차일, norm(o.상차지명), norm(o.하차지명)].join("|");
    const ex = new Map();
    existing.forEach((o) => { if (o?.상차일 && (o.상차지명 || o.하차지명)) { const k = keyOf(o); if (!ex.has(k)) ex.set(k, []); ex.get(k).push(carKey(o.차량번호)); } });
    const seen = new Map();
    const out = {};
    rows.forEach((r0) => {
      const r = finalOf(r0); const k = keyOf(r); const car = carKey(r.차량번호);
      const hitEx = (ex.get(k) || []).some((c) => !car || !c || c === car);
      const hitIn = seen.has(k);
      if (hitEx) out[r0._id] = "이미 있음"; else if (hitIn) out[r0._id] = "표 안 중복";
      seen.set(k, true);
    });
    return out;
  }, [rows, existing, finalOf]);

  const need = (r) => COLS.filter(([k, , , req]) => req && !String(finalOf(r)[k] || "").trim()).map(([, h]) => h);
  const picked = rows.filter((r) => r._on);
  const pickedOk = picked.filter((r) => !need(r).length);
  const sum = pickedOk.reduce((a, r) => a + (Number(r.청구운임) || 0), 0);
  const cur = photos.find((p) => p.id === viewPhoto);
  // 읽는 중인 사진(표가 아직 없을 때 가운데 크게 — 오더 스캔처럼)
  const scanPhoto = photos.find((p) => p.status === "ocr" || p.status === "ai");
  const showCols = React.useMemo(() => COLS.filter(([k]) => !ADDR.has(k) || rows.some((r) => String(r[k] || "").trim())), [rows]);

  const register = async () => {
    if (!pickedOk.length) return;
    setSaving(true);
    try {
      const done = await onRegister?.(pickedOk.map((r) => { const f = finalOf(r); const { _id, _photo, _on, _conf, ...rec } = f; void _id; void _photo; void _on; void _conf; return rec; }), { driver });
      if (done !== false) {
        const ids = new Set(pickedOk.map((r) => r._id));
        setRows((rs) => rs.filter((r) => !ids.has(r._id)));
      }
    } finally { setSaving(false); }
  };

  const ST = { wait: ["대기", "#9AA9C3"], ocr: ["글자 읽는 중", "#4B6CB7"], ai: ["오더 정리 중", "#4B6CB7"], done: ["완료", "#067647"], fail: ["실패", "#D92D20"] };
  return createPortal(
    <div className="fixed inset-0 z-[100045] bg-[#0B1428]/70 backdrop-blur-[3px] flex items-center justify-center p-3"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer?.files); }}>
      <style>{`@keyframes poBeam{0%{transform:translateY(-100%)}100%{transform:translateY(265%)}}@keyframes poTag{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}@keyframes poPulse{0%,100%{opacity:.5}50%{opacity:1}}`}</style>
      <div className="w-[min(98vw,1920px)] h-[95vh] rounded-[24px] bg-[#F5F7FB] overflow-hidden flex flex-col shadow-[0_40px_100px_rgba(0,0,0,0.5)]">
        {/* 머리 */}
        <div className="px-6 py-4 flex items-center gap-4 text-white" style={{ background: "linear-gradient(135deg,#0B1428 0%,#1B2B4B 60%,#2D4C82 100%)" }}>
          <div className="min-w-0">
            <div className="text-[10.5px] font-extrabold tracking-[0.3em] text-[#F3D27A]" style={NUM}>PHOTO · AI IMPORT</div>
            <div className="text-[21px] font-black">사진으로 등록</div>
            <div className="text-[12.5px] text-white/65">운행기록(종이) · 다른 프로그램 화면을 찍은 사진을 넣으면 AI가 표로 정리해요. 확인하고 [등록]을 누르면 배차현황에 들어가요.</div>
          </div>
          <button type="button" onClick={onClose} disabled={saving} className="ml-auto h-9 px-3.5 rounded-xl bg-white/10 border border-white/20 text-[12.5px] font-bold hover:bg-white/20 shrink-0 inline-flex items-center gap-1">닫기 <X size={14} strokeWidth={2.4} /></button>
        </div>

        {/* 1 · 기사 · 기본 거래처 · 사진 */}
        <div className="px-6 py-3 bg-white border-b border-[#E3E8F0] flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="block text-[11.5px] font-black text-[#5B6B85] mb-1">① 누구의 운행기록인가요? (기사)</span>
            <input list="kp-photo-drivers" value={driverQ} onChange={(e) => setDriverQ(e.target.value)} placeholder="차량번호나 이름 — 비우면 사진에서 읽은 대로"
              className="h-10 w-[300px] px-3 rounded-xl border border-[#DCE3EE] text-[13.5px] outline-none focus:border-[#2D4C82]" />
            <datalist id="kp-photo-drivers">{driverOpts.slice(0, 500).map((o) => <option key={o.label + (o.d.id || "")} value={o.label} />)}</datalist>
          </label>
          <div className="text-[12px] font-bold pb-2.5 min-w-[150px] inline-flex items-center gap-1" style={{ color: driver ? "#067647" : driverQ ? "#B54708" : "#9AA9C3" }}>
            {driver && <Check size={14} strokeWidth={2.8} />}{driver ? `${driver.이름 || ""} ${driver.차량번호 || ""} — 배차완료로 등록` : driverQ ? "목록에 없는 기사 — 적은 그대로 넣어요" : "기사 미지정"}
          </div>
          <label className="block">
            <span className="block text-[11.5px] font-black text-[#5B6B85] mb-1" title="표에서 한 줄에 거래처를 적으면 같은 상차지 줄에도 똑같이 채워져요">거래처가 비어 있으면 (모든 줄)</span>
            <input value={clientDefault} onChange={(e) => setClientDefault(e.target.value)} placeholder="예) 한국물류"
              className="h-10 w-[180px] px-3 rounded-xl border border-[#DCE3EE] text-[13.5px] outline-none focus:border-[#2D4C82]" />
          </label>
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={() => fileRef.current?.click()} className="h-10 px-4 rounded-xl border border-[#1B2B4B] text-[#1B2B4B] text-[13px] font-black">② 사진 추가</button>
            <input ref={fileRef} type="file" accept="image/*,.heic,.heif" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            <button type="button" onClick={readAll} disabled={busy || !photos.some((p) => p.b64 && (p.status === "wait" || p.status === "fail"))}
              className="h-10 px-4 rounded-xl bg-[#0F1A30] text-white text-[13px] font-black disabled:opacity-40">{busy ? "읽는 중…" : "③ 사진 읽기"}</button>
          </div>
        </div>

        {notice && <div className="px-6 py-2 bg-[#FFF4C2] text-[12.5px] font-bold text-[#B54708] flex items-center gap-2">{notice}<button type="button" onClick={() => setNotice("")} className="ml-auto text-[#B54708]/70" aria-label="닫기"><X size={14} strokeWidth={2.4} /></button></div>}
        {/* 사진 줄 */}
        <div className="px-6 py-2.5 bg-white border-b border-[#E3E8F0] flex gap-2 overflow-x-auto">
          {photos.length === 0 ? (
            <button type="button" onClick={() => fileRef.current?.click()} className="w-full h-[84px] rounded-xl border-2 border-dashed border-[#C9D2E0] text-[13px] font-bold text-[#7A879C] hover:bg-[#F5F8FD]">
              사진을 여기로 끌어 놓거나, 눌러서 고르거나, Ctrl+V 로 붙여 넣으세요 (여러 장 가능)
            </button>
          ) : photos.map((p, i) => (
            <div key={p.id} onClick={() => setViewPhoto(p.id)} className={`relative shrink-0 w-[120px] rounded-xl border-2 cursor-pointer overflow-hidden bg-[#EEF1F6] ${viewPhoto === p.id ? "border-[#2D4C82]" : "border-transparent"}`}>
              {p.url ? <img src={p.url} alt="" className="w-full h-[62px] object-cover" /> : <div className="h-[62px]" />}
              <div className="px-1.5 py-1 text-[11px] font-black flex items-center gap-1" style={{ color: ST[p.status][1] }}>
                <span style={NUM}>#{i + 1}</span><span className="truncate">{p.status === "done" ? `${p.n}건` : ST[p.status][0]}</span>
              </div>
              {p.err && <div className="px-1.5 pb-1 text-[10px] leading-tight text-[#D92D20] break-keep" title={p.err}>{p.err}</div>}
              <button type="button" onClick={(e) => { e.stopPropagation(); removePhoto(p.id); }} className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/55 text-white grid place-items-center" aria-label="사진 빼기"><X size={12} strokeWidth={2.6} /></button>
              {(p.status === "ocr" || p.status === "ai") && <div className="absolute inset-x-0 top-0 h-[62px] bg-[#0B1428]/35 grid place-items-center"><span className="w-5 h-5 rounded-full border-2 border-white border-t-transparent animate-spin" /></div>}
            </div>
          ))}
        </div>

        {/* 표 + 원본 사진 */}
        <div className="flex-1 min-h-0 grid grid-cols-[minmax(0,1fr)_minmax(260px,22vw)]">
          <div className="min-w-0 overflow-y-auto overflow-x-hidden">
            {rows.length === 0 && scanPhoto ? (
              <div className="h-full p-4 flex items-center justify-center bg-[#0F1A30]"><PhotoScan p={scanPhoto} fit="height" /></div>
            ) : rows.length === 0 ? (
              <div className="h-full grid place-items-center text-center text-[13.5px] text-[#7A879C] px-6">
                <div>
                  <div className="mx-auto mb-3 w-14 h-14 rounded-2xl bg-[#1B2B4B] text-[#F3D27A] grid place-items-center"><Camera size={26} strokeWidth={1.8} /></div>
                  사진을 넣고 <b className="text-[#0F1A30]">③ 사진 읽기</b>를 누르면 여기에 오더 표가 생겨요.<br />
                  <span className="text-[12px]">노란 칸은 글씨가 애매한 곳이에요 — 오른쪽 원본 사진과 비교해 고쳐 주세요.</span><br />
                  <span className="text-[12px]">거래처가 사진에 없으면 위 칸에 한 번 적거나, 표에서 한 줄에 적으면 같은 상차지 줄에 똑같이 채워져요.</span>
                </div>
              </div>
            ) : (
              <table className="text-[12.5px] border-separate border-spacing-0 w-full table-fixed">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-[#1B2B4B] text-white">
                    <th className="px-1 py-2 w-[30px]"><input type="checkbox" checked={rows.every((r) => r._on)} onChange={(e) => setRows((rs) => rs.map((r) => ({ ...r, _on: e.target.checked })))} /></th>
                    <th className="px-1 py-2 w-[38px] font-extrabold whitespace-nowrap">사진</th>
                    <th className="px-1 py-2 w-[88px] font-extrabold whitespace-nowrap">확인</th>
                    {showCols.map(([k, h, w, req]) => <th key={k} className="px-1.5 py-2 font-extrabold whitespace-nowrap overflow-hidden text-ellipsis" style={w ? { width: w } : undefined}>{h}{req && <span className="text-[#F3D27A]"> *</span>}</th>)}
                    <th className="px-1 py-2 w-[32px]" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const f = finalOf(r); const miss = need(r); const dup = dupOf[r._id];
                    const pIdx = photos.findIndex((p) => p.id === r._photo);
                    return (
                      <tr key={r._id} className={`${r._on ? "bg-white" : "bg-[#F1F3F7] opacity-60"} ${viewPhoto === r._photo ? "outline outline-1 outline-[#8FB0F0]" : ""}`} onFocusCapture={() => r._photo && setViewPhoto(r._photo)}>
                        <td className="px-2 py-1 border-b border-[#EEF1F6] text-center"><input type="checkbox" checked={r._on} onChange={() => toggle(r._id)} /></td>
                        <td className="px-2 py-1 border-b border-[#EEF1F6] text-center text-[#5B6B85] font-black" style={NUM}>{pIdx >= 0 ? `#${pIdx + 1}` : "-"}</td>
                        <td className="px-1 py-1 border-b border-[#EEF1F6] whitespace-nowrap overflow-hidden text-ellipsis text-[11.5px] font-black" title={miss.length ? `${miss.join(" · ")} 필요` : dup || ""}>
                          {miss.length ? <span className="text-[#B54708]">{miss.join(" · ")} 필요</span>
                            : dup ? <span className="text-[#D92D20] inline-flex items-center gap-1" title="같은 상차일 · 상차지 · 하차지 오더가 있어요"><AlertTriangle size={13} strokeWidth={2.4} />{dup}</span>
                            : <span className="text-[#067647] inline-flex"><Check size={15} strokeWidth={2.8} /></span>}
                        </td>
                        {showCols.map(([k, , , req]) => {
                          const v = driver && (k === "차량번호" || k === "이름") ? f[k] : r[k]; // 기사관리 기사로 맞췄으면 등록된 번호 · 이름
                          const empty = !String(f[k] ?? "").trim() || (MONEY.has(k) && !Number(f[k]));
                          const low = (r._conf?.[k] ?? 1) < LOW && !empty && String(v ?? "").trim() !== "";
                          const warn = (req && empty) || low;
                          return (
                            <td key={k} className="px-1 py-1 border-b border-[#EEF1F6]">
                              <input value={MONEY.has(k) ? fmtMoney(v) : v ?? ""} onChange={(e) => edit(r._id, k, e.target.value)}
                                onBlur={k === "거래처명" ? () => spreadClient(r._id) : undefined}
                                placeholder={k === "거래처명" && clientDefault ? clientDefault : ""}
                                inputMode={MONEY.has(k) ? "numeric" : undefined}
                                className={`w-full h-8 px-2 rounded-lg border text-[12.5px] outline-none focus:border-[#2D4C82] ${warn ? "bg-[#FFF4C2] border-[#F3D27A]" : "bg-transparent border-transparent hover:border-[#DCE3EE]"} ${MONEY.has(k) ? "text-right" : ""}`}
                                style={MONEY.has(k) || k === "상차일" ? NUM : undefined} title={low ? "글씨가 애매해요 — 사진과 비교해 주세요" : undefined} />
                            </td>
                          );
                        })}
                        <td className="px-1 py-1 border-b border-[#EEF1F6]"><button type="button" onClick={() => delRow(r._id)} className="w-7 h-7 rounded-lg text-[#9AA9C3] hover:bg-[#FEE4E2] hover:text-[#D92D20] grid place-items-center" aria-label="줄 지우기"><X size={14} strokeWidth={2.4} /></button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            {rows.length > 0 && <button type="button" onClick={addBlank} className="m-3 h-8 px-3 rounded-lg border border-dashed border-[#9AA9C3] text-[12.5px] font-bold text-[#5B6B85]">+ 빠진 줄 직접 추가</button>}
          </div>
          <div className="border-l border-[#E3E8F0] bg-[#0F1A30] min-h-0 overflow-auto">
            {cur?.url ? <PhotoScan p={cur} /> : <div className="h-full grid place-items-center text-[12.5px] text-white/50 px-6 text-center">사진을 누르면 원본이 여기 크게 보여요</div>}
          </div>
        </div>

        {/* 아래 · 등록 */}
        <div className="px-6 py-3 bg-white border-t border-[#E3E8F0] flex flex-wrap items-center gap-3">
          <div className="text-[13px] text-[#3A4A66]">
            고른 줄 <b style={NUM}>{picked.length}</b>건 · 등록 가능 <b className="text-[#067647]" style={NUM}>{pickedOk.length}</b>건
            {picked.length - pickedOk.length > 0 && <span className="text-[#B54708]"> · 칸이 빠진 {picked.length - pickedOk.length}건은 빼고 등록</span>}
            {Object.keys(dupOf).some((id) => picked.some((r) => r._id === id)) && <span className="text-[#D92D20]"> · 중복 표시된 줄은 확인 후 체크를 빼 주세요</span>}
            <span className="ml-2 text-[#5B6B85]">청구 합계 <b style={NUM}>{sum.toLocaleString()}</b>원</span>
          </div>
          <button type="button" onClick={register} disabled={saving || busy || !pickedOk.length}
            className="ml-auto h-11 px-6 rounded-xl bg-[#0F1A30] text-white text-[14px] font-black disabled:opacity-40">
            {saving ? "등록 중…" : `${pickedOk.length}건 ${driver ? "배차완료로 " : ""}등록`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
