// 🔒 2026-12-03 실제 로그인 토큰(claims)으로 보는 규칙 점검 — 경리 공통 공제 저장 · 없는 출근 기록 / 지입차 설정 읽기 · 인사 연차 촉진 저장
//  실행: firestore 에뮬레이터를 8181 에 띄운 뒤 node scripts/missingDocRules.test.mjs (RULES_FILE 로 다른 규칙 파일 지정 가능)
import { readFileSync } from "node:fs";
import { initializeApp } from "firebase/app";
import { getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc } from "firebase/firestore";
const base = "http://127.0.0.1:8181", P = "demo-claim", CO = "테스트운송사";
await fetch(`${base}/emulator/v1/projects/${P}:securityRules`, { method: "PUT", body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content: readFileSync(process.env.RULES_FILE || "firestore.rules", "utf8") }] } }) });
const seed = (path, f) => fetch(`${base}/v1/projects/${P}/databases/(default)/documents/${path}`, { method: "PATCH", headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: JSON.stringify({ fields: f }) });
const claims = (r, extra = {}) => ({ v: 1, co: CO, r, ap: true, st: true, ce: false, tm: false, sa: false, ms: false, pm: false, sh: "", fin: false, pay: false, hr: r.startsWith("hr"), tx: false, xp: false, ceo: false, exec: false, fm: "hidden", ...extra });
const as = (uid, r, extra) => { const app = initializeApp({ projectId: P, apiKey: "x" }, uid); const db = getFirestore(app); connectFirestoreEmulator(db, "127.0.0.1", 8181, { mockUserToken: { user_id: uid, ...claims(r, extra) } }); return db; };
for (const [uid, r] of [["hr", "hrManager"], ["acct", "test"], ["user", "user"], ["legal", "legalStaff"]]) await seed(`users/${uid}`, { role: { stringValue: r }, companyName: { stringValue: CO }, approved: { booleanValue: true } });
const t = async (name, p, want) => { try { await p; console.log(want ? "✓" : "✗ (허용되면 안 됨)", name); } catch (e) { console.log(want ? "✗ 거부됨" : "✓ 거부", name, want ? String(e.message).slice(0, 200) : ""); } };
await t("인사관리자: 연차 촉진 설정 저장", setDoc(doc(as("hr", "hrManager"), `payrollSettings/${CO}`), { companyName: CO, leave: { basis: "fiscal" }, leaveUpdatedBy: "hr" }, { merge: true }), true);
await t("경리관리자: 공통 공제 저장", setDoc(doc(as("acct", "test"), `companySettings/${CO}`), { statementDeductions: [{ label: "보험료", amount: 1 }] }, { merge: true }), true);
await t("운송사무원: 공통 공제 저장", setDoc(doc(as("user", "user"), `companySettings/${CO}`), { statementDeductions: [] }, { merge: true }), false);
await t("인사관리자: 오늘 내 출근 기록(없음) 읽기", getDoc(doc(as("hr2", "hrManager"), `attendance/2030-01-01_hr2`)), true);
await t("인사관리자: 남의 출근 기록(없음) 읽기", getDoc(doc(as("hr3", "hrManager"), `attendance/2030-01-01_other`)), false);
await t("법무사무원: 우리 회사 지입차 설정(없음) 읽기", getDoc(doc(as("legal", "legalStaff"), `fleet_settings/co_${CO}`)), true);
await t("법무사무원: 지입차 기본 설정(없음) 읽기", getDoc(doc(as("legal2", "legalStaff"), `fleet_settings/default`)), true);
await t("법무사무원: 우리 회사 지입차 설정(회사__co_회사, 없음) 읽기", getDoc(doc(as("legal4", "legalStaff"), `fleet_settings/${CO}__co_${CO}`)), true);
await t("법무사무원: 다른 회사 지입차 설정(회사__co_회사) 읽기", getDoc(doc(as("legal5", "legalStaff"), `fleet_settings/다른운송사__co_다른운송사`)), false);
await t("법무사무원: 다른 회사 지입차 설정 읽기", getDoc(doc(as("legal3", "legalStaff"), `fleet_settings/co_다른운송사`)), false);
process.exit(0);
