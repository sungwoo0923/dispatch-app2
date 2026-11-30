// 로컬 에뮬레이터 전용 — 가상 경리 직원
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
import { createRequire } from "node:module";
const require = createRequire(new URL("../../../package.json", import.meta.url));
const admin = require("firebase-admin");
admin.initializeApp({ projectId: "demo-kpflow" });
const email = "yoon@hangyeol.demo";
let u; try { u = await admin.auth().getUserByEmail(email); } catch { u = await admin.auth().createUser({ email, password: "demo1234!", displayName: "윤미래" }); }
const kim = (await admin.firestore().collection("users").where("email", "==", "kim@hangyeol.demo").get()).docs[0].data();
const { email: _e, name: _n, 이름: _i, position: _p, 직급: _j, role: _r, team: _t, 부서: _b, uid: _u, ...rest } = kim;
await admin.firestore().doc(`users/${u.uid}`).set({ ...rest, email, name: "윤미래", 이름: "윤미래", position: "과장", 직급: "과장", role: "test", team: "경영지원팀", 부서: "경영지원팀" }, { merge: true });
console.log("ok", u.uid);
