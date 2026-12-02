// ======================= functions/loginGuard.js =======================
// 🛡 2026-12-02 보안 1단계 — 로그인 무차별 시도 차단 · 보안 현황(판정 규칙은 functions/loginGuardCore.mjs)
//  · loginGuard(HTTP · 로그인 전이라 토큰 없음): 화면(src/loginGuard.js)이 로그인 직전 "check", 비밀번호가 틀리면 "fail", 맞으면 "ok"를 보낸다
//    - IP는 서버가 직접 읽는다(Google 앞단 헤더 — 화면이 보낸 값은 믿지 않는다) · IP · 이메일은 sha256 지문으로만 저장
//    - 막히면 securityEvents(type login_block)에 기록 → 관리센터 › 보안 알림 · 관리자메뉴 › 보안 현황
//    - ⚠ 한계: 이 문은 우리 로그인 화면을 지나는 시도만 막는다. Firebase 로그인 서버를 직접 부르는 공격은 Firebase 자체 제한(too-many-requests)이 막는다
//  · securityStatus(호출형): 상단 방패 · 보안 현황 화면 — 오늘 막은 시도 · 틀린 횟수 · 7일 이상 접속 알림 · (관리자) 최근 기록 · 막아 둔 IP
//  · securityUnblock(호출형): 관리자 · 최고관리자가 막아 둔 IP · 계정을 푼다(우리 회사 계정에 걸린 것만)
//  · securityGate · securityStats 는 서버만 읽고 쓴다(firestore.rules)
const crypto = require("crypto");
const SEC_SUPER_EMAIL = "tjddnqkf@naver.com";
const ADMIN_ROLES = ["admin", "allMgr", "totalMaster", "test"];

module.exports = function makeLoginGuard({ functions, db, getAuth, FieldValue, appCheckGate, appCheckCallOpts, CORS }) {
  const core = () => import("./loginGuardCore.mjs");
  const secCore = () => import("./securityCore.mjs");
  const sha = (v) => crypto.createHash("sha256").update(String(v || "")).digest("hex");
  const maskIp = (ip) => { const s = String(ip || ""); if (s.includes(":")) return s.split(":").slice(0, 3).join(":") + ":…"; const p = s.split("."); return p.length === 4 ? `${p[0]}.${p[1]}.*.*` : s ? "…" : ""; };
  const maskEmail = (e) => { const [a, b] = String(e || "").split("@"); return b ? `${a.slice(0, 2)}${"*".repeat(Math.max(1, Math.min(4, a.length - 2)))}@${b}` : ""; };

  // 이메일 → 회사(오늘 · 이번 인스턴스 동안 기억)
  const coCache = new Map();
  async function companyOf(email) {
    const e = String(email || "");
    if (!e) return "";
    const hit = coCache.get(e); if (hit && hit.at > Date.now() - 10 * 60e3) return hit.co;
    let co = "";
    try { const u = await getAuth().getUserByEmail(e); const d = (await db.collection("users").doc(u.uid).get()).data() || {}; co = String(d.companyName || ""); } catch { co = ""; }
    if (coCache.size > 2000) coCache.clear();
    coCache.set(e, { co, at: Date.now() });
    return co;
  }
  async function bump(co, fields) {
    const day = (await core()).dayKey();
    const inc = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, FieldValue.increment(v)]));
    const w = [db.collection("securityStats").doc(`_all__${day}`).set({ day, company: "_all", ...inc }, { merge: true })];
    if (co) w.push(db.collection("securityStats").doc(`${co.replace(/[/#?[\]\s]/g, "_")}__${day}`).set({ day, company: co, ...inc }, { merge: true }));
    await Promise.all(w).catch(() => {});
  }

  const loginGuard = functions.runWith({ timeoutSeconds: 20, memory: "256MB" }).https.onRequest(async (req, res) => {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", CORS);
    if (req.method === "OPTIONS") { res.status(204).send(""); return; }
    if (req.method !== "POST") { res.status(405).json({ error: "POST only" }); return; }
    if (!(await appCheckGate(req, res, "loginGuard"))) return;
    try {
      const G = await core(); const SC = await secCore();
      const body = typeof req.body === "object" && req.body ? req.body : {};
      const action = String(body.action || "");
      const email = G.normEmail(body.email).slice(0, 200);
      if (!["check", "fail", "ok"].includes(action)) { res.status(400).json({ error: "bad action" }); return; }
      const { ip, country } = SC.clientNet(req.headers || {});
      const now = Date.now();
      const ipRef = db.collection("securityGate").doc(G.keyOf("ip", sha(ip || "none")));
      const emRef = email ? db.collection("securityGate").doc(G.keyOf("email", sha(email))) : null;
      const [ipDoc, emDoc] = await Promise.all([ipRef.get().then((s) => s.data() || {}).catch(() => ({})), emRef ? emRef.get().then((s) => s.data() || {}).catch(() => ({})) : {}]);
      const ipB = G.blockState(ipDoc, now), emB = G.blockState(emDoc, now);
      const blocked = ipB.blocked || emB.blocked;
      const left = Math.max(ipB.leftMs, emB.leftMs);
      if (action === "check") {
        if (blocked) await bump(await companyOf(email), { loginBlocked: 1 });
        res.json({ blocked, leftMs: left, leftText: blocked ? G.leftText(left) : "" });
        return;
      }
      if (action === "ok") {
        if (emRef && (emDoc.fails || []).length) await emRef.set(G.onSuccess(emDoc, now), { merge: true }).catch(() => {});
        res.json({ ok: true });
        return;
      }
      // fail — 비밀번호 틀림(화면이 Firebase 오류 코드로 판단해 보낸다)
      const co = await companyOf(email);
      const ipN = G.onFail(ipDoc, "ip", now);
      const emN = emRef ? G.onFail(emDoc, "email", now) : null;
      const meta = { company: co, country: String(country || ""), ipMasked: maskIp(ip), emailMasked: maskEmail(email) };
      await Promise.all([ipRef.set({ ...ipN.doc, ...meta }, { merge: true }), emN ? emRef.set({ ...emN.doc, ...meta }, { merge: true }) : null].filter(Boolean)).catch(() => {});
      const justIp = ipN.justBlocked; const justEm = !!emN?.justBlocked;
      await bump(co, { loginFail: 1, ...(justIp || justEm ? { loginBlocked: 1, blocks: 1 } : {}) });
      if (justIp || justEm) {
        await db.collection("securityEvents").add({
          type: "login_block", level: country && country !== "KR" ? "high" : "medium", label: SC.EVENT_LABEL.login_block || "로그인 시도 차단",
          company: co, email, name: "", role: "", ip, country: String(country || ""), ua: SC.shortUa(String(req.headers["user-agent"] || "")), kind: "login",
          detail: justIp ? `같은 IP에서 ${G.IP_WINDOW_MS / 60000}분 안에 ${G.IP_LIMIT}번 틀림 → ${G.IP_BLOCK_MS / 60000}분 차단` : `이 계정에 ${G.EMAIL_WINDOW_MS / 60000}분 안에 ${G.EMAIL_LIMIT}번 틀림 → ${G.EMAIL_BLOCK_MS / 60000}분 차단`,
          ack: false, at: FieldValue.serverTimestamp(), atMs: now,
        }).catch(() => {});
      }
      const nb = G.blockState(ipN.doc, now).blocked || G.blockState(emN?.doc, now).blocked;
      const nl = Math.max(G.blockState(ipN.doc, now).leftMs, G.blockState(emN?.doc, now).leftMs);
      res.json({ blocked: nb, leftMs: nl, leftText: nb ? G.leftText(nl) : "", remain: nb ? 0 : Math.max(0, Math.min(G.IP_LIMIT - ipN.count, emN ? G.EMAIL_LIMIT - emN.count : G.IP_LIMIT)) });
    } catch (e) {
      console.warn("[loginGuard]", e?.message || e);
      res.json({ blocked: false, error: "guard-error" }); // 문이 고장 나도 로그인은 막지 않는다(Firebase 자체 제한이 있다)
    }
  });

  async function whoAmI(context) {
    const uid = context.auth?.uid;
    if (!uid) throw new functions.https.HttpsError("unauthenticated", "로그인이 필요해요");
    const email = String(context.auth.token?.email || "");
    const u = (await db.collection("users").doc(uid).get().catch(() => null))?.data() || {};
    const role = email === SEC_SUPER_EMAIL ? "totalMaster" : String(u.role || "");
    return { uid, email, role, company: String(u.companyName || ""), admin: ADMIN_ROLES.includes(role) || u.isMaster === true, master: role === "totalMaster" };
  }

  const securityStatus = functions.runWith({ timeoutSeconds: 20, memory: "256MB", ...appCheckCallOpts() }).https.onCall(async (data, context) => {
    const me = await whoAmI(context);
    const G = await core(); const SC = await secCore();
    const co = me.master && data?.company ? String(data.company) : me.company;
    const now = Date.now(); const day = G.dayKey(now);
    const coKey = co ? co.replace(/[/#?[\]\s]/g, "_") : "_all";
    const st = (await db.collection("securityStats").doc(`${coKey}__${day}`).get().catch(() => null))?.data() || {};
    const evSnap = co ? await db.collection("securityEvents").where("company", "==", co).limit(300).get().catch(() => null) : null;
    const evs = (evSnap?.docs || []).map((d) => ({ id: d.id, ...d.data() })).filter((e) => Number(e.atMs) > now - 7 * 864e5).sort((a, b) => b.atMs - a.atMs);
    const alerts = evs.filter((e) => e.type !== "resign_block" && e.type !== "rehire_unblock");
    const high24 = alerts.some((e) => e.level === "high" && e.atMs > now - 864e5 && !e.ack);
    const today = { fail: Number(st.loginFail) || 0, blocked: Number(st.loginBlocked) || 0 };
    const level = high24 ? "alert" : today.blocked > 0 || alerts.some((e) => e.atMs > now - 864e5 && !e.ack) ? "warn" : "ok";
    const { country } = SC.clientNet(context.rawRequest?.headers || {});
    const out = {
      level, today, alerts7: alerts.length, checkedAt: now,
      protections: { loginGuard: true, appCheck: String(process.env.APPCHECK_MODE || "monitor"), headers: true, anomaly: true },
      me: { country: String(country || ""), ua: SC.shortUa(String(context.rawRequest?.headers?.["user-agent"] || "")) },
    };
    if (me.admin) {
      out.recent = alerts.slice(0, 20).map((e) => ({ id: e.id, type: e.type, label: e.label || SC.EVENT_LABEL[e.type] || e.type, level: e.level, atMs: e.atMs, who: maskEmail(e.email) || e.name || "", country: e.country || "", detail: e.detail || "" }));
      const gs = co ? await db.collection("securityGate").where("company", "==", co).limit(200).get().catch(() => null) : null;
      out.blocks = (gs?.docs || []).map((d) => ({ key: d.id, ...d.data() })).filter((g) => Number(g.blockedUntil) > now)
        .map((g) => ({ key: g.key, kind: g.kind, who: g.kind === "email" ? g.emailMasked : g.ipMasked, country: g.country || "", until: g.blockedUntil }));
      if (me.master) {
        const days = Array.from({ length: 7 }, (_, i) => G.dayKey(now - i * 864e5));
        const all = await Promise.all(days.map((d) => db.collection("securityStats").doc(`_all__${d}`).get().then((s) => s.data() || {}).catch(() => ({}))));
        out.platform = { appCheckFail7: all.reduce((a, s) => a + (Number(s.appCheckFail) || 0), 0), loginBlocked7: all.reduce((a, s) => a + (Number(s.loginBlocked) || 0), 0), loginFail7: all.reduce((a, s) => a + (Number(s.loginFail) || 0), 0) };
      }
    }
    return out;
  });

  const securityUnblock = functions.runWith({ timeoutSeconds: 20, memory: "256MB", ...appCheckCallOpts() }).https.onCall(async (data, context) => {
    const me = await whoAmI(context);
    if (!me.admin) throw new functions.https.HttpsError("permission-denied", "관리자만 풀 수 있어요");
    const key = String(data?.key || "");
    if (!/^(ip|em)_[0-9a-f]{8,32}$/.test(key)) throw new functions.https.HttpsError("invalid-argument", "잘못된 요청");
    const ref = db.collection("securityGate").doc(key);
    const g = (await ref.get()).data();
    if (!g) return { ok: true };
    if (!me.master && g.company !== me.company) throw new functions.https.HttpsError("permission-denied", "우리 회사 계정에 걸린 것만 풀 수 있어요");
    await ref.set({ blockedUntil: 0, fails: [], unblockedBy: me.email, unblockedAt: Date.now() }, { merge: true });
    return { ok: true };
  });

  // App Check 지켜보기(monitor) 실패 수 — 인스턴스마다 모았다가 1분에 한 번만 더한다(요청마다 쓰지 않게)
  let acPending = 0; let acTimer = null;
  function countAppCheckFail() {
    acPending += 1;
    if (acTimer) return;
    acTimer = setTimeout(async () => { const n = acPending; acPending = 0; acTimer = null; try { const day = (await core()).dayKey(); await db.collection("securityStats").doc(`_all__${day}`).set({ day, company: "_all", appCheckFail: FieldValue.increment(n) }, { merge: true }); } catch { /* 무시 */ } }, 60e3);
  }

  return { loginGuard, securityStatus, securityUnblock, countAppCheckFail };
};
