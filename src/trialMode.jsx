// ======================= src/trialMode.jsx =======================
// 🧪 2026-11-30 고객(체험) 계정 — 화면 쪽(서버는 functions/trialSandbox.js)
//  · 최고관리자가 가입 심사에서 [고객(체험)으로 승인] → users.trial = true · companyPlans.trial = true · 역할 통합관리자 + 마스터
//  · 로그인하면 trialBegin(지난 체험이 안 지워졌으면 먼저 지움) · 로그아웃하면 trialEnd(그 운송사 데이터 전부 지움)
//  · 체험 중에는 화면 맨 위에 노란 띠 — "입력한 내용은 가짜 데이터로 보고, 로그아웃하면 모두 지워져요"
import React from "react";
import { auth, db, FUNCTIONS_BASE } from "./firebase";
import { doc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { modulesToFeatures, BIZ_KEYS } from "./bizModules";

import { FlaskConical } from "lucide-react";
export const TRIAL_ROLE_LABEL = "고객(체험)";
export const isTrialUser = (u) => u?.trial === true;

async function call(action, extra = {}, { keepalive = false } = {}) {
  const token = await auth.currentUser?.getIdToken().catch(() => "");
  if (!token) return { error: "로그인이 필요해요." };
  const r = await fetch(`${FUNCTIONS_BASE}/trialSandbox`, {
    method: "POST", keepalive,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, ...extra }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "잠시 뒤 다시 해 주세요.");
  return j;
}
export const trialBegin = () => call("begin");
// 로그아웃 — 창을 닫아도 요청이 끝까지 가게 keepalive(서버는 응답과 상관없이 끝까지 지운다)
export const trialEnd = () => call("end", {}, { keepalive: true });
// 로그아웃 버튼에서 signOut 바로 앞에 부른다 — 체험 계정이면 정리 요청을 보내 두고(응답은 안 기다림) 바로 돌아온다
let trialOn = false;
export async function trialEndOnLogout() {
  if (!trialOn) return;
  trialOn = false;
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return;
    fetch(`${FUNCTIONS_BASE}/trialSandbox`, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: "end" }) }).catch(() => {});
  } catch { /* 무시 — 다음 로그인 때 정리된다 */ }
}
// 최고관리자 — 그 체험 운송사를 지금 비우기
export const trialWipeCompany = (company) => call("end", { company });

// 최고관리자: 가입 신청(신규)을 고객(체험)으로 승인할 때 같이 쓰는 값
export async function markTrialCompany(company, uid) {
  const co = String(company || "").trim();
  if (!co) return;
  // 모든 메뉴가 열리게 — 가장 높은 요금제(프로) + 업무 영역 4개(내륙 · 컨테이너 · 해상 · 항공)
  await setDoc(doc(db, "companyFeatures", co), { companyName: co, ...modulesToFeatures(BIZ_KEYS), updatedAt: Date.now(), updatedBy: auth.currentUser?.email || "" }, { merge: true }).catch(() => {});
  await setDoc(doc(db, "companyPlans", co), { planId: "pro", trial: true, trialSince: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), updatedAt: serverTimestamp() }, { merge: true });
  if (uid) await updateDoc(doc(db, "users", uid), { trial: true, role: "allMgr", isMaster: true });
}
// 최고관리자: 정식 전환 — 이후 데이터는 지우지 않는다
export async function endTrialCompany(company, uids = []) {
  const co = String(company || "").trim();
  if (!co) return;
  await setDoc(doc(db, "companyPlans", co), { trial: false, trialEndedAt: serverTimestamp() }, { merge: true });
  for (const uid of uids) await updateDoc(doc(db, "users", uid), { trial: false }).catch(() => {});
}

// 화면 맨 위 노란 띠 + 로그인 때 정리
export function TrialBanner({ user, me, compact = false }) {
  const [state, setState] = React.useState("idle"); // idle | cleaning | ready | error
  const on = isTrialUser(me);
  React.useEffect(() => {
    trialOn = on;
    if (!on || !user?.uid) return;
    let alive = true;
    setState("cleaning");
    trialBegin().then(() => alive && setState("ready")).catch(() => alive && setState("error"));
    return () => { alive = false; };
  }, [on, user?.uid]);
  if (!on) return null;
  return (
    <>
      <div className={`w-full bg-[#FFE08A] text-[#5A3D00] font-bold text-center ${compact ? "text-[11.5px] px-3 py-1.5" : "text-[12.5px] px-4 py-1.5"}`} style={{ position: "relative", zIndex: 60 }}>
        <FlaskConical size={14} strokeWidth={2.2} className="inline-block align-[-2px] mr-1 shrink-0" />체험 계정이에요 — 메뉴와 기능을 마음껏 써 보세요. 입력한 내용은 연습용이라 <b>로그아웃하면 모두 지워져요.</b> 문자 · 메일 · 세금계산서는 실제로 보내지지 않아요.
      </div>
      {state === "cleaning" && (
        <div className="fixed inset-0 z-[100060] bg-[#0B1428]/60 flex items-center justify-center">
          <div className="rounded-2xl bg-white px-6 py-5 text-center shadow-2xl">
            <div className="text-[15px] font-black text-[#0F1A30]">체험 화면을 준비하고 있어요</div>
            <div className="text-[12.5px] text-[#5B6B85] mt-1">지난번에 써 본 내용을 정리하는 중이에요. 잠시만 기다려 주세요.</div>
          </div>
        </div>
      )}
    </>
  );
}
