// 🛠 2026-12-03 거래처 저장 — 값이 없는(undefined) 칸은 빼고 저장한다(가나다물류: "Unsupported field value: undefined (contacts)" 로 거래처 정보 수정이 안 되던 문제)
export const dropUndef = (v) => {
  if (Array.isArray(v)) return v.filter((x) => x !== undefined).map(dropUndef);
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, dropUndef(x)]));
  return v;
};
