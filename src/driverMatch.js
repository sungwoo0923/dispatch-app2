// ======================= src/driverMatch.js =======================
// 🚚 2026-11-30 기사 맞추기(사용자 요청) — 종이 · 사진에는 차량번호 뒷번호(9999)와 이름(안태명)만 적혀 있는 경우가 많다.
//  기사관리에 "99아9999 · 안태명 · 010-1212-5151"로 등록돼 있으면 같은 기사로 본다.
//  · matchDriver({ car, name }, drivers) — 뒷번호(숫자 끝 4자리) + 이름이 맞는 기사 한 명(여럿이거나 없으면 null)
//      이름이 없으면 뒷번호가 맞는 기사가 딱 한 명일 때만 · 전체 번호가 같으면 바로
//  · findDriverInText(글, drivers) — 오더 글에 어떤 기사의 뒷번호와 이름이 둘 다 나오면 그 기사(한 명일 때만)
const digits = (s) => String(s || "").replace(/\D/g, "");
const plateKey = (s) => String(s || "").replace(/\s+/g, "");
const nameKey = (s) => String(s || "").replace(/[\s·.]/g, "").replace(/(기사|기사님|님)$/, "");
export const tail4 = (s) => digits(s).slice(-4);

export function matchDriver({ car = "", name = "" } = {}, drivers = []) {
  const list = (drivers || []).filter((d) => d && (d.차량번호 || d.이름));
  const pk = plateKey(car), nk = nameKey(name), t = tail4(car);
  if (pk && /[가-힣]/.test(pk) && digits(pk).length >= 6) {
    const full = list.filter((d) => plateKey(d.차량번호) === pk);
    if (full.length === 1) return full[0];
    if (full.length > 1 && nk) return full.find((d) => nameKey(d.이름) === nk) || null;
  }
  if (t.length === 4) {
    const byTail = list.filter((d) => tail4(d.차량번호) === t);
    if (nk) { const hit = byTail.filter((d) => nameKey(d.이름) === nk); return hit.length === 1 ? hit[0] : null; }
    return byTail.length === 1 ? byTail[0] : null;
  }
  if (nk && !t) { const hit = list.filter((d) => nameKey(d.이름) === nk); return hit.length === 1 ? hit[0] : null; }
  return null;
}

export function findDriverInText(text, drivers = []) {
  const raw = String(text || "");
  if (!raw.trim()) return null;
  const flat = raw.replace(/\s+/g, "");
  const hits = (drivers || []).filter((d) => {
    const t = tail4(d?.차량번호); const nk = nameKey(d?.이름);
    if (!d || t.length !== 4 || nk.length < 2) return false;
    const plateIn = flat.includes(plateKey(d.차량번호)) || new RegExp(`(^|\\D)${t}(\\D|$)`).test(raw);
    return plateIn && flat.includes(nk);
  });
  const uniq = [...new Map(hits.map((d) => [`${plateKey(d.차량번호)}|${nameKey(d.이름)}`, d])).values()];
  return uniq.length === 1 ? uniq[0] : null;
}
