// ☎️ AI 전화 상담원 서버 검사 — node scripts/phoneAgent.test.mjs (functions 패키지가 설치돼 있어야 함)
//  가짜 DB · 가짜 Claude로 functions/phoneAgent.js 가
//  ① 최고관리자만 시험하게 ② 그 운송사 · 그 번호 오더만 AI에 넘기고(청구운임 · 적요는 안 넘김)
//  ③ 등록 안 된 번호면 오더를 안 넘기고 ④ 운임은 설정을 켰을 때만 ⑤ 상태 변경은 이 기사 오더 · 설정 켬 · [실제로 바꾸기]일 때만 쓰는지 본다.
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const P = require("../functions/phoneAgent.js");

let fails = 0;
const ok = (c, n) => { if (c) console.log("✓", n); else { fails++; console.error("✗", n); } };

const NOW = Date.parse("2026-12-01T05:00:00Z"); // 한국 14:00 화요일
const ORDERS = [
  { _id: "o1", companyName: "테스트운송사", 상차일: "2026-12-01", 상차시간: "15:00", 상차지명: "평택 한결", 상차지주소: "경기 평택시 포승읍 1", 상차지담당자번호: "010-1111-2222", 하차지명: "칠곡 트레이더스", 전화번호: "010-1234-5678", 이름: "김기사", 차량번호: "12가3456", 청구운임: 450000, 기사운임: 380000, 적요: "거래처 단가 비밀", 지급방식: "계산서" },
  { _id: "o2", companyName: "테스트운송사", 상차일: "2026-12-01", 상차지명: "취소건", 하차지명: "x", 전화번호: "01012345678", 배차상태: "배차취소" },
  { _id: "o3", companyName: "다른운송사", 상차일: "2026-12-01", 상차지명: "남의 오더", 하차지명: "y", 전화번호: "010-1234-5678" },
  { _id: "o4", companyName: "테스트운송사", 상차일: "2026-12-01", 상차지명: "다른 기사", 하차지명: "z", 전화번호: "010-9999-8888" },
];
function fakeDb({ role = "totalMaster", settings = null } = {}) {
  const writes = [];
  const where = (rows, f, op, v) => rows.filter((r) => (op === "==" ? r[f] === v : op === ">=" ? r[f] >= v : r[f] <= v));
  const q = (rows) => ({ where: (f, op, v) => q(where(rows, f, op, v)), limit: () => q(rows), get: async () => ({ docs: rows.map((r) => ({ id: r._id, data: () => ({ ...r }) })) }) });
  return {
    writes,
    collection: (name) => ({
      ...q(name === "orders" ? ORDERS : name === "drivers" ? [{ _id: "d1", companyName: "테스트운송사", 이름: "김기사", 차량번호: "12가3456", 전화번호: "010-1234-5678" }] : []),
      doc: (id) => ({
        get: async () => (name === "users" ? { exists: true, data: () => ({ role }) } : name === "phoneAgentSettings" ? { exists: !!settings, data: () => settings } : { exists: false }),
        update: async (patch) => { writes.push({ name, id, patch }); },
        set: async (patch) => { writes.push({ name, id, patch, set: true }); },
      }),
    }),
    runTransaction: async (fn) => fn({ get: async () => ({ exists: false }), set: () => {} }),
  };
}
const FieldValue = { serverTimestamp: () => "TS", arrayUnion: (...a) => ({ union: a }), increment: (n) => ({ inc: n }) };
const fakeAi = (payload) => () => ({ messages: { create: async (req) => { fakeAi.last = req; return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(payload) }], usage: {} }; } } });
const auth = { uid: "u1", token: { email: "a@b.c" } };
const base = { company: "테스트운송사", callerPhone: "010-1234-5678", callId: "testcall01" };

// ① 최고관리자만
let denied = false;
try { await P.runPhoneAgentTest({ db: fakeDb({ role: "admin" }), auth, data: base, makeAnthropic: fakeAi({}), FieldValue, now: NOW }); } catch (e) { denied = e.code === "permission-denied"; }
ok(denied, "최고관리자가 아니면 시험할 수 없다");

// 첫인사 — AI를 부르지 않는다
fakeAi.last = null;
const g = await P.runPhoneAgentTest({ db: fakeDb(), auth, data: base, makeAnthropic: fakeAi({}), FieldValue, now: NOW });
ok(g.greeting && /테스트운송사 AI 상담원/.test(g.reply) && /김기사 기사님/.test(g.reply) && fakeAi.last === null, "첫인사는 AI 없이 기사 이름을 불러 준다");
ok(g.caller.known && g.caller.orders.length === 1 && g.caller.orders[0].id === "o1", "그 운송사 · 그 번호 · 취소 아닌 오더만 찾는다");

// ② 오더 내용 — 청구운임 · 적요 · 다른 회사 · 다른 기사 오더는 안 넘긴다, 운임은 꺼져 있으면 안 넘긴다
const db2 = fakeDb();
const r2 = await P.runPhoneAgentTest({ db: db2, auth, data: { ...base, text: "상차지 주소 좀 불러 주세요", history: [{ role: "ai", text: "무엇을 도와드릴까요?" }] },
  makeAnthropic: fakeAi({ reply: "경기 평택시 포승읍 1이에요.", action: "talk", orderId: "o1", update: "none", staffNote: "", urgent: false }), FieldValue, now: NOW });
const sent = fakeAi.last.messages[0].content;
ok(r2.reply === "경기 평택시 포승읍 1이에요." && r2.orderId === "o1", "AI 대답 · 가리킨 오더를 돌려준다");
ok(/포승읍/.test(sent) && /010-1111-2222/.test(sent), "상하차 주소 · 담당자 번호를 넘긴다");
ok(!/450000/.test(sent) && !/거래처 단가 비밀/.test(sent), "청구운임 · 적요는 넘기지 않는다");
ok(!/남의 오더/.test(sent) && !/다른 기사/.test(sent) && !/취소건/.test(sent), "다른 운송사 · 다른 기사 · 취소 오더는 넘기지 않는다");
ok(!/380000/.test(sent) && /운임 공개 꺼짐/.test(sent), "운임 공개가 꺼져 있으면 기사운임도 넘기지 않는다");
ok(fakeAi.last.model === "claude-haiku-5-5" && fakeAi.last.output_config?.format?.type === "json_schema", "Haiku · JSON 형식으로 부른다");
ok(db2.writes.some((w) => w.name === "phoneAgentLogs" && w.id === "테스트운송사__testcall01"), "통화 기록을 회사별로 남긴다");

// ④ 운임 공개 켬
await P.runPhoneAgentTest({ db: fakeDb({ settings: { allowFare: true } }), auth, data: { ...base, text: "운임 얼마예요" }, makeAnthropic: fakeAi({ reply: "38만 원이에요.", action: "talk", orderId: "o1", update: "none", staffNote: "", urgent: false }), FieldValue, now: NOW });
ok(/380000/.test(fakeAi.last.messages[0].content) && !/450000/.test(fakeAi.last.messages[0].content), "운임 공개를 켜면 기사운임만 넘긴다");

// ③ 등록 안 된 번호
const r3 = await P.runPhoneAgentTest({ db: fakeDb(), auth, data: { ...base, callerPhone: "010-0000-0000", text: "상차지 어디예요" },
  makeAnthropic: fakeAi({ reply: "성함과 용건을 말씀해 주시면 연결해 드릴게요.", action: "transfer", orderId: "o1", update: "상차완료", staffNote: "모르는 번호", urgent: false }), FieldValue, now: NOW });
ok(!r3.caller.known && /등록되지 않은 번호/.test(fakeAi.last.messages[0].content) && !/평택 한결/.test(fakeAi.last.messages[0].content), "등록 안 된 번호면 오더를 넘기지 않는다");
ok(r3.orderId === "" && r3.update === "none" && r3.action === "transfer", "등록 안 된 번호는 오더를 가리키거나 바꿀 수 없다");

// ⑤ 상태 변경
const done = { reply: "상차 완료로 처리했어요.", action: "talk", orderId: "o1", update: "상차완료", staffNote: "", urgent: false };
const db5 = fakeDb();
const r5 = await P.runPhoneAgentTest({ db: db5, auth, data: { ...base, text: "상차 끝났어요" }, makeAnthropic: fakeAi(done), FieldValue, now: NOW });
ok(r5.update === "상차완료" && r5.applied === "" && !db5.writes.some((w) => w.name === "orders"), "[실제로 바꾸기]를 안 켜면 오더를 쓰지 않는다");
const db6 = fakeDb();
const r6 = await P.runPhoneAgentTest({ db: db6, auth, data: { ...base, text: "상차 끝났어요", applyUpdates: true }, makeAnthropic: fakeAi(done), FieldValue, now: NOW });
const w6 = db6.writes.find((w) => w.name === "orders");
ok(r6.applied === "상차완료" && w6?.id === "o1" && w6.patch.상차완료근거 === "AI전화" && w6.patch.상차완료일시 === "TS" && w6.patch.기사타임라인?.union?.[0]?.type === "상차완료", "켜면 기사 앱과 같은 칸에 상차완료를 남긴다");
const db7 = fakeDb({ settings: { allowStatus: false } });
const r7 = await P.runPhoneAgentTest({ db: db7, auth, data: { ...base, text: "상차 끝났어요", applyUpdates: true }, makeAnthropic: fakeAi(done), FieldValue, now: NOW });
ok(r7.update === "none" && !db7.writes.some((w) => w.name === "orders"), "운송사가 완료 처리를 꺼 두면 쓰지 않는다");
const db8 = fakeDb();
const r8 = await P.runPhoneAgentTest({ db: db8, auth, data: { ...base, text: "상차 끝", applyUpdates: true }, makeAnthropic: fakeAi({ ...done, orderId: "o4" }), FieldValue, now: NOW });
ok(r8.update === "none" && !db8.writes.some((w) => w.name === "orders"), "다른 기사 오더는 바꾸지 않는다");

// 설정 · 시간
const s = P.normalizeSettings({ hours: "afterHours", officeStart: "9시", officeDays: [1, 2, 9], allowStatus: undefined, greeting: "  안녕  " });
ok(s.officeStart === "09:00" && s.officeDays.join() === "1,2" && s.allowStatus === true && s.allowFare === false && s.greeting === "안녕", "설정 값을 안전하게 맞춘다");
ok(P.aiAnswersNow(P.normalizeSettings({ hours: "afterHours", officeDays: [2] }), NOW) === false, "업무시간 외에만이면 업무시간(화 14시)엔 AI가 안 받는다");
ok(P.aiAnswersNow(P.normalizeSettings({ hours: "afterHours", officeDays: [2] }), NOW + 6 * 3600e3) === true, "업무시간이 끝나면 AI가 받는다");
ok(P.phoneDigits("+82 10-1234-5678") === "01012345678", "국가번호를 0으로 바꾼다");

// ════ 2단계: 실제 회선 웹훅 ════
function lineDb({ token = "abcdefghijklmnop1234", settings = { enabled: true, lineNumber: "070-1111-2222", transferPhone: "031-123-4567" } } = {}) {
  const store = { adminSecrets: { phoneAgentLine: token ? { authToken: token, publicUrl: "https://x.test/phoneAgentVoice" } : null }, phoneAgentLogs: {}, phoneAgentSettings: { 테스트운송사: settings } };
  const base = fakeDb();
  const where = (rows, f, op, v) => rows.filter((r) => (op === "==" ? r[f] === v : op === ">=" ? r[f] >= v : r[f] <= v));
  const q = (rows) => ({ where: (f, op, v) => q(where(rows, f, op, v)), limit: () => q(rows), get: async () => ({ docs: rows.map((r) => ({ id: r._id, data: () => ({ ...r }) })) }) });
  return {
    store, writes: base.writes, runTransaction: base.runTransaction,
    collection: (name) => {
      if (!store[name]) return base.collection(name);
      return {
        ...q(Object.entries(store[name]).filter(([, v]) => v).map(([k, v]) => ({ _id: k, ...v }))),
        doc: (id) => ({
          get: async () => ({ exists: !!store[name][id], data: () => store[name][id] }),
          set: async (patch) => {
            const cur = store[name][id] || {};
            const next = { ...cur };
            Object.entries(patch).forEach(([k, v]) => { next[k] = v?.union ? [...(cur[k] || []), ...v.union] : v?.inc ? (cur[k] || 0) + v.inc : v; });
            store[name][id] = next;
          },
          delete: async () => { store[name][id] = null; },
        }),
      };
    },
  };
}
const URL_ = "https://x.test/phoneAgentVoice";
const hook = async (db, params, { ai = {}, token = "abcdefghijklmnop1234", sig } = {}) => P.handleVoiceWebhook({ db, FieldValue, now: NOW, makeAnthropic: fakeAi(ai),
  req: { url: "https://wrong.host/", params, signature: sig ?? P.twilioSignature(token, URL_, params) } });
const call = { CallSid: "CA123", From: "+821012345678", To: "+827011112222" };

const L0 = lineDb({ token: "" });
ok((await hook(L0, call)).status === 403, "회선 키가 없으면 아무 요청도 받지 않는다");
const L1 = lineDb();
ok((await hook(L1, call, { sig: "bad" })).status === 403, "서명이 틀리면 거절한다");
const g1 = await hook(L1, call);
ok(g1.status === 200 && /<Gather input="speech" language="ko-KR"/.test(g1.body) && /김기사 기사님/.test(g1.body) && /action="https:\/\/x.test\/phoneAgentVoice"/.test(g1.body), "첫 전화는 인사 + 말 듣기(설정된 공개 주소로 서명 확인)");
ok(!!L1.store.phoneAgentLogs["테스트운송사__CA123"], "실제 통화도 회사별 기록을 남긴다");
const t1 = await hook(L1, { ...call, SpeechResult: "상차 끝났어요" }, { ai: { reply: "상차 완료로 처리했어요.", action: "talk", orderId: "o1", update: "상차완료", staffNote: "", urgent: false } });
ok(/상차 완료로 처리했어요/.test(t1.body) && L1.writes.some((w) => w.name === "orders" && w.id === "o1"), "실제 회선은 상차완료를 바로 쓴다");
ok(/김기사|상차 끝났어요/.test(fakeAi.last.messages[0].content) && /무엇을 도와드릴까요/.test(fakeAi.last.messages[0].content), "앞 대화(인사)를 기록에서 읽어 AI에 넘긴다");
const t2 = await hook(L1, { ...call, SpeechResult: "사고 났어요" }, { ai: { reply: "바로 연결해 드릴게요.", action: "transfer", orderId: "o1", update: "none", staffNote: "사고", urgent: true } });
ok(/<Dial timeout="25">\+82311234567<\/Dial>/.test(t2.body) && L1.store.phoneAgentLogs["테스트운송사__CA123"].urgent === true, "직원 연결은 국제번호로 Dial · 긴급 표시");
const s1 = await hook(L1, { ...call });
const s2 = await hook(L1, { ...call });
const s3 = await hook(L1, { ...call });
ok(/잘 안 들려요/.test(s1.body) && /잘 안 들려요/.test(s2.body) && /<Dial/.test(s3.body), "말이 안 들리면 두 번 다시 묻고 그다음 직원 연결");
const u1 = await hook(L1, { ...call, CallSid: "CA999", To: "+827099999999" });
ok(/연결할 수 없는 번호/.test(u1.body) && /<Hangup\/>/.test(u1.body), "운송사에 없는 번호로 온 전화는 정중히 끊는다");
const off = lineDb({ settings: { enabled: false, lineNumber: "070-1111-2222" } });
ok(/연결할 수 없는 번호/.test((await hook(off, call)).body), "[실제 전화 받기]를 끈 운송사는 받지 않는다");
const office = lineDb({ settings: { enabled: true, lineNumber: "070-1111-2222", transferPhone: "031-123-4567", hours: "afterHours", officeDays: [2] } });
const o1 = await hook(office, call);
ok(/<Dial/.test(o1.body) && !/<Gather/.test(o1.body), "업무시간 외에만 받는 운송사는 업무시간에 바로 직원 연결");
const L2 = lineDb();
await hook(L2, call);
const x1 = await hook(L2, { ...call, SpeechResult: "x" }, { ai: { reply: "A & B <C>", action: "talk", orderId: "", update: "none", staffNote: "", urgent: false } });
ok(/A &amp; B &lt;C&gt;/.test(x1.body), "대답 글자를 XML에 안전하게 넣는다");
const L3 = lineDb({ settings: { enabled: true, lineNumber: "070-1111-2222" } });
await hook(L3, call);
const n1 = await hook(L3, { ...call, SpeechResult: "직원 바꿔 주세요" }, { ai: { reply: "연결해 드릴게요.", action: "transfer", orderId: "", update: "none", staffNote: "", urgent: false } });
ok(!/<Dial/.test(n1.body) && /다시 연락드릴게요/.test(n1.body) && /<Hangup\/>/.test(n1.body), "연결 번호가 없으면 끊고 다시 연락드린다고 안내");

if (fails) { console.error(`phoneAgent: ${fails}개 실패`); process.exit(1); }
console.log("phoneAgent: 모두 통과");
