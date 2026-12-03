// 🎤 2026-12-03 발표자료(salesDecks) 보안 규칙 테스트 — Firestore 에뮬레이터
//  실행: firebase emulators:exec --only firestore --project demo-kpflow "node scripts/salesDecksRules.test.cjs"
//  최고관리자만 읽고 씀(이전 버전 versions 포함) · 운송사 직원 · 대표 · 기사 · 로그인 안 한 사람은 못 읽고 못 씀
const fs = require("fs");
const path = require("path");
const { initializeTestEnvironment, assertFails, assertSucceeds } = require("@firebase/rules-unit-testing");
const { doc, getDoc, setDoc, collection, getDocs, addDoc } = require("firebase/firestore");

const FS_PORT = Number(process.env.EMU_FS_PORT || 8080);
let pass = 0, fail = 0;
async function t(name, fn) { try { await fn(); pass++; console.log(`PASS ${name}`); } catch (e) { fail++; console.log(`FAIL ${name} :: ${String(e?.message || e).slice(0, 180)}`); } }
const USERS = {
  tm: { role: "totalMaster", approved: true, companyName: "" },
  boss: { role: "admin", approved: true, companyName: "에이운송", position: "대표이사" },
  staff: { role: "user", approved: true, companyName: "에이운송" },
  drv: { role: "driver", approved: true, companyName: "에이운송" },
};
const deck = { title: "회사 소개", kind: "intro", slides: [{ id: "s1", html: "<section>x</section>", notes: "" }] };

(async () => {
  const env = await initializeTestEnvironment({ projectId: "demo-salesdecks-rules", firestore: { rules: fs.readFileSync(path.join(path.resolve(__dirname, ".."), "firestore.rules"), "utf8"), host: "127.0.0.1", port: FS_PORT } });
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    for (const [uid, u] of Object.entries(USERS)) await setDoc(doc(db, "users", uid), u);
    await setDoc(doc(db, "salesDecks", "d1"), deck);
    await setDoc(doc(db, "salesDecks", "d1", "versions", "v1"), deck);
  });
  const as = (uid) => env.authenticatedContext(uid, { email: `${uid}@demo.test` }).firestore();
  await t("최고관리자: 목록 · 문서 읽기", async () => { await assertSucceeds(getDocs(collection(as("tm"), "salesDecks"))); await assertSucceeds(getDoc(doc(as("tm"), "salesDecks", "d1"))); });
  await t("최고관리자: 저장 · 새로 만들기", async () => { await assertSucceeds(setDoc(doc(as("tm"), "salesDecks", "d1"), { ...deck, title: "고침" })); await assertSucceeds(addDoc(collection(as("tm"), "salesDecks"), deck)); });
  await t("최고관리자: 이전 버전 읽기 · 쓰기", async () => { await assertSucceeds(getDocs(collection(as("tm"), "salesDecks", "d1", "versions"))); await assertSucceeds(addDoc(collection(as("tm"), "salesDecks", "d1", "versions"), deck)); });
  for (const uid of ["boss", "staff", "drv"]) {
    await t(`${uid}: 읽기 · 쓰기 막힘`, async () => {
      await assertFails(getDoc(doc(as(uid), "salesDecks", "d1")));
      await assertFails(getDocs(collection(as(uid), "salesDecks")));
      await assertFails(setDoc(doc(as(uid), "salesDecks", "x"), deck));
      await assertFails(getDocs(collection(as(uid), "salesDecks", "d1", "versions")));
      await assertFails(addDoc(collection(as(uid), "salesDecks", "d1", "versions"), deck));
    });
  }
  await t("로그인 안 함: 막힘", async () => { const u = env.unauthenticatedContext().firestore(); await assertFails(getDoc(doc(u, "salesDecks", "d1"))); await assertFails(setDoc(doc(u, "salesDecks", "x"), deck)); });
  await env.cleanup();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
