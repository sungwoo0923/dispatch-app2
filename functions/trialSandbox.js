// ======================= functions/trialSandbox.js =======================
// 🧪 2026-11-30 고객(체험) 권한 — 사용자 요청
//  · 최고관리자가 운송사 가입 신청(신규)을 [고객(체험)으로 승인]하면 그 사람은 자기 체험 운송사의 통합관리자 + 마스터가 되어
//    모든 메뉴 · 기능을 써 볼 수 있다(users/{uid}.trial = true, companyPlans/{회사}.trial = true).
//  · 체험 중 넣은 것(오더 · 거래처 · 기사 · 정산 · 회계 …)은 모두 가짜로 본다 → 로그아웃하면 그 운송사 데이터를 전부 지운다.
//    로그아웃을 못 하고 창을 닫았으면 다음 로그인 때 먼저 지우고 시작한다(trialSandboxes/{회사}.dirty).
//  · 지우지 않는 것: 계정(users) · 가입 신청서 · 요금제 · 업무 영역(companyFeatures) · 접속 · 보안 기록 · 회사 공개 목록
//  · 안전장치: ① companyPlans.trial == true 인 운송사만 ② 그 운송사의 승인된 직원이 모두 trial 계정일 때만(정식 직원이 하나라도 있으면 거절)
//    ③ 이름이 비었거나 기본 회사(회사없음)면 거절 — 정식 운송사 데이터를 지우는 일이 없게
//  호출: POST .../trialSandbox (Authorization: Bearer <ID 토큰>) { action: "begin" | "end" | "status", company? }
//   - begin: 로그인 직후. 지난 체험이 정리 안 됐으면 지우고(dirty → 정리), dirty = true 로 표시
//   - end: 로그아웃 때. 지우고 dirty = false
//   - 최고관리자는 company 를 넘겨 그 체험 운송사를 바로 정리할 수 있다(action "end")

const KEEP_COLLECTIONS = new Set([
  "users", "transportApplications", "companyApplications", "companyPlans", "companyFeatures", "publicCompanies",
  "platformInvoices", "planRequests", "landingInquiries", "supportRequests",
  "loginSessions", "sessionLogs", "accessLogs", "securityEvents", "errorReports",
  "adminSecrets", "resetLogs", "resetBackups", "resetJobs", "resetLocks", "trialSandboxes",
  "uiConfig", "uiConfigHistory", "siteConfig", "platformConfig", "integrationConfig", "systemConfig",
]);
const COMPANY_FIELDS = ["companyName", "company", "회사명", "운송사명", "transportCompany", "companyKey"];
const UID_FIELDS = ["uid", "userId", "ownerUid", "createdByUid", "writerUid", "authorUid"];
const LEGACY_COMPANY = "(회사없음)";
const chunk = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; };

function makeTrialSandbox({ db, FieldValue, getAuth, getBucket, collectStoragePaths, bumpDataVersion }) {
  const err = (msg, status) => Object.assign(new Error(msg), { status });

  // 이 운송사를 지워도 되는지 — 체험 운송사이고, 정식 직원이 없을 때만
  async function checkTrialCompany(company) {
    const co = String(company || "").trim();
    if (!co || co === LEGACY_COMPANY) throw err("체험 운송사를 찾지 못했어요.", 400);
    const plan = await db.collection("companyPlans").doc(co).get();
    if (!plan.exists || plan.data().trial !== true) throw err("체험(고객) 운송사가 아니라 정리하지 않았어요.", 403);
    const users = await db.collection("users").where("companyName", "==", co).get();
    const staff = users.docs.map((d) => ({ uid: d.id, ...d.data() })).filter((u) => !["driver", "shipper", "cafeUser"].includes(u.role) && u.approved !== false);
    const real = staff.filter((u) => u.trial !== true || u.role === "totalMaster");
    if (real.length) throw err("체험 계정이 아닌 직원이 있어 정리하지 않았어요. 정식 전환된 운송사인지 확인해 주세요.", 409);
    const codes = new Set(users.docs.map((d) => String(d.data().companyCode || "")).filter(Boolean));
    return { co, uids: users.docs.map((d) => d.id), codes: [...codes] };
  }

  // 그 운송사 데이터를 모두 지운다(계정 · 신청서 · 요금제는 남김)
  async function wipe(company) {
    const { co, uids, codes } = await checkTrialCompany(company);
    const cols = (await db.listCollections()).map((c) => c.id).filter((id) => !KEEP_COLLECTIONS.has(id));
    const found = new Map();
    for (const col of cols) {
      const ref = db.collection(col);
      const qs = [
        ...COMPANY_FIELDS.map((f) => ref.where(f, "==", co)),
        ...codes.map((c) => ref.where("companyCode", "==", c)),
        ...chunk(uids, 30).flatMap((ch) => UID_FIELDS.map((f) => ref.where(f, "in", ch))),
      ];
      for (const part of chunk(qs, 15)) {
        const rs = await Promise.all(part.map((q) => q.get().catch(() => null)));
        rs.forEach((r) => (r?.docs || []).forEach((d) => found.set(d.ref.path, d)));
      }
      const idRefs = [...(co.includes("/") ? [] : [ref.doc(co)]), ...uids.map((u) => ref.doc(u))];
      for (const ch of chunk(idRefs, 100)) {
        const snaps = await db.getAll(...ch).catch(() => []);
        snaps.filter((s) => s.exists).forEach((s) => found.set(s.ref.path, s));
      }
    }
    // 첨부파일(사진 · 서류)도 같이
    const files = new Set();
    found.forEach((d) => { try { collectStoragePaths(d.data(), files); } catch { /* 무시 */ } });
    let docs = 0;
    for (const part of chunk([...found.values()], 50)) {
      await Promise.all(part.map((d) => db.recursiveDelete(d.ref).then(() => { docs += 1; }).catch((e) => console.warn("[체험 정리] 삭제 실패", d.ref.path, e?.message || e))));
    }
    let removed = 0;
    if (files.size) {
      const bucket = getBucket();
      for (const part of chunk([...files], 20)) await Promise.all(part.map((p) => bucket.file(p).delete().then(() => { removed += 1; }).catch(() => {})));
    }
    // 처음 들어온 것처럼 — 시작 안내(튜토리얼 · 초기 설정)를 다시 띄운다
    await db.collection("companySettings").doc(co).set({ onboarding: { pending: true, approvedAt: FieldValue.serverTimestamp() } }, { merge: true }).catch(() => {});
    await bumpDataVersion(co).catch(() => {});
    console.log(`🧪 체험 운송사 정리: ${co} — 문서 ${docs} · 파일 ${removed}`);
    return { co, docs, files: removed };
  }

  return async function handler(req, res) {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    if (req.method === "OPTIONS") { res.status(204).send(""); return; }
    try {
      const authz = String(req.get("Authorization") || "");
      const token = authz.startsWith("Bearer ") ? authz.slice(7) : "";
      if (!token) throw err("로그인이 필요해요.", 401);
      const me = await getAuth().verifyIdToken(token);
      const meDoc = await db.collection("users").doc(me.uid).get();
      const u = meDoc.exists ? meDoc.data() : {};
      const isSuper = me.email === "tjddnqkf@naver.com" || u.role === "totalMaster";
      const body = typeof req.body === "object" && req.body ? req.body : {};
      const action = String(body.action || "status");
      const company = isSuper && body.company ? String(body.company).trim() : String(u.companyName || "").trim();
      if (!isSuper && u.trial !== true) { res.json({ trial: false }); return; }
      const stRef = db.collection("trialSandboxes").doc(company || "_");
      if (action === "status") { const s = await stRef.get(); res.json({ trial: true, company, dirty: s.exists && s.data().dirty === true }); return; }
      if (action === "begin") {
        const s = await stRef.get();
        let r = null;
        if (s.exists && s.data().dirty === true) r = await wipe(company);
        await stRef.set({ company, dirty: true, lastBeginAt: FieldValue.serverTimestamp(), lastUid: me.uid }, { merge: true });
        res.json({ ok: true, cleaned: !!r, ...(r || {}) });
        return;
      }
      if (action === "end") {
        const r = await wipe(company);
        await stRef.set({ company, dirty: false, lastEndAt: FieldValue.serverTimestamp(), lastDocs: r.docs }, { merge: true });
        res.json({ ok: true, ...r });
        return;
      }
      throw err("알 수 없는 요청이에요.", 400);
    } catch (e) {
      console.error("[체험 정리] 오류:", e?.message || e);
      res.status(e.status || 500).json({ error: e.status ? e.message : "잠시 뒤 다시 해 주세요." });
    }
  };
}

// 체험 계정이 실제로 밖으로 나가는 일(문자 · 메일 · 세금계산서 · 계좌조회)을 하지 못하게
async function isTrialUid(db, uid) {
  if (!uid) return false;
  const s = await db.collection("users").doc(uid).get().catch(() => null);
  return !!(s?.exists && s.data().trial === true);
}

module.exports = { makeTrialSandbox, isTrialUid, KEEP_COLLECTIONS };
