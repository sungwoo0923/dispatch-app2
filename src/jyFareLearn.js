// ======================= src/jyFareLearn.js =======================
// 📊 2026-12-02 JY로지스틱스 — 지난 오더(구글시트에서 들어온 기록 + 프로그램 등록)로 "가장 많이 나간" 청구운임 · 기사운임 찾기
//  사용자 요청: "시트를 전부 뒤져서 가장 많이 나간 청구 · 기사운임을 기본값으로 — 용차로 22만 · 25만이 나간 건이 있어도 가장 확률이 높은 금액"
//   · 묶음 = 상차지 · 하차지(같은 곳 다른 이름은 하나로 — src/jyAliases.js) · 톤수(숫자 — 11톤장축 = 11톤) · 야상 여부
//   · 금액 = 기본 운임(특수운임 · 지게차로 더한 몫을 뺀 값) — 야상 2만 · 대행료 · 월착 10만은 노선 규칙이 따로 더한다
//   · 최근 LEARN_DAYS일 · 취소 · 월착(금 상차 → 월 하차, 기사운임에 10만이 섞여 있음) 기록은 빼고 센다
//   · 같은 야상 구분 기록이 MIN_COUNT건보다 적으면 당착 · 야상을 합쳐서 센다(기본 운임은 당착 · 야상이 같다 — 2026-12-02 시트 2,987건 분석)
//   · 횟수가 같으면 더 최근에 나간 금액
//  확정 운임(JY_FIXED) — 사용자가 정한 금액은 기록보다 먼저
//  ⚠ 화면 · firebase 없음(scripts/jyFareLearn.test.mjs 가 검사)
import { aliasKeys } from "./jyAliases.js";
import { isNightLoad, isFriToMon, num } from "../functions/routePresetCore.mjs";

export const LEARN_DAYS = 120;
export const MIN_COUNT = 3;
// 최근 RECENT_DAYS일 기록이 MIN_COUNT건 이상이면 그것만 센다(금액이 바뀐 노선은 요즘 금액으로)
export const RECENT_DAYS = 45;
// 기사운임이 이 비율보다 덜 같으면 "자주 바뀌는 노선"(용차 · 주선 노선 — 칠곡 · 대구 · 장성 · 부산 …)
export const STEADY_SHARE = 0.6;

// 사용자가 정한 금액(2026-12-02) — 톤: 숫자 · 비우면 모든 톤수 · 청구운임/기사운임 중 넣은 것만 바꾼다
export const JY_FIXED = [
  { 상차지명: "에이제이", 하차지명: "애터미 이천", 톤: 11, 기사운임: 200000, 메모: "사용자 확정(2026-12-02) — 당착 · 야상 모두 기사 20만 원" },
];

const cell = (v) => String(v ?? "").trim();
const CANCEL = /취소/;
// 같은 곳이면 같은 글자(별칭 묶음에서 가장 앞 글자)
const PID = new Map(); // 이름 → 같은 곳 글자(오더 수만큼 부르므로 기억해 둔다)
export const placeId = (v) => {
  const k = cell(v); if (PID.has(k)) return PID.get(k);
  const ks = aliasKeys(k); const id = ks.length ? [...ks].sort()[0] : "";
  if (PID.size > 20000) PID.clear();
  PID.set(k, id); return id;
};
export const tonId = (v) => { const m = /(\d+(?:\.\d+)?)/.exec(cell(v)); return m ? Number(m[1]) : null; };
const tonOf = (o) => tonId(o?.차량톤수) ?? (/^\d+(\.\d+)?\s*톤/.test(cell(o?.차량종류)) ? tonId(o.차량종류) : null);
const baseSale = (o) => num(o.청구운임) - num(o.특수청구추가) - num(o.지게차청구추가);
const baseBuy = (o) => num(o.기사운임) + num(o.특수기사차감) + num(o.지게차기사차감);
const addDays = (ymd, d) => { const x = new Date(`${ymd}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const keyOf = (from, to, ton, night) => `${from}|${to}|${ton}|${night ? "야" : "당"}`;

// orders → { groups: Map(key → [{ d, sale, buy }]) , since }
export function learnJyFares(orders = [], { today = "" } = {}) {
  const t = today || kstToday();
  const since = addDays(t, -LEARN_DAYS);
  const groups = new Map();
  (orders || []).forEach((o) => {
    if (!o || CANCEL.test(cell(o.배차상태)) || CANCEL.test(cell(o.상태))) return;
    const d = cell(o.상차일).slice(0, 10);
    if (!d || d < since) return;
    const from = placeId(o.상차지명 || o.거래처명), to = placeId(o.하차지명), ton = tonOf(o);
    if (!from || !to || ton == null) return;
    if (isFriToMon(o)) return; // 월착 — 기사운임에 주말 대기 10만이 섞여 있다
    const sale = baseSale(o), buy = baseBuy(o);
    if (!(sale > 0)) return;
    const k = keyOf(from, to, ton, isNightLoad(o));
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ d, sale, buy: buy > 0 ? buy : 0 });
  });
  return { groups, since, recentSince: addDays(t, -RECENT_DAYS), today: t };
}

// 가장 많이 나간 금액(같으면 더 최근) → { v, hit, n, others: [[금액, 건수]] }
function topOf(list, pick) {
  const m = new Map();
  list.forEach((r) => { const v = pick(r); if (!(v > 0)) return; const x = m.get(v) || { n: 0, last: "" }; x.n += 1; if (r.d > x.last) x.last = r.d; m.set(v, x); });
  const arr = [...m.entries()].sort((a, b) => b[1].n - a[1].n || b[1].last.localeCompare(a[1].last) || b[0] - a[0]);
  if (!arr.length) return null;
  const n = arr.reduce((s, [, x]) => s + x.n, 0);
  return { v: arr[0][0], hit: arr[0][1].n, n, others: arr.slice(1, 4).map(([v, x]) => [v, x.n]) };
}
function fixedFor(q, ton) {
  const f = placeId(q.상차지명 || q.거래처명), t = placeId(q.하차지명);
  return JY_FIXED.find((x) => placeId(x.상차지명) === f && placeId(x.하차지명) === t && (x.톤 == null || x.톤 === ton)) || null;
}

// q = { 거래처명, 상차지명, 하차지명, 차량톤수 | 톤수, 상차시간, 상차일, 하차일, 메모 }
//  → null | { sale, buy, count, saleHit, buyHit, steady, night, merged, fixed, label, buyOthers }
export function lookupJyFare(learned, q = {}) {
  if (!learned) return null;
  const from = placeId(q.상차지명 || q.거래처명), to = placeId(q.하차지명);
  const ton = tonId(q.차량톤수 || q.톤수) ?? (/^\d+(\.\d+)?\s*톤/.test(cell(q.차량종류)) ? tonId(q.차량종류) : null);
  if (!from || !to || ton == null) return null;
  const night = isNightLoad(q);
  const same = learned.groups.get(keyOf(from, to, ton, night)) || [];
  const other = learned.groups.get(keyOf(from, to, ton, !night)) || [];
  const merged = same.length < MIN_COUNT && same.length + other.length >= MIN_COUNT;
  const all = merged ? [...same, ...other] : same;
  const recent = all.filter((r) => r.d >= learned.recentSince);
  const list = recent.length >= MIN_COUNT ? recent : all;
  const fx = fixedFor(q, ton);
  if (list.length < MIN_COUNT && !fx) return null;
  const s = list.length >= MIN_COUNT ? topOf(list, (r) => r.sale) : null;
  const b = list.length >= MIN_COUNT ? topOf(list, (r) => r.buy) : null;
  const sale = fx?.청구운임 || s?.v || 0;
  const buy = fx?.기사운임 || b?.v || 0;
  if (!sale && !buy) return null;
  const steady = !!fx?.기사운임 || !b || b.hit / b.n >= STEADY_SHARE;
  const parts = [];
  if (list.length >= MIN_COUNT) parts.push(`${list === recent ? "최근 " + Math.round(RECENT_DAYS / 30 * 10) / 10 + "개월" : "지난 " + LEARN_DAYS / 30 + "개월"} ${list.length}건 중 청구 ${s ? s.hit : 0}건${fx?.기사운임 ? "" : ` · 기사 ${b ? b.hit : 0}건`}이 이 금액`);
  if (fx?.기사운임) parts.push(`기사운임 ${fx.기사운임.toLocaleString("ko-KR")}원 확정`);
  return {
    sale, buy, count: list.length, saleHit: s?.hit || 0, buyHit: fx?.기사운임 ? null : b?.hit || 0, steady, night, merged, fixed: !!fx,
    buyOthers: fx?.기사운임 ? [] : b?.others || [], label: parts.join(" · "),
  };
}
