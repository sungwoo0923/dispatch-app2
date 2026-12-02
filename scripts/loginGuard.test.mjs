// 보안 1단계 — 로그인 무차별 시도 차단(functions/loginGuardCore.mjs) · App Check 지켜보기 실패 수(functions/appCheck.js onMonitorFail)
//  실행: node scripts/loginGuard.test.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { onFail, onSuccess, blockState, leftText, keyOf, IP_LIMIT, IP_BLOCK_MS, EMAIL_LIMIT, EMAIL_WINDOW_MS } from "../functions/loginGuardCore.mjs";
const require = createRequire(import.meta.url);
const { makeAppCheckGate } = require("../functions/appCheck.js");

const T0 = Date.UTC(2026, 11, 2, 5, 0, 0);
// ── IP: 5분 안에 10번 → 30분 차단 ──
let d = {}; let r;
for (let i = 0; i < IP_LIMIT - 1; i++) { r = onFail(d, "ip", T0 + i * 1000); d = r.doc; }
assert.deepEqual([r.justBlocked, r.count, blockState(d, T0 + 10e3).blocked], [false, 9, false], "9번까지는 막지 않음");
r = onFail(d, "ip", T0 + 10e3); d = r.doc;
assert.deepEqual([r.justBlocked, blockState(d, T0 + 11e3).blocked, d.blocks], [true, true, 1], "10번째에 막힘");
assert.equal(blockState(d, T0 + 10e3 + IP_BLOCK_MS + 1).blocked, false, "30분 뒤 풀림");
r = onFail(d, "ip", T0 + 20e3);
assert.deepEqual([r.justBlocked, r.doc.blocks], [false, 1], "막힌 동안 더 틀려도 차단 횟수는 그대로");
// 창 밖의 오래된 틀림은 세지 않는다
d = {}; for (let i = 0; i < 9; i++) d = onFail(d, "ip", T0 + i * 60e3).doc; // 9분 동안 9번
r = onFail(d, "ip", T0 + 9 * 60e3);
assert.equal(r.justBlocked, false, "5분 창 밖은 안 셈(천천히 틀리는 직원)");
// ── 계정: 15분 안에 10번 → 차단 · 맞게 로그인하면 기록 지움 ──
d = {}; for (let i = 0; i < EMAIL_LIMIT - 1; i++) d = onFail(d, "email", T0 + i * 60e3).doc;
assert.equal(onFail(d, "email", T0 + 9 * 60e3).justBlocked, true, "IP를 바꿔도 같은 계정 10번이면 막힘");
assert.equal(onFail(onSuccess(d, T0), "email", T0 + 10 * 60e3).count, 1, "맞게 로그인하면 틀린 기록이 지워짐");
assert.equal(onFail(d, "email", T0 + EMAIL_WINDOW_MS + 9 * 60e3).justBlocked, false, "오래된 기록은 창 밖");
// ── 보여 주기 ──
assert.deepEqual([leftText(28 * 60e3 - 5), leftText(1000), leftText(90 * 60e3)], ["28분", "1분", "1시간 30분"]);
assert.equal(keyOf("email", "abcdef0123456789abcdef0123456789ffff"), "em_abcdef0123456789abcdef0123456789");

// ── App Check 지켜보기: 토큰 없거나 틀리면 그대로 처리 + 수 세기 · 막기 모드면 401 ──
const seen = [];
const res = () => ({ code: 0, status(c) { this.code = c; return this; }, json() { return this; }, set() {} });
const g = makeAppCheckGate({ verifyToken: async (t) => { if (t !== "good") throw new Error("bad"); }, getMode: () => "monitor", log: { warn() {} }, onMonitorFail: (e, why) => seen.push(why) }).gate;
assert.equal(await g({ method: "POST", headers: {} }, res(), "x"), true);
assert.equal(await g({ method: "POST", headers: { "x-firebase-appcheck": "bad" } }, res(), "x"), true);
assert.equal(await g({ method: "POST", headers: { "x-firebase-appcheck": "good" } }, res(), "x"), true);
assert.deepEqual(seen, ["missing", "invalid"], "지켜보기 실패만 센다");
const ge = makeAppCheckGate({ verifyToken: async () => { throw new Error("bad"); }, getMode: () => "enforce", log: { warn() {} } }).gate;
const rr = res(); assert.equal(await ge({ method: "POST", headers: {} }, rr, "x"), false); assert.equal(rr.code, 401);

console.log("loginGuard: 모든 검사 통과");
