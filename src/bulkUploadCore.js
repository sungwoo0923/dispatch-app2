// ======================= src/bulkUploadCore.js =======================
// 📥 2026-12-04 정밀점검 — 배차현황 › 엑셀 관리 › 대용량 업로드 읽기 규칙(순수 함수 · 테스트: node scripts/bulkUpload.test.mjs)
//  예전 문제(운송사가 쓰던 배차일지를 그대로 넣었을 때)
//   ① 머리줄이 "상차지 · 하차지 · 거래처"(프로그램 양식은 "상차지명 · 하차지명 · 거래처명")면 일반 배차일지를 기사 운행기록 양식으로 보고
//      말없이 [기사 엑셀로 등록] 창으로 넘겼다 → 거래처 · 운임이 버려짐
//   ② "120만" → 120원(숫자 아닌 글자를 지우기만 함)
//   ③ "12/4" · "12월4일"은 상차일이 빈 채로 저장(배차현황 · 정산에 안 보임), "12/4/2026" → "2012-04-2026"
//   ④ "마감월" 칸을 버림 → 이월 오더(11/30 상차 · 12월 마감)가 11월로 정산
import { fkNum } from "../functions/profitCore.mjs";

const pad = (n) => String(n).padStart(2, "0");
const key = (s) => String(s ?? "").replace(/\s+/g, "").replace(/[()（）]/g, "");

// 운송사 배차일지에서 흔히 쓰는 칸 이름 → 프로그램 양식 칸 이름(양식 칸 이름이 이미 있으면 그대로)
const ALIASES = {
  상차일: ["상차일자", "상차날짜", "날짜", "일자", "운행일", "운송일"],
  하차일: ["하차일자", "하차날짜", "도착일"],
  거래처명: ["거래처", "화주", "화주명", "고객사", "업체명"],
  상차지명: ["상차지", "출발지", "상차처"],
  하차지명: ["하차지", "도착지", "하차처", "납품처"],
  상차지주소: ["상차주소", "출발지주소"],
  하차지주소: ["하차주소", "도착지주소"],
  차량번호: ["차번", "차량"],
  이름: ["기사", "기사이름", "기사성명"],
  전화번호: ["연락처", "기사연락처", "휴대폰", "핸드폰", "기사전화"],
  청구운임: ["청구금액", "청구", "매출", "매출운임", "매출금액", "운송료청구", "공급가액", "공급가", "청구공급가"], // 부가세 포함 금액 칸(VAT포함)은 쓰지 않는다 — 청구운임은 공급가
  기사운임: ["기사금액", "지급운임", "매입", "매입운임", "매입금액", "기사지급", "기사님요금", "기사요금", "용차비"],
  지급방식: ["결제", "결제방식", "결제구분", "지급구분"],
  배차방식: ["배차", "배차구분"],
  화물내용: ["화물", "품목", "품명"],
  차량톤수: ["톤수", "톤"],
  차량종류: ["차종"],
  마감월: ["청구월", "정산월", "마감"],
};
const ALIAS_OF = new Map();
Object.entries(ALIASES).forEach(([to, list]) => list.forEach((a) => ALIAS_OF.set(key(a), to)));

// 한 줄(엑셀 머리줄 이름 → 값) — 양식에 없는 이름은 같은 뜻의 양식 이름으로 바꿔 준다(양식 이름이 이미 있으면 덮지 않음)
export function normalizeBulkRow(row) {
  const out = { ...row };
  Object.keys(row || {}).forEach((k) => {
    const to = ALIAS_OF.get(key(k));
    if (!to) return;
    if (String(out[to] ?? "").trim() === "") out[to] = row[k];
  });
  return out;
}
// 머리줄만 보고: 운송사 배차일지(오더 양식)인가 — 거래처 · 운임 칸이 있으면 기사 운행기록 양식으로 보지 않는다
export function looksOrderSheet(headers = []) {
  const hs = headers.map((h) => ALIAS_OF.get(key(h)) || key(h));
  return hs.some((h) => h === "상차지명" || h === "하차지명") && hs.some((h) => ["거래처명", "청구운임", "기사운임"].includes(h));
}

// 금액 — "120만" · "3.5만원" · "1,200,000원" · 181818.18(반올림) · "(50,000)"
export function bulkMoney(v) {
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v) : 0;
  const s = String(v ?? "").trim().replace(/^[₩￦]\s*/, "");
  if (!s) return 0;
  const man = s.replace(/,/g, "").match(/^(-?\d+(?:\.\d+)?)\s*만\s*(\d+)?\s*원?$/);
  if (man) return Math.round(Number(man[1]) * 10000) + (man[2] ? Number(man[2]) : 0);
  const paren = s.match(/^\(\s*([\d,.]+)\s*\)\s*원?$/);
  if (paren) return -Math.abs(fkNum(paren[1]));
  return fkNum(s);
}

// 날짜 → YYYY-MM-DD (못 읽으면 "") — 엑셀 일련번호 · Date · "2026-12-04" · "2026.12.4" · "26.12.4" · "12/4" · "12월 4일" · "12/4/2026"
//  연도 없는 날짜는 기준일(today)과 가까운 해(1월에 12월 날짜 → 지난해, 12월에 1월 날짜 → 다음 해)
export function bulkDate(value, today = new Date()) {
  if (value == null || value === "") return "";
  if (value instanceof Date) return Number.isNaN(+value) ? "" : `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  if (typeof value === "number") {
    if (!(value > 20000 && value < 80000)) return "";
    const d = new Date(Math.round((value - 25569) * 86400 * 1000));
    return d.toISOString().slice(0, 10);
  }
  const s = String(value).trim();
  if (!s) return "";
  if (/^\d{5}(\.\d+)?$/.test(s)) return bulkDate(Number(s), today);
  const ok = (y, m, d) => {
    y = +y; m = +m; d = +d;
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return "";
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCMonth() === m - 1 ? `${y}-${pad(m)}-${pad(d)}` : "";
  };
  const nearYear = (m) => {
    const ty = today.getFullYear(), tm = today.getMonth() + 1;
    if (tm <= 2 && m >= 11) return ty - 1;
    if (tm >= 11 && m <= 2) return ty + 1;
    return ty;
  };
  let m = s.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  if (m) return ok(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})$/); // 12/4/2026(월/일/연)
  if (m) return ok(m[3], m[1], m[2]);
  m = s.match(/^(\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/); // 26.12.4
  if (m) return ok(2000 + +m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})\s*[/.\-월]\s*(\d{1,2})\s*일?(\s*\(.\))?$/); // 12/4 · 12월 4일 · 12.4(목)
  if (m) return ok(nearYear(+m[1]), m[1], m[2]);
  return "";
}

// 마감월 → YYYY-MM ("2026-12" · "26년12월" · "12월" · 엑셀 날짜)
export function bulkMonth(value, refDate = "") {
  if (value == null || value === "") return "";
  if (typeof value === "number") return bulkDate(value).slice(0, 7);
  const s = String(value).trim();
  let m = s.match(/^(\d{2,4})\s*[-./년]\s*(\d{1,2})\s*월?/);
  if (m) { const y = m[1].length === 2 ? 2000 + +m[1] : +m[1]; return +m[2] >= 1 && +m[2] <= 12 ? `${y}-${pad(+m[2])}` : ""; }
  m = s.match(/^(\d{1,2})\s*월$/);
  if (m && +m[1] >= 1 && +m[1] <= 12) {
    const ry = +String(refDate).slice(0, 4) || new Date().getFullYear(), rm = +String(refDate).slice(5, 7) || 0;
    const y = rm === 12 && +m[1] === 1 ? ry + 1 : rm === 1 && +m[1] === 12 ? ry - 1 : ry;
    return `${y}-${pad(+m[1])}`;
  }
  return "";
}

// 표(줄 배열) → 줄마다 { 칸 이름: 값 } — 머리줄이 1행이 아니어도(제목 줄 · 빈 줄 · "매출 / 매입" 묶음 줄 아래) 찾는다
//  · 머리줄 = 맨 위 15줄 중 알아보는 칸 이름이 3개 이상인 첫 줄
//  · 바로 위 줄에 "매출" · "매입" 묶음이 있으면 그 아래 "운송료 · 운임 · 금액 · 합계" 칸을 청구운임 · 기사운임으로(합계 칸이 있으면 합계)
//  · 합계 · 소계 줄은 건너뛴다
const KNOWN = new Set(["상차일", "상차시간", "하차일", "하차시간", "거래처명", "상차지명", "상차지주소", "하차지명", "하차지주소", "화물내용", "차량종류", "차량톤수", "차량번호", "기사명", "이름", "전화번호", "청구운임", "기사운임", "지급방식", "배차방식", "메모", "마감월", "운임구분", "회전", "회전방식"]);
const knownName = (h) => { const k = key(h); return KNOWN.has(k) ? k : ALIAS_OF.get(k) || ""; };
export function bulkRowsFromAoa(aoa = []) {
  const rows = (aoa || []).map((r) => (Array.isArray(r) ? r : []));
  let hi = 0, best = 0;
  for (let i = 0; i < Math.min(rows.length, 15); i += 1) {
    const n = rows[i].filter((h) => knownName(h)).length;
    if (n >= 3) { hi = i; best = n; break; }
    if (n > best) { best = n; hi = i; }
  }
  const head = rows[hi] || [];
  const grpRow = hi > 0 ? rows[hi - 1] : [];
  let g = "";
  const groups = head.map((_, i) => { const v = String(grpRow[i] ?? "").trim(); if (/매출|청구/.test(v)) g = "청구운임"; else if (/매입|기사|지급/.test(v)) g = "기사운임"; else if (v) g = ""; return g; });
  const names = head.map((h, i) => {
    const raw = String(h ?? "").trim();
    if (groups[i] && /^(운송료|운임|금액|합계|계)$/.test(key(raw))) return { name: groups[i], total: /합계|^계$/.test(key(raw)) };
    return { name: raw, total: false };
  });
  const out = [];
  for (let i = hi + 1; i < rows.length; i += 1) {
    const r = rows[i];
    if (!r.some((v) => String(v ?? "").trim() !== "")) continue;
    if (r.slice(0, 3).some((v) => /^(합계|소계|총계|계)$/.test(key(v)))) continue;
    const o = {}; const fromTotal = {};
    names.forEach(({ name, total }, c) => {
      if (!name) return;
      const v = r[c] ?? "";
      if (name in o) { if (total && String(v).trim() !== "" && !fromTotal[name]) { o[name] = v; fromTotal[name] = true; } else if (String(o[name]).trim() === "") o[name] = v; return; }
      o[name] = v; if (total) fromTotal[name] = true;
    });
    out.push(o);
  }
  return { rows: out, headerRow: hi, headers: names.map((x) => x.name) };
}

// 지급방식 표기 맞추기 — "세금계산서" · "계산서발행" → 계산서, "계좌" · "이체" → 계좌이체 (모르는 값은 그대로)
export function bulkPay(v) {
  const s = String(v ?? "").replace(/\s+/g, "");
  if (!s) return "";
  if (/계산서/.test(s)) return "계산서";
  if (/착불/.test(s)) return "착불";
  if (/선불/.test(s)) return "선불";
  if (/계좌|이체|송금/.test(s)) return "계좌이체";
  return String(v).trim();
}
