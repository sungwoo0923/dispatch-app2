// ======================= src/cargoUnits.js =======================
// 📦 2026-12-02 화물 단위 규칙 — 화면 쪽(구독 · 저장 · 오더 폼 자동 계산). 계산은 src/cargoUnitCore.js · 설정 창은 오더 폼 화물내용 칸 [단위 설정](src/CargoUnitUi.jsx)
//  저장: cargoUnits/{회사__cu__거래처__상차지__하차지__단위} (회사 데이터 — src/fsTenant.js STRICT · firestore.rules cargoUnits)
//  오더 폼(PC 오더등록 · 모바일 배차등록)은 useCargoAuto 로 화물내용을 읽어 차량톤수를 넣고, 칸을 벗어나면 화물내용을 "쌀 600포"로 다듬는다
import React from "react";
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { db, auth } from "./firebase";
import { getTenant } from "./fsTenant";
import { cleanRule, ruleDocId, cargoCalc, tonFree, rulesFor, unitKey } from "./cargoUnitCore";

export * from "./cargoUnitCore";
const COL = "cargoUnits";

// ── 회사 규칙 구독(한 번만 · 여러 화면 공용) ──
let cache = null; let cacheCo = ""; const subs = new Set(); let unsub = null;
function ensureSub() {
  const co = getTenant() || "";
  if (unsub && co === cacheCo) return;
  if (unsub) { try { unsub(); } catch { /* 무시 */ } unsub = null; cache = null; }
  cacheCo = co;
  try {
    unsub = onSnapshot(collection(db, COL), (s) => {
      cache = s.docs.map((d) => ({ id: d.id, ...cleanRule(d.data() || {}), updatedBy: d.data()?.updatedBy || "" }));
      subs.forEach((f) => f(cache));
    }, () => { cache = cache || []; subs.forEach((f) => f(cache)); });
  } catch { cache = []; }
}
export function useCargoUnits() {
  const [list, setList] = React.useState(cache || []);
  React.useEffect(() => {
    subs.add(setList); ensureSub(); if (cache) setList(cache);
    return () => { subs.delete(setList); if (!subs.size && unsub) { unsub(); unsub = null; cache = null; } };
  }, []);
  return list;
}

const by = () => auth?.currentUser?.displayName || (auth?.currentUser?.email || "").split("@")[0] || "";
export async function saveCargoUnit(r, { oldId = "" } = {}) {
  const co = getTenant() || "";
  const id = ruleDocId(co, r);
  await setDoc(doc(db, COL, id), { ...cleanRule(r), ...(co ? { companyName: co } : {}), updatedBy: by(), updatedAt: serverTimestamp() });
  if (oldId && oldId !== id) await deleteDoc(doc(db, COL, oldId)).catch(() => {});
  return id;
}
export const deleteCargoUnit = (id) => deleteDoc(doc(db, COL, id));

// ── 오더 폼 자동 계산 ──
//  form: 오더 폼 값 · tonKey: 톤수 칸 이름(PC "차량톤수" · 모바일 "톤수") · set(key, value): 칸 바꾸기
//  → { calc, kgPer, pickKg(kg) — 이 오더만 1개 무게, tidy() — 화물내용을 "쌀 600포"로(칸을 벗어날 때), rules }
//  cargoType: 화물내용 옆 단위 드롭다운 값(PC 화물타입 — 회사 기본값이 "파레트"인 곳이 있다). 규칙 단위와 다르면 그 글자를 떼고 개수만 본다
export function useCargoAuto(form, { tonKey = "차량톤수", set, setTon = null, enabled = true, cargoType = "" } = {}) {
  const rules = useCargoUnits();
  const [kgPer, setKgPer] = React.useState(0);
  const lastTon = React.useRef("");
  const route = `${form?.거래처명 || ""}|${form?.상차지명 || ""}|${form?.하차지명 || ""}`;
  React.useEffect(() => { setKgPer(0); }, [route]);
  // 드롭다운 단위가 이 거래처 규칙 단위가 아니면(예: 만세보령인데 기본 "파레트") "600파레트" → "600"으로 보고 계산
  const typeOff = React.useMemo(() => {
    const t = String(cargoType || "").trim();
    if (!t || !rules.length) return false;
    const units = rulesFor(rules, form || {}).map((r) => unitKey(r.단위));
    return units.length > 0 && !units.includes(unitKey(t));
  }, [cargoType, rules, form?.거래처명, form?.상차지명, form?.하차지명]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = typeOff && String(form?.화물내용 || "").split("+")[0].endsWith(cargoType) ? String(form.화물내용).split("+")[0].slice(0, -String(cargoType).length) : form?.화물내용;
  const calc = React.useMemo(() => (enabled && rules.length ? cargoCalc(rules, { ...(form || {}), 화물내용: text }, { kgPer }) : null),
    [enabled, rules, form?.거래처명, form?.상차지명, form?.하차지명, text, kgPer]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (!calc || !calc.ton || !set) return;
    const cur = form?.[tonKey];
    if (String(cur ?? "").trim() === calc.ton) { lastTon.current = calc.ton; return; }
    if (!tonFree(cur, lastTon.current)) return; // 사람이 고친 톤수는 그대로
    lastTon.current = calc.ton;
    if (setTon) setTon(calc.ton); else set(tonKey, calc.ton); // setTon: 톤수 칸이 숫자 + 단위로 나뉜 화면(PC 톤수값 · 톤수타입)
  }, [calc?.ton]); // eslint-disable-line react-hooks/exhaustive-deps
  // 칸을 벗어날 때 — "600" → "쌀 600포"(드롭다운 단위가 규칙과 다르면 드롭다운을 "없음"으로) · 드롭다운이 규칙 단위면 그대로 둔다
  const tidy = React.useCallback(() => {
    if (!calc || !set) return;
    if (cargoType && !typeOff) return;
    if (typeOff) set("화물타입", "");
    if (String(form?.화물내용 || "").trim() !== calc.cargo) set("화물내용", calc.cargo);
  }, [calc, set, form?.화물내용, cargoType, typeOff]); // eslint-disable-line react-hooks/exhaustive-deps
  // 1개 무게 버튼 — 이 오더만(화물내용에 "(10kg)"로 남겨 다시 열어도 같은 계산)
  const pickKg = React.useCallback((w) => {
    setKgPer(w);
    const c = cargoCalc(rules, { ...(form || {}), 화물내용: text }, { kgPer: w });
    if (c && set) { if (typeOff) set("화물타입", ""); set("화물내용", c.cargo); }
  }, [rules, form, set, text, typeOff]); // eslint-disable-line react-hooks/exhaustive-deps
  return { calc, kgPer: calc ? calc.kgPer : 0, pickKg, tidy, rules };
}
