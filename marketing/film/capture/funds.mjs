// 로컬 에뮬레이터 전용 — 가상 운송사 한결로지스의 통장 · 수입지출(실제 서버와 무관)
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
import { createRequire } from "node:module";
const require = createRequire(new URL("../../../package.json", import.meta.url));
const admin = require("firebase-admin");
admin.initializeApp({ projectId: "demo-kpflow" });
const db = admin.firestore(); const CO = "한결로지스"; const TS = admin.firestore.Timestamp;
for (const c of ["acctFunds", "acctLedger"]) { const s = await db.collection(c).where("companyName", "==", CO).get(); await Promise.all(s.docs.map((d) => d.ref.delete())); }
const F = [["보통예금", "운영 통장", "신한은행", "140013579246", 412500000], ["보통예금", "수금 전용", "KB국민은행", "61290101234567", 186300000], ["정기예금·적금", "운영자금 예치", "IBK기업은행", "01012345678901", 300000000], ["현금", "사무실 현금", "", "", 3200000], ["대출", "시설자금 대출", "IBK기업은행", "52012345600011", 150000000]];
const ids = [];
for (const [kind, name, bank, number, bal] of F) { const r = await db.collection("acctFunds").add({ companyName: CO, kind, name, bank, number, holder: "한결로지스", payType: "", linkFundId: "", openingBalance: bal, openingDate: "2026-09-01", checks: [], active: true, createdAt: TS.fromDate(new Date("2026-09-01T09:00:00+09:00")), createdBy: "yoon@hangyeol.demo" }); ids.push(r.id); }
let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const CL = ["대성식품", "세진케미칼", "미래전자부품", "그린팜유통", "동서제약", "한빛산업", "코스모리빙", "누리가구"];
const rows = [];
for (const [ym, last] of [["2026-09", 30], ["2026-10", 31], ["2026-11", 29]]) {
  for (let d = 1; d <= last; d++) {
    const date = `${ym}-${String(d).padStart(2, "0")}`; const dow = new Date(date + "T12:00:00+09:00").getDay(); if (dow === 0 || dow === 6) continue;
    if (rnd() < 0.7) rows.push({ date, type: "수입", account: "운송수입", item: `거래처 수금 · ${CL[Math.floor(rnd() * CL.length)]}`, amount: Math.round((12 + rnd() * 30) * 1e6 / 1000) * 1000, method: "계좌이체", fundId: rnd() < 0.6 ? ids[0] : ids[1] });
    if (rnd() < 0.35) rows.push({ date, type: "지출", account: "지급운임", item: "기사 운임 지급", amount: Math.round((5 + rnd() * 17) * 1e6 / 1000) * 1000, method: "계좌이체", fundId: ids[0] });
    if (rnd() < 0.3) rows.push({ date, type: "지출", account: "차량유지비", item: ["유류비", "통행료", "타이어 교체", "차량 정비"][Math.floor(rnd() * 4)], amount: Math.round((0.3 + rnd() * 2.2) * 1e6 / 1000) * 1000, method: "법인카드", fundId: ids[0] });
  }
  rows.push({ date: `${ym}-10`, type: "지출", account: "급여", item: "직원 급여", amount: 38400000, method: "계좌이체", fundId: ids[0] });
  rows.push({ date: `${ym}-05`, type: "지출", account: "임차료", item: "사무실 · 차고지 임차료", amount: 6500000, method: "계좌이체", fundId: ids[0] });
  rows.push({ date: `${ym}-25`, type: "지출", account: "이자비용", item: "시설자금 대출 이자", amount: 612000, method: "자동이체", fundId: ids[0] });
}
for (const r of rows) await db.collection("acctLedger").add({ ...r, companyName: CO, vendor: "", memo: "", evidence: "세금계산서", receipt: "", supply: Math.round(r.amount / 1.1), vat: r.amount - Math.round(r.amount / 1.1), createdAt: TS.fromDate(new Date(r.date + "T10:00:00+09:00")), createdBy: "yoon@hangyeol.demo" });
console.log("funds", ids.length, "ledger", rows.length);
