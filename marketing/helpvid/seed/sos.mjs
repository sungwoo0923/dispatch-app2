// 🆘 교육 영상(7편)용 가상 긴급 알림 — node marketing/helpvid/seed/sos.mjs [clear]
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
import { createRequire } from "node:module";
const require = createRequire(new URL("../../../package.json", import.meta.url));
const admin = require("firebase-admin"); admin.initializeApp({ projectId: "demo-kpflow" });
const db = admin.firestore();
const old = await db.collection("emergency_alerts").where("companyName", "==", "한결로지스").get();
for (const d of old.docs) await d.ref.delete();
if (process.argv[2] !== "clear") {
  const drv = (await db.collection("drivers").where("차량번호", "==", "서울83사3349").get()).docs[0];
  await db.collection("emergency_alerts").add({ uid: drv?.id || "", driverName: "오세민", carNo: "서울83사3349", location: { lat: 36.9812, lng: 127.1194 }, timestamp: admin.firestore.Timestamp.now(), resolved: false, companyName: "한결로지스" });
}
console.log("sos", process.argv[2] || "add"); process.exit(0);
