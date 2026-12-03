// ======================= src/App.jsx =======================

import BlankScreenGuard from "./BlankScreenGuard"; // 🧯 2026-11-16 빈 화면 지킴이
import React, { useState, useEffect, useRef } from "react";
import { lazyRetry } from "./lazyRetry"; // 🛠 2026-11-18 새 버전 배포 뒤 화면 파일을 못 받으면 오류 화면 대신 새로 열기
import { setTenant, setTenantRole, setServerFilter, setPreviewMode, isPreviewMode } from "./fsTenant";
import { ensureDriverLinkSig } from "./driverLinkSig"; // 🔒 2026-11-23 기사 업로드 링크 회사 서명
import { purgeOnSignOut, noteSignedInUid } from "./sessionPurge"; // 🔒 2026-11-07 계정 바꿀 때 앞 사람(다른 회사) 데이터 정리
import { setUsageMeter } from "./usageMeter"; // 💰 2026-11-04 회사별 서버 사용량 표본
import { setPreviewPlan } from "./plans";
import { installEscClose, installAlertShim } from "./kpDialog";
installEscClose();
installAlertShim(); // 브라우저 기본 알림창 대신 프로그램 디자인 알림창
import { safeLocalSet } from "./safeStorage";
import UpdateBanner from "./UpdateBanner";
import VersionCheck from "./VersionCheck";
import { syncReleaseChannel, targetVersion, CUR_BUILD, registerBuild, enforcePin } from "./releaseGate";
import { hardReloadForUpdate } from "./UpdateBanner";
import TextOverrideLayer from "./TextOverrideLayer"; // ⭐ 2026-11-06 문구 편집 모드(최고관리자) — 모든 화면의 글자 덮어쓰기
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { publishCompany, backfillPublicCompanies } from "./publicCompanies";
import { auth, db, DEFAULT_COMPANY, masterCompanyOf, IS_MOBILE_PREVIEW, FUNCTIONS_BASE } from "./firebase";
import { createClaimsSync, fetchCaller } from "./claimsSync";
// 🎫 2026-11-08 로그인 토큰 권한 — users/{uid}.claimsAt 이 바뀌면 토큰을 새로 받는다(역할·승인 변경이 다시 로그인 없이 바로 적용 · src/claimsSync.js)
const claimsSync = createClaimsSync({ getUser: () => auth.currentUser, call: fetchCaller(FUNCTIONS_BASE, () => auth.currentUser) });
import { ContractEndedScreen, useContractStatusFor } from "./companyContract"; // ⭐ 2026-11-06 계약종료 — 회사 전체 접속 차단 화면
import { setBlindViewerRole } from "./blind";
import {
  checkLoginSession, replaceAndCreate, watchMySession, startHeartbeat, installEndOnSignOut, createSession,
  KIND_LABEL, END_REASON_LABEL, sessionLastMs, timeAgo,
} from "./loginSessions";
import { LoginManagerModal } from "./LoginManager";
import { AdminLoginGate, isAdminGatePassed, adminAuthTime, ADMIN_GATE_EVENT } from "./AdminGate";
import { UserLoginGate, MfaAskModal, mfaAskState, mfaCall } from "./UserSecurity";
const ManualHost = lazyRetry(() => import("./WorkManual").then((m) => ({ default: m.ManualHost }))); // 📘 2026-11-14 업무 매뉴얼 · 회계용어 창(PC · 모바일 어디서든 이벤트로)
import { DRIVER_BUSY_EVENT, isDriverBusy } from "./driver/driverLoginErrors"; // ⭐ 2026-11-05 기사 로그인 확인 중 표시
import { initDriverAppContext, markDriverAppOnlyKick } from "./driver/driverAppContext"; // ⭐ 2026-11-08 기사앱(APK·홈 화면 기사앱)은 기사 계정만
// ⭐ 2026-11-08 기사앱 안인지 — 안드로이드 APK 또는 기사 화면에서 "홈 화면에 추가"한 기사앱(실행 중 standalone). 열릴 때 한 번 정한다
const DRIVER_APP = !IS_MOBILE_PREVIEW && initDriverAppContext();
import { doc, onSnapshot, addDoc, collection, serverTimestamp, query, orderBy, limit, getDocs, getDoc, deleteDoc, where, Timestamp } from "firebase/firestore";
import { accessLogCutoffMs } from "./accessLogRetention";

// 역할별 대형 화면은 지연 로딩(code-splitting)한다 — 이전에는 전부 하나의 번들로
// 즉시 로드되어, 로그인 화면 하나만 보려 해도 운송사/화주사/모바일 프로그램 전체
// 코드를 다운로드/파싱해야 했다(초기 접속 로딩이 느린 주된 원인).
const ShipperApp = lazyRetry(() => import("./shipper/ShipperApp"));
const DispatchApp = lazyRetry(() => import("./DispatchApp"));
const MobileApp = lazyRetry(() => import("./mobile/MobileApp"));
const ShipperMobileApp = lazyRetry(() => import("./mobile/ShipperMobileApp"));

// ⭐ 로딩 속도 개선 — 운송사 프로그램 본체(PC: DispatchApp, 폰: MobileApp)는 로그인
// 확인(Firebase 인증 + 사용자 문서 조회)이 다 끝난 "뒤에야" 다운로드를 시작해서,
// 두 대기 시간이 그대로 더해졌다. 첫 화면을 여는 순간 바로 미리 받기 시작해 겹치게 한다.
(function prefetchMainApp() {
  try {
    if (typeof window === "undefined" || (window.Capacitor?.isNativePlatform?.() && !/LogisWebStaff/.test(navigator.userAgent || "")) || initDriverAppContext()) return;
    const p = window.location.pathname;
    if (!(p === "/" || p.startsWith("/app") || p === "/login" || p === "/transport-login")) return;
    const ua = navigator.userAgent.toLowerCase();
    const phone = /iphone|ipod|android(?!.*tablet)/.test(ua) || window.innerWidth < 768;
    // ⭐ 2026-11-02 속도 — 삼항식 하나로 쓰면 빌드 도구(vite)가 두 쪽의 미리받기 목록을 합쳐서, 휴대폰에서도
    //  PC 프로그램 전체(약 5MB)를 같이 받고 있었다. if/else로 나눠 각자 필요한 파일만 받게 한다.
    if (phone) import("./mobile/MobileApp").catch(() => {});
    else import("./DispatchApp").catch(() => {});
  } catch { /* 미리받기 실패는 무시 — 원래대로 필요할 때 받는다 */ }
})();

// ⭐ 로딩 속도 개선 — 기사앱/회원가입/업로드 페이지 등은 운송사 PC 사용자가 거의
// 열지 않는 화면인데, 첫 번들에 같이 들어 있어서(약 600KB, html2canvas 포함) 프로그램을
// 열 때마다 다운로드/해석 시간이 늘었다. 필요할 때만 불러오도록 지연 로딩으로 바꾼다.
const DriverHome = lazyRetry(() => import("./driver/DriverHome"));
const DriverLogin = lazyRetry(() => import("./driver/DriverLogin"));
import DriverPcGate from "./driver/DriverPcGate";
import DriverViewAs, { readViewAs } from "./driver/DriverViewAs"; // 👀 2026-11-22 관리자 "기사 화면 보기"(보기 전용) // 🖥 2026-11-10 기사 로그인 · 가입은 휴대폰에서만
const DriverRegister = lazyRetry(() => import("./driver/DriverRegister"));

import Login from "./Login";
import KpLogoMark, { KP_MARK_CSS } from "./KpLogoMark";
import { LogisWordmark } from "./brand";
import TransportLogin from "./TransportLogin";
const Signup = lazyRetry(() => import("./Signup"));
import ShipperLogin from "./shipper/ShipperLogin";
const ShipperSignup = lazyRetry(() => import("./shipper/ShipperSignup"));
const ShipperPending = lazyRetry(() => import("./shipper/ShipperPending"));

import NoAccess from "./NoAccess";
import { securityLoginPing } from "./securityWatch"; // 🛡 2026-11-09 이상 접속 알림
import { effectiveUser, multiStateOf, setMultiState } from "./multiCompany"; // 🏢 2026-11-24 여러 회사 오가기
import { CompanySwitchedToast } from "./MultiCompanySwitch";
import ForceUpdateHost from "./ForceUpdateHost"; // ⏱ 2026-11-24 강제 업데이트 예약 — 화면 위 가운데 안내 + 남은 시간
const UploadPage = lazyRetry(() => import("./UploadPage"));
const DriverSearchPage = lazyRetry(() => import("./DriverSearchPage"));
const ShortLinkRedirect = lazyRetry(() => import("./ShortLinkRedirect"));
const SmsRelayPage = lazyRetry(() => import("./SmsRelayPage")); // 📱 2026-11-18 QR로 내 폰에서 문자 보내기(/t/{코드})
const StandardFare = lazyRetry(() => import("./StandardFare"));
const ChangePassword = lazyRetry(() => import("./ChangePassword"));
const PlatformCenter = lazyRetry(() => import("./PlatformCenter"));
const AdminPreview = lazyRetry(() => import("./adminCenter/AdminPreview")); // 🛰 2026-11-18 관리자센터 화면 점검(개발 서버 전용)
const EntryChooser = lazyRetry(() => import("./PlatformCenter").then((m) => ({ default: m.EntryChooser })));
const ContractSign = lazyRetry(() => import("./ContractSign"));
const DriverGuidePage = lazyRetry(() => import("./DriverAppGuide")); // ⭐ 2026-11-06 기사앱 안내 공개 페이지(/driver-guide)

// ⭐ 관리자 겸 개발자 계정 — 배차/화주/모바일 등 프로그램 어디서든, users 문서
// 상태(role 필드 오타, 퇴사 처리, 문서 자체가 없는 경우 등)와 무관하게 무조건
// 최고관리자로 로그인되어야 한다는 요구사항. 아래 인증 리스너에서 이 이메일이면
// Firestore 데이터를 신뢰하지 않고 role/approved를 강제로 덮어쓴다.
const TOTAL_MASTER_EMAIL = "tjddnqkf@naver.com";

/* =======================================================================
   디바이스 감지
======================================================================= */
function isSmartPhone() {
  const ua = navigator.userAgent.toLowerCase();
  const isIpad =
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ||
    ua.includes("ipad");
  if (isIpad) return false;
  if (ua.includes("tablet")) return false;
  const isPhoneUA = /iphone|ipod|android(?!.*tablet)/.test(ua);
  const isSmallScreen = window.innerWidth < 768;
  return isPhoneUA || isSmallScreen;
}

// ★ 태블릿 감지 (iPad, Android 태블릿, 터치 지원 중간 사이즈)
// 폴더블 폰 등 안드로이드 폰은 제외 ("mobile" UA 포함)
function isTabletDevice() {
  const ua = navigator.userAgent.toLowerCase();
  // 폰 UA → 태블릿으로 취급하지 않음
  const isPhone = /iphone|ipod/.test(ua) || (ua.includes("android") && ua.includes("mobile"));
  if (isPhone) return false;
  const isIpad =
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ||
    ua.includes("ipad");
  const isAndroidTablet = ua.includes("android") && !ua.includes("mobile");
  const isMidScreen = window.innerWidth >= 768 && window.innerWidth <= 1366;
  const hasTouch = navigator.maxTouchPoints > 1;
  return isIpad || isAndroidTablet || (isMidScreen && hasTouch);
}

// 🔷 첫 화면(스플래시) — 네이비 배경, LogisWeb 마크 + 글자 로고(흰색·하늘색), 얇은 진행 막대
function KpSplash() {
  // ⭐ 2026-11-03 새 버전 받는 중이면 안내(index.html 첫 화면과 같은 문구) · 아니면 2.5초 넘게 걸릴 때만 "불러오는 중"
  const upd = typeof window !== "undefined" && window.__kpUpdating === true;
  const [slow, setSlow] = React.useState(false);
  React.useEffect(() => { const t = setTimeout(() => setSlow(true), 2500); return () => clearTimeout(t); }, []);
  const msg = upd ? ["최신 버전으로 업데이트 중입니다", "처음 한 번은 다소 시간이 걸릴 수 있습니다"] : slow ? ["불러오는 중입니다", "잠시만 기다려 주세요"] : null;
  return (
    <div data-kp-spot="splash" style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "radial-gradient(90% 60% at 50% 0%, #22396A 0%, #0F1A30 55%, #060D1C 100%)", userSelect: "none", WebkitUserSelect: "none", overflow: "hidden" }}>
      <style>{KP_MARK_CSS + `
        @keyframes kpSplashUp { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
        @keyframes kpSplashBar { 0% { transform: translateX(-100%) } 100% { transform: translateX(250%) } }
      `}</style>
      <div style={{ position: "absolute", left: "50%", top: "50%", width: 360, height: 360, transform: "translate(-50%,-58%)", borderRadius: "50%", background: "radial-gradient(circle, rgba(110,149,232,0.22), transparent 65%)" }} />
      <div style={{ position: "relative", filter: "drop-shadow(0 14px 30px rgba(0,0,0,0.45))" }}><KpLogoMark size={92} spot="splash" /></div>
      <div style={{ position: "relative", marginTop: 24, animation: "kpSplashUp .45s ease .15s both" }}><LogisWordmark height={20} tag spot="splash" /></div>
      <div style={{ position: "relative", marginTop: 28, width: 120, height: 2, borderRadius: 2, background: "rgba(255,255,255,0.08)", overflow: "hidden", animation: "kpSplashUp .45s ease .3s both" }}>
        <div style={{ width: "40%", height: "100%", borderRadius: 2, background: "linear-gradient(90deg, transparent, #CFE0FF, transparent)", animation: "kpSplashBar 1.1s ease-in-out infinite" }} />
      </div>
      <div style={{ position: "relative", marginTop: 18, minHeight: 34, textAlign: "center", color: "#CFE0FF", fontWeight: 800, fontSize: 13, letterSpacing: "-0.01em" }}>
        {msg && <>{msg[0]}<div style={{ marginTop: 4, color: "rgba(207,224,255,0.45)", fontSize: 11, fontWeight: 700 }}>{msg[1]}</div></>}
      </div>
    </div>
  );
}

// 최고관리자 진입 선택(탭/창 단위로 기억 — 새로 로그인하거나 창을 닫으면 다시 고른다)
const kpEntry = () => { try { return sessionStorage.getItem("kpEntry") || ""; } catch { return ""; } };

// ⭐ 버그수정 — 진입 선택값은 /app 화면을 그릴 "그 순간" 읽어야 한다. App 본문에서 읽으면
//  선택 화면에서 "배차 프로그램"을 눌러도 App이 다시 그려지지 않아 옛 값(선택 전)으로 판단해
//  선택 화면으로 되돌아갔다(새로고침해야 들어가짐).
// 👀 승인 전 둘러보기 — 가입 신청 후 승인 전까지 가입 때 고른 요금제의 메뉴로 프로그램을 미리 본다.
//  서버에는 아무것도 묻지 않고(빈 화면), 저장도 막는다. 나가면 새로고침으로 원래대로.
const PREVIEW_PLAN_NAME = { lite: "라이트", basic: "베이직", standard: "스탠다드", pro: "프로" };
function PreviewApp() {
  const qs = new URLSearchParams(window.location.search);
  const co = (qs.get("co") || "").trim() || "우리 회사";
  const plan = PREVIEW_PLAN_NAME[qs.get("plan")] ? qs.get("plan") : "standard";
  // 개발 중에만 — 부서 화면(경리 test · 인사 hrManager) 미리보기
  const pvRole = import.meta.env.DEV && ["totalMaster", "test", "hrManager", "hrAcct", "allMgr", "acctStaff", "hrStaff", "salesMgr", "salesStaff", "legalMgr", "legalStaff", "devMgr", "devStaff", "user", "viewer"].includes(qs.get("role")) ? qs.get("role") : "admin";
  const pvExec = import.meta.env.DEV && qs.get("role") === "exec";
  setPreviewMode(true); setPreviewPlan(plan); setTenant(co);
  try { window.__kpPreviewDemo = true; } catch { /* 무시 */ } // ⭐ 2026-11-06 모바일 미리보기 iframe이 진짜 로그인 계정을 받아가지 않게
  const fakeUser = React.useMemo(() => ({ uid: "preview", email: "preview@kp-flow.app", displayName: "둘러보기" }), []);
  const [toast, setToast] = React.useState(false);
  React.useEffect(() => {
    try { localStorage.setItem("userCompany", co); } catch { /* 무시 */ }
    const on = () => { setToast(true); setTimeout(() => setToast(false), 2600); };
    window.addEventListener("kp:previewBlocked", on);
    return () => window.removeEventListener("kp:previewBlocked", on);
  }, [co]);
  const exit = () => { try { localStorage.removeItem("userCompany"); } catch { /* 무시 */ } window.location.href = "/login"; };
  return (
    <>
      {isSmartPhone() ? <MobileApp role={pvRole} user={fakeUser} userCompany={co} forceExec={pvExec} /> : <DispatchApp role={pvRole} user={fakeUser} userCompany={co} forceExec={pvExec} />}
      <div className="fixed left-1/2 -translate-x-1/2 bottom-4 z-[2147483000] flex items-center gap-3 pl-4 pr-1.5 py-1.5 rounded-2xl text-white shadow-[0_12px_30px_rgba(11,20,40,0.35)] max-w-[calc(100vw-24px)]" style={{ background: "linear-gradient(120deg,#0B1428,#1B2B4B 70%,#2D4C82)" }}>
        <span className="text-[12.5px] font-bold whitespace-nowrap overflow-hidden text-ellipsis">둘러보기 · {co} · {PREVIEW_PLAN_NAME[plan]} 요금제 · 승인 전이라 저장되지 않습니다</span>
        <button type="button" onClick={exit} className="shrink-0 h-8 px-3 rounded-xl bg-white text-[#0B1428] text-[12.5px] font-black">나가기</button>
      </div>
      {toast && <div className="fixed left-1/2 -translate-x-1/2 bottom-20 z-[2147483000] px-4 py-2.5 rounded-xl bg-[#0B1428] text-white text-[13px] font-bold shadow-lg whitespace-nowrap">둘러보기에서는 저장되지 않습니다 · 승인 후 이용해 주세요</div>}
    </>
  );
}

function EntryGate({ children }) {
  // ⭐ 2026-11-06 모바일 미리보기 iframe은 고르는 화면 없이 바로(부모 창이 이미 배차 프로그램 안)
  return IS_MOBILE_PREVIEW || kpEntry() === "app" ? children : <Navigate to="/choose" replace />;
}

export default function App() {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null);
  // 🚦 2026-11-16 처음 쓰는 브라우저(이 PC에 배포 버전 기록 kpPin 이 없음)는 로그인 전 · 가입 중에도 최신 화면이 떴다
  //  (배포 버전 맞추기가 로그인 후 권한이 정해진 뒤에만 돌았다) → 앱을 열자마자 한 번 확인해서 배포 버전으로 맞춘다.
  //  관리자 브라우저(쿠키 kp_ch=latest)는 건너뛴다. 처음 쓰는 PC에서 관리자가 로그인하면 아래에서 최신으로 한 번 바꾼다.
  React.useEffect(() => {
    let t = setTimeout(function boot() {
      try { if (sessionStorage.getItem("transportValidating") === "true" || window.__kpGateInline) { t = setTimeout(boot, 1500); return; } } catch { /* 무시 */ }
      enforcePin().catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, []);
  // 🚦 2026-11-13 업데이트 배포 잠금 — 최고관리자 · 부관리자 브라우저는 항상 최신 화면(쿠키 kp_ch) · 그 밖은 배포한 버전(src/releaseGate.js)
  React.useEffect(() => {
    if (!role) return undefined;
    const admin = role === "totalMaster";
    const changed = syncReleaseChannel(admin);
    if (admin) registerBuild(); // 🚦 2026-11-14 이 빌드를 관리센터에서 "고를 수 있는 버전"으로 기록
    // 🛠 2026-11-14 새로고침은 로그인 · 보안 확인(2차 비밀번호 · 문자)이 다 끝난 뒤에만 —
    //  예전엔 2차 비밀번호를 넣는 도중에 "관리자는 최신 화면으로" 새로고침이 일어나 처음부터 다시 넣어야 했다(처음 쓰는 PC · 예전 화면이 남은 브라우저)
    let t = null; let stop = false;
    const busy = () => { try { return sessionStorage.getItem("transportValidating") === "true" || sessionStorage.getItem("skipLoginPopup") === "true" || !!window.__kpGateInline || !!document.querySelector("[data-admin-gate],[data-user-gate],[data-mfa-ask],[data-login-gate]"); } catch { return false; } };
    const go = () => {
      if (stop) return;
      if (busy()) { t = setTimeout(go, 1500); return; }
      if (!admin) { enforcePin().catch(() => {}); return; } // 가입자는 배포한 버전으로 맞춘다(새 화면을 먼저 받아 버린 경우)
      if (!changed) return;
      // 방금 관리자로 확인됐고 지금 화면이 예전(배포 버전)이면 최신 화면으로 한 번 바꾼다
      targetVersion().then((v) => { if (!stop && v?.build && CUR_BUILD && v.build > CUR_BUILD) hardReloadForUpdate(); }).catch(() => {});
    };
    t = setTimeout(go, 800);
    return () => { stop = true; clearTimeout(t); };
  }, [role]);
  const [loading, setLoading] = useState(true);
  const [approved, setApproved] = useState(false);
  const [userCompany, setUserCompany] = useState("");
  // ⭐ 2026-11-06 계약종료 — 이 계정이 속한 운송사(화주는 연동 운송사). companyPlans/{회사}.status == "ended"면 최고관리자·부관리자 외 모두 차단
  const [contractCo, setContractCo] = useState("");
  // ⭐ 2026-11-05 기사 로그인/가입 화면이 계정을 확인하는 동안(잠깐 로그인했다가 이름·회사가 다르면 다시 로그아웃) —
  //  예전엔 그 사이 users 문서가 먼저 도착해 /driver-home으로 넘겼다가 로그아웃되며 /driver-login이 새로 그려져
  //  실패 안내가 사라졌다("새로고침되고 아무 말 없이 로그인 화면"). 확인이 끝날 때까지 기사 화면 이동을 멈춘다.
  const [driverBusy, setDriverBusyState] = useState(() => isDriverBusy());
  useEffect(() => {
    const h = (e) => setDriverBusyState(!!e.detail);
    window.addEventListener(DRIVER_BUSY_EVENT, h);
    return () => window.removeEventListener(DRIVER_BUSY_EVENT, h);
  }, []);
  // ⭐ 2026-11-05 이 계정(uid)의 users 문서를 한 번이라도 받았는지 — 받기 전엔 /driver-home에서 로그인 화면으로 돌려보내지 않는다
  const [roleFor, setRoleFor] = useState(null);
  // ⭐ 2026-11-08 기사앱 안에서 기사 아닌 계정(직원·관리자·화주·임원 등)이 로그인돼 있으면 바로 로그아웃하고 기사 로그인 화면에 안내한다
  //  (새로 로그인한 경우·예전 로그인이 남아 있던 경우 모두. 기사 로그인 화면이 확인 중일 때는 그 화면이 직접 처리한다)
  useEffect(() => {
    if (!DRIVER_APP || !user || driverBusy || roleFor !== user.uid || role === "driver") return;
    markDriverAppOnlyKick();
    try { localStorage.removeItem("role"); localStorage.removeItem("uid"); } catch { /* 무시 */ }
    signOut(auth).catch(() => {});
  }, [user, role, roleFor, driverBusy]);
  // ⭐ 블라인드 오더 노출 판정용 — 렌더 중 바로 반영(하위 화면 첫 렌더 전에 알아야 함)
  setBlindViewerRole(role, user?.email);
  // 🗑 2026-11-07 자동 블라인드(블라인드 모드) 구독 삭제 — 관리자메뉴에서 블라인드 모드를 뺐다(오더별 블라인드 체크는 그대로)
  // ⭐ 로그인 선택 화면의 "최근 로그인" — 실제로 로그인에 성공한 계정 종류를 이 기기에 기억한다
  useEffect(() => {
    if (!user || !role) return;
    const kind = role === "driver" ? "driver" : role === "shipper" ? "shipper" : role === "cafeUser" ? null : "transport";
    if (kind) { try { localStorage.setItem("lastLoginRole", kind); } catch { /* 무시 */ } }
  }, [user, role]);
  // updateReady 팝업 제거됨 - UpdateBanner가 자동 처리
  const [splashDone, setSplashDone] = useState(false);
  const { ended: contractEnded, info: contractInfo } = useContractStatusFor(user && role !== "totalMaster" ? contractCo : "");

  // ⭐ 로그인 관리 — 같은 계정으로 PC 2대(또는 모바일 2대)가 동시에 로그인하지 못하게 한다(최고관리자 제외).
  //  sessionConflict: 같은 종류 기기가 이미 로그인 중 → "기존 로그인 끊고 로그인 / 취소" 선택창
  //  kickedReason: 이 기기가 다른 곳에서 끊김 → 로그아웃 후 안내창
  const [sessionConflict, setSessionConflict] = useState(null);
  const [sessionBusy, setSessionBusy] = useState(false);
  // 🛠 2026-11-24 끊긴 이유를 탭 저장소에도 둔다 — 로그아웃하면 기기 정리 후 새로 고쳐서(sessionPurge) 안내창이 뜨기도 전에 사라졌다(2분 동안 유지)
  const [kickedReason, setKickedReasonState] = useState(() => {
    try { const j = JSON.parse(sessionStorage.getItem("kpKickedReason") || "null"); if (j && j.reason && Date.now() - j.at < 120000) return j.reason; } catch { /* 무시 */ }
    return null;
  });
  const setKickedReason = (r) => {
    try { if (r) sessionStorage.setItem("kpKickedReason", JSON.stringify({ reason: r, at: Date.now() })); else sessionStorage.removeItem("kpKickedReason"); } catch { /* 무시 */ }
    setKickedReasonState(r || null);
  };
  const sessionGateRef = useRef({ uid: null, stop: null });
  // ⭐ 2026-11-06 모바일 미리보기 iframe은 로그인 세션을 따로 기록·감시하지 않는다(부모 창 세션을 끝내거나 중복 로그인으로 보지 않게)
  useEffect(() => { if (!IS_MOBILE_PREVIEW) installEndOnSignOut(); }, []);
  const startSessionWatch = (id, info) => {
    if (info) sessionGateRef.current.info = info;
    const unwatch = watchMySession(id, (reason) => {
      // ⭐ 2026-11-01 내가 직접 로그아웃한 경우(logout)는 "끊겼습니다" 안내·재로그아웃을 하지 않는다
      if (reason === "logout") return;
      setKickedReason(reason);
      signOut(auth).catch(() => {});
    });
    // 🛠 2026-11-23 세션 문서가 사라져 활동 기록이 안 되면 새 세션을 만들어 이어서 기록(관리센터 접속 표시가 끊기지 않게)
    const stopBeat = startHeartbeat(id, {
      onLost: async () => {
        const u = auth.currentUser;
        if (!u || sessionGateRef.current.uid !== u.uid) return;
        try {
          sessionGateRef.current.stop?.();
          const nid = await createSession(u, sessionGateRef.current.info || { role });
          startSessionWatch(nid);
        } catch (e) { console.warn("로그인 세션 다시 만들기 실패:", e?.message || e); }
      },
    });
    sessionGateRef.current.stop = () => { unwatch(); stopBeat(); };
  };
  useEffect(() => {
    if (IS_MOBILE_PREVIEW) return;
    // ⭐ 2026-11-08 기사앱 안에서 기사 아닌 계정은 곧바로 로그아웃시키므로 로그인 세션을 기록·확인하지 않는다(중복 로그인 창이 뜨지 않게)
    if (DRIVER_APP && user && role !== "driver") return;
    if (!user || !role || role === "cafeUser") {
      if (!user) {
        sessionGateRef.current.stop?.();
        sessionGateRef.current = { uid: null, stop: null };
        setSessionConflict(null);
      }
      return;
    }
    if (sessionGateRef.current.uid === user.uid) return;
    sessionGateRef.current = { uid: user.uid, stop: null };
    // 🛠 2026-11-23 예전엔 시작 중 권한(role)이 한 번 바뀌면 진행 중이던 확인이 취소되고, 다시 실행될 땐 "이미 확인함"으로 건너뛰어
    //  그 화면에서는 로그인 세션이 아예 안 만들어졌다(관리센터 "접속 기록 없음"). 이제 취소하지 않고 로그인한 사람만 확인한다.
    const run = async () => {
      // 로그인 화면이 회사코드 등을 확인하는 중(잠깐 로그인했다가 다시 로그아웃할 수 있음)이면 끝날 때까지 기다린다
      for (let i = 0; i < 60; i++) {
        if (sessionStorage.getItem("transportValidating") !== "true" && sessionStorage.getItem("shipperValidating") !== "true" && sessionStorage.getItem("kpSignupBusy") !== "true" && !isDriverBusy()) break;
        await new Promise((r) => setTimeout(r, 500));
      }
      if (auth.currentUser?.uid !== user.uid) { if (sessionGateRef.current.uid === user.uid) sessionGateRef.current.uid = null; return; }
      const info = { ...(sessionLogRef.current.info || {}), role };
      try {
        const res = await checkLoginSession(user, info);
        if (auth.currentUser?.uid !== user.uid) return;
        if (res.status === "ok") startSessionWatch(res.id, info);
        else if (res.status === "revoked") { setKickedReason(res.reason); signOut(auth).catch(() => {}); }
        else if (res.status === "conflict") setSessionConflict({ ...res, info });
      } catch (e) {
        // 세션 기록이 안 되더라도(권한·네트워크) 로그인 자체는 막지 않는다
        console.warn("로그인 세션 확인 실패:", e?.message || e);
        // 실패하면 다음 기회(권한 확정 · 다시 로그인)에 한 번 더 시도
        if (sessionGateRef.current.uid === user.uid && !sessionGateRef.current.stop) sessionGateRef.current.uid = null;
      }
    };
    run();
  }, [user, role]);
  const acceptSessionConflict = async () => {
    if (!sessionConflict || !user) return;
    setSessionBusy(true);
    try {
      // 🛠 2026-12-03 서버 응답이 없으면 '처리 중…'에서 영원히 멈췄다(점검 중 발견) — 20초 뒤 다시 시도하라고 알린다
      const id = await Promise.race([
        replaceAndCreate(user, sessionConflict.info, sessionConflict.conflicts),
        new Promise((_, rej) => setTimeout(() => rej(new Error("서버 응답이 늦어요. 인터넷 연결을 확인해 주세요")), 20000)),
      ]);
      setSessionConflict(null);
      startSessionWatch(id, sessionConflict.info);
    } catch (e) {
      alert(`기존 로그인을 끊지 못했어요. 잠시 뒤 다시 시도해 주세요. (${e?.message || e})`);
    } finally {
      setSessionBusy(false);
    }
  };
  // 🔐 2026-11-10 최고관리자 · 부관리자 보안 확인 — ① 비밀번호 → ② 2차 비밀번호(키패드) → ③ 처음 로그인하는 기기만 휴대폰 문자 (PC · 모바일 모두)
  //  예전: PC에서만 12시간마다 문자 인증(PcVerifyGate). 설명은 src/AdminGate.jsx 맨 위
  const [masterPcPhone, setMasterPcPhone] = useState(null); // null = 아직 모름
  const [pcMfaTick, setPcMfaTick] = useState(0);
  const [adminAuthAt, setAdminAuthAt] = useState(null); // 이번 로그인 시각(토큰 auth_time) — null = 아직 모름
  useEffect(() => {
    const h = () => setPcMfaTick((v) => v + 1);
    window.addEventListener(ADMIN_GATE_EVENT, h);
    window.addEventListener("storage", h); // 다른 탭에서 통과하면 이 탭도 바로 열린다
    return () => { window.removeEventListener(ADMIN_GATE_EVENT, h); window.removeEventListener("storage", h); };
  }, []);
  const adminGateOn = !!(user && role === "totalMaster" && !IS_MOBILE_PREVIEW && !isPreviewMode());
  // 🔐 2026-11-14 일반 계정 — 2차 인증을 켠 계정은 이번 로그인에서 한 번 확인(최고관리자 · 부관리자 · 기사 제외) · 설명은 src/UserSecurity.jsx
  const [secProfile, setSecProfile] = useState(null); // { mfaOpt, mfaKind, mfaAsk }
  const userGateOn = !!(user && role && !["totalMaster", "driver"].includes(role) && secProfile?.mfaOpt === true && !IS_MOBILE_PREVIEW && !isPreviewMode());
  const [userAuthAt, setUserAuthAt] = useState(null);
  useEffect(() => {
    if (!userGateOn) { setUserAuthAt(null); return undefined; }
    let alive = true;
    adminAuthTime(user).then((t) => { if (alive) setUserAuthAt(t); });
    return () => { alive = false; };
  }, [userGateOn, user]);
  // 🛠 2026-11-27 로그인 카드에서 방금(1분 안) 2차 인증을 통과했으면, 이번 로그인 시각(userAuthAt)을 읽는 동안 덮개를 다시 띄우지 않는다
  //  (예전엔 카드에서 PIN 을 넣고 들어오면 덮개가 한 번 더 번쩍 떴다 — 여러 회사 계정은 회사 전환으로 더 길게 보였다)
  const justPassed = (() => { try { const v = JSON.parse(localStorage.getItem("kpAdminGateOk") || "null"); return !!v && v.uid === user?.uid && Date.now() - (v.at || 0) < 60000; } catch { return false; } })();
  const needUserMfa = userGateOn && pcMfaTick >= 0 && (userAuthAt === null ? !justPassed : !isAdminGatePassed(user.uid, userAuthAt));
  // 로그인했을 때 2차 인증을 쓸지 묻기 — [사용 안 함]이면 30일 뒤 다시(세션마다 한 번만 판단)
  const [mfaAsk, setMfaAsk] = useState("");
  useEffect(() => {
    if (!user || !role || ["totalMaster", "driver"].includes(role) || !secProfile || IS_MOBILE_PREVIEW || isPreviewMode()) return;
    const st = mfaAskState(secProfile);
    if (!st) return;
    try { if (sessionStorage.getItem("kpMfaAsked") === user.uid) return; sessionStorage.setItem("kpMfaAsked", user.uid); } catch { /* 무시 */ }
    // 🛠 2026-11-15 묻기 전에 서버에 한 번 더 확인 — 이미 켜 둔 계정이면 묻지 않는다(서버가 계정 표시도 고친다 · functions/pnkMfa.js status)
    //  (프로필 문서가 자주 다시 와도 한 번만 묻는다 — 위 sessionStorage. 그사이 다른 계정으로 바뀌었으면 띄우지 않는다)
    const uid0 = user.uid; const still = () => auth.currentUser?.uid === uid0;
    mfaCall({ action: "status" }).then((r) => { if (still() && r?.opt !== true) setMfaAsk(st); }).catch(() => { if (still()) setMfaAsk(st); });
  }, [user, role, secProfile]);
  useEffect(() => {
    if (!adminGateOn) { setAdminAuthAt(null); return undefined; }
    let alive = true;
    adminAuthTime(user).then((t) => { if (alive) setAdminAuthAt(t); });
    return () => { alive = false; };
  }, [adminGateOn, user]);
  const isPcDevice = !isSmartPhone();
  const needPcMfa = adminGateOn && pcMfaTick >= 0 && (adminAuthAt === null || !isAdminGatePassed(user.uid, adminAuthAt));
  // 아직 번호를 등록하지 않았으면(PC에서) 로그인할 때 한 번 안내한다
  const [mfaNag, setMfaNag] = useState(false);
  const [mfaSetupOpen, setMfaSetupOpen] = useState(false);
  useEffect(() => {
    if (!user || role !== "totalMaster" || !isPcDevice || masterPcPhone !== "") return;
    try {
      if (sessionStorage.getItem("mfaNagShown") === "1") return;
      sessionStorage.setItem("mfaNagShown", "1");
      setMfaNag(true);
    } catch { /* 무시 */ }
  }, [user, role, masterPcPhone, isPcDevice]);
  // ⭐ 2026-11-02 화면 점검 — 중복 로그인 선택창이 떠 있는 동안 튜토리얼(Onboarding)이 자동으로 열리지 않도록 알려준다
  useEffect(() => {
    try { window.__kpSessionConflict = !!sessionConflict; window.dispatchEvent(new CustomEvent("kp:sessionConflict", { detail: !!sessionConflict })); } catch { /* 무시 */ }
  }, [sessionConflict]);
  const cancelSessionConflict = () => {
    setSessionConflict(null);
    signOut(auth).catch(() => {});
  };

  // ★ 태블릿 감지 상태
  const [isTablet, setIsTablet] = useState(false);

  // ⭐ 2026-11-04 폴더블·분할화면 — 휴대폰 화면(MobileApp)을 그리는 중이면 "태블릿 viewport(폭 1200 축소 보기)"를 걸지 않는다.
  //  안드로이드 태블릿 UA(…Android… "Mobile" 없음)는 isSmartPhone()이 참이라 MobileApp이 뜨는데, 동시에 태블릿 판정도 참이어서
  //  아래 이펙트가 viewport를 width=1200으로 바꿔(분할화면에서는 0.3배 축소) 모바일 화면이 깨알같이/겹쳐 보일 수 있었다.
  //  또 분할화면에 들어가거나 나와서 화면 폭이 768px을 넘나들면(태블릿·PC UA) 모바일↔PC 화면을 다시 고른다(유튜브처럼).
  const [phoneLayout, setPhoneLayout] = useState(() => isSmartPhone());
  useEffect(() => {
    let t = null;
    const checkTablet = () => setIsTablet(isTabletDevice() && !isSmartPhone());
    const onResize = () => {
      clearTimeout(t);
      // 화면 다시 고르기는 터치 기기(폴더블·태블릿)만 — PC에서 창 크기를 줄여도 작성 중인 화면이 바뀌지 않게
      t = setTimeout(() => { checkTablet(); if ((navigator.maxTouchPoints || 0) > 1) setPhoneLayout(isSmartPhone()); }, 300);
    };
    checkTablet();
    window.addEventListener("resize", onResize);
    return () => { clearTimeout(t); window.removeEventListener("resize", onResize); };
  }, []);

  // ★ 스플래시 후 데스크톱 viewport 복원 (index.html 기본값: user-scalable=no)
  useEffect(() => {
    const isMobile = isSmartPhone();
    const isTab = isTabletDevice();
    if (!isMobile && !isTab && !loading && splashDone) {
      const meta = document.querySelector('meta[name="viewport"]');
      if (meta) meta.content = "width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes, viewport-fit=cover";
    }
  }, [loading, splashDone]);

  // ★ 작은 화면(폰)이 데스크탑 사이트를 요청한 경우 viewport 스케일 보정
  // 단, 실제 모바일 앱(MobileApp)을 보여줄 때는 절대 적용하지 않음
  useEffect(() => {
    if (isTablet) return; // 태블릿 전용 effect가 이미 처리함
    if (isSmartPhone()) {
      // 모바일 앱 모드: 데스크탑 사이트 보다가 모바일로 돌아온 경우
      // viewport를 모바일 기본값으로 명시적 복원 (user-scalable=no 포함)
      const meta = document.querySelector('meta[name="viewport"]');
      if (meta) meta.content = "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover";
      return;
    }
    // 이 시점에서는 phone UA가 아닌데 screen.width < 768 → 안드로이드 폰이 데스크탑 요청한 경우
    // ⚠️ 폴더블(갤럭시Z폴드 등) 일부 기기에서 스크롤할 때 주소창이 접혔다 펴지며
    // resize 이벤트가 계속 발생하는데, 매번 viewport meta content를 다시 쓰면
    // 그 자체가 리플로우를 유발해 다시 resize를 트리거하는 피드백 루프가 생겨
    // 화면이 떨리며 스크롤이 계속 맨 위로 튕기는 증상이 나타났다. 실제로 계산된
    // 값이 바뀔 때만, 그것도 살짝 디바운스해서 반영하도록 방어한다.
    let lastScaleContent = null;
    let scaleTimer = null;
    const applyScale = () => {
      const screenW = window.screen.width || window.innerWidth;
      if (screenW >= 768) return; // 실제 폰 화면이 아니면 무시
      const meta = document.querySelector('meta[name="viewport"]');
      if (!meta) return;
      const w = Math.min(screenW, window.innerWidth);
      const TARGET = 1200;
      const scale = Math.min(1, w / TARGET).toFixed(3);
      const content = `width=${TARGET}, initial-scale=${scale}, minimum-scale=0.2, maximum-scale=5.0, user-scalable=yes`;
      if (content === lastScaleContent) return; // 값이 그대로면 재적용하지 않음(리플로우 방지)
      lastScaleContent = content;
      meta.content = content;
    };
    const applyScaleDebounced = () => {
      clearTimeout(scaleTimer);
      scaleTimer = setTimeout(applyScale, 120);
    };
    applyScale();
    window.addEventListener("resize", applyScaleDebounced);
    const onOri = () => setTimeout(applyScale, 150);
    window.addEventListener("orientationchange", onOri);
    return () => {
      clearTimeout(scaleTimer);
      window.removeEventListener("resize", applyScaleDebounced);
      window.removeEventListener("orientationchange", onOri);
    };
  }, [isTablet]);

  // ★ 태블릿 viewport 동적 조정 (가로/세로 모드 모두 대응)
  useEffect(() => {
    if (!isTablet) return;

    // ⚠️ 위 applyScale과 동일한 이유로, 계산된 값이 실제로 바뀔 때만(디바운스 포함)
    // meta content를 다시 쓴다 — 폴더블 기기에서 스크롤 중 resize가 연속 발생해도
    // 화면이 떨리며 상단으로 튕기지 않도록 방지.
    let lastViewportContent = null;
    let viewportTimer = null;
    const updateViewport = () => {
      let meta = document.querySelector('meta[name="viewport"]');
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "viewport";
        document.head.appendChild(meta);
      }
      // Use the smaller of screen.width (physical device CSS px) and innerWidth
      // so that phones requesting desktop mode (innerWidth ~1024) still scale
      // down based on the actual device screen size (e.g. 390px)
      const w = Math.min(window.screen.width || window.innerWidth, window.innerWidth);
      const TARGET = 1200;
      const scale = Math.min(1, (w / TARGET)).toFixed(3);
      const content = `width=${TARGET}, initial-scale=${scale}, minimum-scale=0.3, maximum-scale=5.0, user-scalable=yes`;
      if (content === lastViewportContent) return;
      lastViewportContent = content;
      meta.content = content;
    };
    const updateViewportDebounced = () => {
      clearTimeout(viewportTimer);
      viewportTimer = setTimeout(updateViewport, 120);
    };

    updateViewport();
    window.addEventListener("resize", updateViewportDebounced);
    const onOrientationChange = () => setTimeout(updateViewport, 120);
    window.addEventListener("orientationchange", onOrientationChange);

    return () => {
      clearTimeout(viewportTimer);
      window.removeEventListener("resize", updateViewportDebounced);
      window.removeEventListener("orientationchange", onOrientationChange);
      const meta = document.querySelector('meta[name="viewport"]');
      if (meta) meta.content = "width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes, viewport-fit=cover";
    };
  }, [isTablet]);

  // ★ 태블릿용 전역 CSS 주입
  useEffect(() => {
    if (!isTablet) return;

    const styleId = "tablet-global-styles";
    if (document.getElementById(styleId)) return;

    const style = document.createElement("style");
    style.id = styleId;
        style.textContent = `
      /* ═══════════ 태블릿 전용 CSS ═══════════ */

      /* 상단 메뉴: 전체 가로 스크롤 + 스크롤바 표시 */
      header nav,
      .menu-tab-container,
      .tab-scroll-container {
        overflow-x: auto !important;
        -webkit-overflow-scrolling: touch !important;
        flex-wrap: nowrap !important;
        scrollbar-width: thin !important;
      }

      header nav::-webkit-scrollbar {
        height: 4px !important;
        display: block !important;
      }
      header nav::-webkit-scrollbar-thumb {
        background: rgba(255,255,255,0.3) !important;
        border-radius: 4px !important;
      }
      header nav::-webkit-scrollbar-track {
        background: transparent !important;
      }

      /* 메뉴 버튼 축소 방지 */
      header nav > button,
      .menu-tab-container > button,
      .tab-scroll-container > button {
        flex-shrink: 0 !important;
        white-space: nowrap !important;
      }

      /* 입력 필드 태블릿 대응 */
      @media (min-width: 768px) and (max-width: 1400px) and (pointer: coarse) {
        input[type="text"],
        input[type="date"],
        input[type="number"],
        input[type="tel"],
        input[type="email"],
        input[type="search"],
        input[type="password"],
        select,
        textarea {
          min-height: 42px !important;
          font-size: 14px !important;
          padding: 8px 12px !important;
        }

        /* 8칸 그리드 → 세로모드 4칸, 가로모드 6칸 */
        .grid.grid-cols-8 {
          grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
        }

        form.grid.grid-cols-8 {
          grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
          gap: 12px !important;
        }

        .col-span-2 {
          grid-column: span 2 / span 2 !important;
        }

        .col-span-8 {
          grid-column: 1 / -1 !important;
        }

        /* 팝업 최대 너비 */
        .fixed [class*="w-["] {
          max-width: 92vw !important;
        }

        /* 대시보드 너비 자동 조정 */
        .w-\\[1300px\\] {
          width: 100% !important;
          max-width: 100% !important;
        }

        /* 메인 레이아웃: flex row → column */
        .flex.items-start.gap-6.w-full {
          flex-direction: column !important;
        }
        .flex.items-start.gap-6.w-full > .flex-1,
        .flex.items-start.gap-6.w-full > div {
          width: 100% !important;
          max-width: 100% !important;
        }

        /* 헤더 높이 확보 */
        header .flex.items-center.px-6.h-14 {
          height: auto !important;
          min-height: 56px !important;
          padding: 8px 16px !important;
          flex-wrap: wrap !important;
        }

        /* 로고 영역 축소 */
        header .min-w-\\[180px\\] {
          min-width: auto !important;
        }

        /* 유저 영역 축소 */
        header .min-w-\\[180px\\]:last-child {
          min-width: auto !important;
        }
      }

      /* 가로 모드 */
      @media (orientation: landscape) and (max-width: 1400px) and (pointer: coarse) {
        .grid.grid-cols-8,
        form.grid.grid-cols-8 {
          grid-template-columns: repeat(6, minmax(0, 1fr)) !important;
        }
      }

      /* 태블릿 테이블 스크롤 */
      @media (max-width: 1400px) and (pointer: coarse) {
        table {
          display: block;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
        }
        thead, tbody, tr {
          display: table;
          width: 100%;
          table-layout: fixed;
        }
      }
    `;

    document.head.appendChild(style);
    return () => {
      const el = document.getElementById(styleId);
      if (el) el.remove();
    };
  }, [isTablet]);

  // 스플래시 — 예전엔 인증/데이터 로딩이 훨씬 먼저 끝나도 무조건 모바일 3초 /
  // PC 1.5초를 다 채운 뒤에야 화면이 넘어갔다(특히 일부 폴더블 기기에서 "로딩이
  // 오래 걸린다"는 문의의 상당 부분이 실제 로딩이 아니라 이 고정 대기시간이었음).
  // 이제는 "최소 노출 시간"만 짧게 보장(브랜드 화면이 순간 반짝이고 사라지는 것
  // 방지용)하고, 실제 인증 처리(loading)가 끝나는 즉시 그 다음으로 넘어간다 —
  // 로딩이 최소 시간보다 오래 걸리면 로딩이 끝나는 순간 바로 전환되고, 로딩이 더
  // 빨리 끝나면 최소 시간만 채우고 전환된다.
  const [minSplashDone, setMinSplashDone] = useState(false);
  useEffect(() => {
    const MIN_MS = IS_MOBILE_PREVIEW ? 0 : isSmartPhone() ? 500 : 350;
    const timer = setTimeout(() => setMinSplashDone(true), MIN_MS);
    return () => clearTimeout(timer);
  }, []);
  // ⭐ 2026-10-29 — 로고 화면이 너무 빨리 지나간다는 의견으로 PC·모바일 모두 1초 더 보여준다
  //    (준비가 끝난 뒤 1초 유지 → 실제 로딩이 길어도 항상 지금보다 정확히 1초 길게 보인다)
  const SPLASH_EXTRA_MS = IS_MOBILE_PREVIEW ? 0 : 1000;
  useEffect(() => {
    if (loading || !minSplashDone) return;
    const t = setTimeout(() => setSplashDone(true), SPLASH_EXTRA_MS);
    return () => clearTimeout(t);
  }, [loading, minSplashDone]);

  const updateShownRef = useRef(false);

  // 네트워크 문제로 Firestore 응답 없을 때 영구 로딩 방지 (8초 타임아웃)
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => setLoading(false), 8000);
    return () => clearTimeout(t);
  }, [loading]);

  // 🛠 2026-11-24 로그인 화면을 켜 둔 사이 새 버전이 올라가면 — 로그인하자마자 예전 화면 조각 파일을 못 찾아(lazyRetry)
  //  "들어갔다가 바로 또 로딩창"이 떴다. 로그인 전 화면에서 1분마다 · 탭을 다시 볼 때 버전을 확인해, 예전 화면이면
  //  아무것도 입력하지 않고 있을 때 조용히 새로 고친다(로그인 뒤가 아니라 로그인 전에 한 번).
  useEffect(() => {
    if (user || IS_MOBILE_PREVIEW || !CUR_BUILD) return undefined;
    let lastInput = 0; let stop = false;
    const onInput = () => { lastInput = Date.now(); };
    const idle = () => {
      if (Date.now() - lastInput < 20000) return false;
      const a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.value) return false;
      try { if (sessionStorage.getItem("transportValidating") === "true" || sessionStorage.getItem("shipperValidating") === "true" || window.__kpGateInline) return false; } catch { /* 무시 */ }
      return true;
    };
    const check = () => {
      if (stop || document.visibilityState !== "visible" || !idle()) return;
      targetVersion().then((v) => {
        if (stop || !v?.build || v.build <= CUR_BUILD || auth.currentUser || !idle()) return;
        try { const k = `kpLoginFresh:${v.build}`; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch { return; }
        window.location.reload();
      }).catch(() => {});
    };
    const t = setInterval(check, 60000);
    const vis = () => { if (document.visibilityState === "visible") setTimeout(check, 500); };
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("keydown", onInput, true); window.addEventListener("input", onInput, true);
    const t0 = setTimeout(check, 4000);
    return () => { stop = true; clearInterval(t); clearTimeout(t0); document.removeEventListener("visibilitychange", vis); window.removeEventListener("keydown", onInput, true); window.removeEventListener("input", onInput, true); };
  }, [user]);

  // 업데이트 이벤트 - UpdateBanner.jsx가 처리하므로 App에서는 제거

  // 최고관리자용 접속이력(sessionLogs) 기록 — 로그인/로그아웃 시점을 남긴다.
  // (탭을 그냥 닫는 경우는 onAuthStateChanged가 발화하지 않아 로그아웃 기록이 남지 않는
  //  일반적인 한계가 있음 — 명시적 로그아웃/세션 종료 시에만 기록된다.)
  const sessionLogRef = useRef({ uid: null, info: null });

  // 🧹 2026-11-14 접속이력은 7일 보관 — 매일 새벽 서버(purgeOldAccessLogs)가 지우고,
  //  최고관리자가 로그인·로그아웃할 때도 7일 지난 기록을 바로 정리한다(다른 계정은 지울 권한이 없어 건너뛴다).
  //  (예전엔 "최신 50건만" 남겼는데 최고관리자 외에는 지우지 못해 실제로는 계속 쌓였다)
  const pruneSessionLogs = async () => {
    if (sessionLogRef.current.info?.role !== "totalMaster") return;
    try {
      const snap = await getDocs(query(collection(db, "sessionLogs"), where("at", "<", Timestamp.fromMillis(accessLogCutoffMs())), limit(200)));
      if (!snap.empty) await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
    } catch {}
  };

  // 🏢 운송사 로그인 화면이 회사명·회사코드 확인을 끝낸 뒤 알려주는 회사 — 최고관리자는 로그인 직후
  //  사용자 문서가 먼저 도착하면 "지난번에 들어갔던 회사"로 데이터를 걸러서, 예전 운송사로 들어가도 다른
  //  운송사 공지·오더가 보였다(헤더만 새 회사). 확인이 끝난 회사로 다시 맞춘다.
  // 🔒 2026-11-23 기사 업로드 링크 회사 서명을 미리 받아 둔다(운송사 직원 · 최고관리자 — 링크를 만들 때 바로 붙게)
  useEffect(() => {
    if (!user || !role || ["driver", "shipper", "cafeUser"].includes(role)) return;
    const co = String(userCompany || "").trim();
    if (co) ensureDriverLinkSig(co);
  }, [user, role, userCompany]);
  useEffect(() => {
    const onCo = (e) => {
      const co = String(e.detail || "").trim();
      if (!co) return;
      setTenant(co);
      setUserCompany(co);
      if (sessionLogRef.current.info) sessionLogRef.current.info.companyName = co;
    };
    window.addEventListener("kp:loginCompany", onCo);
    return () => window.removeEventListener("kp:loginCompany", onCo);
  }, []);

  // 인증 + 역할
  const unsubUserRef = useRef(null);
  // 🏢 2026-11-24 여러 회사 계정 — [회사 전환]을 누른 뒤 새로 고칠 때까지는 지금 회사를 그대로 둔다
  //  (문서가 토큰보다 먼저 바뀌어 화면만 새 회사로 넘어가 "권한 없음"이 나지 않게 — 전환 창이 토큰을 확인하고 새로 고친다)
  const activeCoRef = useRef({ uid: "", v: null });
  useEffect(() => { try { sessionStorage.removeItem("kpCoSwitching"); } catch { /* 무시 */ } }, []);
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      // ⭐ 2026-11-01 이전 계정의 users 구독을 끊는다(예전엔 return 값이 무시돼 로그아웃 뒤에도 남아 역할·승인값을 다시 써넣었다)
      try { unsubUserRef.current?.(); } catch { /* 무시 */ }
      unsubUserRef.current = null;
      if (!u) {
        if (!IS_MOBILE_PREVIEW) { try { sessionStorage.removeItem("kpEntry"); } catch { } } // 미리보기 iframe은 부모 창 진입 선택을 지우지 않는다
        if (!IS_MOBILE_PREVIEW && sessionLogRef.current.uid && sessionLogRef.current.info) {
          addDoc(collection(db, "sessionLogs"), {
            ...sessionLogRef.current.info,
            event: "logout",
            at: serverTimestamp(),
          }).then(pruneSessionLogs).catch(() => {});
        }
        const wasSignedIn = !!sessionLogRef.current.uid;
        sessionLogRef.current = { uid: null, info: null };
        // 🔒 2026-11-07 로그아웃하면 회사 범위도 비운다(다음 계정이 이전 회사 조건으로 조회하지 않게)
        setTenant(""); setTenantRole(null);
        //  실제 로그아웃(로그인 확인 중 잠깐 나갔다 들어오는 경우 제외)이면 기기에 남은 회사 데이터·저장본을 지우고 새로 고친다
        let validating = false;
        // 🛠 2026-11-27 가입 신청 중(src/Signup.jsx) 잠깐 로그인 → 로그아웃도 '실제 로그아웃'이 아니다 — 정리 · 새로 고침을 하면 완료 안내가 사라졌다
        try { validating = sessionStorage.getItem("transportValidating") === "true" || sessionStorage.getItem("shipperValidating") === "true" || sessionStorage.getItem("kpSignupBusy") === "true"; } catch { /* 무시 */ }
        const willPurge = wasSignedIn && !IS_MOBILE_PREVIEW && !isDriverBusy() && !validating && !isPreviewMode();
        if (willPurge) {
          setTimeout(() => { purgeOnSignOut(db).catch(() => {}); }, 400); // 로그아웃 기록(sessionLogs)을 먼저 보낸다
        }
        setUser(null);
        setRole(null);
        setApproved(false);
        setContractCo("");
        setMultiState(null); activeCoRef.current = { uid: "", v: null };
        // 🛠 2026-11-24 로그아웃 → 기기 정리 후 새로 고침 — 그 사이 로그인 화면을 잠깐 그렸다가 다시 로딩 화면이 떠 "로딩이 두 번"으로 보였다
        //  → 새로 고칠 때까지 로딩 화면을 그대로 둔다(새로 고침이 늦어도 8초 뒤엔 위 안전장치가 로그인 화면을 연다)
        setLoading(willPurge);
        return;
      }
      setUser(u);
      const isMasterEmail = u.email === TOTAL_MASTER_EMAIL;
      // 🔒 운송사 분리 2단계 스위치(관리센터에서 예전 데이터 정리 후 켜짐) — 로그인 때마다 최신 값으로
      getDoc(doc(db, "systemConfig", "tenancy")).then((t) => setServerFilter(t.exists() && t.data()?.serverFilter === true)).catch(() => {});
      const unsubUser = onSnapshot(doc(db, "users", u.uid), (snap) => {
        if (auth.currentUser?.uid !== u.uid) return;
        if (snap.exists()) {
          const raw0 = snap.data();
          let switching = false;
          try { switching = sessionStorage.getItem("kpCoSwitching") === "1"; } catch { /* 무시 */ }
          if (!switching || activeCoRef.current.uid !== u.uid || activeCoRef.current.v === null) activeCoRef.current = { uid: u.uid, v: raw0.activeCompany ?? "" };
          const raw = { ...raw0, activeCompany: activeCoRef.current.v };
          setMultiState(isMasterEmail ? null : multiStateOf(u.uid, raw));
          // 다른 회사로 들어가 있으면 회사 = 그 회사 · 역할 = 통합관리자(서버 토큰 · functions/multiCompany.js 와 같은 계산)
          const data = isMasterEmail ? raw : effectiveUser(raw);
          if (!IS_MOBILE_PREVIEW) claimsSync.check(data.claimsAt);
          if (data.employmentStatus === "퇴사" && !isMasterEmail) {
            // ⭐ 2026-11-05 기사 로그인 화면이 확인 중이면 그 화면이 "퇴사 처리된 계정" 안내를 직접 띄운다(여기서 alert·로그아웃하면 안내가 사라짐)
            if (isDriverBusy() && data.role === "driver") { setRole(null); setApproved(false); setRoleFor(u.uid); setLoading(false); return; }
            alert("퇴사 처리된 계정이에요. 관리자에게 문의해 주세요.");
            signOut(auth);
            setUser(null);
            setRole(null);
            setLoading(false);
            return;
          }
          // 👑 2026-11-13 회사 마스터는 원래 권한과 상관없이 통합관리자(운송 · 영업 · 경리 · 인사 화면 전환)로 동작한다.
          //  마스터를 다른 사람에게 넘기면(isMaster 해제) 이 문서가 바뀌는 즉시 원래 권한으로 돌아가고 화면 전환도 사라진다.
          //  서버 규칙도 같은 기준(firestore.rules myRole) — 기사 · 화주 계정은 제외
          const ownRole = data.role || "user";
          const dataRole = isMasterEmail ? "totalMaster" : (data.isMaster === true && !["totalMaster", "driver", "shipper", "cafeUser"].includes(ownRole) ? "allMgr" : ownRole);
          setRole(dataRole);
          setContractCo(["totalMaster", "cafeUser"].includes(dataRole) ? ""
            : dataRole === "shipper" ? String(data.linkedTransportCompany?.companyName || "").trim()
              : String(data.companyName || DEFAULT_COMPANY || "").trim());
          setMasterPcPhone(data.pcVerifyPhone || "");
          setSecProfile({ mfaOpt: data.mfaOpt === true, mfaKind: data.mfaKind || "", mfaAsk: data.mfaAsk || null });
          // 스냅샷은 프로필이 바뀔 때마다 재발화될 수 있어, 이 uid로 로그인 기록을 아직
          // 남기지 않았을 때만(세션당 1회) 기록한다.
          // 🔒 2026-11-07 지난번과 다른 계정이면 앞 계정의 브라우저 저장값을 먼저 지운다
          if (!IS_MOBILE_PREVIEW && !isDriverBusy()) noteSignedInUid(u.uid);
          if (sessionLogRef.current.uid !== u.uid && !IS_MOBILE_PREVIEW) {
            const loginInfo = {
              uid: u.uid,
              email: u.email || "",
              name: data.name || data.이름 || data.담당자명 || "",
              role: dataRole,
              companyName: dataRole === "totalMaster"
                ? (localStorage.getItem("loginCompany") || "")
                : (data.companyName || ""),
            };
            sessionLogRef.current = { uid: u.uid, info: loginInfo };
            // 🏢 가입 화면 회사 검색용 공개 목록 채우기
            if (dataRole === "totalMaster") setTimeout(() => backfillPublicCompanies().catch(() => {}), 4000);
            else if (data.approved !== false && data.companyName && !["driver", "shipper", "cafeUser"].includes(dataRole)) setTimeout(() => publishCompany(data.companyName).catch(() => {}), 3000);
            addDoc(collection(db, "sessionLogs"), {
              ...loginInfo,
              event: "login",
              at: serverTimestamp(),
            }).then(pruneSessionLogs).catch(() => {});
            securityLoginPing(u.uid, loginInfo.companyName); // 🛡 2026-11-09 새 기기·해외 IP·새벽 접속 판정(서버)
          }
          // approved !== false allows old accounts (undefined) and explicitly true
          // only blocks accounts explicitly set to false (new unapproved signups)
          setApproved(isMasterEmail ? true : data.approved !== false);
          try { window.__kpMeTeam = String(data.team || "").trim(); } catch { /* 무시 */ }
          if (dataRole === "totalMaster") {
            // totalMaster uses the company they typed at login, not their Firestore doc
            // ⭐ 저장된 회사명이 지워졌으면(캐시 정리 등) 본인 문서의 회사 → 기본 회사 순으로 채운다 —
            // 비어 있으면 회사관리·매출관리 등이 어느 회사인지 몰라 "로딩 중"에서 멈췄다.
            // 🧪 2026-11-30 저장된 회사가 없으면(또는 없앤 회사 '돌캐'면) 테스트운송사 — 계정 문서의 회사(예전 '돌캐')로 들어가지 않게
            const loginCompany = masterCompanyOf(localStorage.getItem("loginCompany"));
            setTenantRole("totalMaster");
            setTenant(loginCompany);
            setUsageMeter({ enabled: false }); // 최고관리자 사용량은 회사 원가에 넣지 않는다
            setUserCompany(loginCompany);
            safeLocalSet("userCompany", loginCompany);
            safeLocalSet("loginCompany", loginCompany);
          } else {
            // 🏢 운송사 직원·기사만 자기 회사 데이터로 거른다(화주사·배차마당은 다른 화면 구조라 제외)
            setTenantRole(dataRole);
            setTenant(["shipper", "cafeUser"].includes(dataRole) ? "" : (data.companyName || DEFAULT_COMPANY));
            // 💰 2026-11-04 회사별 서버 사용량 표본(관리센터 비용·손익) — 승인된 운송사 직원·기사만(화주사·배차마당·둘러보기 제외)
            setUsageMeter({ company: data.companyName || DEFAULT_COMPANY, enabled: !["shipper", "cafeUser"].includes(dataRole) && data.approved !== false && !isPreviewMode() });
            setUserCompany(data.companyName || "");
            safeLocalSet("userCompany", data.companyName || "");
          }
          // localStorage가 꽉 찬 경우 대용량 항목 먼저 정리 후 저장
          const safeSetItem = (key, val) => {
            try { localStorage.setItem(key, val); } catch {
              ["mobileNotifs", "attachments", "detailAttachments"].forEach(k => { try { localStorage.removeItem(k); } catch {} });
              // shownNotifs_ prefix 항목도 정리
              Object.keys(localStorage).filter(k2 => k2.startsWith("shownNotifs_") || k2.startsWith("attach_")).forEach(k2 => { try { localStorage.removeItem(k2); } catch {} });
              safeLocalSet(key, val);
            }
          };
          safeSetItem("role", dataRole);
        } else if (isMasterEmail) {
          setMasterPcPhone("");
          // users 문서 자체가 없어도(예: 다른 서비스 전용으로만 가입해본 경우) 이
          // 이메일은 무조건 최고관리자로 들어가야 한다.
          setRole("totalMaster");
          setApproved(true);
          const loginCompany = masterCompanyOf(localStorage.getItem("loginCompany"));
          setTenantRole("totalMaster");
          setTenant(loginCompany);
          setUserCompany(loginCompany);
          safeLocalSet("userCompany", loginCompany); safeLocalSet("loginCompany", loginCompany); safeLocalSet("role", "totalMaster");
        } else {
          setTenant(""); setTenantRole(null);
          setUsageMeter({ enabled: false });
          setRole(null);
          setApproved(false);
          setUserCompany("");
        }
        setRoleFor(u.uid);
        setLoading(false);
      }, () => { if (auth.currentUser?.uid === u.uid) { setRoleFor(u.uid); setLoading(false); } });
      unsubUserRef.current = unsubUser;
    });
    return () => { unsub(); try { unsubUserRef.current?.(); } catch { /* 무시 */ } };
  }, []);

  // 공개 라우트는 인증/스플래시 없이 바로 렌더링 (Android PWA start_url 우회)
  const PUBLIC_ROUTES = { "/driver-upload": DriverSearchPage, "/upload": UploadPage };
  const publicMatch = PUBLIC_ROUTES[window.location.pathname];
  if (publicMatch) {
    const PublicComp = publicMatch;
    return <Router><Routes><Route path="*" element={<PublicComp />} /></Routes></Router>;
  }

  // 기사전달용 짧은 업로드 링크 (/u/{code}) — /upload?id=...&t=...로 리다이렉트
  const shortLinkMatch = window.location.pathname.match(/^\/u\/([A-Za-z0-9]+)$/);
  if (shortLinkMatch) {
    return <Router><Routes><Route path="*" element={<React.Suspense fallback={null}><ShortLinkRedirect code={shortLinkMatch[1]} /></React.Suspense>} /></Routes></Router>;
  }

  // 📱 2026-11-18 PC 'QR로 내 폰에서 문자 보내기'의 링크 QR(/t/{코드}) — 로그인 없이 휴대폰에서 문자 앱 열기
  const smsRelayMatch = window.location.pathname.match(/^\/t\/([A-Za-z0-9]{12,})$/);
  if (smsRelayMatch) {
    return <Router><Routes><Route path="*" element={<React.Suspense fallback={null}><SmsRelayPage code={smsRelayMatch[1]} /></React.Suspense>} /></Routes></Router>;
  }

  // ✍ 전자계약 서명 링크 (/sign/{계약ID}) — 로그인 없이 고객이 열어 서명
  const signMatch = window.location.pathname.match(/^\/sign\/([A-Za-z0-9_-]+)$/);
  if (signMatch) {
    return <Router><Routes><Route path="*" element={<React.Suspense fallback={null}><ContractSign id={signMatch[1]} /></React.Suspense>} /></Routes></Router>;
  }

  // ⭐ 2026-11-06 기사앱 설치·사용 안내(/driver-guide) — 로그인 없이 기사님이 문자·카카오톡 링크로 연다
  if (window.location.pathname === "/driver-guide" || window.location.pathname === "/driver-guide/") {
    return <Router><Routes><Route path="*" element={<React.Suspense fallback={null}><DriverGuidePage /></React.Suspense>} /></Routes></Router>;
  }

  // 로딩/스플래시 — ⭐ 2026-10-28 디지털 리디자인(네이비 + 디지털 로고 마크). index.html의 첫 화면과 똑같이 생겨서
  // "앱 파일 받는 중 → 로그인 확인 중" 사이에 화면이 바뀌는 티가 나지 않는다.
  if (loading || !splashDone) {
    return <KpSplash />;
  }

  // ⭐ 2026-11-10 화면(PC/모바일) 선택은 처음 정한 값(터치 기기만 화면 크기가 바뀌면 다시 고름) — 예전엔 App이 다시 그려질 때마다
  //  창 폭을 다시 재서, PC에서 창이 잠깐 768px보다 좁아진 순간(엣지 사이드바·분할·확대) 사용자 문서 갱신 등으로 App이 다시 그려지면
  //  PC 화면이 모바일 화면으로 바뀌었다가 돌아오며 처음 로딩 화면이 다시 떴다(작성 중이던 내용도 사라짐).
  const isMobile = phoneLayout;

  // ⭐ 2026-11-08 기사앱 안 — 기사 계정이 아니면(역할 확인 전 포함) 어떤 화면도 그리지 않는다(사무실 화면이 잠깐도 보이지 않게).
  //  위 효과가 로그아웃하면 기사 로그인 화면이 "기사 전용 앱이에요" 안내와 함께 열린다.
  const driverAppBlocked = DRIVER_APP && !!user && !driverBusy && role !== "driver";

  // ⭐ 2026-11-06 계약종료 — 데이터는 그대로 두고 그 회사 사람(직원·기사·화주)은 어떤 화면도 못 쓰게 막는다.
  //  최고관리자·부관리자(role totalMaster)는 예외. 서버 규칙(isApproved)도 같은 기준으로 막는다.
  if (!driverAppBlocked && user && contractEnded && role && role !== "totalMaster" && user.email !== TOTAL_MASTER_EMAIL) {
    return <ContractEndedScreen company={contractCo} info={contractInfo} onLogout={() => signOut(auth).catch(() => {})} />;
  }
  // ⭐ 2026-11-06 모바일 미리보기 iframe — 부모 창과 다른 계정이면 절대 보여 주지 않는다(다른 계정 화면이 섞이는 일 방지)
  const previewParentUid = (() => { try { return IS_MOBILE_PREVIEW ? (window.parent.__kpAuth?.currentUser?.uid || "") : ""; } catch { return ""; } })();
  if (IS_MOBILE_PREVIEW && user && previewParentUid && previewParentUid !== user.uid) {
    return <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center", background: "#0F1A30", color: "#CFE0FF", fontSize: 15, fontWeight: 700, lineHeight: 1.6 }}>PC 계정이 바뀌었습니다.<br />미리보기를 닫았다가 다시 열어 주세요.</div>;
  }
  if (IS_MOBILE_PREVIEW && !user && window.location.pathname !== "/preview") {
    return <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center", background: "#0F1A30", color: "#CFE0FF", fontSize: 15, fontWeight: 700, lineHeight: 1.6 }}>PC에 로그인한 계정을 찾지 못했습니다.<br />미리보기를 닫았다가 다시 열어 주세요.</div>;
  }

  const routeFallback = (
    <div style={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "radial-gradient(90% 60% at 50% 0%, #22396A 0%, #0F1A30 55%, #060D1C 100%)" }}>
      <style>{`
        @keyframes routeFallbackPulse {
          0%, 100% { opacity: 0.3; transform: scale(0.8); }
          50%       { opacity: 1;   transform: scale(1); }
        }
      `}</style>
      <div style={{ display: "flex", gap: "9px" }}>
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#8FB0F0", animation: "routeFallbackPulse 1.1s ease-in-out 0.9s infinite" }} />
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#8FB0F0", animation: "routeFallbackPulse 1.1s ease-in-out 1.1s infinite" }} />
        <div style={{ width: 7, height: 7, borderRadius: "50%", background: "#8FB0F0", animation: "routeFallbackPulse 1.1s ease-in-out 1.3s infinite" }} />
      </div>
    </div>
  );

  // 📱 기사앱(APK·홈 화면 기사앱)은 기사 전용 — 운송사·화주사 선택 없이 바로 기사 로그인
  const isDriverApk = DRIVER_APP;
  const rootRedirect = isDriverApk ? "/driver-login" : "/login";
  if (driverAppBlocked) return routeFallback;

  return (
    <>
      {/* 자동 업데이트 배너 (팝업 없이 상단 배너로 표시 후 자동 새로고침). */}
      {!IS_MOBILE_PREVIEW && <UpdateBanner />}
      {!IS_MOBILE_PREVIEW && <VersionCheck />}
      {/* ⭐ 2026-11-06 문구 편집 모드 — 최고관리자·부관리자에게만 왼쪽 아래 "✎ 문구" 단추(Ctrl+Shift+E) · 적용은 모든 사용자 */}
      <TextOverrideLayer role={role} user={user} />
      {/* 🧯 2026-11-16 빈 화면 지킴이 — 로그인 뒤 화면이 6초 넘게 비어 있으면 안내 + 관리센터 오류 신고로 화면 상태 자동 전송 */}
      {!IS_MOBILE_PREVIEW && <BlankScreenGuard active={!!user && !!role && !needPcMfa && !needUserMfa && !sessionConflict && !driverAppBlocked} info={{ phoneLayout, isTablet, role, uaPhone: isSmartPhone(), uaTablet: isTabletDevice(), entry: kpEntry() }} />}

      {/* ⭐ 중복 로그인 선택창 */}
      {/* ⭐ 2026-11-02 화면 점검 — 튜토리얼(z 100060)·로딩 화면(z 2147483000)보다 위에 보이도록 최상위 z-index */}
      {sessionConflict && (
        <div className="fixed inset-0 z-[2147483647] bg-black/55 flex items-center justify-center p-5">
          <div className="w-full max-w-[400px] bg-white rounded-2xl shadow-2xl overflow-hidden">
            <div className="bg-[#1B2B4B] px-6 py-4 text-white">
              <div className="text-[17px] font-black">다른 {KIND_LABEL[sessionConflict.kind]}에서 이미 로그인돼 있어요</div>
              <div className="text-[12.5px] text-white/70 mt-0.5">한 계정은 PC 1대와 모바일 1대까지 함께 쓸 수 있어요</div>
            </div>
            <div className="px-6 py-5 space-y-2">
              {sessionConflict.conflicts.map((c) => (
                <div key={c.id} className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-3">
                  <div className="text-[14px] font-bold text-gray-800">{c.device || KIND_LABEL[c.kind]}</div>
                  <div className="text-[12.5px] text-gray-500 mt-0.5">마지막 활동 {timeAgo(sessionLastMs(c))}</div>
                </div>
              ))}
              <p className="text-[13px] text-gray-600 pt-1">기존 로그인을 끊고 이 {KIND_LABEL[sessionConflict.kind]}에서 로그인할까요? 기존 기기는 바로 로그아웃돼요.</p>
            </div>
            <div className="grid grid-cols-2 gap-2 px-6 pb-6">
              <button onClick={cancelSessionConflict} disabled={sessionBusy} className="py-3 rounded-xl border border-gray-300 text-[14px] font-bold text-gray-700 hover:bg-gray-50">취소</button>
              <button onClick={acceptSessionConflict} disabled={sessionBusy} className="py-3 rounded-xl bg-[#1B2B4B] text-white text-[14px] font-bold hover:bg-[#243a60] disabled:opacity-60">
                {sessionBusy ? "처리 중…" : "기존 로그인 끊고 로그인"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🔐 최고관리자 · 부관리자 보안 확인 — 통과 전까지 프로그램을 가린다(2차 비밀번호 → 처음 보는 기기만 문자) */}
      {needPcMfa && !sessionConflict && !(window.__kpGateInline && window.location.pathname === "/transport-login") && (adminAuthAt === null
        ? <div className="fixed inset-0 z-[100002]" style={{ background: "linear-gradient(135deg, #061832 0%, #0B2554 50%, #0D2B66 100%)" }} />
        : <AdminLoginGate key={`${user.uid}:${adminAuthAt}`} user={user} authTime={adminAuthAt} sub={user.email !== TOTAL_MASTER_EMAIL} onCancel={() => signOut(auth).catch(() => {})} />)}

      {user && <React.Suspense fallback={null}><ManualHost /></React.Suspense>}
      {user && <CompanySwitchedToast />}
      {user && !IS_MOBILE_PREVIEW && !isPreviewMode() && <ForceUpdateHost company={userCompany} role={role || ""} linkedCompany={contractCo} />}
      {/* 🔐 2026-11-14 일반 계정 2차 인증(켠 계정만) — 로그인 화면 밖에서 들어온 경우(자동 로그인 · 다른 로그인 화면) */}
      {needUserMfa && !sessionConflict && !(window.__kpGateInline && window.location.pathname === "/transport-login") && (userAuthAt === null
        ? <div className="fixed inset-0 z-[100002]" style={{ background: "linear-gradient(135deg, #061832 0%, #0B2554 50%, #0D2B66 100%)" }} />
        : <UserLoginGate key={`${user.uid}:${userAuthAt}`} user={user} authTime={userAuthAt} kind={secProfile?.mfaKind || "pin"} onCancel={() => signOut(auth).catch(() => {})} />)}
      {/* 로그인했을 때 2차 인증을 쓸지 묻기 */}
      {mfaAsk && user && !needUserMfa && !sessionConflict && window.location.pathname !== "/transport-login" && <MfaAskModal user={user} mode={mfaAsk} onClose={() => setMfaAsk("")} />}

      {/* ⭐ 최고관리자 2차 인증 등록 안내 */}
      {mfaNag && masterPcPhone === "" && !needPcMfa && !sessionConflict && user && ( /* 🛠 2026-11-14 문자 인증(3단계)에서 번호를 등록하면 바로 사라진다 — 예전엔 인증을 마친 뒤 "번호를 등록해 주세요"가 또 떴다 */
        <div className="fixed inset-0 z-[100000] bg-black/55 flex items-center justify-center p-5">
          <div className="w-full max-w-[400px] bg-white rounded-2xl shadow-2xl overflow-hidden">
            <div className="bg-[#1B2B4B] px-6 py-5 text-white">
              <div className="text-[17px] font-black">PC 2차 인증을 등록해 주세요</div>
              <div className="text-[12.5px] text-white/70 mt-0.5">최고관리자 계정은 전체 회사 데이터를 다룰 수 있어 보안이 중요합니다</div>
            </div>
            <div className="px-6 py-5 text-[13.5px] text-gray-700 leading-relaxed">
              휴대폰 번호를 등록하면 <b>PC에서</b> 로그인할 때마다 비밀번호 다음에 <b>문자로 받은 인증번호 6자리</b>를 입력해야 프로그램이 열립니다. 모바일은 묻지 않습니다.
            </div>
            <div className="grid grid-cols-2 gap-2 px-6 pb-6">
              <button onClick={() => setMfaNag(false)} className="py-3 rounded-xl border border-gray-300 text-[14px] font-bold text-gray-700 hover:bg-gray-50">나중에</button>
              <button onClick={() => { setMfaNag(false); setMfaSetupOpen(true); }} className="py-3 rounded-xl bg-[#1B2B4B] text-white text-[14px] font-bold hover:bg-[#243a60]">지금 등록하기</button>
            </div>
          </div>
        </div>
      )}
      {mfaSetupOpen && user && <LoginManagerModal user={user} onClose={() => setMfaSetupOpen(false)} />}

      {/* ⭐ 다른 곳에서 연결이 끊겨 로그아웃됐다는 안내 */}
      {kickedReason && (
        <div className="fixed inset-0 z-[100000] bg-black/55 flex items-center justify-center p-5">
          <div className="w-full max-w-[380px] bg-white rounded-2xl shadow-2xl p-6 text-center">
            <div className="text-[17px] font-black text-[#1B2B4B]">로그아웃됐어요</div>
            <p className="text-[13.5px] text-gray-600 mt-2 leading-relaxed">
              {kickedReason === "duplicate" ? "같은 계정으로 다른 기기에서 로그인해서 이 기기는 로그아웃했어요."
                : kickedReason === "password" ? "비밀번호가 바뀌어서 이 기기는 로그아웃했어요. 새 비밀번호로 다시 로그인해 주세요."
                  : kickedReason === "admin" ? "관리자가 이 기기의 로그인을 끊었어요."
                    : `이 기기의 로그인이 끊겼어요. (${END_REASON_LABEL[kickedReason] || "연결 끊기"})`}
            </p>
            <button onClick={() => setKickedReason(null)} className="mt-5 w-full py-3 rounded-xl bg-[#1B2B4B] text-white text-[14px] font-bold">확인</button>
          </div>
        </div>
      )}

      <Router>
        <React.Suspense fallback={routeFallback}>
        {DRIVER_APP ? (
          // ⭐ 2026-11-08 기사앱 안 — 기사 화면 3개만. 나머지 주소(/login·/app·/signup·/preview·관리 화면 등)는 모두 기사 화면으로 돌려보낸다
          <Routes>
            <Route
              path="/driver-login"
              element={user && role === "driver" && approved && !driverBusy ? <Navigate to="/driver-home" replace /> : <DriverLogin />}
            />
            <Route
              path="/driver-register"
              element={user && role === "driver" && approved && !driverBusy ? <Navigate to="/driver-home" replace /> : <DriverRegister />}
            />
            <Route
              path="/driver-home"
              element={user && role === "driver" && approved ? <DriverHome /> : ((user && roleFor !== user.uid) || window.__kpDriverLeaving ? routeFallback : <Navigate to="/driver-login" replace />)}
            />
            <Route path="*" element={<Navigate to={user && role === "driver" && approved ? "/driver-home" : "/driver-login"} replace />} />
          </Routes>
        ) : (
        <Routes>
          <Route path="/" element={<Navigate to={rootRedirect} replace />} />

          <Route
            path="/login"
            element={
              user
                ? role === "driver"
                  ? <Navigate to="/driver-home" replace />
                  : role === "shipper"
                    ? (approved ? <Navigate to="/shipper" replace /> : <Navigate to="/shipper-pending" replace />)
                    : <Navigate to="/app" replace />
                : (isDriverApk ? <Navigate to="/driver-login" replace /> : <Login />)
            }
          />

          <Route path="/signup" element={<Signup />} />

          <Route
            path="/transport-login"
            element={(() => {
              const validating = sessionStorage.getItem("transportValidating") === "true";
              const skip = sessionStorage.getItem("skipLoginPopup") === "true";
              if (user && !validating && !skip) {
                return role === "driver"
                  ? <Navigate to="/driver-home" replace />
                  : role === "shipper"
                    ? (approved ? <Navigate to="/shipper" replace /> : <Navigate to="/shipper-pending" replace />)
                    : <Navigate to="/app" replace />;
              }
              if (isDriverApk) return <Navigate to="/driver-login" replace />;
              return <TransportLogin />;
            })()}
          />

          <Route
            path="/shipper-login"
            element={(() => {
              const shipperValidating = sessionStorage.getItem("shipperValidating") === "true";
              const skip = sessionStorage.getItem("skipLoginPopup") === "true";
              if (user && role === "shipper" && !shipperValidating && !skip) {
                return approved ? <Navigate to="/shipper" replace /> : <Navigate to="/shipper-pending" replace />;
              }
              return <ShipperLogin />;
            })()}
          />

          <Route path="/shipper-signup" element={<ShipperSignup />} />

          <Route
            path="/shipper-pending"
            element={
              user && role === "shipper"
                ? (approved ? <Navigate to="/shipper" replace /> : <ShipperPending />)
                : <Navigate to="/shipper-login" replace />
            }
          />

          <Route
            path="/shipper/*"
            element={
              user && (role === "shipper" || user.email === "tjddnqkf@naver.com")
                ? ((approved || user.email === "tjddnqkf@naver.com")
                    ? (isMobile ? <ShipperMobileApp /> : <ShipperApp />)
                    : <Navigate to="/shipper-pending" replace />)
                : <Navigate to="/shipper-login" replace />
            }
          />

          <Route
            path="/driver-login"
            element={user && role === "driver" && approved && !driverBusy ? <Navigate to="/driver-home" replace /> : <DriverPcGate><DriverLogin /></DriverPcGate>}
          />
          <Route
            path="/driver-register"
            element={user && role === "driver" && approved && !driverBusy ? <Navigate to="/driver-home" replace /> : <DriverPcGate><DriverRegister /></DriverPcGate>}
          />
          <Route
            path="/driver-home"
            element={user && role === "driver" && approved ? <DriverPcGate><DriverHome /></DriverPcGate> : (user && role === "totalMaster" && readViewAs()) ? <DriverHome /> : ((user && roleFor !== user.uid) || window.__kpDriverLeaving ? routeFallback : <Navigate to="/driver-login" replace />)}
          />
          {/* 👀 2026-11-22 관리자 "기사 화면 보기" — 최고관리자 · 부관리자가 기사를 골라 그 기사앱 화면을 보기 전용으로 연다 */}
          <Route path="/driver-view" element={<DriverViewAs />} />

          <Route
            path="/app"
            element={
              user && role !== "shipper" && role !== "driver" && approved
                ? (role === "totalMaster"
                    ? <EntryGate>{isMobile ? <MobileApp role={role} user={user} userCompany={userCompany} /> : <DispatchApp role={role} user={user} userCompany={userCompany} />}</EntryGate>
                    : isMobile ? <MobileApp role={role} user={user} userCompany={userCompany} /> : <DispatchApp role={role} user={user} userCompany={userCompany} />)
                : <Navigate to="/login" replace />
            }
          />

          {/* 🛰 최고관리자: 로그인할 때마다 "관리자 관리센터 / 배차 프로그램" 선택 */}
          <Route
            path="/choose"
            element={user && role === "totalMaster" ? <EntryChooser user={user} /> : <Navigate to="/app" replace />}
          />
          <Route
            path="/platform"
            element={user && role === "totalMaster" ? <PlatformCenter user={user} /> : <Navigate to="/app" replace />}
          />

          <Route path="/change-password" element={<ChangePassword />} />
          <Route path="/standard-fare" element={<StandardFare />} />
          <Route path="/upload" element={<UploadPage />} />
          <Route path="/driver-upload" element={<DriverSearchPage />} />
          <Route path="/no-access" element={<NoAccess />} />
          {/* ⭐ 2026-11-04 승인 전 둘러보기 없앰 — 배포 화면에서는 로그인으로 보낸다(개발 서버 점검용으로만 남김) */}
          <Route path="/preview" element={import.meta.env.DEV ? <PreviewApp /> : <Navigate to="/login" replace />} />
          <Route path="/preview-admin" element={import.meta.env.DEV ? <AdminPreview /> : <Navigate to="/login" replace />} />

          <Route
            path="*"
            element={
              user
                ? role === "shipper"
                  ? <Navigate to="/shipper" replace />
                  : role === "driver"
                    ? <Navigate to="/driver-home" replace />
                    : <Navigate to="/app" replace />
                : <Navigate to={rootRedirect} replace />
            }
          />
        </Routes>
        )}
        </React.Suspense>
      </Router>
    </>
  );
}
