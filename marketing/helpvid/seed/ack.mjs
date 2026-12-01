// ✅❌ 교육 영상(3편)용 — 기사가 앱에서 오더를 수락 · 거절한 것처럼(테스트 서버에만)
//  node marketing/helpvid/seed/ack.mjs accept | reject
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
import { createRequire } from "node:module";
const require = createRequire(new URL("../../../package.json", import.meta.url));
const admin = require("firebase-admin"); admin.initializeApp({ projectId: "demo-kpflow" });
const db = admin.firestore();
const now = admin.firestore.Timestamp.now();
const kind = process.argv[2];
if (kind === "accept") {
  await db.doc("orders/demo-live5").set({ 배차확정자: "김도윤", 기사확인상태: "수락", 기사확인일시: now, 기사타임라인: [{ type: "수락", at: now, by: "노승철" }] }, { merge: true });
} else if (kind === "reject") {
  await db.doc("orders/demo-live3").set({ 배차확정자: "김도윤", 기사확인상태: "거절", 기사확인일시: now, 기사거절사유: "차량 정비 중이라 오늘 운행이 어려워요", 차량번호: "", 이름: "", 전화번호: "", 배차상태: "배차중",
    기사타임라인: [{ type: "거절", at: now, by: "오세민", detail: "차량 정비 중이라 오늘 운행이 어려워요" }] }, { merge: true });
}
console.log("ack", kind); process.exit(0);
