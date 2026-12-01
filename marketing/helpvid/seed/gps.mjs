// ======================= marketing/helpvid/seed/gps.mjs =======================
// 🛰 교육 영상(7편 지입차관리)용 가상 GPS 이동 기록 — 테스트 서버(에뮬레이터)에만 넣는다
//  노승철(경기91바1186) 오늘 06:00 둔포공장 출발 → 천안 · 청주 · 옥천 · 김천 → 구미 1공단 도착, 중간 휴게소 20분 정차
//  사용: node marketing/helpvid/seed/gps.mjs   (docs/landing-capture 시드 다음에)
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
import { createRequire } from "node:module";
const require = createRequire(new URL("../../../package.json", import.meta.url));
const admin = require("firebase-admin"); admin.initializeApp({ projectId: "demo-kpflow" });
const db = admin.firestore();
const kst = new Date(Date.now() + 9 * 3600e3); const today = kst.toISOString().slice(0, 10);
const at = (h, m) => new Date(`${today}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00+09:00`);
const W = [[36.9395, 127.0118], [36.8810, 127.1015], [36.8102, 127.1530], [36.7158, 127.3046], [36.6404, 127.4310], [36.5170, 127.5012], [36.3032, 127.5718], [36.2380, 127.6720], [36.1712, 127.7790], [36.1405, 127.9850], [36.1214, 128.1133], [36.1180, 128.2400], [36.1232, 128.3445]];
const drv = (await db.collection("drivers").where("차량번호", "==", "경기91바1186").get()).docs[0];
if (!drv) { console.log("기사 없음 — 먼저 docs/landing-capture 시드를 넣으세요"); process.exit(1); }
const uid = drv.id; // 화면(DriverDayReplay · 이력 조회)은 drivers 문서 id 로 찾는다
const old = await db.collection("gps_tracks").where("driverId", "==", uid).get(); for (const d of old.docs) await d.ref.delete();
const t0 = at(6, 0).getTime(), stopAt = at(7, 40).getTime(), stopEnd = at(8, 0).getTime(), t1 = at(9, 10).getTime();
const moveMs = (t1 - t0) - (stopEnd - stopAt);
let batch = db.batch(), n = 0;
const put = (p, t, speed) => { batch.set(db.collection("gps_tracks").doc(), { driverId: uid, companyName: "한결로지스", lat: p[0], lng: p[1], speed, accuracy: 12, timestamp: admin.firestore.Timestamp.fromMillis(t), date: today }); n++; };
const seg = []; let L = 0; for (let i = 1; i < W.length; i++) { const d = Math.hypot(W[i][0] - W[i - 1][0], (W[i][1] - W[i - 1][1]) * 0.8); seg.push(d); L += d; }
const posAt = (f) => { let x = f * L; for (let i = 0; i < seg.length; i++) { if (x <= seg[i]) { const k = x / seg[i]; return [W[i][0] + (W[i + 1][0] - W[i][0]) * k, W[i][1] + (W[i + 1][1] - W[i][1]) * k]; } x -= seg[i]; } return W[W.length - 1]; };
for (let t = t0; t <= t1; t += 30000) {
  let mv = t < stopAt ? t - t0 : t < stopEnd ? stopAt - t0 : t - t0 - (stopEnd - stopAt);
  const p = posAt(Math.min(1, mv / moveMs)); const stopped = t >= stopAt && t < stopEnd;
  put([p[0] + (Math.random() - 0.5) * 0.0002, p[1] + (Math.random() - 0.5) * 0.0002], t, stopped ? 0 : 72 + Math.round(Math.random() * 18));
  if (n % 400 === 0) { await batch.commit(); batch = db.batch(); }
}
await batch.commit();
// 지금 위치 = 도착지 · 오늘 출근 기록
await drv.ref.set({ location: { lat: W[W.length - 1][0], lng: W[W.length - 1][1] }, heartbeatAt: admin.firestore.Timestamp.now(), updatedAt: admin.firestore.Timestamp.now(), active: true }, { merge: true });
await db.collection("driver_logs").add({ uid, type: "checkin", status: "출근", logDate: today, timestamp: admin.firestore.Timestamp.fromMillis(t0 - 10 * 60000), date: today, lat: W[0][0], lng: W[0][1], companyName: "한결로지스", 차량번호: "경기91바1186", name: "노승철" });
console.log("gps", n, "uid", uid); process.exit(0);
