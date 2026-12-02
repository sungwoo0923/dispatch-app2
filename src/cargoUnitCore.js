// ======================= src/cargoUnitCore.js =======================
// 📦 2026-12-02 화물 단위 규칙 — 계산만(화면 · firebase 없음 · scripts/cargoUnit.test.mjs 가 검사)
//  사용자 요청: "만세보령은 화물내용에 숫자(10 · 100)만 적는다 — 1개 = 20kg 쌀. 설정해 두면 개수만 적어도 톤수가 자동으로.
//               여러 운송사가 쓰니 누구나 설정할 수 있게(PC · 모바일)"
//  규칙(오더등록 화물내용 칸 [단위 설정] · cargoUnits 컬렉션 문서) = { 거래처명, 상차지명, 하차지명(비우면 전체), 단위(포 · 파렛트 · 박스 …), 무게(1개 kg),
//                                                     다른무게: [kg…](오더에서 고르는 버튼), 화물이름(쌀 · 비우면 없음), 톤수: "raw" | "grade" | "none", 사용 }
//  · 고르는 순서: 거래처 + 상차지 + 하차지 > 거래처 + 하차지 > 거래처 + 상차지 > 거래처 전체(더 구체적인 것이 먼저)
//  · 화물내용 읽기: "600" · "600포" · "쌀 600포" · "600개" → 600 (다른 단위 "14파렛트"는 그 단위 규칙만) · "(10kg)"는 이 오더만 1개 무게
//  · 톤수: raw = 무게 그대로(12,000kg → 12톤 · 만세보령 시트 소계 중량과 같음) · grade = 바로 위 차량 톤급 · none = 비워 둠(중량만)
//  ⚠ 다른 파일을 가져오지 않는다(node 테스트에서 그대로 읽음)

export const TON_MODES = [
  { key: "raw", label: "무게 그대로", desc: "12,000kg → 12톤" },
  { key: "grade", label: "차량 톤급으로 올림", desc: "10,640kg → 11톤" },
  { key: "none", label: "비워 두기", desc: "중량만 계산" },
];
export const GRADES = [1, 1.4, 2.5, 3.5, 5, 8, 11, 15, 18, 25];
export const UNIT_PRESETS = ["포", "개", "박스", "파렛트", "롤", "통", "자루"];

const cell = (v) => String(v ?? "").trim();
// 이름 견주기 — 띄어쓰기 · 기호 무시 · 트레이더스 ○○ = 에브리데이 ○○ · 제이글로벌 = 에이제이(functions/routePresetCore.mjs placeKey 와 같게)
export const keyOf = (v) => cell(v).toLowerCase().replace(/[^0-9a-z가-힣]/g, "").replace(/^에브리데이/, "트레이더스").replace(/^제이글로벌/, "에이제이");
const num = (v) => { const n = Number(String(v ?? "").replace(/[^\d.]/g, "")); return Number.isFinite(n) ? n : 0; };
const won = (n) => Math.round(Number(n) || 0).toLocaleString("ko-KR");
const UNIT_WORDS = /(포|개|박스|box|파렛트|파레트|팔레트|plt|pl|롤|통|자루|ea|kg|키로|톤|t\b)/i;
const UNIT_ALIAS = { 파레트: "파렛트", 팔레트: "파렛트", plt: "파렛트", pl: "파렛트", box: "박스", ea: "개" };
const unitKey = (u) => { const s = cell(u).toLowerCase(); return UNIT_ALIAS[s] || s; };

// 저장할 모양으로 다듬기
export function cleanRule(x = {}) {
  const 무게 = Math.max(0, num(x.무게));
  const 다른무게 = [...new Set((Array.isArray(x.다른무게) ? x.다른무게 : String(x.다른무게 || "").split(/[,\s·]+/)).map(num).filter((v) => v > 0 && v !== 무게))].slice(0, 5);
  return {
    거래처명: cell(x.거래처명), 상차지명: cell(x.상차지명), 하차지명: cell(x.하차지명),
    단위: cell(x.단위) || "개", 무게, 다른무게, 화물이름: cell(x.화물이름),
    톤수: ["raw", "grade", "none"].includes(x.톤수) ? x.톤수 : "raw", 사용: x.사용 !== false,
  };
}
export function ruleError(x = {}) {
  const r = cleanRule(x);
  if (!r.거래처명) return "거래처를 넣어 주세요";
  if (!(r.무게 > 0)) return "1개 무게(kg)를 넣어 주세요";
  if (r.무게 > 50000) return "1개 무게가 너무 커요(50,000kg 이하)";
  return "";
}
// 문서 ID — 회사 + 거래처 + 상차지 + 하차지 + 단위(같은 노선 · 같은 단위는 한 규칙)
export function ruleDocId(co, r = {}) {
  const k = (v) => keyOf(v) || "_";
  return `${String(co || "_").replace(/[/#?[\]\s]/g, "_")}__cu__${k(r.거래처명)}__${k(r.상차지명)}__${k(r.하차지명)}__${k(unitKey(r.단위))}`.slice(0, 600);
}
const levelOf = (r) => (r.상차지명 && r.하차지명 ? 0 : r.하차지명 ? 1 : r.상차지명 ? 2 : 3);
export const LEVEL_LABEL = ["거래처 · 상차지 · 하차지", "거래처 · 하차지", "거래처 · 상차지", "거래처 전체"];

// 이 오더에 맞는 규칙들(구체적인 것부터) — 화물내용에 다른 단위가 적혀 있으면 그 단위 규칙만
export function rulesFor(rules = [], o = {}) {
  const c = keyOf(o.거래처명), f = keyOf(o.상차지명), t = keyOf(o.하차지명);
  if (!c) return [];
  return (rules || []).map(cleanRule).filter((r) => r.사용 && r.무게 > 0 && keyOf(r.거래처명) === c
    && (!r.상차지명 || keyOf(r.상차지명) === f) && (!r.하차지명 || keyOf(r.하차지명) === t))
    .sort((a, b) => levelOf(a) - levelOf(b));
}

// 화물내용 → { count, unit(적힌 단위 · 없으면 ""), kgPer(괄호 안 "10kg" · 없으면 0) } | null
export function parseCargo(text = "") {
  const s = cell(text);
  if (!s) return null;
  const kgM = /[(（]\s*(\d[\d,.]*)\s*(kg|키로)\s*[)）]/i.exec(s);
  const kgPer = kgM ? num(kgM[1]) : 0;
  const body = kgM ? s.replace(kgM[0], " ") : s;
  // 숫자 + 단위(없어도 됨) — 첫 번째 것
  const m = /(\d[\d,]*(?:\.\d+)?)\s*([가-힣a-zA-Z]*)/.exec(body);
  if (!m) return null;
  const count = num(m[1]);
  if (!(count > 0)) return null;
  const unit = m[2] && UNIT_WORDS.test(m[2]) ? unitKey(m[2].match(UNIT_WORDS)[0]) : "";
  if (unit === "kg" || unit === "키로" || unit === "톤" || unit === "t") return null; // 무게를 적은 것(개수가 아님)
  return { count, unit, kgPer };
}

// 톤수 글자 — raw: 소수 둘째 자리까지(만세보령 6,300kg → 6.3톤) · grade: 바로 위 톤급(25톤 넘으면 25톤)
export function tonText(kg, mode = "raw") {
  if (!(kg > 0) || mode === "none") return "";
  const t = kg / 1000;
  if (mode === "grade") return `${GRADES.find((g) => g >= t - 1e-9) || GRADES[GRADES.length - 1]}톤`;
  return `${Math.round(t * 100) / 100}톤`;
}

// 오더 → 계산 결과 | null
//  { rule, count, kgPer, kg, ton, cargo(다듬은 화물내용: "쌀 600포" · 1개 무게가 기본과 다르면 "쌀 600포(10kg)"), why, alts:[kg…] }
export function cargoCalc(rules = [], o = {}, { kgPer: kgOverride = 0 } = {}) {
  const p = parseCargo(o.화물내용);
  if (!p) return null;
  const cands = rulesFor(rules, o);
  const rule = (p.unit ? cands.find((r) => unitKey(r.단위) === p.unit || (p.unit === "개" && cands.length === 1)) : cands[0]) || null;
  if (!rule) return null;
  const kgPer = kgOverride || p.kgPer || rule.무게;
  const kg = Math.round(p.count * kgPer * 100) / 100;
  const ton = tonText(kg, rule.톤수);
  const name = rule.화물이름 ? `${rule.화물이름} ` : "";
  const cargo = `${name}${won(p.count)}${rule.단위}${kgPer !== rule.무게 ? `(${won(kgPer)}kg)` : ""}`;
  const how = rule.톤수 === "grade" ? `바로 위 차량 톤급 ${ton}` : rule.톤수 === "raw" ? `무게 그대로 ${ton}` : "톤수는 직접";
  return {
    rule, count: p.count, kgPer, kg, ton, cargo, alts: [rule.무게, ...rule.다른무게],
    why: `${won(p.count)}${rule.단위} × ${won(kgPer)}kg = ${won(kg)}kg → ${how} (${rule.거래처명}${rule.하차지명 ? ` → ${rule.하차지명}` : ""} 화물 단위)`,
  };
}

// 자동으로 바꿔도 되는 칸인지 — 비었거나 0이거나 지난번에 자동으로 넣은 값 그대로(사람이 고친 값은 그대로)
export const tonFree = (cur, last) => { const c = cell(cur); return !c || c === "0" || c === cell(last); };

// ── 지난 오더로 추천 ── 화물내용에 "숫자 + 단위"가 있고 톤수가 숫자인 오더 → 거래처 · 단위마다 1개 무게(kg) 최빈값
//  minCount 건 이상 · 절반 넘게 같은 무게(10kg 단위로 반올림)일 때만
export function suggestRules(orders = [], { minCount = 5, have = [] } = {}) {
  const haveK = new Set((have || []).map((r) => `${keyOf(r.거래처명)}|${unitKey(r.단위)}`));
  const by = new Map();
  (orders || []).forEach((o) => {
    if (!o || /취소/.test(cell(o.배차상태))) return;
    const p = parseCargo(o.화물내용); if (!p || !p.unit || p.unit === "개") return;
    const t = /(\d+(?:\.\d+)?)\s*톤/.exec(cell(o.차량톤수)); if (!t) return;
    const per = Math.round((Number(t[1]) * 1000) / p.count / 10) * 10; if (!(per > 0)) return;
    const k = `${keyOf(o.거래처명)}|${p.unit}`; if (!keyOf(o.거래처명) || haveK.has(k)) return;
    if (!by.has(k)) by.set(k, { 거래처명: cell(o.거래처명), 단위: p.unit, w: new Map(), n: 0 });
    const g = by.get(k); g.n += 1; g.w.set(per, (g.w.get(per) || 0) + 1);
  });
  return [...by.values()].map((g) => { const [kg, hit] = [...g.w.entries()].sort((a, b) => b[1] - a[1])[0]; return { 거래처명: g.거래처명, 단위: g.단위, 무게: kg, hit, n: g.n }; })
    .filter((x) => x.n >= minCount && x.hit * 2 > x.n).sort((a, b) => b.n - a.n).slice(0, 10);
}
