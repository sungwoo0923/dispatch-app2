// ======================= src/smsSend.js =======================
// 💬 2026-11-10 PC 문자 보내기 — 회사 설정(회사정보 › 문자 보내기)에 따라
//   · phone(휴대폰과 연결)  지금처럼 sms: 주소 → PC에 연결된 휴대폰이 보낸다(무료 · 기사님께 내 휴대폰 번호로)
//   · popbill(로지스웹 문자) 서버(smsSend)가 팝빌로 로지스웹 대표번호에서 보낸다 · 맨 앞에 [회사명] · 📨 2026-11-30 무료(로지스웹 부담)
//   · auto(자동)            팝빌이 연결돼 있으면 로지스웹 문자로, 아니면 휴대폰과 연결로
//   · qr(QR로 내 폰에서)     📱 2026-11-18 PC에 QR → 업무폰 카메라로 찍으면 문자 앱이 내용까지 채워 열린다(설치 없음 · 무료)
//  '휴대폰과 연결' · 'QR로 내 폰에서'는 보낼 때마다 고른다(지난번 고른 것을 이 PC에 기억해 먼저 골라 둔다 — Enter면 그대로)
//  모바일 앱은 휴대폰에서 바로 보내므로 지금처럼 sms: 를 쓴다(이 파일은 PC 화면만).
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "./firebase";
import { pdCall } from "./publicDataMain";
import { kpConfirm, kpAlert } from "./kpDialog";

const digits = (v) => String(v ?? "").replace(/[^\d]/g, "");
export const SMS_MODES = [
  ["phone", "휴대폰과 연결", "PC에 연결된 휴대폰으로 · 무료"],
  ["popbill", "로지스웹 문자", "로지스웹 대표번호로 · 맨 앞에 [회사명]이 붙어요 · 무료"],
  ["qr", "QR로 내 폰에서", "PC에 뜬 QR을 업무폰 카메라로 찍어 내 번호로 · 무료(보낼 때 처음에 QR이 골라져 있음)"],
  ["auto", "자동", "로지스웹 문자가 되면 그걸로, 안 되면 휴대폰과 연결"],
];
// 이 PC에서 '휴대폰으로' 보낼 때 쓰는 길 — "phone"(휴대폰과 연결) · "qr"(QR로 내 폰에서) · ""(아직 안 고름)
const PC_WAY_KEY = "kpSmsPcWay";
export const getPcSmsWay = () => { try { const v = localStorage.getItem(PC_WAY_KEY) || ""; return v === "phone" || v === "qr" ? v : ""; } catch { return ""; } };
export const setPcSmsWay = (v) => { try { if (v === "phone" || v === "qr") localStorage.setItem(PC_WAY_KEY, v); else localStorage.removeItem(PC_WAY_KEY); } catch { /* 무시 */ } };
export const smsBytes = (s) => [...String(s || "")].reduce((a, ch) => a + (ch.charCodeAt(0) > 127 ? 2 : 1), 0);

// 회사 설정 구독(한 번만) — popbillSettings/{회사}.sms
let _co = ""; let _unsub = null; let _set = { mode: "phone" };
export function watchSmsSettings(co) {
  const c = String(co || "").trim();
  if (!c || c === _co) return;
  _co = c; if (_unsub) _unsub();
  try {
    _unsub = onSnapshot(doc(db, "popbillSettings", c), (s) => {
      const d = s.exists() ? s.data() || {} : {};
      const m = d.sms?.mode;
      _set = { mode: ["phone", "popbill", "auto", "qr"].includes(m) ? m : "phone" };
    }, () => {});
  } catch { /* 무시 */ }
}
export const smsSettingsNow = () => _set;

const openSms = (phones, body) => { window.location.href = `sms:${phones.join(",")}?body=${encodeURIComponent(body || "")}`; };
// 휴대폰으로 보내기 — 보낼 때마다 '휴대폰과 연결 / QR로 내 폰에서'를 고른다(이 PC가 지난번 고른 것이 먼저 · 처음엔 회사 설정)
async function openPhone(list, body, companyMode) {
  // 🛠 2026-12-03 문자 창 파일을 잠깐 못 받으면 한 번 더 받고, 그래도 안 되면 휴대폰 문자 앱으로 바로 연다
  let M = null;
  for (let i = 0; i < 2 && !M?.chooseSmsWay; i++) { try { M = await import("./SmsQrModal"); } catch { await new Promise((r) => setTimeout(r, 800)); } }
  if (!M?.chooseSmsWay) { openSms(list.map((x) => x.phone), body); return "phone"; }
  const { chooseSmsWay, openSmsQr } = M;
  const way = await chooseSmsWay(list, getPcSmsWay() || (companyMode === "qr" ? "qr" : "phone"));
  if (!way) return "cancel";
  setPcSmsWay(way);
  if (way === "qr") {
    const r = await openSmsQr(list, body);
    if (r === "phone") { setPcSmsWay("phone"); openSms(list.map((x) => x.phone), body); }
    return "phone";
  }
  openSms(list.map((x) => x.phone), body);
  return "phone";
}

/**
 * 문자 보내기 — phones: 번호 배열(또는 { phone, name } 배열) · body: 내용
 * @returns {Promise<"phone"|"sent"|"partial"|"failed"|"cancel">}
 */
const myCompany = () => { try { return localStorage.getItem("loginCompany") || localStorage.getItem("userCompany") || ""; } catch { return ""; } };
export async function sendText({ company, phones, body, title = "문자 보내기" }) {
  watchSmsSettings(company || myCompany());
  const list = [];
  const seen = new Set();
  (phones || []).forEach((p) => { const o = typeof p === "object" ? p : { phone: p }; const n = digits(o.phone); if (n && !seen.has(n)) { seen.add(n); list.push({ phone: n, name: o.name || "" }); } });
  if (!list.length) { await kpAlert("전화번호가 없습니다."); return "cancel"; }
  const mode = _set.mode;
  if (mode === "phone" || mode === "qr") return openPhone(list, body, mode);
  const co = String(company || myCompany() || "").trim();
  // 💬 2026-12-01 사용자 요청 — 바로 보내지 않고 미리보기 창에서 받는 사람 화면(맨 앞 [회사명] 포함)을 보고 고친 뒤 보낸다
  const { openSmsPreview } = await import("./SmsPreviewModal");
  const edited = await openSmsPreview({ list, body, company: co, title });
  if (edited == null) return "cancel";
  body = edited;
  let r = null;
  try { r = await pdCall("smsSend", { to: list, content: body }, 120000); } catch (e) {
    if (mode === "auto") return openPhone(list, body, mode);
    await kpAlert(`문자를 보내지 못했어요\n${e?.message || e}`); return "failed";
  }
  if (r?.status === "off") {
    if (mode === "auto") return openPhone(list, body, mode);
    await kpAlert(`${r.reason || "팝빌 연결 전이에요"}\n회사정보 › 문자 보내기에서 '휴대폰과 연결'로 바꾸면 지금처럼 보낼 수 있어요.`); return "failed";
  }
  if (r?.status === "sent") await kpAlert(`${r.sent}명에게 보냈습니다`, { title: "문자 보냄" });
  else {
    const errs = (r?.items || []).filter((x) => !x.ok);
    // 💬 2026-12-01 팝빌이 이 연동 아이디에 문자 상품을 아직 안 열어 줬을 때(테스트 · 운영 따로) — 무엇을 하면 되는지 알려 준다
    const notOpen = errs.some((x) => /사용이 불가능한 API 상품/.test(String(x.error || "")));
    await kpAlert(`${r?.sent || 0}명 보냄 · ${r?.failed || 0}명 실패\n${errs.slice(0, 5).map((x) => `${x.to} ${x.error}`).join("\n")}${notOpen ? "\n\n팝빌 설정이 아직 끝나지 않았어요. 로지스웹 관리자에게 알려 주세요(팝빌 › 문자 › 발신번호 등록 · 문자 API 사용 신청 확인)." : ""}`, { title: "문자 결과" });
  }
  return r?.status || "failed";
}

// 이번 달 사용량(회사정보 화면) — 📨 2026-11-30 무료라 단가는 없다
export const smsInfo = (month) => pdCall("smsInfo", month ? { month } : {}, 30000);
