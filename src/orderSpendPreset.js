// ======================= src/orderSpendPreset.js =======================
// 🧾 2026-11-30 업체 요청(태진 전팀장) — 배차현황에서 고른 오더(여러 건 가능)로 전자결재 지출결의서를 바로 채운다
//  오더 한 건마다 지출 내역 줄:
//   · 기사운임 — 받는 곳 = 기사(차량번호) · 입금계좌 = 기사관리 정산계좌. 특수운임 "배차 기사에게 더 줌"은 이미 기사운임 안에 들어 있다
//   · 지게차비 — 받는 곳 = 지게차 회사 · 기사
//   · 특수운임 중 "회사가 따로 지급" — 받는 곳 = 메모(받는 곳 · 사람) 또는 항목 이름
//  기사운임이 음수(기사 차감이 더 큼)면 그대로 음수 줄로 넣는다 — 합계가 회사가 실제로 나가는 돈(지급 − 기사에게 받을 돈)이 된다
//  지급방법 = 계좌이체 · 계정과목 = 운반비(작성 화면에서 바꿀 수 있다)
import { fkNum, fkAmount, sfItems, sfPayee } from "../functions/profitCore.mjs";

const plateKey = (v) => String(v ?? "").replace(/[\s\-·.]/g, "").trim();
const md = (ymd) => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(ymd || "")); return m ? `${Number(m[1])}/${Number(m[2])}` : ""; };
const route = (o) => [o.상차지명, o.하차지명].map((x) => String(x || "").trim()).filter(Boolean).join("→");
const noBank = { bank: "", acct: "", holder: "" };

// drivers: 기사관리 목록(차량번호 · 정산계좌 {bank, acct, holder})
export function orderSpendLines(orders = [], drivers = []) {
  const acctByPlate = new Map();
  const nameByPlate = new Map(); // 오더에 기사명이 비어 있으면 기사관리 이름으로(표와 같게)
  (drivers || []).forEach((d) => {
    const k = plateKey(d?.차량번호 || d?.carNo);
    const nm = String(d?.이름 || d?.기사명 || "").trim();
    if (k && nm && !nameByPlate.has(k)) nameByPlate.set(k, nm);
    const a = d?.정산계좌;
    if (k && a && typeof a === "object" && a.acct && !acctByPlate.has(k)) acctByPlate.set(k, { bank: a.bank || "", acct: String(a.acct || ""), holder: a.holder || "" });
  });
  const lines = [];
  const sorted = [...(orders || [])].filter(Boolean).sort((a, b) => String(a.상차일 || "").localeCompare(String(b.상차일 || "")));
  for (const o of sorted) {
    const date = String(o.상차일 || "").slice(0, 10);
    const head = [md(date), route(o)].filter(Boolean).join(" ");
    const drv = fkNum(o.기사운임);
    if (drv !== 0) {
      const who = [String(o.기사명 || "").trim() || nameByPlate.get(plateKey(o.차량번호)) || "", o.차량번호].map((x) => String(x || "").trim()).filter(Boolean).join(" ");
      const paid = String(o.지급상태 || "") === "지급완료";
      lines.push({
        kind: "driver", orderId: o._id || o.id || "",
        date, vendor: who || "기사", memo: `${head} 기사운임`.trim(),
        supply: "", vat: "", total: String(drv),
        bank: acctByPlate.get(plateKey(o.차량번호)) || { ...noBank },
        note: [drv < 0 ? "특수운임 기사 차감이 더 커서 기사에게 받을 금액" : "", paid ? "이미 지급완료된 오더" : ""].filter(Boolean).join(" · "),
      });
    }
    const fk = fkAmount(o);
    if (fk > 0) {
      lines.push({
        kind: "forklift", orderId: o._id || o.id || "",
        date, vendor: String(o.지게차회사 || o.지게차기사명 || "지게차").trim(), memo: `${head} 지게차비`.trim(),
        supply: "", vat: "", total: String(fk), bank: { ...noBank },
        note: o.지게차지급완료 ? "이미 지급완료된 지게차비" : "",
      });
    }
    for (const it of sfItems(o)) {
      if (sfPayee(it) !== "외부") continue; // 배차 기사에게 더 줌 = 이미 기사운임 안
      const amt = fkNum(it.금액);
      if (!amt) continue;
      const name = String(it.이름 || it.종류 || "특수운임").trim();
      lines.push({
        kind: "special", orderId: o._id || o.id || "",
        date, vendor: String(it.메모 || "").trim() || name, memo: `${head} ${name}`.trim(),
        supply: "", vat: "", total: String(amt), bank: { ...noBank }, note: "",
      });
    }
  }
  return lines;
}

export function orderSpendPreset(orders = [], drivers = []) {
  const list = (orders || []).filter(Boolean);
  const lines = orderSpendLines(list, drivers).map(({ kind, orderId, ...l }) => l); // eslint-disable-line no-unused-vars
  const dates = list.map((o) => String(o.상차일 || "").slice(0, 10)).filter(Boolean).sort();
  const ym = (dates[0] || "").slice(0, 7);
  const mm = ym ? `${Number(ym.slice(5, 7))}월 ` : "";
  const one = list.length === 1 ? list[0] : null;
  const title = one
    ? `${md(one.상차일)} ${route(one)} 운송비 지급`.replace(/\s+/g, " ").trim()
    : `${mm}운송비 지급 (오더 ${list.length}건)`;
  const span = dates.length ? (dates[0] === dates[dates.length - 1] ? md(dates[0]) : `${md(dates[0])}~${md(dates[dates.length - 1])}`) : "";
  const kinds = [...new Set(orderSpendLines(list, drivers).map((l) => ({ driver: "기사운임", forklift: "지게차비", special: "특수운임" }[l.kind])))];
  return {
    cat: "expense", form: "spend", title,
    data: {
      account: "운반비", pay: "계좌이체", lines,
      reason: `배차현황 오더 ${list.length}건${span ? `(${span})` : ""} ${kinds.join(" · ") || "운송비"} 지급`,
      orderIds: list.map((o) => o._id || o.id).filter(Boolean),
    },
    presetKey: `ord-${list.map((o) => o._id || o.id || "").join("-").slice(0, 60)}`,
  };
}
