// DriverHome.jsx — 지입기사 전용 앱 (리뉴얼)
import { isFleetGrade } from "../fleetGradesCore"; // 🚛 2026-11-20 사용자 요청 — 지입 · 직영 · 임대 · 분양(isFleetGrade) 모두 기사앱 오더 수락/거절 · 같은 기사앱 화면(예전엔 지입만)
import React, { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { platePeriods, periodFor, normPlate as histPlate } from "../driverVehicleHistory"; // ⭐ 2026-11-11 차량이력
import { pickCompanyLoc } from "../officeLocSync"; // 📍 2026-11-09 출근지 한 곳 관리
import { kpConfirm } from "../kpDialog";
import { deleteDocsAtomic } from "../DeleteProgress"; // ⭐ 2026-11-05 삭제 진행 창 + 한 번에 삭제
import { html2canvas } from "../lazyLoad"; // ⭐ 2026-11-02 속도 — 캡처 라이브러리는 처음 캡처할 때 받는다
import { db, auth, DEFAULT_COMPANY, FUNCTIONS_BASE, clearFcmToken } from "../firebase";
import { purgeOnSignOut } from "../sessionPurge"; // 🛠 2026-11-24 로그아웃 때 기기 저장본 정리
import { setViewOnly, setTenant, isViewOnly } from "../fsTenant"; // 👀 2026-11-22 관리자 "기사 화면 보기" — 보기 전용(저장 막음) · 그 기사 회사로 보기
import { readViewAs, clearViewAs } from "./DriverViewAs";
import {
  doc,
  getDoc,
  onSnapshot,
  addDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  serverTimestamp,
  increment,
  arrayUnion,
  Timestamp, deleteField, // 🚚 2026-11-09 자동 퇴근(지난 시각 기록 · 퇴근 미처리 표시 지우기)
  arrayRemove, // ⭐ 2026-11-02 점검 — 네이티브(APK) 푸시 토큰 저장 시 fcmTokensOut에서 이 기기 토큰을 빼기 위해 추가
} from "firebase/firestore";
import { setDoc, updateDoc } from "../orderWrite"; // ★ 오더 수정시각 자동 기록(여러 사용자 실시간 일치)
import { onAuthStateChanged, signOut } from "firebase/auth";
import { keepDriverLoginError } from "./driverLoginErrors"; // ⭐ 2026-11-11 로그인 방식 변경 안내
import { registerPlugin } from "@capacitor/core";
import { detectDriverClient } from "../driverClient"; // 📱 2026-11-26 기사앱인지 웹인지 관리자 화면에 보이게
import { DRIVER_APK_URL } from "../FleetDriverExtra"; // 📍 2026-11-26 웹 기사님께 [기사앱 받기]
import { useAddrGeo, computeFleetPhase, useFleetPhaseGeo, getCachedGeo, isPickupVisited, sortActiveOrders, isLoaded } from "../fleetGeo";
import { snapshotOrder, changedFields, changedLabels, changeDiff } from "../orderChange";
import { shouldAutoLoad } from "../autoLoadCore"; // 🚚 2026-11-10 자동 상차완료 판정
import { accumulateOdometer } from "../../functions/driverDutyCore.mjs"; // 🚚 2026-11-09 키로수 누적 · 퇴근 미처리
import { rotationCount, rotationDone, rotationLabel } from "../rotation";
import { haversineKm } from "../tmapFareCalc";
import VehicleCarePanel, { VehicleSetupWizard, shouldShowSetup } from "../VehicleCarePanel";
import { VehicleExpenseCards, PhotoDueCard } from "./DriverVehicleExpense"; // 🧾 2026-11-10 비용 영수증 · 정기 차량 사진
import { careSummary, vehicleDefaults } from "../vehicleCare";
import { insurerPhone } from "../vehicleLedgerData"; // 🚨 2026-11-10 교통사고 접수 → 내 차량 보험사 번호
import { toYmd } from "../../functions/fleetCareCore.mjs";
import DriverDocBox, { useDriverInbox, DriverPayInfoCard } from "./DriverDocBox";
import DriverNotices from "./DriverNotices"; // ⭐ 2026-11-03 회사 공지(공개 대상 "기사")
import { useDriverDocs, docProblems } from "../driverRequiredDocs";
import { useVehicleTypes } from "../vehicleTypes"; // 🚚 2026-11-02 회사 공용 차량종류
import MobileSelect from "../mobile/MobileSelect"; // ⭐ 2026-11-02 기본 select → 남색 바텀시트 선택기
import { LogisTag } from "../brand"; // 🔷 2026-11-04 LogisWeb 로고
// ⭐ 2026-11-05 출근 안내·새 오더 승인/거절·삭제 오더 안내 팝업, 빨간 숫자 배지, 알림 켜기 안내, 긴급 연락처(차량 담당자)
import DriverUpdateBanner from "./DriverUpdateBanner"; // ⭐ 2026-11-05 웹·APK 업데이트 안내
import SlideToConfirm from "./SlideToConfirm"; // 🟦 2026-11-26 밀어서 확인(2차 시안)
import DriverPayTab from "./DriverPayTab"; // 💰 2026-11-26 정산 탭(2차 시안)
import { SafetyEduMine, useEduPending } from "../SafetyEdu"; // 🦺 2026-11-24 안전교육
import { EduIcon, EduTile } from "../eduIcons";
import { CheckinPrompt, shouldPromptCheckin, WorkStartSetting, NewOrderPopup, ModifiedOrderPopup, DeletedOrdersPopup, PushSetupCard, RedBadge, useEmergencyContact, KP_RED, UrgentMemo } from "./DriverPopups";
import CustomDatePicker from "../CustomDatePicker"; // 📅 2026-11-07 날짜는 프로그램 달력으로
import "./driverTheme.css"; // ⭐ 2026-11-08 기사앱 리디자인 공통 테마
import { DRIVER_DARK_CSS } from "./driverDarkTheme"; // 🌙 2026-11-26 어두운 화면(2차 시안) — scripts/genFleetDark.mjs driver
import { startDarkGuard } from "../fleetDarkGuard";
import { useCompanyFeature } from "../companyFeatures";
// ⭐ 2026-11-08 업체 요청(회사별 기능) — 퇴근 키로수 입력 · 엔진오일(5만km, 4만km 알림)·타이어 표시
import { fetchLinkedCompanyInfo } from "../linkedCompanyInfo";
import { ODO_OIL_FEATURE, needOilConfirm, saveCheckoutKm, saveOilAck, oilInfo, OdoCheckoutSheet, OilAlertSheet, ChangeRecordSheet, OilTireCard, needFirstOdo, OdoFirstSheet } from "./DriverOdoOil";

// ⭐ 오더 타임라인 — 기사 행동(수락/거절/수정확인/상차지도착/상차완료/운송완료 등)을
// 오더 문서의 기사타임라인 배열에 "덮어쓰지 않고" 계속 쌓는다(관리자 지입차관리 타임라인).
// 🛠 2026-11-26 오더 저장이 서버 규칙에 막히면(예전 규칙이 아직 올라가 있을 때 — 상차완료근거 · 상차지도착일시 · 상차지도착근거 · 배차방식이
//  허용 칸에 없었다) 그 칸만 빼고 한 번 더 저장한다. 상차완료 시각 · 타임라인 같은 핵심은 그대로 남는다(firestore.rules 기사 수정 칸)
const NEW_DRIVER_KEYS = ["상차완료근거", "상차지도착일시", "상차지도착근거", "배차방식"];
async function updateOrderSafe(ref, data) {
  try { return await updateDoc(ref, data); } catch (e) {
    if (e?.code !== "permission-denied") throw e;
    const slim = Object.fromEntries(Object.entries(data).filter(([k]) => !NEW_DRIVER_KEYS.includes(k)));
    if (Object.keys(slim).length === Object.keys(data).length) throw e;
    return updateDoc(ref, slim);
  }
}

// 🛠 2026-11-27 수락 · 거절 직전에 오더를 서버에서 다시 읽어, 그사이 담당자가 차량을 바꿨거나 이미 처리된 오더면 멈춘다
//  (예전엔 바로 써서, 다른 기사로 바뀐 오더를 거절하면 새 기사의 배차가 지워질 수 있었다). 읽기가 막히면 예전처럼 진행.
const _plateKey = (v) => String(v ?? "").replace(/\s/g, "");
async function orderStillMine(ref, localOrder, okStates = ["대기"]) {
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return false;
    const cur = snap.data() || {};
    if (_plateKey(localOrder?.차량번호) && _plateKey(cur.차량번호) !== _plateKey(localOrder.차량번호)) return false;
    if (!okStates.includes(String(cur.기사확인상태 || ""))) return false;
    return true;
  } catch { return true; }
}

// 🛠 2026-11-27 인터넷이 끊기면 저장이 "서버가 받았다"는 응답을 끝없이 기다려 출근 · 수락 · 완료 버튼이 잠긴 채로 있었다
//  — 4초까지만 기다리고 화면은 풀어 준다(저장은 휴대폰에 남아 있다가 연결되면 서버로 보내진다)
async function writeSoon(p, ms = 4000) {
  let late = false;
  const t = new Promise((r) => setTimeout(() => { late = true; r("queued"); }, ms));
  const w = Promise.resolve(p).then(() => "saved", (e) => { if (late) { console.warn("[기사앱] 연결 뒤 저장 실패", e?.code || e); return "failed"; } throw e; });
  return Promise.race([w, t]);
}
const errCode = (e) => (e?.code ? ` (${String(e.code).replace(/^firestore\//, "")})` : ""); // 오류가 나면 무슨 오류인지 알 수 있게

const tlLog = (type, by, extra = {}) => ({
  기사타임라인: arrayUnion({ type, at: Date.now(), by: by || "", ...extra }),
});

// Capacitor 네이티브 컨텍스트 여부 확인
const isNative = () => typeof window !== "undefined" && !!(window.Capacitor?.isNativePlatform?.());

// 전화번호 하이픈 자동 포맷 (PC/모바일 formatPhone과 동일 규칙)
function formatPhone(phone) {
  const p = String(phone ?? "").replace(/[^\d]/g, "");
  // ⭐ 2026-11-02 화면 점검 — 서울 02 번호(9·10자리)가 "020000000"처럼 하이픈 없이 보였다
  if (p.startsWith("02")) {
    if (p.length === 9) return `02-${p.slice(2, 5)}-${p.slice(5)}`;
    if (p.length === 10) return `02-${p.slice(2, 6)}-${p.slice(6)}`;
    return p;
  }
  if (p.length === 11) return `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}`; // 010-XXXX-XXXX · 지역번호 3-4-4
  if (p.length === 10) return `${p.slice(0, 3)}-${p.slice(3, 6)}-${p.slice(6)}`; // 지역번호 3-3-4
  if (p.length === 8 && /^1[5-9]/.test(p)) return `${p.slice(0, 4)}-${p.slice(4)}`; // 대표번호 1588-XXXX
  return p;
}

// ⭐ 사용자 요청 — 차량종류/톤수/거주지를 기사 본인도 수정할 수 있어야 한다.
// DriverRegister.jsx 가입 화면과 같은 목록을 그대로 쓴다.
const VEHICLE_CATEGORIES = ["라보/다마스", "카고", "윙바디", "탑차", "냉장/냉동윙", "냉장/냉동탑", "직접입력"];
// ⭐ DriverRegister.jsx와 동일한 목록(PC 차량제원표 CARGO_VEHICLE_SPEC_TABLE 기준)
const TON_OPTIONS = [
  "1톤", "1톤 장축", "1.4톤", "1.4톤 장축", "2.5톤", "3.5톤", "3.5톤 장축", "3.5톤 와이드",
  "5톤", "5톤 플러스", "5톤 축", "8톤", "8톤 특장", "9.5톤", "11톤", "11톤 장축", "11톤 후축",
  "14톤", "14톤 후축", "18톤", "22톤", "25톤", "추레라",
];
const RESIDENCE_PROVINCES = ["서울", "인천", "경기", "강원", "충북", "충남", "대전", "세종", "전북", "전남", "광주", "경북", "경남", "대구", "울산", "부산", "제주"];
const RESIDENCE_SUB_REGIONS = {
  경기: ["수원", "성남", "고양", "용인", "부천", "안산", "안양", "남양주", "화성", "평택", "의정부", "시흥", "파주", "김포", "광명", "군포", "광주", "이천", "양주", "오산", "구리", "안성", "포천", "의왕", "하남", "여주", "동두천", "과천", "가평", "양평", "연천"],
};

// ⭐ 네이티브 위치 서비스(KpLocation) — android/app/src/main/java/com/kpflow/driver/
// KpLocationService.java. 예전 BackgroundGeolocation 플러그인은 위치를 웹화면(JS)으로
// 넘겨 JS가 Firestore에 쓰는 구조라, 앱이 백그라운드로 가서 웹화면이 멈추면 전송도
// 끊겼다. 새 서비스는 네이티브에서 직접 Firestore(REST)에 기록하므로 화면이 꺼지거나
// 다른 앱을 써도 계속 전송된다. JS는 화면 표시용 위치만 이벤트로 받는다.
// ⚠️ 버그수정(진짜 원인) — Capacitor 플러그인 객체(Proxy)는 모든 속성을 함수로 돌려주기
// 때문에 "then"도 있는 것처럼 보인다(thenable). 예전처럼 async 함수에서 플러그인을
// return 하면 Promise가 그 가짜 then을 호출하고 영원히 끝나지 않아, 플러그인을 한 번도
// 못 쓰고 "GPS 대기중"에 멈춰 있었다(이전 BackgroundGeolocation 방식도 같은 문제).
// 플러그인 객체는 절대 Promise로 넘기지 말고 콜백 인자로만 전달한다.
const KpLocation = registerPlugin("KpLocation");
function withKpLoc(fn) {
  if (!isNative()) return Promise.resolve();
  try { return Promise.resolve(fn(KpLocation)); } catch (e) { return Promise.reject(e); }
}

// ⭐ 2026-11-02 점검 — APK(안드로이드 앱)는 WebView라 웹 푸시(saveFcmToken)가 동작하지 않아 기사 푸시 토큰이
//  한 번도 저장되지 않았다(신규 오더·취소·차량관리 알림 전부 미발송). 네이티브에서는 Capacitor
//  PushNotifications 플러그인으로 토큰을 받아 users/{uid}에 저장한다.
//  ⚠️ 실제 동작하려면 @capacitor/push-notifications 설치 + android/app/google-services.json + npx cap sync 필요.
//  플러그인이 아직 없으면 isPluginAvailable 검사로 조용히 건너뛴다(기존 동작과 동일).
//  (플러그인 객체는 thenable이라 Promise로 넘기지 않고 콜백 안에서만 쓴다 — 위 KpLocation 주석 참고)
const PushNotifications = registerPlugin("PushNotifications");
const KpWidget = registerPlugin("KpWidget"); // 🟦 2026-11-26 홈 화면 위젯(android KpWidgetPlugin)
const NativeAppPlugin = registerPlugin("App"); // 📱 2026-11-24 안드로이드 뒤로가기 버튼(backButton) · 앱 내리기
let nativePushRegisteredUid = "";
function registerNativePush(uid) {
  if (!uid || nativePushRegisteredUid === uid) return;
  if (!window.Capacitor?.isPluginAvailable?.("PushNotifications")) {
    console.warn("[FCM] PushNotifications 플러그인이 APK에 없습니다 — 네이티브 푸시 토큰을 저장할 수 없습니다.");
    return;
  }
  nativePushRegisteredUid = uid;
  (async () => {
    try {
      const perm = await PushNotifications.requestPermissions();
      if (perm?.receive !== "granted") { console.warn("[FCM] 알림 권한이 허용되지 않았습니다:", perm?.receive); nativePushRegisteredUid = ""; return; }
      await PushNotifications.addListener("registration", (t) => {
        const token = t?.value;
        if (!token) return;
        updateDoc(doc(db, "users", uid), { fcmToken: token, fcmTokenAt: Date.now(), fcmTokens: arrayUnion(token), fcmTokensOut: arrayRemove(token) })
          .then(() => { try { localStorage.setItem("kpFcmToken", token); } catch { /* 무시 */ } })
          .catch((e) => console.error("[FCM] 네이티브 토큰 저장 실패:", e));
      });
      await PushNotifications.addListener("registrationError", (e) => console.error("[FCM] 네이티브 푸시 등록 실패:", e));
      // ⭐ 2026-11-05 알림 채널 "orders"(중요도 높음 = 화면 위 배너 + 소리) — 서버가 android.notification.channelId:"orders"로 보낸다
      try { await PushNotifications.createChannel({ id: "orders", name: "배차·출근 알림", description: "새 오더·오더 취소·출근 시간 알림", importance: 5, visibility: 1, vibration: true }); } catch { /* 예전 플러그인 — 기본 채널 사용 */ }
      // 알림을 눌러 앱이 열리면 기사 홈으로
      try { await PushNotifications.addListener("pushNotificationActionPerformed", () => { if (!String(window.location.pathname).startsWith("/driver-home")) window.location.href = "/driver-home"; }); } catch { /* 무시 */ }
      await PushNotifications.register();
    } catch (e) {
      nativePushRegisteredUid = "";
      console.error("[FCM] 네이티브 푸시 등록 오류:", e);
    }
  })();
}

// ⭐ 2026-11-02 점검 — 운행일지 '이미지 저장'이 APK에서 아무것도 저장되지 않던 문제(WebView는 data: URL
//  다운로드를 무시하고 오류도 없음). 네이티브는 Filesystem+Share 플러그인이 있으면 파일로 저장 후 공유,
//  없으면 안내 토스트를 띄운다(조용히 실패하지 않게). 모바일 브라우저는 Web Share(파일)를, PC는 기존 <a download>를 쓴다.
//  ⚠️ APK에서 실제 저장하려면 @capacitor/filesystem, @capacitor/share 설치 + npx cap sync 필요.
const NativeFilesystem = registerPlugin("Filesystem");
const NativeShare = registerPlugin("Share");
async function saveCanvasImage(canvas, name, showToast) {
  const dataUrl = canvas.toDataURL("image/png");
  if (isNative()) {
    const cap = window.Capacitor;
    if (cap?.isPluginAvailable?.("Filesystem") && cap?.isPluginAvailable?.("Share")) {
      const res = await NativeFilesystem.writeFile({ path: name, data: dataUrl.split(",")[1], directory: "DOCUMENTS", recursive: true });
      await NativeShare.share({ title: name, url: res?.uri });
      return;
    }
    showToast("앱에서는 아직 이미지를 저장할 수 없어요. 화면 캡처를 이용해 주세요.");
    return;
  }
  try {
    if (navigator.canShare && typeof File !== "undefined") {
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], name, { type: "image/png" });
      if (navigator.canShare({ files: [file] }) && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "")) {
        await navigator.share({ files: [file], title: name });
        return;
      }
    }
  } catch (e) {
    if (e?.name === "AbortError") return; // 사용자가 공유 취소
  }
  const a = document.createElement("a");
  a.download = name;
  a.href = dataUrl;
  a.click();
}

function openNativeAppSettings() {
  withKpLoc((plugin) => plugin.openAppSettings()).catch(() => {});
}
function requestNativeIgnoreBattery() {
  withKpLoc((plugin) => plugin.requestIgnoreBattery()).catch(() => {});
}
function stopNativeTracking() {
  if (!isNative()) return Promise.resolve();
  return withKpLoc((plugin) => plugin.stop()).catch(() => {});
}

// 📍 2026-11-26 관리자가 [위치 설정 요청]을 보내면 뜨는 창 — 무엇이 문제인지 보여 주고 버튼 하나로 설정 화면을 연다.
//  [다 했어요]를 누르면 drivers 문서에 locFixDoneAt · locHealth 를 남겨 관리자 화면에 "확인했어요"로 보인다
function LocFixSheet({ uid, askBy, onDone }) {
  const native = isNative();
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!native) return undefined;
    let alive = true;
    const poll = () => withKpLoc((p) => p.status()).then((r) => { if (alive && r) setSt(r); }).catch(() => {});
    poll();
    const t = setInterval(poll, 2000);
    return () => { alive = false; clearInterval(t); };
  }, [native]);
  const done = async () => {
    setBusy(true);
    const patch = { locFixDoneAt: serverTimestamp() };
    if (st) patch.locHealth = { running: !!st.running, fg: !!st.locationGranted, bg: !!st.backgroundGranted, battery: !!st.ignoringBattery };
    if (st) patch.locHealthAt = serverTimestamp();
    try { await updateDoc(doc(db, "drivers", uid), patch); } catch (_) { /* 다음에 다시 */ }
    setBusy(false);
    onDone?.();
  };
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent || "");
  const item = (ok, title, how, btn, onClick) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 0", borderTop: "1px solid #EEF1F6" }}>
      <span style={{ width: 26, height: 26, borderRadius: 99, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, color: "#fff", background: ok ? "#10B981" : "#EF4444" }}>{ok ? "✓" : "!"}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 15.5, fontWeight: 800, color: "#0F1A30" }}>{title}</span>
        {!ok && <span style={{ display: "block", fontSize: 13.5, color: "#5B6B85", marginTop: 2 }}>{how}</span>}
      </span>
      {!ok && btn && <button type="button" onClick={onClick} style={{ flexShrink: 0, padding: "8px 12px", borderRadius: 10, border: "none", background: "#1B2B4B", color: "#fff", fontSize: 14, fontWeight: 800 }}>{btn}</button>}
    </div>
  );
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 9000, background: "rgba(15,26,48,.55)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: 520, background: "#fff", borderRadius: "18px 18px 0 0", padding: "20px 18px calc(18px + env(safe-area-inset-bottom))" }}>
        <div style={{ fontSize: 19, fontWeight: 900, color: "#0F1A30" }}>위치 설정을 확인해 주세요</div>
        <div style={{ fontSize: 14.5, color: "#5B6B85", marginTop: 4, marginBottom: 8 }}>{askBy ? `${askBy}님이 요청했어요. ` : ""}회사 관제 화면에 위치가 안 가고 있어요.</div>
        {native ? (
          <>
            {item(!!st?.locationGranted && !!st?.backgroundGranted, "위치 권한 '항상 허용'", "[설정 열기] → 권한 → 위치 → '항상 허용'을 눌러 주세요", "설정 열기", openNativeAppSettings)}
            {item(!!st?.ignoringBattery, "배터리 '제한 없음'", "[허용하기]를 누르고 '허용'을 눌러 주세요. 안 되면 설정 열기 → 배터리 → '제한 없음'", "허용하기", requestNativeIgnoreBattery)}
            {item(!!st?.running, "위치 전송 켜짐", "퇴근 · 휴차 중이면 꺼져 있는 게 맞아요. 출근하면 다시 켜져요", null, null)}
          </>
        ) : (
          <div style={{ padding: "12px 0", borderTop: "1px solid #EEF1F6", fontSize: 14.5, color: "#0F1A30", lineHeight: 1.55 }}>
            지금 인터넷(웹)으로 쓰고 있어요. 이렇게 쓰면 화면을 끄거나 닫는 순간 위치가 끊겨요.
            {ios ? " 아이폰은 이 화면을 켜 둔 채로 운행해 주세요." : " 기사앱을 설치하면 앱을 닫아도 위치가 계속 가요."}
            {!ios && <a href={DRIVER_APK_URL} style={{ display: "block", marginTop: 10, textAlign: "center", padding: "11px 0", borderRadius: 10, background: "#1B2B4B", color: "#fff", fontWeight: 800, textDecoration: "none" }}>기사앱 받기</a>}
          </div>
        )}
        <button type="button" onClick={done} disabled={busy} style={{ marginTop: 12, width: "100%", padding: "14px 0", borderRadius: 12, border: "none", background: "#2D4C82", color: "#fff", fontSize: 16, fontWeight: 900 }}>{busy ? "저장 중…" : "다 했어요"}</button>
      </div>
    </div>
  );
}

// 설정 탭 — 네이티브 실시간 위치 전송 상태 표시(3초마다 갱신)
function NativeTrackingStatus() {
  const [st, setSt] = useState(null);
  useEffect(() => {
    let alive = true;
    const poll = () => withKpLoc(p => p.status()).then(r => { if (alive && r) setSt(r); }).catch((e) => { if (alive) setSt({ error: String(e?.message || e) }); });
    poll();
    const t = setInterval(poll, 3000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  if (!st) return null;
  if (st.error) return <div style={{ fontSize: 14.5, color: "#0F1A30", marginBottom: 10 }}>위치 서비스 오류: {st.error}</div>;
  const row = (label, ok, okText, ngText) => (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14.5, padding: "3px 0" }}>
      <span style={{ color: "#5B6B85" }}>{label}</span>
      <span style={{ fontWeight: 800, color: ok ? "#1B2B4B" : "#0F1A30" }}>{ok ? okText : ngText}</span>
    </div>
  );
  return (
    <div style={{ background: "#f8fafc", borderRadius: 10, padding: "8px 10px", marginBottom: 10 }}>
      {row("실시간 위치 전송", st.running, "동작중", "중지됨")}
      {row("위치 권한", st.locationGranted, "허용", "거부")}
      {row("배터리 최적화", st.ignoringBattery, "제한 없음", "제한됨(해제 필요)")}
      {!st.running && window.__kpStartErr && <div style={{ fontSize: 13.5, color: "#0F1A30", marginTop: 4 }}>시작 오류: {window.__kpStartErr}</div>}
    </div>
  );
}

// KST 날짜 문자열 (YYYY-MM-DD) — UTC 대신 KST 기준 오늘 날짜
function kstDateStr(d = new Date()) {
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

// ─── 상태 설정 ───────────────────────────────────────────────────────────────
const STATUS_CONFIG = {
  대기:      { color: "#5B6B85", label: "대기" },
  출근:      { color: "#1B2B4B", label: "출근" },
  상차중:    { color: "#3A4A66", label: "상차중" },
  운송중:    { color: "#1B2B4B", label: "운송중" },
  하차중:    { color: "#3A4A66", label: "하차중" },
  복귀중:    { color: "#3A4A66", label: "복귀중" },
  휴식:      { color: "#9AA9C3", label: "휴식" },
  휴차:      { color: "#3A4A66", label: "휴차" },
  퇴근:      { color: "#0F1A30", label: "퇴근" },
  최종퇴근:  { color: "#0F1A30", label: "최종퇴근" },
};

// 다음 액션 정의 (현재 상태에 따른 컨텍스트 버튼)
function getActions(status, isFinalCheckout) {
  switch (status) {
    case "대기":
    case null:
    case undefined:
      return [
        { label: "출근", status: "출근", primary: true },
        { label: "휴차 처리", status: "휴차", primary: false },
      ];
    case "퇴근":
      if (isFinalCheckout) return [{ label: "출근", status: "출근", primary: true }];
      return [
        { label: "출근", status: "출근", primary: true },
        { label: "휴차 처리", status: "휴차", primary: false },
        { label: "최종 퇴근 완료 (당일 종료)", status: "최종퇴근", primary: false },
      ];
    case "출근":
      return [
        { label: "상차 시작", status: "상차중", primary: true },
        { label: "대기", status: "대기", primary: false },
        { label: "휴식", status: "휴식", primary: false },
        // ⭐ 2026-11-10 출근 후에는 휴차 대신 퇴근(같은 뜻) — 휴차 처리는 출근 전에만
        { label: "퇴근", status: "퇴근", primary: false },
      ];
    case "상차중":
      return [
        { label: "상차 완료 (운행 시작)", status: "운송중", primary: true },
      ];
    case "운송중":
      return [
        { label: "하차 시작", status: "하차중", primary: true },
        { label: "대기", status: "대기", primary: false },
      ];
    case "하차중":
      return [
        { label: "하차 완료 (복귀)", status: "복귀중", primary: true },
      ];
    case "복귀중":
      return [
        { label: "다음 상차 시작", status: "상차중", primary: true },
        { label: "대기", status: "대기", primary: false },
        { label: "퇴근", status: "퇴근", primary: false },
      ];
    case "휴식":
      return [
        { label: "대기로 복귀", status: "대기", primary: true },
        { label: "상차 시작", status: "상차중", primary: false },
      ];
    case "휴차":
      return [
        { label: "대기로 복귀", status: "대기", primary: true },
      ];
    default:
      return [
        { label: "상차 시작", status: "상차중", primary: true },
        { label: "대기", status: "대기", primary: false },
        { label: "퇴근", status: "퇴근", primary: false },
      ];
  }
}

// 🔔 2026-11-26 사용자 요청 — 기사가 알림(푸시)을 꺼도 앱을 켜 둔 동안에는 새 오더 · 수정 · 취소를 소리 · 진동으로 알린다.
//  (휴대폰 푸시는 서버가 driverPushEnabled 로 거르지만, 이 소리는 앱 화면 안에서만 울리므로 설정과 상관없다)
//  브라우저는 손가락으로 한 번 누른 뒤에만 소리를 낼 수 있어 첫 터치 때 소리 장치를 깨워 둔다.
let _chimeCtx = null;
function _chimeCtxGet() {
  try { if (!_chimeCtx) { const C = window.AudioContext || window.webkitAudioContext; if (C) _chimeCtx = new C(); } } catch { _chimeCtx = null; }
  return _chimeCtx;
}
if (typeof window !== "undefined") {
  const wake = () => { const c = _chimeCtxGet(); try { if (c && c.state === "suspended") c.resume(); } catch { /* 무시 */ } };
  window.addEventListener("pointerdown", wake, { passive: true });
}
function inAppChime() {
  try { if (document.visibilityState !== "visible") return; } catch { return; }
  try { navigator.vibrate?.([220, 90, 220]); } catch { /* 무시 */ }
  const c = _chimeCtxGet();
  if (!c) return;
  try {
    if (c.state === "suspended") c.resume();
    const t0 = c.currentTime + 0.02;
    [[880, 0], [1318.5, 0.16]].forEach(([f, d]) => {
      const o = c.createOscillator(); const g = c.createGain();
      o.type = "sine"; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.35, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.45);
      o.connect(g); g.connect(c.destination); o.start(t0 + d); o.stop(t0 + d + 0.5);
    });
  } catch { /* 무시 */ }
}

const TAB_ORDER = ["home", "logs", "pay", "vehicle", "docs", "contacts", "settings"]; // 하단 탭 순서

function formatDuration(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}시간 ${m}분`;
  return `${m}분`;
}

function formatTime(date) {
  if (!date) return "--:--";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

// ─── 지입 기사 오더 알림 카드 ──────────────────────────────────────────────────
// ⭐ 버그수정 — createdByEmail(계정 아이디)로 폴백하면 기사 화면에 관리자 이메일이
// 그대로 노출된다. 실명이 없으면 이메일 대신 "-"로 표시한다.
// ⭐ 운행기록 "오더결과" — 수락 이후 결과: 운송완료(초록) / 배차취소(주황, 기사만 빠짐) / 오더취소(빨강, 오더 삭제)
function orderResultOf(o) {
  if (o?.__archived) {
    return o.archivedReason === "기사취소" ? { label: "배차취소", color: "#ea580c" } : { label: "오더취소", color: "#0F1A30" };
  }
  return { label: "운송완료", color: "#1B2B4B" };
}

function orderCreatorLabel(o) {
  // 계정 아이디(이메일·이메일 앞부분)는 이름이 아니므로 건너뛴다
  const em = String(o?.createdByEmail || o?.작성자 || "").trim().toLowerCase();
  const idPart = em.split("@")[0];
  const ok = (v) => { const t = String(v || "").trim().toLowerCase(); return t && !t.includes("@") && !(idPart && t === idPart); };
  return [o?.등록자명, o?.createdByName, o?.등록자].find(ok) || "-";
}

// 배차담당자(오더 등록자) 연락처 — users/{createdByUid}.전화번호를 조회해 전화 버튼을 띄운다.
// 담당자가 "내 정보"에서 연락처를 아직 입력하지 않았으면 버튼 없이 이름만 보인다.
// ⭐ 버그수정 — 오더에 등록자명/createdByName/등록자가 전부 비어있으면(최고관리자가
// 직접 등록한 테스트 오더 등) orderCreatorLabel이 createdByEmail(계정 아이디)로
// 폴백해 기사 화면에 이메일이 그대로 노출됐다. users/{uid}.name(실명)을 함께
// 조회해 이메일보다 먼저 쓰도록 한다 — DispatchApp.jsx의 등록자 실명 표시와 동일한 소스.
function DispatcherLine({ order: o }) {
  const [phone, setPhone] = useState("");
  const [fetchedName, setFetchedName] = useState("");
  const creatorEmail = String(o?.createdByEmail || o?.작성자 || "").trim().toLowerCase();
  useEffect(() => {
    const uid = o?.createdByUid;
    let cancelled = false;
    const apply = (d = {}) => {
      if (cancelled) return;
      setPhone(d.전화번호 || d.phone || "");
      setFetchedName(String(d.name || d.이름 || "").trim());
    };
    // ⭐ 실명은 users 문서(내 정보의 이름)를 최우선으로 쓴다 — 오더에 저장된 등록자명은
    // 저장 시점에 실명이 아직 안 불러와져 계정 아이디(이메일 앞부분)로 들어간 경우가 있다.
    // 모바일로 등록한 예전 오더는 createdByUid가 없어 이메일로 찾는다.
    // 🔒 2026-11-23 기사는 직원 문서(users)를 읽지 않는다 — 서버가 기사용 오더 사본에 담당자 이름 · 전화(o.담당자)를 넣어 준다
    void uid; void creatorEmail;
    apply(o?.담당자 && typeof o.담당자 === "object" ? o.담당자 : {});
    return () => { cancelled = true; };
  }, [o?.createdByUid, creatorEmail, o?.담당자?.name, o?.담당자?.phone]); // eslint-disable-line react-hooks/exhaustive-deps
  // 계정 아이디(이메일 또는 이메일 앞부분)는 이름이 아니므로 건너뛴다
  const idPart = creatorEmail.split("@")[0];
  const isAccountId = (v) => { const t = String(v || "").trim().toLowerCase(); return !t || t.includes("@") || (idPart && t === idPart); };
  const label = [fetchedName, o?.등록자명, o?.createdByName, o?.등록자].find(v => !isAccountId(v)) || "-";
  return (
    <div style={{ fontSize: 16, color: "#5B6B85", marginTop: 12, padding: "10px 12px", borderRadius: 14, background: "#F5F8FD", border: "1px solid #E6EBF3", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <span>배차담당 <b style={{ color: "#0B1428", fontSize: 17 }}>{label}</b></span>
      {phone && (
        <a href={`tel:${phone.replace(/[^0-9]/g, "")}`} style={PILL_DARK}>📞 전화</a>
      )}
    </div>
  );
}

// ⭐ 사용자 요청 — 오더장 상차지/하차지에서 바로 내비 실행(티맵/카카오/네이버 중 선택).
// 누른 곳(상차지 또는 하차지)의 주소가 도착지로 자동 입력된다. 마지막으로 고른 앱은 기억해 강조.
const NAV_APPS = [
  { key: "tmap", label: "티맵", color: "#0F1A30", pkg: "com.skt.tmap.ku",
    url: (n, a, g) => g ? `tmap://route?goalname=${encodeURIComponent(n || a)}&goalx=${g.lng}&goaly=${g.lat}` : `tmap://search?name=${encodeURIComponent(a)}` },
  { key: "kakao", label: "카카오맵(내비)", color: "#2D4C82", pkg: "net.daum.android.map",
    url: (n, a, g) => g ? `kakaomap://route?ep=${g.lat},${g.lng}&by=CAR` : `kakaomap://search?q=${encodeURIComponent(a)}` },
  { key: "naver", label: "네이버지도", color: "#4B6CB7", pkg: "com.nhn.android.nmap",
    url: (n, a, g) => g ? `nmap://navigation?dlat=${g.lat}&dlng=${g.lng}&dname=${encodeURIComponent(n || a)}&appname=com.kpflow.driver` : `nmap://search?query=${encodeURIComponent(a)}&appname=com.kpflow.driver` },
];
function NavButton({ title, name, addr }) {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState(null);
  const geo = useAddrGeo(addr || null);
  let last = "";
  try { last = localStorage.getItem("kpNavApp") || ""; } catch (_) {}
  const launch = (app) => {
    try { localStorage.setItem("kpNavApp", app.key); } catch (_) {}
    setOpen(false);
    const startedAt = Date.now();
    window.location.href = app.url(name, addr, geo || null);
    // 앱이 안 열리고(미설치) 화면이 그대로면 설치 안내
    setTimeout(() => {
      if (document.visibilityState === "visible" && Date.now() - startedAt < 2500) setNotice(app);
    }, 1800);
  };
  return (
    <>
      <button onClick={() => setOpen(true)}
        style={PILL_DARK}>
        <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.6" viewBox="0 0 24 24"><path d="M3 11l18-8-8 18-2-8-8-2z" strokeLinejoin="round" /></svg>
        길안내
      </button>
      {open && (
        <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 99999, background: "rgba(15,23,42,.5)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 480, background: "#fff", borderRadius: "18px 18px 0 0", padding: "18px 18px 26px" }}>
            <div style={{ width: 40, height: 4, borderRadius: 2, background: "#E3E8F0", margin: "0 auto 14px" }} />
            <div style={{ fontSize: 17, fontWeight: 800, color: "#1B2B4B" }}>{title}지로 길안내</div>
            <div style={{ fontSize: 15.5, color: "#5B6B85", marginTop: 4, marginBottom: 14, wordBreak: "break-word" }}>{name ? `${name} · ` : ""}{addr}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {NAV_APPS.map(app => (
                <button key={app.key} onClick={() => launch(app)}
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px", borderRadius: 14, border: last === app.key ? "2px solid #1B2B4B" : "1.5px solid #E1E7F0", background: "#fff", cursor: "pointer" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                    <span style={{ width: 30, height: 30, borderRadius: 8, background: app.color, color: app.text || "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 15.5, fontWeight: 900 }}>{app.label.slice(0, 1)}</span>
                    <span style={{ fontSize: 17, fontWeight: 800, color: "#0F1A30" }}>{app.label}</span>
                  </span>
                  {last === app.key && <span style={{ fontSize: 13.5, fontWeight: 800, color: "#1B2B4B", background: "#eef1f6", padding: "2px 8px", borderRadius: 20 }}>최근 사용</span>}
                </button>
              ))}
            </div>
            {geo === undefined && <div style={{ fontSize: 13.5, color: "#9AA9C3", marginTop: 10 }}>도착지 좌표 확인중… (지금 눌러도 주소 검색으로 열립니다)</div>}
          </div>
        </div>
      )}
      {notice && (
        <div onClick={() => setNotice(null)} style={{ position: "fixed", inset: 0, zIndex: 99999, background: "rgba(15,23,42,.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 20, padding: 20, maxWidth: 340, width: "100%" }}>
            <div style={{ fontSize: 17, fontWeight: 800, color: "#1B2B4B", marginBottom: 6 }}>{notice.label} 앱이 열리지 않나요?</div>
            <div style={{ fontSize: 15.5, color: "#5B6B85", lineHeight: 1.5, marginBottom: 14 }}>휴대폰에 앱이 설치되어 있지 않으면 설치 후 다시 눌러주세요.</div>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setNotice(null)} style={{ flex: 1, padding: 12, borderRadius: 10, border: "1.5px solid #C9D2E0", background: "#fff", fontWeight: 800, color: "#3A4A66" }}>닫기</button>
              <button onClick={() => { const p = notice.pkg; setNotice(null); window.location.href = `market://details?id=${p}`; }}
                style={{ flex: 1.3, padding: 12, borderRadius: 10, border: "none", background: "#1B2B4B", color: "#fff", fontWeight: 800 }}>앱 설치하기</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ⭐ 2026-11-08 리디자인 — 오더장 안 버튼(복사·길안내·전화)은 손가락으로 누르기 쉽게 크게(높이 40)
const PILL = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, height: 40, padding: "0 14px", borderRadius: 12, fontSize: 15, fontWeight: 800, flexShrink: 0, cursor: "pointer", textDecoration: "none", whiteSpace: "nowrap" };
const PILL_DARK = { ...PILL, color: "#fff", background: "linear-gradient(135deg,#0F1D3A,#2D4C82)", border: "none", boxShadow: "0 6px 14px rgba(15,29,58,.22)" };
const PILL_LIGHT = { ...PILL, color: "#1B2B4B", background: "#fff", border: "1.5px solid #C9D6EA" };
// 관리자가 수정한 항목 — 빨간색 + 천천히 깜빡임
const CHG = { color: "#0F1A30", fontWeight: 800, animation: "kpRedBlink 1.4s ease-in-out infinite" };
function LocBlock({ title, name, addr, when, manager, managerPhone, onCopy, chName, chAddr, chWhen, chManager }) {
  // ⭐ 2026-11-08 리디자인 — 오더장 상차/하차: 왼쪽 표식 + 큰 장소명, 주소 아래 [복사][길안내] 버튼 줄
  const isLoad = title === "상차";
  return (
    <div style={{ display: "flex", gap: 12, padding: "12px 0", borderBottom: "1px solid #EEF2F8" }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0, paddingTop: 2 }}>
        <span style={{ width: 40, height: 40, borderRadius: 13, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 900, color: "#fff", background: isLoad ? "linear-gradient(135deg,#0F1D3A,#2D4C82)" : "linear-gradient(135deg,#3A4A66,#6B7C99)", boxShadow: "0 6px 14px rgba(15,29,58,.18)" }}>{title}</span>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 18.5, fontWeight: 900, color: "#0B1428", wordBreak: "break-word", letterSpacing: "-0.3px", ...(chName ? CHG : {}) }}>{name || "-"}</span>
          <span style={{ fontSize: 15.5, fontWeight: 800, color: "#2D4C82", flexShrink: 0, ...(chWhen ? CHG : {}) }}>{when}</span>
        </div>
        {addr && (
          <>
            <div style={{ fontSize: 15.5, color: "#3A4A66", marginTop: 4, wordBreak: "break-word", lineHeight: 1.45, ...(chAddr ? CHG : {}) }}>{addr}</div>
            <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
              <button onClick={() => onCopy(addr, `${title}지 주소`)} style={PILL_LIGHT}>복사</button>
              <NavButton title={title} name={name} addr={addr} />
            </div>
          </>
        )}
        {manager && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 15.5, color: "#5B6B85", fontWeight: 700, ...(chManager ? CHG : {}) }}>{manager}{managerPhone ? ` · ${formatPhone(managerPhone)}` : ""}</span>
            {managerPhone && (
              <a href={`tel:${String(managerPhone).replace(/[^0-9]/g, "")}`} style={PILL_DARK}>📞 전화</a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function OrderDetailBody({ o, onCopy, changed = [] }) {
  const fmtDT = (date, time) => [date, time || "즉시"].filter(Boolean).join(" ");
  const ch = new Set(changed);
  const any = (...f) => f.some(x => ch.has(x));
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <style>{`@keyframes kpRedBlink { 0%,100% { opacity: 1; } 50% { opacity: .35; } }`}</style>
      {/* ⭐ 2026-11-10 긴급 오더·메모는 맨 위에(아래 전달사항 칸은 긴급이 아닐 때만) */}
      {o.긴급 === true && <UrgentMemo order={o} compact />}
      <LocBlock title="상차" name={o.상차지명} addr={o.상차지주소} when={fmtDT(o.상차일, o.상차시간)} manager={o.상차지담당자} managerPhone={o.상차지담당자번호} onCopy={onCopy}
        chName={any("상차지명")} chAddr={any("상차지주소")} chWhen={any("상차일", "상차시간")} chManager={any("상차지담당자", "상차지담당자번호")} />
      {/* 🛣 경유·거점 — 여러 곳을 들르는 오더(고정노선 등)는 순서대로 보여준다(하차지별 운임이 있으면 함께) */}
      {[...(Array.isArray(o.경유지_상차) ? o.경유지_상차.map((w) => ({ ...w, _k: "상차 경유", _t: w.상차시간 })) : []), ...(Array.isArray(o.경유지_하차) ? o.경유지_하차.map((w) => ({ ...w, _k: w.구분 || "경유", _t: w.하차시간 })) : [])]
        .filter((w) => w.업체명 || w.주소).map((w, i) => (
          <div key={`wp${i}`} style={{ padding: "8px 0 8px 10px", borderBottom: "1px solid #EEF2F8", borderLeft: "3px solid #8FB0F0" }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13.5, fontWeight: 900, color: "#2D4C82", letterSpacing: "0.08em" }}>{w._k} {i + 1}</span>
              <span style={{ fontSize: 16.5, fontWeight: 900, color: "#0F1A30" }}>{w.업체명 || "-"}</span>
              {w._t && <span style={{ fontSize: 13.5, fontWeight: 800, color: "#1B2B4B", background: "#EEF2F8", borderRadius: 6, padding: "1px 6px" }}>{w._t}</span>}
              {Number(w.기사운임) > 0 && <span style={{ marginLeft: "auto", fontSize: 14.5, fontWeight: 900, color: "#0B1428" }}>{Number(w.기사운임).toLocaleString()}원</span>}
            </div>
            {/* ⭐ 2026-10-31 경유·거점도 상하차지처럼 주소 복사·길안내·담당자 전화 */}
            {w.주소 && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
                <span style={{ fontSize: 14.5, color: "#3A4A66", flex: 1, wordBreak: "break-word" }}>{w.주소}</span>
                <button onClick={() => onCopy(w.주소, `${w._k}지 주소`)} style={PILL_LIGHT}>복사</button>
                <NavButton title={w._k} name={w.업체명} addr={w.주소} />
              </div>
            )}
            {(w.담당자번호 || (w.담당자 && w.담당자 !== "담당자")) && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
                <span style={{ fontSize: 14.5, color: "#5B6B85" }}>{[w.담당자 && w.담당자 !== "담당자" ? w.담당자 : "", w.담당자번호 ? formatPhone(w.담당자번호) : ""].filter(Boolean).join(" · ")}</span>
                {w.담당자번호 && <a href={`tel:${String(w.담당자번호).replace(/[^0-9]/g, "")}`} style={PILL_DARK}>📞 전화</a>}
              </div>
            )}
            {(w.화물내용 || w.차량톤수) && <div style={{ fontSize: 13.5, color: "#7A89A3", marginTop: 2 }}>{[w.화물내용, w.차량톤수].filter(Boolean).join(" · ")}</div>}
            {(w.메모 || w.방법) && <div style={{ fontSize: 13.5, color: "#7A89A3", marginTop: 2 }}>{[w.방법, w.메모].filter(Boolean).join(" · ")}</div>}
          </div>
        ))}
      <LocBlock title="하차" name={o.하차지명} addr={o.하차지주소} when={fmtDT(o.하차일, o.하차시간)} manager={o.하차지담당자} managerPhone={o.하차지담당자번호} onCopy={onCopy}
        chName={any("하차지명")} chAddr={any("하차지주소")} chWhen={any("하차일", "하차시간")} chManager={any("하차지담당자", "하차지담당자번호")} />
      {(o.화물내용 || o.차량톤수) && (
        <div style={{ display: "flex", gap: 10, fontSize: 16.5, color: "#1B2B4B", fontWeight: 700, padding: "12px 0", borderBottom: "1px solid #EEF2F8" }}>
          <span style={{ fontWeight: 800, flexShrink: 0, color: "#7D8BA3", width: 40 }}>화물</span>
          <span style={any("화물내용", "차량톤수", "차량종류") ? CHG : undefined}>{[o.차량톤수, o.화물내용].filter(Boolean).join(" · ")}</span>
        </div>
      )}
      {/* ⭐ 사용자 요청 — 기사운임/결제방법도 오더장에 보여야 한다 */}
      {(o.기사운임 || o.지급방식) && (
        <div style={{ display: "flex", alignItems: "baseline", gap: 10, fontSize: 16.5, color: "#3A4A66", padding: "12px 0", borderBottom: "1px solid #EEF2F8" }}>
          <span style={{ fontWeight: 800, flexShrink: 0, color: "#7D8BA3", width: 40 }}>운임</span>
          <span style={{ fontWeight: 900, fontSize: 21, color: "#0B1428", ...(any("기사운임", "지급방식") ? CHG : {}) }}>{o.기사운임 ? `${(Number(String(o.기사운임).replace(/[^\d-]/g, "")) || 0).toLocaleString()}원` : "-"}</span>
          {o.지급방식 && <span style={{ color: "#5B6B85" }}>· {o.지급방식}</span>}
        </div>
      )}
      {Array.isArray(o.구간운임) && o.구간운임.some((g) => Number(g.기사) > 0) && (
        <div style={{ fontSize: 14.5, color: "#3A4A66", padding: "8px 0", borderBottom: "1px solid #EEF2F8" }}>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>하차지별 운임</div>
          {o.구간운임.filter((g) => Number(g.기사) > 0).map((g, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "2px 0" }}><span>{g.구분} · {g.name}</span><b style={{ color: "#1B2B4B" }}>{Number(g.기사).toLocaleString()}원</b></div>
          ))}
        </div>
      )}
      {o.전달사항 && o.긴급 !== true && (
        <div style={{ fontSize: 16.5, fontWeight: 700, color: "#1B2B4B", background: "linear-gradient(135deg,#F2F6FD,#EAF0FB)", border: "1px solid #D5E0F2", padding: "12px 14px", borderRadius: 14, marginTop: 10, wordBreak: "break-word", lineHeight: 1.5, ...(any("전달사항") ? CHG : {}) }}>
          전달사항: {o.전달사항}
        </div>
      )}
    </div>
  );
}

// ⭐ 회전 운행 안내 — 바탕색 없이 검은 테두리 + 굵은 검은 글씨, 천천히 깜빡임
function RotationNotice({ n, children }) {
  return (
    <div style={{ border: "2px solid #0F1A30", borderRadius: 10, padding: "9px 12px", marginBottom: 8, background: "transparent" }}>
      <style>{`@keyframes kpRotBlink { 0%,100% { opacity: 1; } 50% { opacity: .35; } }`}</style>
      <div style={{ fontSize: 16.5, fontWeight: 900, color: "#0F1A30", animation: "kpRotBlink 2.4s ease-in-out infinite" }}>
        {n}회전 왕복하는 오더입니다
      </div>
      {children}
    </div>
  );
}

// ⭐ 관리자가 회전 운행(2회전·3회전…)으로 준 오더 표시
function RotTag({ o, style }) {
  const label = rotationLabel(o);
  if (!label) return null;
  return (
    <span style={{ fontSize: 13.5, fontWeight: 800, color: "#fff", background: "#2D4C82", padding: "3px 8px", borderRadius: 20, whiteSpace: "nowrap", flexShrink: 0, ...style }}>
      {label}
    </span>
  );
}

function PendingOrderCard({ order: o, loading, onAccept, onReject, onCopy, resting = false }) {
  const oDate = String(o.상차일 || "").slice(0, 10);
  const isFuture = oDate && oDate > kstDateStr();
  return (
    <div style={{ position: "relative", overflow: "hidden", background: "#fff", border: "1px solid #D5DFEE", borderRadius: 24, padding: "20px 16px 16px", boxShadow: "0 2px 4px rgba(15,26,48,.04), 0 16px 36px rgba(15,29,58,.10)" }}>
      <span style={{ position: "absolute", left: 0, right: 0, top: 0, height: 5, background: "linear-gradient(90deg,#0F1D3A,#2D4C82 60%,#6FA0FF)" }} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ fontSize: 20, fontWeight: 900, color: "#0B1428", display: "flex", alignItems: "center", gap: 6, minWidth: 0, wordBreak: "break-word", letterSpacing: "-0.3px" }}>{o.거래처명 || "거래처 미입력"}<RotTag o={o} /></span>
        <span style={{ fontSize: 14.5, fontWeight: 900, color: "#fff", background: "linear-gradient(135deg,#2D4C82,#4B6CB7)", padding: "6px 12px", borderRadius: 999, flexShrink: 0, boxShadow: "0 4px 12px rgba(45,76,130,.3)" }}>확인 필요</span>
      </div>
      {rotationCount(o) > 1 && <RotationNotice n={rotationCount(o)} />}
      {/* ⭐ 휴차중에 받은 오더 안내 — 오늘 오더는 수락하면 휴차가 풀리고, 내일 이후 오더는 휴차 그대로 */}
      {resting && (
        <div style={{ fontSize: 14.5, fontWeight: 700, color: "#3A4A66", background: "#EEF2F8", border: "1px solid #C9D2E0", borderRadius: 10, padding: "8px 10px", marginBottom: 8 }}>
          {isFuture
            ? `휴차중에 받은 ${oDate.slice(5).replace("-", "/")} 오더입니다. 수락해도 오늘 휴차 상태는 그대로 유지됩니다.`
            : "휴차중에 오늘 배차가 도착했습니다. 수락하면 휴차가 해제되고 대기 상태로 바뀝니다."}
        </div>
      )}
      <OrderDetailBody o={o} onCopy={onCopy} />
      <DispatcherLine order={o} />
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button onClick={onReject} disabled={loading} style={{ flex: 1, minHeight: 60, padding: "16px", borderRadius: 18, border: "1.5px solid #C5D1E4", background: "#fff", color: "#1B2B4B", fontWeight: 900, fontSize: 18, cursor: loading ? "not-allowed" : "pointer" }}>거절</button>
        <button onClick={onAccept} disabled={loading} style={{ flex: 1.6, minHeight: 60, padding: "16px", borderRadius: 18, border: "none", background: "linear-gradient(135deg,#0F1D3A,#2D4C82)", color: "#fff", fontWeight: 900, fontSize: 19, cursor: loading ? "not-allowed" : "pointer", boxShadow: "0 12px 26px rgba(15,29,58,.32)" }}>✓ 오더 수락</button>
      </div>
    </div>
  );
}

// ⭐ 사용자 요청 — 운송완료는 하차지 반경 1km 안에서만 누를 수 있다.
// 하차지 주소를 좌표로 못 바꾸는 경우(지오코딩 실패)엔 완료 자체가 막히면 안 되므로 허용한다.
const DROP_COMPLETE_KM = 1;
function useDropCompleteGate(order, pos) {
  const dropGeo = useAddrGeo(order?.하차지주소 || null);
  if (!order?.하차지주소 || dropGeo === null) return { ok: true, msg: "" };
  if (dropGeo === undefined) return { ok: false, msg: "하차지 위치 확인중..." };
  if (pos?.lat == null || pos?.lng == null) return { ok: false, msg: "GPS 위치 확인중... (위치권한을 켜주세요)" };
  const km = haversineKm(pos.lat, pos.lng, dropGeo.lat, dropGeo.lng);
  if (km <= DROP_COMPLETE_KM) return { ok: true, msg: "" };
  return { ok: false, msg: `하차지 1km 이내에서 운송완료 가능 (현재 약 ${km.toFixed(1)}km)` };
}

function ActiveOrderCard({ order: o, loading, onComplete, onRoundComplete, onCopy, pos, onConfirmChange, queued = false, queueNo = 0, onLoadComplete }) {
  const rawGate = useDropCompleteGate(o, pos);
  // ⭐ 수락한 오더가 여러 건이면 먼저 수락한 오더부터 — 뒤 오더는 위치가 하차지 근처여도 운송완료 불가.
  // 또 상차지에 들른(상차한) 뒤에만 운송완료 가능 — 하차지 근처에서 오더를 받았다고 바로 완료되면 안 된다.
  // (상차지 1km 진입 또는 "상차완료 사진" 전송으로 상차 확인)
  // ⭐ 2단계 버튼 — 상차 전엔 "상차완료"(상차지 1km 안에서), 상차 후엔 "운송완료"(하차지 1km 안에서)
  const loaded = isLoaded(o, pos);
  const pickupGeo = useAddrGeo(o?.상차지주소 || null);
  const pickupKm = pickupGeo && pos?.lat != null ? haversineKm(pos.lat, pos.lng, pickupGeo.lat, pickupGeo.lng) : null;
  const atPickup = pickupKm != null && pickupKm <= 1;
  const gate = queued
    ? { ok: false, msg: "앞 오더를 운송완료한 뒤 진행할 수 있습니다" }
    : rawGate;
  const loadGate = queued
    ? { ok: false, msg: "앞 오더를 운송완료한 뒤 진행할 수 있습니다" }
    : atPickup || pickupGeo === null
      ? { ok: true, msg: "" }
      : { ok: false, msg: pickupKm != null ? `상차지 1km 이내에서 상차완료 가능 (현재 약 ${pickupKm.toFixed(1)}km)` : "상차지 위치 확인중..." };
  const disabled = loading || !gate.ok;
  const changed = changedFields(o);
  const labels = changedLabels(changed);
  // ⭐ 회전 운행(묶기) — 마지막 회차 전까지는 "N회차 완료", 마지막 회차에서 운송완료
  const rounds = rotationCount(o);
  const roundsDone = rotationDone(o);
  const midRound = rounds > 1 && roundsDone < rounds - 1;
  const rotLabel = rotationLabel(o);
  return (
    <div style={{ position: "relative", overflow: "hidden", background: "#fff", border: "1px solid #D5DFEE", borderRadius: 24, padding: "20px 16px 16px", boxShadow: "0 2px 4px rgba(15,26,48,.04), 0 16px 36px rgba(15,29,58,.10)" }}>
      <span style={{ position: "absolute", left: 0, right: 0, top: 0, height: 5, background: "linear-gradient(90deg,#0F1D3A,#2D4C82 60%,#6FA0FF)" }} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <span style={{ fontSize: 20, fontWeight: 900, color: "#0B1428", display: "flex", alignItems: "center", gap: 6, minWidth: 0, wordBreak: "break-word", letterSpacing: "-0.3px" }}>{o.거래처명 || "-"}<RotTag o={o} /></span>
        <span style={{ fontSize: 14.5, fontWeight: 800, color: "#1B2B4B", display: "flex", alignItems: "center", gap: 6 }}>
          {queued
            ? <span style={{ color: "#5B6B85" }}>다음 오더 {queueNo ? `(${queueNo}번째)` : ""}</span>
            : <><span style={{ width: 7, height: 7, borderRadius: "50%", background: "#1B2B4B", animation: "fmBlink 1.2s ease-in-out infinite" }} /> 운송중</>}
        </span>
      </div>
      {/* ⭐ 관리자가 수락 이후 오더 내용을 수정한 경우 — 변경 항목 안내 + 수정확인 */}
      {labels.length > 0 && (
        <div style={{ background: "#EEF3FB", border: "1.5px solid #DCE3EF", borderRadius: 14, padding: "10px 12px", marginBottom: 8 }}>
          <div style={{ fontSize: 15.5, fontWeight: 800, color: "#0F1A30", animation: "kpRedBlink 1.4s ease-in-out infinite" }}>
            ⚠ 담당자가 오더를 수정했습니다
          </div>
          <div style={{ fontSize: 14.5, color: "#3A4A66", marginTop: 3 }}>변경 항목: <b>{labels.join(", ")}</b>. 확인한 뒤 재승인하거나 거절해 주세요.</div>
          <button onClick={() => onConfirmChange?.(o)} disabled={loading}
            style={{ width: "100%", marginTop: 8, padding: "11px", borderRadius: 10, border: "none", background: "#0F1A30", color: "#fff", fontWeight: 800, fontSize: 16.5, cursor: "pointer" }}>
            바뀐 내용 보기 · 재승인/거절
          </button>
        </div>
      )}
      {rounds > 1 ? (
        <RotationNotice n={rounds}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
            <div style={{ flex: 1, display: "flex", gap: 4 }}>
              {Array.from({ length: rounds }, (_, i) => (
                <div key={i} style={{ flex: 1, height: 6, borderRadius: 3, background: i < roundsDone ? "#0F1A30" : "#E3E8F0" }} />
              ))}
            </div>
            <span style={{ fontSize: 15.5, fontWeight: 900, color: "#0F1A30", whiteSpace: "nowrap" }}>{roundsDone}/{rounds} 완료</span>
          </div>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: "#3A4A66", marginTop: 6 }}>하차할 때마다 회차 완료를 눌러주세요.</div>
        </RotationNotice>
      ) : rotLabel ? (
        <div style={{ border: "2px solid #0F1A30", borderRadius: 10, padding: "9px 12px", marginBottom: 8, fontSize: 16.5, fontWeight: 900, color: "#0F1A30" }}>회전운행 {rotLabel}</div>
      ) : null}
      <OrderDetailBody o={o} onCopy={onCopy} changed={changed} />
      <DispatcherLine order={o} />
      {/* ⭐ 하차지 도착해 운송완료가 가능해지면 버튼이 천천히 깜빡여 눈에 띄게 */}
      <style>{`@keyframes kpCompletePulse { 0%,100% { box-shadow: 0 0 0 0 rgba(27,43,75,.55); filter: brightness(1); } 50% { box-shadow: 0 0 0 10px rgba(27,43,75,0); filter: brightness(1.12); } }`}</style>
      {/* 🟦 2026-11-26 리디자인 — 상차완료 · 운송완료는 밀어서 확인(운전 중 잘못 누름 방지) */}
      {!loaded ? (
        <SlideToConfirm style={{ marginTop: 14 }} label="밀어서 상차완료" loading={loading} disabled={!loadGate.ok}
          note={!loadGate.ok ? loadGate.msg : ""}
          onConfirm={() => { if (loadGate.ok && !loading) onLoadComplete?.(); }} />
      ) : (
        <div style={gate.ok && !loading ? { animation: "kpCompletePulse 2.4s ease-in-out infinite", borderRadius: 32, marginTop: 14 } : { marginTop: 14 }}>
          <SlideToConfirm loading={loading} disabled={!gate.ok}
            label={midRound ? `밀어서 ${roundsDone + 1}회차 완료` : rounds > 1 ? "밀어서 마지막 회차 · 운송완료" : "밀어서 운송완료"}
            note={!gate.ok ? gate.msg : ""}
            onConfirm={() => { if (!gate.ok) return; if (midRound) onRoundComplete?.(roundsDone + 1); else onComplete(); }} />
        </div>
      )}
      {/* ⭐ 2026-11-08 사장님 요청 — 카드 안 상차·하차 사진 칸은 뺐다. 운송완료를 누르면 사진 올리기 창이 뜬다 */}
    </div>
  );
}

function StatusDot({ status, size = 10 }) {
  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG["대기"];
  return (
    <span style={{
      display: "inline-block",
      width: size, height: size,
      borderRadius: "50%",
      background: cfg.color,
      flexShrink: 0,
    }} />
  );
}

// ─── 기사 로그 전체 구독 (orderBy 제거 → composite index 불필요) ──────────────
function useAllDriverLogs(uid) {
  const [logs, setLogs] = useState([]);
  useEffect(() => {
    if (!uid) return;
    const q = query(collection(db, "driver_logs"), where("uid", "==", uid), limit(1000));
    return onSnapshot(q, (snap) => {
      const all = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => {
          const at = a.timestamp?.toDate?.()?.getTime() || 0;
          const bt = b.timestamp?.toDate?.()?.getTime() || 0;
          return at - bt;
        });
      setLogs(all);
    });
  }, [uid]);
  return logs;
}

// ─── 근무 요약 계산 ──────────────────────────────────────────────────────────
function calcWorkSummary(logs) {
  // Only process the current session: logs after the last "최종퇴근"
  let lastFinalIdx = -1;
  for (let i = logs.length - 1; i >= 0; i--) {
    if (logs[i].status === "최종퇴근") { lastFinalIdx = i; break; }
  }
  const sessionLogs = lastFinalIdx >= 0 ? logs.slice(lastFinalIdx + 1) : logs;

  let workMs = 0, driveMs = 0, checkInTime = null, tripCount = 0;
  let lastTime = null, lastStatus = null;

  sessionLogs.forEach(log => {
    const t = log.timestamp?.toDate?.();
    if (!t) return;
    if (log.status === "출근" && !checkInTime) checkInTime = t;
    if (log.status === "운송중") tripCount++;
    if (lastTime && lastStatus && lastStatus !== "퇴근" && lastStatus !== "대기" && lastStatus !== "최종퇴근") {
      const diff = t - lastTime;
      if (lastStatus !== "휴식") workMs += diff;
      if (lastStatus === "운송중" || lastStatus === "하차중") driveMs += diff;
    }
    lastTime = t; lastStatus = log.status;
  });

  if (lastTime && lastStatus && lastStatus !== "퇴근" && lastStatus !== "최종퇴근") {
    const diff = Date.now() - lastTime;
    if (lastStatus !== "휴식") workMs += diff;
    if (lastStatus === "운송중" || lastStatus === "하차중") driveMs += diff;
  }

  return { workMs, driveMs, checkInTime, tripCount };
}

// 🐞 2026-11-26 운행일지 달력 · 날짜 팝업 — 하루치 근무 요약.
// 예전엔 지난 날짜에 퇴근 기록이 없으면 "근무중" + (지금 - 출근시각)으로 계산해서
// 11-08 출근 하나가 18일 뒤 "432시간 8분"으로 보였다.
// 이제는 그날 기록끼리만 더하고, 마지막 기록 뒤는
//  · 오늘이면 지금까지 · 출근 뒤 20시간 안의 퇴근 · 최종퇴근(다음 날 새벽 퇴근 · 운송사가 반영한 퇴근 정정)이 있으면 그 시각까지
//  · 그 밖엔 더하지 않고 "퇴근 기록 없음"으로 보여 준다(운행일지 › [정정 요청]).
const DAY_END_STATUSES = ["퇴근", "최종퇴근", "휴차"];
const DAY_IDLE_STATUSES = ["퇴근", "최종퇴근", "휴차", "대기", "휴식"];
function calcDaySummary(dateStr, dayLogs, allLogs, todayStr) {
  const st = (l) => l.status || l.mainStatus || "";
  const tm = (l) => l.timestamp?.toDate?.() || null;
  // 같은 시각 기록은 휴차 · 대기 → 출근 → 일 → 퇴근 순서로(같은 초에 휴차 · 출근을 눌러 순서가 뒤집히던 문제)
  const rank = (l) => { const x = st(l); return x === "휴차" || x === "대기" ? 0 : x === "출근" ? 1 : DAY_END_STATUSES.includes(x) ? 3 : 2; };
  const order = (a, b) => (tm(a) - tm(b)) || (rank(a) - rank(b));
  let logs = dayLogs.filter(tm).sort(order);
  const checkInLog = logs.find((l) => st(l) === "출근");
  const checkIn = checkInLog ? tm(checkInLog) : null;
  let checkOutLog = checkIn ? [...logs].reverse().find((l) => (st(l) === "퇴근" || st(l) === "최종퇴근") && tm(l) >= checkIn) : null;
  // 그날 퇴근이 없으면 출근 뒤 20시간 안의 퇴근 · 최종퇴근(다음 날 새벽 퇴근 · 운송사가 반영한 퇴근 정정)을 찾는다
  if (checkIn && !checkOutLog && dateStr !== todayStr) {
    const lim = checkIn.getTime() + 20 * 3600e3;
    checkOutLog = (allLogs || []).filter((l) => tm(l) && tm(l) > checkIn && tm(l).getTime() <= lim && (st(l) === "퇴근" || st(l) === "최종퇴근")).sort(order)[0] || null;
    if (checkOutLog) logs = [...logs.filter((l) => tm(l) < tm(checkOutLog)), checkOutLog];
  }
  const checkOut = checkOutLog ? tm(checkOutLog) : null;
  let tripCount = 0, workMs = 0;
  logs.forEach((l, i) => {
    if (st(l) === "운송중" && (!checkOut || tm(l) <= checkOut)) tripCount++;
    const next = logs[i + 1];
    if (next && !DAY_IDLE_STATUSES.includes(st(l))) workMs += tm(next) - tm(l);
  });
  const last = logs[logs.length - 1];
  const lastBusy = last && !DAY_IDLE_STATUSES.includes(st(last));
  if (lastBusy && !checkOut && dateStr === todayStr) workMs += Date.now() - tm(last);
  const working = dateStr === todayStr && !!checkIn && !checkOut && !!lastBusy;
  return { checkIn, checkOut, tripCount, workMs: Math.max(0, workMs), openEnd: !!checkIn && !checkOut && dateStr !== todayStr, working };
}

// ─── Haversine 거리 ───────────────────────────────────────────────────────────
function calcDist(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ─── GPS 추적 훅 ─────────────────────────────────────────────────────────────
function useGpsTracking(uid, driverData) {
  const [pos, setPos] = useState(null);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const lastPosRef = useRef(null);
  const lastPosTimeRef = useRef(0);         // ★ 실제 GPS 수신 시각(forceInterval이 가짜로 안 찍게)
  const totalDistRef = useRef(0);           // running total — avoids stale closure bug
  const distInitializedRef = useRef(false); // true once synced from Firestore
  const lastGpsStoreRef = useRef(null);     // last point stored to gps_tracks
  const lastDrvWriteRef = useRef({ at: 0, lat: null, lng: null }); // ⚡ 2026-11-23 drivers 위치 문서를 마지막으로 쓴 때
  const movedPendingRef = useRef(false);
  const distPendingRef = useRef(false);
  const lastGpsTimeRef = useRef(0);         // timestamp of last gps_tracks write

  // Initialize totalDistRef once when driverData first loads from Firestore
  useEffect(() => {
    if (!distInitializedRef.current && driverData !== null && driverData !== undefined) {
      totalDistRef.current = driverData.totalDistance || 0;
      distInitializedRef.current = true;
    }
  }, [driverData]);

  // Wake lock — keeps screen on for background tracking on Android Chrome
  useEffect(() => {
    if (!uid || !("wakeLock" in navigator)) return;
    let wl = null;
    const acquire = async () => {
      try { wl = await navigator.wakeLock.request("screen"); } catch (_) {}
    };
    acquire();
    const onVisible = () => { if (document.visibilityState === "visible") acquire(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      wl?.release().catch(() => {});
    };
  }, [uid]);

  // 📱 2026-11-26 사용자 요청 — 관리자가 "기사앱 설치해서 쓰는지 / 인터넷(웹)으로 쓰는지" 볼 수 있게 기사 문서에 남긴다(src/driverClient.js).
  //  바뀌었거나 6시간 넘게 지났을 때만 쓴다(쓰기 비용 절약) · 관리자 "기사 화면 보기"에서는 쓰지 않는다
  const clientSavedRef = useRef("");
  useEffect(() => {
    if (!uid || !driverData || isViewOnly()) return;
    const c = detectDriverClient();
    const key = `${uid}|${c.clientType}|${c.clientOs}|${c.clientPwa}`;
    if (clientSavedRef.current === key) return;
    const at = driverData.clientAt?.toMillis ? driverData.clientAt.toMillis() : driverData.clientAt?.seconds ? driverData.clientAt.seconds * 1000 : 0;
    const same = driverData.clientType === c.clientType && driverData.clientOs === c.clientOs && !!driverData.clientPwa === c.clientPwa;
    clientSavedRef.current = key;
    if (same && Date.now() - at < 6 * 3600000) return;
    updateDoc(doc(db, "drivers", uid), { ...c, clientAt: serverTimestamp() }).catch(() => { clientSavedRef.current = ""; });
  }, [uid, driverData]);

  // ⭐ 네이티브 위치 서비스 시작/중지 — 로그인돼 있고 퇴근·휴차 상태가 아니면 계속 추적.
  // 앱을 닫아도(최근앱에서 밀어도) 상단 "운행 추적 중" 알림이 있는 동안 전송이 유지된다.
  // 휴차일엔 위치가 필요 없으므로 멈춘다(배터리·데이터 절약). "대기로 복귀"하면 다시 시작.
  const offDuty = ["퇴근", "휴차"].includes(driverData?.status) || driverData?.mainStatus === "휴차";
  const driverLoaded = !!driverData;
  // 📱 2026-11-24 위치 권한 막힘 → [설정 열기]에서 허용하고 돌아와도 추적이 다시 시작되지 않던 문제(앱을 껐다 켜야 했다).
  //  시작이 실패했으면 앱이 다시 화면에 나올 때 한 번 더 시작해 본다.
  const startFailedRef = useRef(false);
  const [startTry, setStartTry] = useState(0);
  useEffect(() => {
    if (!isNative()) return undefined;
    const onVis = () => {
      if (document.visibilityState === "visible" && startFailedRef.current) { startFailedRef.current = false; setStartTry((t) => t + 1); }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  useEffect(() => {
    if (!isNative() || !uid || !driverLoaded) return;
    let alive = true;
    withKpLoc(async (plugin) => {
      if (!alive) return;
      if (offDuty) { plugin.stop().catch(() => {}); return; }
      const u = auth.currentUser;
      if (!u?.refreshToken) return;
      try {
        await plugin.start({
          uid,
          refreshToken: u.refreshToken,
          apiKey: auth.app.options.apiKey,
          projectId: auth.app.options.projectId,
        });
        if (alive) setPermissionDenied(false);
      } catch (e) {
        window.__kpStartErr = String(e?.message || e);
        if (alive && String(e?.message || e).includes("NOT_AUTHORIZED")) setPermissionDenied(true);
        startFailedRef.current = true;
        return;
      }
      window.__kpStartErr = "";
      // 배터리 최적화가 걸려 있으면 화면이 꺼진 뒤 OS가 추적을 멈출 수 있어 최초 1회 해제 요청
      try {
        const st = await plugin.status();
        let asked = false;
        try { asked = localStorage.getItem("kpBatteryAsked") === "1"; } catch (_) {}
        if (!st.ignoringBattery && !asked) {
          try { localStorage.setItem("kpBatteryAsked", "1"); } catch (_) {}
          plugin.requestIgnoreBattery().catch(() => {});
        }
      } catch (_) {}
    });
    return () => { alive = false; };
  }, [uid, driverLoaded, offDuty, startTry]);

  // 📍 2026-11-26 위치 상태 기록 — 관리자 관제현황에 [위치 설정 필요]가 보이게 휴대폰 설정(권한 · 항상 허용 · 배터리 · 전송 켜짐)을 남긴다.
  //  앱을 열 때 · 다시 화면에 나올 때 · 5분마다 확인하고, 바뀌었거나 6시간 지났을 때만 쓴다
  const healthSigRef = useRef("");
  const healthAtRef = useRef(0);
  useEffect(() => {
    if (!isNative() || !uid || !driverLoaded || isViewOnly()) return undefined;
    let alive = true;
    const check = () => withKpLoc(async (plugin) => {
      const st = await plugin.status();
      if (!alive || !st) return;
      const h = { running: !!st.running, fg: !!st.locationGranted, bg: !!st.backgroundGranted, battery: !!st.ignoringBattery };
      const sig = JSON.stringify(h);
      if (sig === healthSigRef.current && Date.now() - healthAtRef.current < 6 * 3600000) return;
      healthSigRef.current = sig; healthAtRef.current = Date.now();
      await updateDoc(doc(db, "drivers", uid), { locHealth: h, locHealthAt: serverTimestamp() });
    }).catch(() => { healthSigRef.current = ""; });
    const first = setTimeout(check, 4000); // 위치 전송을 켠 뒤에 확인
    const t = setInterval(check, 5 * 60000);
    const onVis = () => { if (document.visibilityState === "visible") setTimeout(check, 1500); };
    document.addEventListener("visibilitychange", onVis);
    return () => { alive = false; clearTimeout(first); clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [uid, driverLoaded, startTry]);

  const resetTotalDist = useCallback(() => {
    totalDistRef.current = 0;
    distInitializedRef.current = true;
    lastPosRef.current = null;
    lastGpsStoreRef.current = null;
    lastDrvWriteRef.current = { at: 0, lat: null, lng: null };
  }, []);

  useEffect(() => {
    if (!uid) return;

    // GPS 콜백 (watchPosition + BackgroundGeolocation 공통)
    const gpsCallback = async (lat, lng, speed, accuracy) => {
      setPos({ lat, lng, speed, accuracy });
      setPermissionDenied(false); // 📱 2026-11-24 나중에 권한을 허용하면 "위치 권한이 필요합니다" 안내를 내린다
      if (accuracy > 100) return;
      const prev = lastPosRef.current;
      let distDelta = 0;
      if (prev) distDelta = calcDist(prev.lat, prev.lng, lat, lng);
      lastPosRef.current = { lat, lng };
      lastPosTimeRef.current = Date.now();
      const updateData = {
        location: { lat, lng },
        speed: speed ? Math.round(speed * 3.6) : 0,
        updatedAt: serverTimestamp(),
      };
      if (distDelta > 0.01) {
        totalDistRef.current += distDelta;
        updateData.totalDistance = totalDistRef.current;
      }
      // ⭐ 2026-11-09 마지막으로 실제 움직인 시각 — 퇴근 미처리 판단(오래 멈춰 있음)·자동 퇴근 시각에 쓴다
      if (distDelta > 0.05) updateData.lastMovedAt = serverTimestamp();
      const lastStore = lastGpsStoreRef.current;
      const storeDelta = lastStore ? calcDist(lastStore.lat, lastStore.lng, lat, lng) : 999;
      const nowMs = Date.now();
      const timeSinceLast = nowMs - lastGpsTimeRef.current;
      // 이동 경로(gps_tracks)는 정확한 위치(35m 이내)만 기록 — 정차 중 실내 GPS 튐 방지
      if (accuracy != null && accuracy <= 35 && (storeDelta > 0.05 || timeSinceLast >= 30000)) {
        lastGpsStoreRef.current = { lat, lng };
        lastGpsTimeRef.current = nowMs;
        addDoc(collection(db, "gps_tracks"), {
          driverId: uid, lat, lng,
          speed: speed ? Math.round(speed * 3.6) : 0,
          accuracy: Math.round(accuracy),
          timestamp: serverTimestamp(), date: kstDateStr(),
        }).catch(() => {});
      }
      // ⚡ 2026-11-23 기사 위치 문서는 10초에 한 번(또는 50m 넘게 움직였을 때)만 쓴다 — 예전엔 GPS가 올 때마다(1초에 한 번꼴) 써서
      //  배차 화면 전체가 계속 다시 그려지고 서버 함수 · 쓰기 비용이 커졌다. 거리 · 움직인 시각은 모아 두었다가 같이 쓴다
      if (updateData.lastMovedAt) movedPendingRef.current = true;
      if (updateData.totalDistance != null) distPendingRef.current = true;
      const lw = lastDrvWriteRef.current;
      const sinceW = nowMs - lw.at;
      const distW = lw.lat != null ? calcDist(lw.lat, lw.lng, lat, lng) : 999;
      if (sinceW < 10000 && distW < 0.05) return;
      lastDrvWriteRef.current = { at: nowMs, lat, lng };
      if (distPendingRef.current) { updateData.totalDistance = totalDistRef.current; distPendingRef.current = false; }
      if (movedPendingRef.current) { updateData.lastMovedAt = serverTimestamp(); movedPendingRef.current = false; }
      try { await updateDoc(doc(db, "drivers", uid), updateData); } catch (_) {}
    };

    let cleanup = () => {};

    if (isNative()) {
      // ── 네이티브 앱: 위치 기록은 KpLocationService가 직접 한다(아래 별도 effect에서
      // 시작/중지). 여기서는 화면 표시용 위치 이벤트만 받는다(JS는 Firestore에 안 씀 —
      // 중복 기록/이동거리 이중 계산 방지).
      let handle = null;
      let cancelled = false;
      withKpLoc(async (plugin) => {
        if (cancelled) return;
        handle = await plugin.addListener("location", (l) => {
          setPos({ lat: l.lat, lng: l.lng, speed: l.speed, accuracy: l.accuracy });
        });
        if (cancelled) handle?.remove();
      }).catch(() => {});
      cleanup = () => { cancelled = true; handle?.remove(); };
    } else {
      // ── 웹 브라우저: navigator.geolocation 사용 ──
      let watchId = null;

      const startWatch = () => {
        if (watchId != null) navigator.geolocation.clearWatch(watchId);
        watchId = navigator.geolocation.watchPosition(
          (p) => gpsCallback(p.coords.latitude, p.coords.longitude, p.coords.speed, p.coords.accuracy),
          (err) => { if (err.code === 1) setPermissionDenied(true); },
          { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
        );
      };

      startWatch();

      // 30초마다 updatedAt 강제 갱신 (정지 중에도 최신 상태 유지)
      // ⭐ 버그수정 — 사용자 보고: 기사님이 실제로 하차지에 도착했는데도 관리자
      // 화면엔 한참 전 위치 기준으로 "이동중"이 계속 떠 있었다. 원인은 이 타이머가
      // "정지 중"과 "GPS 수신 자체가 끊김"을 구분 못 하고 lastPosRef의 오래된
      // 좌표에 매번 새 updatedAt을 찍어, 실제로는 수 분~수십 분 전에 멈춘 위치가
      // 관리자 화면엔 계속 "방금"/"N분 전"으로 신선해 보였다는 점이다(화면이
      // 꺼지거나 브라우저가 백그라운드로 밀려 watchPosition이 멈춘 뒤에도 이
      // setInterval만 계속 돌아간 경우). 실제 GPS 수신이 90초 넘게 없었으면
      // 더 이상 가짜로 갱신하지 않는다 — 그래야 "N분 전" 표시가 진짜 마지막
      // 수신 시점을 정확히 보여주고, 관리자가 위치가 멈췄다는 걸 알아챌 수 있다.
      const forceInterval = setInterval(() => {
        const p = lastPosRef.current;
        if (!p) return;
        if (Date.now() - lastPosTimeRef.current > 90000) return;
        updateDoc(doc(db, "drivers", uid), {
          location: { lat: p.lat, lng: p.lng },
          updatedAt: serverTimestamp(),
          active: true,
        }).catch(() => {});
      }, 30000);

      // 백그라운드→포그라운드 복귀 시 GPS 재시작
      const handleVisibility = () => {
        if (document.visibilityState !== "visible") return;
        startWatch();
        navigator.geolocation.getCurrentPosition(
          async (p) => {
            const { latitude: lat, longitude: lng, speed, accuracy } = p.coords;
            setPos({ lat, lng, speed, accuracy });
            if (accuracy <= 100) {
              lastPosRef.current = { lat, lng };
              lastPosTimeRef.current = Date.now();
              try {
                await updateDoc(doc(db, "drivers", uid), {
                  location: { lat, lng },
                  speed: speed ? Math.round(speed * 3.6) : 0,
                  updatedAt: serverTimestamp(),
                  active: true,
                });
              } catch (_) {}
            }
          },
          () => {},
          { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
        );
      };
      document.addEventListener("visibilitychange", handleVisibility);

      cleanup = () => {
        if (watchId != null) navigator.geolocation.clearWatch(watchId);
        clearInterval(forceInterval);
        document.removeEventListener("visibilitychange", handleVisibility);
      };
    }

    return cleanup;
  }, [uid]);

  return { pos, permissionDenied, resetTotalDist };
}

// ─── 충돌 감지 훅 ────────────────────────────────────────────────────────────
function useCollisionDetection(uid, driverRef, posRef, onCollision) {
  const onCollisionRef = useRef(onCollision);
  useEffect(() => { onCollisionRef.current = onCollision; }, [onCollision]);
  const cooldownRef = useRef(false);
  const hitsRef = useRef([]); // 최근 강한 충격 샘플 시각들

  useEffect(() => {
    if (!uid) return;
    const handleMotion = async (e) => {
      if (cooldownRef.current) return;
      let magnitude = 0;
      if (e.acceleration?.x != null) {
        const { x = 0, y = 0, z = 0 } = e.acceleration;
        magnitude = Math.sqrt(x * x + y * y + z * z);
      } else if (e.accelerationIncludingGravity?.x != null) {
        const { x = 0, y = 0, z = 0 } = e.accelerationIncludingGravity;
        magnitude = Math.max(0, Math.sqrt(x * x + y * y + z * z) - 9.8);
      }
      // ⭐ 사용자 요청 — 폰을 톡 건드리거나 거치대에 툭 놓기만 해도 충돌 알림이 떴다.
      // 예전 기준은 "한 순간이라도 25m/s²(약 2.5G)"라, 손가락 탭/폰 떨어뜨림 같은 아주
      // 짧은 튐에도 걸렸다. 실제 교통사고 충격만 잡도록 기준을 크게 올린다:
      //  ① 순간 충격 40m/s²(약 4G) 이상이
      //  ② 0.25초 안에 3번 이상 연속으로 감지되고(톡 치는 건 1~2샘플로 끝남)
      //  ③ 차가 실제로 달리고 있었을 것(GPS 속도 15km/h 이상).
      //     속도 정보를 못 받는 상황이면 대신 훨씬 강한 60m/s²(약 6G)를 요구한다.
      const speedMs = posRef.current?.speed;
      const moving = speedMs != null && speedMs >= 4.2;
      const threshold = speedMs == null ? 60 : 40;
      if (magnitude < threshold) return;
      if (speedMs != null && !moving) return;
      const now = Date.now();
      hitsRef.current = hitsRef.current.filter(t => now - t < 250);
      hitsRef.current.push(now);
      if (hitsRef.current.length < 3) return;
      hitsRef.current = [];
      cooldownRef.current = true;
      setTimeout(() => { cooldownRef.current = false; }, 90000); // 90s cooldown
      onCollisionRef.current?.(magnitude);
      const d = driverRef.current;
      const p = posRef.current;
      try {
        await addDoc(collection(db, "collision_alerts"), {
          uid,
          driverName: d?.name || "",
          carNo: d?.carNo || "",
          magnitude: Math.round(magnitude * 10) / 10,
          timestamp: serverTimestamp(),
          location: (p && (p.accuracy == null || p.accuracy <= 100)) ? { lat: p.lat, lng: p.lng } : null,
          resolved: false,
        });
      } catch (_) {}
    };
    if (typeof DeviceMotionEvent?.requestPermission === "function") {
      DeviceMotionEvent.requestPermission()
        .then(p => { if (p === "granted") window.addEventListener("devicemotion", handleMotion); })
        .catch(() => {});
    } else {
      window.addEventListener("devicemotion", handleMotion);
    }
    return () => window.removeEventListener("devicemotion", handleMotion);
  }, [uid]);
}

// ─── 메인 컴포넌트 ────────────────────────────────────────────────────────────
// ⭐ 2026-11-05 사장님 요청 — 기사앱은 고정폭(디지털) 글꼴을 쓰지 않고 상단 메뉴와 같은 기본 고딕으로(이름은 그대로 둔다)
const DRV_MONO = "inherit";
export default function DriverHome() {
  // 👀 관리자 보기 전용 — /driver-view 에서 고른 기사(이 창에서만). App 라우트가 최고관리자일 때만 이 상태로 연다
  const [viewAs] = useState(() => readViewAs());
  const [uid, setUid] = useState(null);
  const [driver, setDriver] = useState(null);
  const [locFixClosedAt, setLocFixClosedAt] = useState(0); // 📍 2026-11-26 위치 설정 창을 닫은 요청 시각(저장이 늦어도 다시 안 뜨게)
  const [activeTab, setActiveTab] = useState("home");
  const inbox = useDriverInbox(uid); // ▤ 지급명세서·과태료 서류
  // 🦺 2026-11-24 안전교육 — 안 받은 교육 수(홈 카드 · 출근 때 하루 한 번 안내) · 관리자 보기(viewAs)에서는 안내 안 함
  const eduUser = { uid, name: driver?.name || driver?.이름 || "", companyName: driver?.companyName || "", role: "driver", carNo: driver?.carNo || driver?.차량번호 || "" };
  const eduPending = useEduPending(viewAs ? null : eduUser);
  const [eduOpen, setEduOpen] = useState(false);
  const [eduGate, setEduGate] = useState(null); // { action }
  const myReqDocs = useDriverDocs(uid); // ▤ 회사에 낼 필수 서류(미제출·반려는 서류함 숫자에 더한다)
  const docNeed = (() => { const p = docProblems(myReqDocs); return p.missing + p.bad; })();
  // ⭐ 2026-11-08 사장님 요청 — 서류함에 한 번 들어가 확인했으면 홈의 "회사에 낼 서류가 있어요" 카드는 숨긴다
  //  (확인할 때의 개수를 기억 → 낼 서류가 그보다 늘어나면 다시 보인다 · 서류함 탭의 빨간 숫자는 그대로)
  const [docSeenN, setDocSeenN] = useState(-1);
  useEffect(() => { if (!uid) return; try { setDocSeenN(Number(localStorage.getItem(`kpDocSeen_${uid}`) ?? -1)); } catch (_) { /* 무시 */ } }, [uid]);
  useEffect(() => {
    if (activeTab !== "docs" || !uid) return;
    try { localStorage.setItem(`kpDocSeen_${uid}`, String(docNeed)); } catch (_) { /* 무시 */ }
    setDocSeenN(docNeed);
  }, [activeTab, uid, docNeed]);
  const [statusLoading, setStatusLoading] = useState(false);
  const [toast, setToast] = useState("");
  const [companyDefaultLoc, setCompanyDefaultLoc] = useState(null);
  const [companyContact, setCompanyContact] = useState(null); // { name, phone } — 연락처 탭 "회사 연락처"용
  const [vehicleInfoEdit, setVehicleInfoEdit] = useState(null); // 설정탭 차량/거주지 정보 수정 폼 — null이면 보기 모드
  const autoCheckinDoneRef = useRef(false);
  const autoDropDoneRef = useRef(false);
  const wasAwayFromCheckInRef = useRef(false); // tracks if driver moved >0.5km away since last check-in/out
  const [tick, setTick] = useState(0);
  const _td = new Date();
  const todayStr = `${_td.getFullYear()}-${String(_td.getMonth()+1).padStart(2,"0")}-${String(_td.getDate()).padStart(2,"0")}`;
  const [logFrom, setLogFrom] = useState(todayStr);
  const [logTo, setLogTo] = useState(todayStr);
  const [appliedRange, setAppliedRange] = useState({ from: todayStr, to: todayStr });
  const [checkinWarning, setCheckinWarning] = useState(null);
  const [collisionAlert, setCollisionAlert] = useState(null);
  const [locRequestSent, setLocRequestSent] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => { const n = new Date(); return { y: n.getFullYear(), m: n.getMonth() }; });
  const [calendarDayDetail, setCalendarDayDetail] = useState(null); // { dateStr, logs }
  // 🕘 2026-11-26 퇴근 정정 요청 — 운행일지에서 퇴근을 안 누른 날 → 운송사에 "몇 시에 퇴근했어요" 요청(관제현황 › 확인할 일에서 반영)
  const [fixReqs, setFixReqs] = useState([]);
  const [fixForm, setFixForm] = useState(null); // { time, memo, busy }
  const [photoModal, setPhotoModal] = useState(null); // { nextStatus, actionLabel }
  const [photoUploading, setPhotoUploading] = useState(false);
  const [todayPhotos, setTodayPhotos] = useState([]); // today's driver_photo_logs
  const [allPhotoLogs, setAllPhotoLogs] = useState([]); // 운행일지용 — 내 전체 사진 이력
  const [logbookPage, setLogbookPage] = useState(0);
  const logbookRef = useRef(null);
  const [logbookSaving, setLogbookSaving] = useState(false);
  // 조회 기간이 바뀌면 운행일지 페이지를 처음으로
  useEffect(() => { setLogbookPage(0); }, [appliedRange]);
  const [cargoTemp, setCargoTemp] = useState(null); // { temperature, humidity, updatedAt }
  const [emergencyModal, setEmergencyModal] = useState(false); // SOS 긴급 모달
  const [emergencySent, setEmergencySent] = useState(false); // 긴급 알림 전송 여부
  // ⭐ 사용자 요청 — 지입 기사는 "상차 시작" 같은 GPS 기반 수동 단계 대신, 관리자가
  // 오더에 차량번호를 입력하면 그 오더를 수락/거절하는 방식으로 일한다. 내 차량번호로
  // 배정된 오더(dispatch 문서)를 구독해 신규 배정 알림/수락/거절/운송완료를 처리한다.
  const [myOrders, setMyOrders] = useState([]);
  const [orderBanner, setOrderBanner] = useState(null);
  const [rejectModal, setRejectModal] = useState(null); // { orderId }
  const [rejectReason, setRejectReason] = useState("");
  const [orderActionLoading, setOrderActionLoading] = useState(false);
  // 운송완료를 누른 직후에도 그 오더의 하차완료 사진을 올릴 수 있어야 하므로
  // (완료 처리되면 acceptedOrders에서는 빠지므로) 별도로 기억해둔다.
  const [lastCompletedOrderId, setLastCompletedOrderId] = useState(null);
  const [lastCompletedOrderCol, setLastCompletedOrderCol] = useState("orders");
  const [fleetPhotoUploading, setFleetPhotoUploading] = useState(false);
  const [dropPhotoAsk, setDropPhotoAsk] = useState(null); // ⭐ 2026-11-08 운송완료 직후 사진 올리기 창 { orderId, col }
  const [logDetail, setLogDetail] = useState(null); // 운행일지 상세 팝업(오더 더블클릭)
  const logDetailRef = useRef(null);
  // ⭐ 사용자 요청 — 알림 종(🔔): 새 오더 도착/배차취소 등을 나중에 다시 확인할 수
  // 있는 알림함. driver_notifications 컬렉션(관리자 PC가 배정/취소 시 기록)을 구독.
  const [notifications, setNotifications] = useState([]);
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  // ⭐ 사용자 요청 — 알림/푸시 on-off. users/{uid}.driverPushEnabled를 Cloud
  // Functions가 발송 전에 확인한다(기본값: 켜짐).
  const [pushEnabled, setPushEnabled] = useState(true);
  // 🌙 2026-11-26 화면 밝기 — 어둡게(기본 · 2차 시안) / 밝게. 이 휴대폰에만 저장
  const [drvDark, setDrvDark] = useState(() => { try { return localStorage.getItem("kpDrvTheme") !== "light"; } catch { return true; } });
  const toggleDrvDark = () => setDrvDark((v) => { const n = !v; try { localStorage.setItem("kpDrvTheme", n ? "dark" : "light"); } catch { /* 무시 */ } return n; });
  useEffect(() => (drvDark ? startDarkGuard(".kpd-dark", "img,video,canvas,svg,path,iframe,.leaflet-tile-pane,.leaflet-tile,.lw-tk,.fm-keep-light,.kpd-keep,.kp-slide") : undefined), [drvDark]);
  const seenPendingOrderIdsRef = useRef(new Set());
  // 🚚 차량관리 — 처음 들어오면 차량 기본 설정 마법사(한 번), 홈에 정비·만기 알림
  const [vehicleSetup, setVehicleSetup] = useState(false);
  const vehicleSetupCheckedRef = useRef(false);
  const driverRef = useRef(null);
  const posRef = useRef(null);
  // ⭐ 2026-11-08 업체 요청 — 회사별 기능 "기사 퇴근 키로수·오일 관리"(관리자센터 › 고객사 상세에서 켬)
  const odoOn = useCompanyFeature(driver?.companyName || "", ODO_OIL_FEATURE) && !!driver?.companyName;
  const odoOnRef = useRef(false);
  odoOnRef.current = odoOn;
  const [odoSheet, setOdoSheet] = useState(null); // { status: "퇴근" | "최종퇴근" }
  const [oilAlert, setOilAlert] = useState(null); // { action }
  const [changeSheet, setChangeSheet] = useState(null); // "oil" | "tire"
  const [odoBusy, setOdoBusy] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  // ⭐ 버그수정(2차) — #root의 zoom:1을 지워도 아이폰 Safari에서 스크롤하다 보면
  // 하단 탭바(position:fixed, bottom:0)가 화면 진짜 맨 아래가 아니라 중간에 떠
  // 보이는 증상이 재발했다. 이건 zoom과는 별개로 iOS Safari 자체의 알려진 동작 —
  // 스크롤 중 주소창이 접히고 펴지면서 "레이아웃 뷰포트"(기기 전체 높이)와 "시각
  // 뷰포트"(주소창 뺀 실제 보이는 영역)의 크기가 서로 달라지는데, position:fixed는
  // 레이아웃 뷰포트 기준으로 고정되어 주소창이 접힌 동안 실제 화면보다 아래로
  // 밀려나 있다가, 접힌 만큼 다시 위로 끌어올려야 진짜 화면 하단에 맞는다.
  // window.visualViewport로 그 차이를 직접 측정해서 bottom 값을 보정한다.
  // ⭐ 2026-11-08 아이폰 하단바·상단 헤더가 화면 중간에 떠 보이던 문제 — 예전 visualViewport 보정값이 아이폰(홈 화면 앱)에서
  //  수백 px로 잘못 계산돼 하단바를 위로 끌어올렸다. 이제 앱 전체를 "화면에 고정된 틀(헤더·내용·하단바)" 구조로 바꿔
  //  내용만 안에서 스크롤한다 → 헤더·하단바가 항상 제자리(position:fixed/sticky 보정 불필요).
  const scrollBoxRef = useRef(null);
  useEffect(() => { try { scrollBoxRef.current?.scrollTo?.(0, 0); } catch (_) { /* 무시 */ } }, [activeTab]);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      // 🛠 2026-11-24 로그아웃 점검 — 직접 로그아웃이 아닌 경우(다른 기기에서 로그인해 끊김 · 로그인 방식 변경 등)에도
      //  네이티브 위치 전송을 먼저 멈춘다(전송 서비스는 저장해 둔 토큰으로 돌아 로그아웃 뒤에도 앞 계정 위치를 계속 보냈다)
      if (!u) { const to = viewAs ? "/driver-view" : "/driver-login"; if (viewAs) { window.location.href = to; return; } Promise.race([stopNativeTracking(), new Promise((r) => setTimeout(r, 800))]).finally(() => { if (!window.__kpDriverLeaving) window.location.href = to; }); return; } // 직접 로그아웃(__kpDriverLeaving)은 그 함수가 정리 후 옮긴다
      if (viewAs) { // 관리자 보기 — 고른 기사로 보고, 저장 · 푸시 등록은 하지 않는다
        setViewOnly(true);
        setTenant(viewAs.companyName || "");
        setUid(viewAs.uid);
        return;
      }
      setUid(u.uid);
      // ⭐ 사용자 요청 — 지입 기사에게 새 오더 배정을 "앱을 꺼놔도" 알리려면 OS 푸시
      // (FCM)가 필요하다. 운송사 웹앱(MobileApp.jsx)은 이미 saveFcmToken()으로
      // 토큰을 users/{uid}.fcmToken에 저장해 Cloud Functions가 보내는데, 기사 앱은
      // 지금까지 이 등록을 한 번도 호출하지 않아 푸시 대상에서 완전히 빠져있었다.
      // ⭐ 2026-11-02 점검 — APK(네이티브)는 웹 푸시가 불가하므로 네이티브 푸시 플러그인으로 토큰 등록
      if (isNative()) {
        registerNativePush(u.uid);
      } else if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        // ⭐ 2026-11-05 버그수정(아이폰 푸시 0건) — 예전엔 로그인하자마자 알림 권한을 자동으로 물었는데, 아이폰은
        //  "버튼을 누를 때"만 권한을 물을 수 있어(자동 요청은 무시) 토큰이 한 번도 저장되지 않았다.
        //  이미 허용된 기기만 여기서 토큰을 새로 고치고, 아직이면 홈의 [알림 켜기] 버튼(PushSetupCard)으로 받는다.
        import("../firebase").then(({ saveFcmToken }) => {
          saveFcmToken(u).catch(() => {});
        }).catch(() => {});
      }
    });
  }, []);

  const [loadStuck, setLoadStuck] = useState(false);
  // 🛠 2026-11-27 인터넷 끊김 표시(기사 홈 위 띠)
  const [netOff, setNetOff] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  useEffect(() => {
    const on = () => setNetOff(false), off = () => setNetOff(true);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  useEffect(() => {
    if (!uid) return;
    // 🛠 2026-11-27 기사 문서가 없거나 읽기가 막히면(권한 · 인터넷 끊김) "불러오는 중"에서 멈추지 않게 — 10초 뒤 [다시 시도 · 로그아웃]
    const t = setTimeout(() => setLoadStuck(true), 10000);
    const off = onSnapshot(doc(db, "drivers", uid), (snap) => {
      if (snap.exists()) { setDriver(snap.data()); setLoadStuck(false); clearTimeout(t); }
      else if (!snap.metadata.fromCache) setLoadStuck(true);
    }, (e) => { console.warn("[기사 문서] 읽기 실패", e?.code || e); setLoadStuck(true); });
    return () => { clearTimeout(t); off(); };
  }, [uid]);
  useEffect(() => {
    if (viewAs || !uid || !driver || vehicleSetupCheckedRef.current) return; // 관리자 보기 — 기사 처음 설정 창은 띄우지 않는다
    vehicleSetupCheckedRef.current = true;
    if (shouldShowSetup(uid, driver)) setVehicleSetup(true);
  }, [uid, driver]);
  // ⭐ 2026-11-11 로그인 방식 변경(휴대폰번호) — 예전 방식으로 로그인돼 있던 폰은, 앱을 "다시 열었을 때" 한 번만 새 방식으로 다시 로그인하게 한다.
  //  · 쓰고 있는 도중에는 절대 내보내지 않는다(앱을 연 그 순간 한 번만 확인).
  //  · 출근·운행 중이면 미룬다(관제가 끊기지 않게) — 퇴근/대기 상태로 앱을 열 때 안내한다.
  //  · 같은 계정으로 다시 들어오므로 운행일지·서류·알림 등 기록은 그대로다. 로그인 칸은 휴대폰번호로 미리 채워 둔다.
  //  · 자동 로그인을 켜 둔 기사님은 휴대폰번호만 저장해 두고 그대로 둔다(다시 로그인할 일이 없음).
  const reloginCheckedRef = useRef(false);
  useEffect(() => () => { if (viewAs) setViewOnly(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (viewAs || !uid || !driver || reloginCheckedRef.current) return; // 관리자 보기에서는 다시 로그인 안내 없음
    reloginCheckedRef.current = true;
    try {
      if (localStorage.getItem("driverLoginV2") === "1") return;
      const ph = String(driver.phone || driver.전화번호 || "").replace(/\D/g, "");
      const sv = JSON.parse(localStorage.getItem("driverLoginSaved") || "null");
      if (!/^01[016789]\d{7,8}$/.test(ph) || sv?.autoLogin === true) { localStorage.setItem("driverLoginV2", "1"); return; }
      const st0 = String(driver.status || "");
      const idle = driver.active !== true && (!st0 || ["퇴근", "대기", "휴차"].includes(st0));
      if (!idle) return; // 다음에 앱을 열 때 다시 본다
      const carNo = String(driver.carNo ?? driver.차량번호 ?? "").trim();
      localStorage.setItem("driverLoginSaved", JSON.stringify({ remember: true, autoLogin: false, companyName: driver.companyName || sv?.companyName || "", carNo, name: driver.name || driver.이름 || sv?.name || "", phone: ph, loginId: ph }));
      const notice = { code: "driver/relogin", tone: "wait", title: "로그인 방식이 바뀌었어요", message: "이제 휴대폰번호로 로그인해요. 아래 정보를 확인하고 [로그인]을 눌러 주세요.", hint: "운행 기록 · 서류 · 알림은 그대로 남아 있어요. 차량이 바뀌어도 휴대폰번호로 계속 로그인할 수 있어요." };
      // 로그아웃되는 순간 App이 먼저 로그인 화면을 그리며 안내를 꺼내 갈 수 있어, 화면을 새로 열기 직전에 다시 넣어 둔다
      const arm = () => { try { keepDriverLoginError(notice); sessionStorage.setItem("driverJustLoggedOut", "1"); } catch { /* 무시 */ } };
      // 휴대폰번호 로그인 서버가 준비돼 있을 때만 안내한다(서버가 아직 없거나 연결이 안 되면 그대로 두고 다음에 앱을 열 때 다시 본다)
      fetch(`${FUNCTIONS_BASE}/driverPhoneLogin`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
        .then((r) => {
          if (r.status !== 400) return;
          arm();
          window.__kpDriverLeaving = true; // 🛠 2026-11-18 로그인 화면을 먼저 그리지 않게(App.jsx)
          signOut(auth).catch(() => {}).finally(() => { arm(); window.location.href = "/driver-login"; });
        })
        .catch(() => {});
    } catch { /* 저장소를 못 쓰면 그대로 둔다 */ }
  }, [uid, driver]);

  // 내 차량번호로 배정된 오더 구독 (지입 전용 오더수락/거절 플로우)
  // ⭐ 버그수정 — 이 앱은 오더가 "orders"(PC 신규등록 기준 컬렉션) /
  // "dispatch"(모바일 신규등록 기본 컬렉션) 두 곳에 나뉘어 저장되는 레거시
  // 구조다(어느 화면에서 등록했느냐에 따라 다름). "orders"만 구독했더니
  // 모바일(운송사 직원용)에서 등록/배차한 오더는 전부 놓쳤다 — 두 컬렉션을
  // 각각 구독해 합치고, 각 오더에 실제 컬렉션명(__col)을 태깅해서 이후
  // 수락/거절/완료/첨부 쓰기가 같은 문서를 정확히 가리키게 한다.
  const [myOrdersByCol, setMyOrdersByCol] = useState({ orders: [], dispatch: [] });
  // ⭐ 2026-11-11 차량이 바뀐 기사(차량이력 있음) — 예전에 타던 차량번호 오더도 같이 받아, 내가 탄 기간의 건만 남긴다.
  //  (예전엔 지금 차량번호만 봐서, 차량을 옮기면 내 지난 운행이 운행일지에서 사라지고 그 차량을 전에 타던 기사 건이 보였다)
  const plateHistKey = JSON.stringify(driver?.차량이력 || null);
  useEffect(() => {
    if (!isFleetGrade(driver?.등급)) { setMyOrdersByCol({ orders: [], dispatch: [] }); return; }
    const plate = driver?.차량번호 || driver?.carNo || "";
    const hist = Array.isArray(driver?.차량이력) && driver.차량이력.length > 0;
    const plates = [...new Set([plate, ...(hist ? platePeriods(driver).slice(-8).map((x) => x.plate) : [])].filter(Boolean))].slice(0, 10);
    if (!plates.length) { setMyOrdersByCol({ orders: [], dispatch: [] }); return; }
    const curKey = histPlate(plate);
    // 지금 차량의 진행 중 오더는 날짜와 상관없이 보여준다(놓치면 안 됨). 완료 건 · 예전 차량 건은 내가 탄 기간만.
    const mine = (o) => !hist || (histPlate(o.차량번호) === curKey && o.기사확인상태 !== "완료") || !!periodFor(driver, o.차량번호, o.상차일 || "");
    // 🔒 2026-11-23 기사는 운송사 원본 오더를 읽지 않는다 — 서버가 나에게 배정된 오더만 기사용 사본(driverOrders)으로 만들어 준다
    //  (청구운임 · 수수료 · 이익 등은 빠져 있고 기사운임만 있다). 수락 · 거절 · 완료 쓰기는 원본(__col/_id)에 그대로 한다
    const me = uid; // 관리자 보기(viewAs)면 그 기사 uid
    if (!me) return undefined;
    const unsub = onSnapshot(query(collection(db, "driverOrders"), where("driverUid", "==", me)), (snap) => {
      const rows = snap.docs.map((d) => { const x = d.data() || {}; return { ...x, _id: x.orderId || d.id, __col: x.col || "orders" }; }).filter(mine);
      setMyOrdersByCol({ orders: rows.filter((r) => r.__col !== "dispatch"), dispatch: rows.filter((r) => r.__col === "dispatch") });
    }, () => {});
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driver?.등급, driver?.차량번호, driver?.carNo, plateHistKey, uid]);
  // ⭐ 2026-11-11 배차자가 내 차량을 바꾸면, 이 폰에 저장된 로그인 정보(자동 로그인)도 새 차량번호 · 휴대폰번호로 맞춰 둔다
  useEffect(() => {
    if (!driver) return;
    try {
      const sv = JSON.parse(localStorage.getItem("driverLoginSaved") || "null");
      if (!sv || sv.remember === false) return;
      const p = String(driver.carNo ?? driver.차량번호 ?? "").trim();
      const ph = String(driver.phone || driver.전화번호 || "").replace(/\D/g, "");
      const next = { ...sv };
      if (/^01[016789]\d{7,8}$/.test(ph) && !sv.phone) next.phone = ph;
      if (sv.carNo !== p) { if (sv.loginId === sv.carNo || !sv.loginId) next.loginId = p || next.phone || ""; next.carNo = p; }
      if (JSON.stringify(next) !== JSON.stringify(sv)) localStorage.setItem("driverLoginSaved", JSON.stringify(next));
    } catch { /* 저장 불가 — 무시 */ }
  }, [driver?.carNo, driver?.차량번호, driver?.phone, driver?.전화번호]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setMyOrders([...myOrdersByCol.orders, ...myOrdersByCol.dispatch]);
  }, [myOrdersByCol]);
  // 지입 기사 상단 상태(상차지진입/도착 등) 계산용 좌표 미리 받기
  useFleetPhaseGeo(myOrders);

  // 새로 배정된 오더(기사확인상태: 대기) 감지 → 상단 배너 표시 후 자동 소멸
  useEffect(() => {
    const pending = myOrders.filter(o => o.기사확인상태 === "대기" && o.배차상태 !== "배차취소" && o.상태 !== "취소");
    const fresh = pending.filter(o => !seenPendingOrderIdsRef.current.has(o._id));
    if (fresh.length > 0) {
      fresh.forEach(o => seenPendingOrderIdsRef.current.add(o._id));
      setOrderBanner(`새 배차 ${fresh.length}건이 발생되었습니다`);
      const t = setTimeout(() => setOrderBanner(null), 4000);
      return () => clearTimeout(t);
    }
  }, [myOrders]);

  // 알림함(driver_notifications) 구독 — 새 오더/배차취소 등 관리자 PC가 기록해둔 알림
  // ⭐ 버그수정 — where(driverId==) + orderBy(createdAt) 조합은 Firestore 복합
  // 인덱스가 반드시 있어야 하는데, 그 인덱스가 만들어진 적이 없어서(firestore.indexes.json
  // 확인 결과 비어있음) 매번 "인덱스 없음" 오류로 리스너가 조용히 실패했다(에러
  // 콜백이 빈 함수라 화면엔 아무 표시도 없이 알림함이 늘 비어 보였음). orderBy 없이
  // where만 쓰면(단일 필드) 인덱스가 필요 없으므로, 정렬은 받아온 뒤 자바스크립트에서
  // 처리한다 — 인덱스 배포 없이 바로 해결된다.
  useEffect(() => {
    if (!uid) return;
    const q = query(collection(db, "driver_notifications"), where("driverId", "==", uid));
    return onSnapshot(q, (snap) => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setNotifications(list.slice(0, 30));
    }, () => {});
  }, [uid]);

  // ⭐ 사용자 요청 — 관리자가 "운송완료"된 오더를 삭제하거나 기사를 취소하면 원본
  // 오더 문서가 사라지거나(삭제) 내 차량번호가 빠져(기사취소) 운행일지에서 통째로
  // 안 보이게 된다. 삭제/취소 직전에 서버(DispatchApp/MobileApp)가 남겨둔 스냅샷
  // (driver_completed_archive)을 구독해 운행일지에 계속 표시한다.
  const [archivedCompleted, setArchivedCompleted] = useState([]);
  useEffect(() => {
    if (!uid) return;
    const q = query(collection(db, "driver_completed_archive"), where("driverId", "==", uid));
    return onSnapshot(q, (snap) => {
      setArchivedCompleted(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, () => {});
  }, [uid]);

  // ⭐ 사용자 요청 — 알림함 전체삭제
  const deleteAllNotifications = useCallback(async () => {
    if (!notifications.length) return;
    try {
      // ⭐ 2026-11-05 한 번에(writeBatch) + 삭제 진행 창 — 알림이 하나씩 사라지지 않게
      await deleteDocsAtomic(db, notifications.map(n => doc(db, "driver_notifications", n.id)), { label: "알림" });
    } catch (_) {}
  }, [notifications]);

  // 알림/푸시 on-off 설정값 구독 — users/{uid}.driverPushEnabled
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(doc(db, "users", uid), (snap) => {
      const v = snap.exists() ? snap.data().driverPushEnabled : undefined;
      setPushEnabled(v !== false); // 기본값: 켜짐
    }, () => {});
  }, [uid]);

  const markNotificationsRead = useCallback(async () => {
    const unread = notifications.filter(n => !n.read);
    if (!unread.length) return;
    try {
      await Promise.all(unread.map(n => updateDoc(doc(db, "driver_notifications", n.id), { read: true })));
    } catch (_) {}
  }, [notifications]);

  const togglePushEnabled = useCallback(async () => {
    if (!uid) return;
    const next = !pushEnabled;
    setPushEnabled(next);
    try {
      await setDoc(doc(db, "users", uid), { driverPushEnabled: next }, { merge: true });
    } catch (_) {}
  }, [uid, pushEnabled]);

  // 오늘 사진 업로드 현황 구독
  useEffect(() => {
    if (!uid) return;
    const _td2 = new Date();
    const todayDateStr = `${_td2.getFullYear()}-${String(_td2.getMonth()+1).padStart(2,"0")}-${String(_td2.getDate()).padStart(2,"0")}`;
    const q = query(collection(db, "driver_photo_logs"), where("uid","==",uid), where("logDate","==",todayDateStr));
    return onSnapshot(q, snap => setTodayPhotos(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
  }, [uid]);

  // ⭐ 운행일지(증빙서류) — 과거 날짜 오더의 서류 업로드 여부도 확인해야 하므로
  // 오늘자로 한정하지 않고 내 전체 사진 이력을 구독한다(단일 필드 쿼리라 별도
  // 색인 없이 동작).
  useEffect(() => {
    if (!uid) return;
    const q = query(collection(db, "driver_photo_logs"), where("uid", "==", uid));
    return onSnapshot(q, snap => setAllPhotoLogs(snap.docs.map(d => ({ id: d.id, ...d.data() }))), () => {});
  }, [uid]);

  // 적재함 온도 구독 (IoT 센서 연결 시 자동 수신)
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(doc(db, "cargo_temp", uid), snap => {
      setCargoTemp(snap.exists() ? snap.data() : null);
    }, () => {});
  }, [uid]);

  // 🚚 2026-11-02 소속 회사가 추가한 차량종류도 고를 수 있게(읽기만 — 기사앱에서는 추가하지 않음)
  const vtDrv = useVehicleTypes(driver?.companyName || "", VEHICLE_CATEGORIES.filter((x) => x !== "직접입력"));
  // 🚚 2026-11-26 예약 배포를 "고른 회사"에만 할 때 기사앱도 대상인지 알 수 있게(src/releaseGate.js myCompany)
  useEffect(() => { try { if (driver?.companyName) localStorage.setItem("kpDriverCompany", driver.companyName); } catch { /* 무시 */ } }, [driver?.companyName]);
  const vehicleCats = React.useMemo(() => [...vtDrv.all, "직접입력"], [vtDrv.all]);
  // ⭐ 2026-11-01 소속 회사의 기본 출근지(fleet_settings/co_회사), 없으면 기본 회사만 예전 "default"
  useEffect(() => {
    const co = driver?.companyName || "";
    if (!co) return undefined;
    // 📍 2026-11-09 회사관리 › 출근기록부 출근지(companySettings.officeLocation)가 원본 — 못 읽으면(권한) 복사본(fleet_settings)
    let legacy = null; let mine; let office = null;
    const apply = () => setCompanyDefaultLoc(pickCompanyLoc(office, mine !== undefined ? mine : (co === DEFAULT_COMPANY ? legacy : null)));
    const u1 = onSnapshot(doc(db, "fleet_settings", `co_${co}`), (snap) => { mine = snap.exists() ? (snap.data().defaultCheckInLocation || null) : undefined; apply(); }, () => {});
    const u2 = co === DEFAULT_COMPANY ? onSnapshot(doc(db, "fleet_settings", "default"), (snap) => { legacy = snap.exists() ? (snap.data().defaultCheckInLocation || null) : null; apply(); }, () => {}) : () => {};
    const u3 = onSnapshot(doc(db, "companySettings", co), (snap) => { office = snap.exists() ? (snap.data()?.officeLocation || null) : null; apply(); }, () => {});
    return () => { u1(); u2(); u3(); };
  }, [driver?.companyName]);

  // 🚨 2026-11-10 연락처 › 교통사고 접수 — 차량 관리(vehicleLedger)에 정한 내 차량 보험사 번호(없으면 빈칸)
  const [insurer, setInsurer] = useState(null); // { name, phone }
  useEffect(() => {
    const co = driver?.companyName; const plate = driver?.차량번호 || driver?.carNo || "";
    if (!co || !plate || activeTab !== "contacts") return;
    let off = false;
    (async () => {
      try {
        // 🔒 2026-11-23 차량 장부(비용 등)는 기사가 직접 읽지 않는다 — 서버가 내 차량 보험사 이름 · 번호만 준다
        const v = (await fetchLinkedCompanyInfo())?.insurer || null;
        if (!off) setInsurer(v ? { name: String(v.보험사 || "").trim(), phone: insurerPhone(v) } : null);
      } catch { if (!off) setInsurer(null); }
    })();
    return () => { off = true; };
  }, [driver?.companyName, driver?.차량번호, driver?.carNo, activeTab]);

  // 연락처 탭 "회사 연락처" — 회사마다 다른 배차팀 번호를 보여주기 위해, 로그인한
  // 기사님이 소속된 회사의 transportApplications(가입 시 등록한 사업자정보)에서
  // 전화번호를 읽어온다(예전엔 한 회사 번호가 모든 회사 기사에게 고정 표시됐었음).
  useEffect(() => {
    const co = driver?.companyName;
    if (!co) { setCompanyContact(null); return; }
    (async () => {
      try {
        const found = await fetchLinkedCompanyInfo(); // 🔒 2026-11-23 운송사 대표 전화만(서버) — 신청서를 직접 읽지 않는다
        const phone = found?.phone || "";
        setCompanyContact(phone ? { name: co, phone } : null);
      } catch { setCompanyContact(null); }
    })();
  }, [driver?.companyName]);

  const allLogs = useAllDriverLogs(uid);
  const { pos, permissionDenied, resetTotalDist } = useGpsTracking(viewAs ? null : uid, driver); // 관리자 보기 — 내 PC 위치를 기사 위치로 쓰지 않는다

  // 오늘 로그 (홈탭 요약 + 상태표시용)
  const todayLogs = React.useMemo(() => {
    const start = new Date(todayStr + "T00:00:00+09:00");
    return allLogs.filter(l => { const t = l.timestamp?.toDate?.(); return t && t >= start; });
  }, [allLogs, todayStr]);
  const summary = React.useMemo(() => calcWorkSummary(todayLogs), [todayLogs, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  // 운행기록 탭: 선택 날짜 범위 로그
  const rangeLogs = React.useMemo(() => {
    const from = appliedRange.from ? new Date(appliedRange.from + "T00:00:00+09:00") : null;
    const to = appliedRange.to ? new Date(appliedRange.to + "T23:59:59+09:00") : null;
    return allLogs.filter(l => {
      const t = l.timestamp?.toDate?.();
      if (!t) return false;
      if (from && t < from) return false;
      if (to && t > to) return false;
      return true;
    });
  }, [allLogs, appliedRange]);
  const rangeSummary = React.useMemo(() => calcWorkSummary(rangeLogs), [rangeLogs, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep refs in sync with latest state (avoid stale closures in collision hook)
  useEffect(() => { driverRef.current = driver; }, [driver]);
  useEffect(() => { posRef.current = pos; }, [pos]);
  useCollisionDetection(viewAs ? null : uid, driverRef, posRef, (mag) => {
    setCollisionAlert({ magnitude: mag, time: new Date() });
  });

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  };

  const updateStatus = useCallback(async (newStatus, extraLog = {}) => {
    if (!uid || statusLoading) return;
    setStatusLoading(true);
    const today = kstDateStr();
    const isFinal = newStatus === "최종퇴근";
    const firestoreStatus = isFinal ? "퇴근" : newStatus;
    try {
      const driverUpdate = {
        status: firestoreStatus,
        mainStatus: firestoreStatus,
        updatedAt: serverTimestamp(),
        active: firestoreStatus !== "퇴근",
        // ⭐ 본인 휴차를 누른 날짜 — 관리자 배차 시 "오늘 휴차중" 경고는 이 날짜가 오늘일 때만 띄운다
        ...(firestoreStatus === "휴차" ? { 휴차일자: today } : {}),
      };
      if (newStatus === "출근") {
        driverUpdate.workStartAt = serverTimestamp();
        driverUpdate.isFinalCheckout = false;
        // 날짜가 바뀌었거나 최종퇴근 후 재출근 시 거리 초기화
        if (driver?.workDate !== today || driver?.isFinalCheckout) {
          // ⭐ 2026-11-09 지난 근무일 이동거리를 아직 키로수에 안 더했으면(최종퇴근 없이 넘어간 날) 지우기 전에 더한다
          if (driver?.workDate && driver.workDate !== today && !driver?.isFinalCheckout) {
            const acc0 = accumulateOdometer({ odometer: driver?.care?.odometer, odoAccum: driver?.odoAccum }, driver.workDate, driver?.totalDistance || 0);
            if (acc0) { driverUpdate[`odoAccum.${acc0.day}`] = acc0.record; if (acc0.add > 0) { driverUpdate["care.odometer"] = acc0.odometer; driverUpdate["care.odometerAt"] = toYmd(driver.workDate) || today; } }
          }
          driverUpdate.totalDistance = 0;
          driverUpdate.workDate = today;
          resetTotalDist();
        }
      }
      // Capture before updateDoc — Firestore optimistic update may zero driver.totalDistance
      const finalDistance = isFinal ? (driver?.totalDistance || 0) : 0;
      if (isFinal) {
        // ⭐ 2026-11-09 주행거리 누적 — 처음 넣은 계기판 키로수 + 오늘 출근~퇴근 이동거리(같은 날 한 번만 · 서버도 같은 기록을 본다)
        //  퇴근 때 계기판 값을 직접 넣은 회사(퇴근 키로수 입력)는 그 값이 기준이고 이동거리는 기록만 남긴다
        const acc = accumulateOdometer({ odometer: driver?.care?.odometer, odoAccum: driver?.odoAccum }, driver?.workDate || today, finalDistance, { manual: extraLog?.odometer ?? null });
        if (acc) {
          driverUpdate[`odoAccum.${acc.day}`] = acc.record;
          if (!acc.manual && acc.add > 0) { driverUpdate["care.odometer"] = acc.odometer; driverUpdate["care.odometerAt"] = today; }
        }
        // 최종퇴근: 오늘 누적거리 기록 후 다음날을 위해 초기화
        driverUpdate.workDate = today;
        driverUpdate.totalDistance = 0;
        driverUpdate.isFinalCheckout = true;
        resetTotalDist();
      }
      // 🚚 2026-11-09 퇴근·출근하면 관제의 "퇴근 미처리" 표시를 지운다
      if (isFinal || newStatus === "출근" || firestoreStatus === "퇴근") driverUpdate.퇴근미처리 = deleteField();
      await writeSoon(updateDoc(doc(db, "drivers", uid), driverUpdate));
      const logExtra = { ...(isFinal ? { finalDistance } : {}), ...(extraLog || {}) };
      await writeSoon(addDoc(collection(db, "driver_logs"), {
        uid,
        driverName: driver?.name || "",
        carNo: driver?.carNo || "",
        // ⭐ 2026-11-02 점검 — 운송사별로 기록을 조회할 수 있게 회사명도 남긴다(지입차관리 활동 피드·출근기록부 회사 조건 조회 준비)
        companyName: driver?.companyName || "",
        status: newStatus,        // 로그에는 "최종퇴근" 그대로 기록
        mainStatus: firestoreStatus,
        // ⭐ 2026-11-10 담당자 알림 — 기사관리에서 정한 내 담당자(PC·모바일 알림 구독용) · 오늘 날짜(같음 조건 조회)
        managerUid: driver?.담당자 && typeof driver.담당자 === "object" ? driver.담당자.uid || "" : "",
        logDate: today,
        timestamp: serverTimestamp(),
        location: (pos && (pos.accuracy == null || pos.accuracy <= 100)) ? { lat: pos.lat, lng: pos.lng } : null,
        ...logExtra,
      }));
      showToast(`${isFinal ? "최종 퇴근" : newStatus} 처리되었습니다`);
    } catch (e) {
      showToast("처리 중 오류가 발생했습니다");
    } finally {
      setStatusLoading(false);
    }
  }, [uid, statusLoading, pos, driver, resetTotalDist]);
  const updateStatusRef = useRef(null); // ⭐ 2026-11-05 오더 수락 시 자동 출근에서 최신 updateStatus를 부른다
  updateStatusRef.current = updateStatus;

  // 🚚 2026-11-09 자동 퇴근(날짜 바뀜)은 사용자 요청으로 뺐다 — 기사가 직접 퇴근, 운송사는 관제 [퇴근처리]

  // Active status → reset both refs so auto-checkin can fire again on next return
  useEffect(() => {
    const s = driver?.status;
    if (s && s !== "퇴근" && s !== "대기") {
      autoCheckinDoneRef.current = false;
      wasAwayFromCheckInRef.current = false;
    }
  }, [driver?.status]);

  // Auto 출근: must have moved >0.5km away from 출근지 at some point (wasAway guard)
  // On app restart: if driver's last status update was >5 min ago, assume they've been away
  useEffect(() => {
    if (!pos || !uid || statusLoading) return;
    if (isFleetGrade(driver?.등급)) return; // 지입차는 반경 기반 자동출근 없이 수동 버튼으로만 출근한다
    if (odoOnRef.current && needOilConfirm(driver)) return; // ⭐ 2026-11-08 오일 알림 확인 전에는 자동 출근하지 않는다
    const status = driver?.status;
    if (status && status !== "퇴근" && status !== "대기") return;
    const checkInLoc = driver?.checkInLocation || companyDefaultLoc;
    if (!checkInLoc?.lat || !checkInLoc?.lng) return;
    if (pos.accuracy != null && pos.accuracy > 100) return;
    const today = kstDateStr();
    const isSameDayFinal = driver?.isFinalCheckout && driver?.workDate === today;
    const dist = calcDist(pos.lat, pos.lng, checkInLoc.lat, checkInLoc.lng);
    if (dist > 0.5) wasAwayFromCheckInRef.current = true;
    // App restart scenario: if within range but wasAway not yet set, check driver.updatedAt
    // If last status change was >5 min ago, it's safe to assume driver was away since then
    if (!wasAwayFromCheckInRef.current && !autoCheckinDoneRef.current && dist <= 0.5) {
      const raw = driver?.updatedAt;
      const updatedAt = raw?.toDate?.() || (raw?.seconds ? new Date(raw.seconds * 1000) : null);
      if (updatedAt && (Date.now() - updatedAt.getTime()) > 5 * 60 * 1000) {
        wasAwayFromCheckInRef.current = true;
      }
    }
    if (isSameDayFinal) return;
    if (wasAwayFromCheckInRef.current && !autoCheckinDoneRef.current && dist <= 0.5) {
      autoCheckinDoneRef.current = true;
      updateStatus("출근").catch(() => { autoCheckinDoneRef.current = false; });
    }
  }, [pos, uid, statusLoading, driver?.status, driver?.checkInLocation, driver?.isFinalCheckout, driver?.workDate, driver?.updatedAt, companyDefaultLoc, updateStatus]);

  // 자동 하차: status가 운송중이 아닐 때 autoDropDoneRef 리셋
  useEffect(() => {
    if (driver?.status !== "운송중") autoDropDoneRef.current = false;
  }, [driver?.status]);

  // 자동 하차시작: 운송중 + 하차지 100m 이내 진입 시 자동 트리거
  useEffect(() => {
    if (!pos || !uid || statusLoading) return;
    if (driver?.status !== "운송중") return;
    const dropLoc = driver?.dropLocation;
    if (!dropLoc?.lat || !dropLoc?.lng) return;
    if (pos.accuracy != null && pos.accuracy > 50) return;
    const dist = calcDist(pos.lat, pos.lng, dropLoc.lat, dropLoc.lng);
    if (!autoDropDoneRef.current && dist <= 0.1) {
      autoDropDoneRef.current = true;
      updateStatus("하차중").catch(() => { autoDropDoneRef.current = false; });
    }
  }, [pos, uid, statusLoading, driver?.status, driver?.dropLocation, updateStatus]);

  // 수동 출근: 출근지가 설정된 경우 0.5km 이내에서만 허용
  // ⭐ 사용자 요청 — 지입차는 정해진 노선/반경 개념이 없다(그날그날 오더를 받는
  // 구조). 반경 체크는 고정노선으로 출퇴근하는 직영차에만 의미가 있으므로,
  // 지입 등급 기사는 위치와 무관하게 버튼만 누르면 바로 출근 처리한다 —
  // 그 즉시 위치가 관리자 화면에 노출되어 어느 지역에 있는지 보고 배차할 수 있다.
  const handleActionButton = useCallback((action, opts = {}) => {
    if (action.disabled) return;
    if (action.status === "출근" && !isFleetGrade(driver?.등급)) {
      const checkInLoc = driver?.checkInLocation || companyDefaultLoc;
      if (checkInLoc?.lat && checkInLoc?.lng && pos && (pos.accuracy == null || pos.accuracy <= 100)) {
        const dist = calcDist(pos.lat, pos.lng, checkInLoc.lat, checkInLoc.lng);
        if (dist > 0.5) {
          setCheckinWarning(dist);
          return;
        }
      }
    }
    // 🦺 2026-11-24 안 받은 안전교육이 있으면 출근 전에 하루 한 번 안내(받기 / 나중에 하고 출근)
    if (action.status === "출근" && !opts.eduOk && eduPending > 0) {
      const k = `kpEduGate_${uid}_${new Date().toISOString().slice(0, 10)}`;
      let seen = false; try { seen = localStorage.getItem(k) === "1"; localStorage.setItem(k, "1"); } catch (_) { /* 무시 */ }
      if (!seen) { setEduGate({ action }); return; }
    }
    // ⭐ 2026-11-08 업체 요청 — 오일 4만km 넘으면 알림 [확인]을 눌러야 출근·퇴근, 퇴근은 키로수를 입력해야 처리
    if (odoOnRef.current) {
      const isInOut = ["출근", "퇴근", "최종퇴근"].includes(action.status);
      if (isInOut && !opts.oilOk && needOilConfirm(driverRef.current || driver)) { setOilAlert({ action }); return; }
      if ((action.status === "퇴근" || action.status === "최종퇴근") && !opts.kmOk) { setOdoSheet({ status: action.status }); return; }
    }
    // 상차완료 / 하차완료 → 사진 업로드 모달
    if (action.status === "운송중" || action.status === "복귀중") {
      setPhotoModal({ nextStatus: action.status, actionLabel: action.label });
      return;
    }
    updateStatus(action.status);
  }, [driver, companyDefaultLoc, pos, updateStatus, eduPending, uid]);
  // 오일 알림 [확인] → 확인 기록 남기고 원래 누른 버튼 진행
  const confirmOilAlert = useCallback(async () => {
    const a = oilAlert?.action; if (!a) return;
    setOdoBusy(true);
    try { await saveOilAck(uid, `${driver?.name || "기사"}(기사)`, oilInfo(driver)); } catch (_) { /* 기록 실패해도 진행 */ }
    setOdoBusy(false);
    setOilAlert(null);
    handleActionButton(a, { oilOk: true });
  }, [oilAlert, uid, driver, handleActionButton]);
  // 퇴근 키로수 입력 → 저장 후 퇴근
  const submitCheckoutKm = useCallback(async (km) => {
    const st = odoSheet?.status; if (!st || !uid) return;
    setOdoBusy(true);
    try {
      await saveCheckoutKm(uid, `${driver?.name || "기사"}(기사)`, km);
      await updateStatus(st, { odometer: km });
      setOdoSheet(null);
    } catch (e) {
      showToast("키로수 저장 중 오류가 발생했습니다");
    } finally { setOdoBusy(false); }
  }, [odoSheet, uid, driver?.name, updateStatus]);

  // 지입 기사 오더 수락/거절/운송완료
  const handleAcceptOrder = useCallback(async (orderId, col = "orders") => {
    if (orderActionLoading) return;
    setOrderActionLoading(true);
    try {
      const accepted = myOrders.find(x => x._id === orderId);
      if (!(await orderStillMine(doc(db, col, orderId), accepted))) { showToast("오더 내용이 바뀌었어요. 화면을 새로 보고 다시 확인해 주세요."); return; }
      await writeSoon(updateDoc(doc(db, col, orderId), {
        기사확인상태: "수락",
        기사확인일시: serverTimestamp(),
        ...tlLog("수락", driver?.name),
        배차상태: "배차완료",
        // 수락 시점 내용 저장 — 이후 관리자가 수정하면 무엇이 바뀌었는지 비교한다
        ...(accepted ? { 기사확인값: snapshotOrder(accepted) } : {}),
      }));
      // ⭐ 버그수정 — 이전 오더 완료 시 남겨둔 lastCompletedOrderId를 안 지웠더니,
      // 새 오더를 수락한 직후에도 "하차완료" 업로드 타일이 이전 오더 기준으로
      // 계속 활성화돼 보였다(상차완료만 활성화돼야 하는데 둘 다 눌림).
      setLastCompletedOrderId(null);
      // ⭐ 사용자 요청 — 수락/거절하면 상단 "새 배차 N건..." 토스트는 바로 사라져야 한다.
      setOrderBanner(null);
      // ⭐ 휴차중에 오늘(또는 지난) 오더를 수락하면 일하는 것이므로 자동으로 "대기"로 돌려
      // 위치 추적·상태 표시가 다시 동작하게 한다. 내일 이후 오더는 휴차 상태 그대로 둔다.
      const accDate = String(accepted?.상차일 || "").slice(0, 10);
      // ⭐ 2026-11-05 사장님 요청 — 출근을 잊은 채 오늘 오더를 수락하면 자동으로 출근 처리한다(휴차였으면 휴차도 풀린다).
      //  내일 이후 오더는 상태를 그대로 둔다. 오늘 이미 최종퇴근했으면 건드리지 않는다.
      const st0 = String(driver?.status || "").trim();
      const notIn = !st0 || st0 === "퇴근" || st0 === "대기" || st0 === "휴차" || driver?.mainStatus === "휴차";
      const doneToday = driver?.isFinalCheckout && driver?.workDate === kstDateStr();
      if (notIn && !doneToday && (!accDate || accDate <= kstDateStr()) && odoOnRef.current && needOilConfirm(driverRef.current || driver)) {
        setOilAlert({ action: { label: "출근", status: "출근" } });
        showToast("오더를 수락했습니다. 오일 알림을 확인하면 출근 처리됩니다.");
      } else
      if (notIn && !doneToday && (!accDate || accDate <= kstDateStr())) {
        await updateStatusRef.current?.("출근");
        showToast(st0 === "휴차" ? "오더를 수락했습니다. 휴차를 풀고 출근 처리했습니다." : "오더를 수락하고 출근 처리했습니다.");
      } else
      showToast("오더를 수락했습니다");
    } catch (e) {
      showToast("처리 중 오류가 발생했습니다");
    } finally {
      setOrderActionLoading(false);
    }
  }, [orderActionLoading, myOrders, driver?.status, driver?.mainStatus, driver?.name, driver?.isFinalCheckout, driver?.workDate, uid]);

  // ⭐ 2026-11-05 거절 사유는 선택(비워도 거절됨) — 새 오더 팝업은 target·reason을 직접 넘긴다
  const handleRejectOrderSubmit = useCallback(async (target = null, reasonArg = null) => {
    const rm = target || rejectModal;
    const reason = String(reasonArg ?? rejectReason ?? "").trim();
    if (!rm || orderActionLoading) return;
    setOrderActionLoading(true);
    try {
      // ⭐ 사용자 요청 — 거절하면 이 오더는 다시 배차 전 상태(배차중)로 돌아가야 하고,
      // 4/5파트 배차현황에서도 차량번호/이름/전화번호가 사라져야 한다(이 기사에게
      // 배정됐던 흔적을 지워 담당자가 바로 다른 차량을 다시 배정할 수 있게).
      if (!(await orderStillMine(doc(db, rm.col || "orders", rm.orderId), myOrders.find((x) => x._id === rm.orderId), ["대기", "수락"]))) { showToast("오더 내용이 바뀌었어요. 화면을 새로 보고 다시 확인해 주세요."); setRejectModal?.(null); return; }
      await writeSoon(updateOrderSafe(doc(db, rm.col || "orders", rm.orderId), {
        기사확인상태: "거절",
        기사거절사유: rm.modified ? (reason ? `수정된 오더 거절 — ${reason}` : "수정된 오더 거절") : reason,
        // ⭐ 2026-11-09 수정된 오더를 거절 — 담당자 알림 문구가 달라진다(서버 notifyDispatcherOrderRejected)
        ...(rm.modified ? { 수정거절: true, 수정거절항목: changedLabels(changedFields(myOrders.find((x) => x._id === rm.orderId) || {})) } : { 수정거절: false }),
        기사확인일시: serverTimestamp(),
        ...tlLog("거절", driver?.name, { detail: reason }),
        차량번호: "",
        이름: "",
        전화번호: "",
        배차상태: "배차중",
        상태: "배차중",
        업체전달상태: "미전달",
        배차확정일시: null,
        배차확정자: null,
        배차방식: "",
      }));
      setOrderBanner(null);
      showToast(rm.modified ? "수정된 오더를 거절하고 담당자에게 알렸습니다." : "오더를 거절했습니다");
      setRejectModal(null);
      setRejectReason("");
    } catch (e) {
      showToast("처리 중 오류가 발생했습니다");
    } finally {
      setOrderActionLoading(false);
    }
  }, [rejectModal, rejectReason, orderActionLoading, driver?.name, myOrders]); // eslint-disable-line react-hooks/exhaustive-deps

  // ⭐ 수정확인 — 지금 내용을 새 기준값으로 저장하고 확인 시각을 남긴다(관리자 노선관리에 표시)
  const handleConfirmChange = useCallback(async (o) => {
    if (!o?._id) return;
    try {
      await updateDoc(doc(db, o.__col || "orders", o._id), {
        기사확인값: snapshotOrder(o),
        수정확인일시: serverTimestamp(),
        수정확인항목: changedLabels(changedFields(o)),
        수정재승인: true, // ⭐ 2026-11-09 재승인(예전 "수정확인")
        ...tlLog("재승인", driver?.name, { detail: changedLabels(changedFields(o)).join(", ") }),
      });
      showToast("바뀐 내용으로 재승인했습니다");
    } catch (e) {
      showToast("처리 중 오류가 발생했습니다");
    }
  }, [driver?.name]);

  // ⭐ 상차지 방문 기록 — 수락한 오더의 상차지 1km 안에 들어오면(또는 오늘 GPS 기록상
  // 수락 이후 들어온 적이 있으면) 오더에 상차지도착주소/일시를 남긴다. 이후 상차지에서
  // 멀어지면 "상차지진입"이 아니라 "운송중"으로 보이게 하는 기준(관리자 화면도 같은 값을 씀).
  const visitCheckedRef = useRef(new Map()); // key → 마지막 GPS기록 확인 시각(2분마다 다시 확인)
  useEffect(() => {
    if (!uid) return;
    myOrders
      // 진행중인(먼저 수락한) 오더만 — 뒤 오더 상차지를 지나가도 "다녀옴"으로 기록하지 않는다
      .filter((o, i, arr) => o === sortActiveOrders(myOrders)[0] && o.상차지주소 && !isPickupVisited(o))
      .forEach(o => {
        const g = getCachedGeo(o.상차지주소);
        if (!g) return;
        const mark = (근거) => updateOrderSafe(doc(db, o.__col || "orders", o._id), {
          상차지도착주소: o.상차지주소, 상차지도착일시: serverTimestamp(), 상차지도착근거: 근거,
          ...tlLog("상차지도착", driver?.name, { detail: 근거 }),
        }).catch(() => {});
        if (pos?.lat != null && haversineKm(pos.lat, pos.lng, g.lat, g.lng) <= 1) { mark("현재위치"); return; }
        // 주소가 바뀐 경우 등 — 오늘 GPS 기록에서 수락 이후 1km 안에 들어온 적이 있는지 한 번만 확인
        // ⭐ 버그수정 — 수락 직후엔 기사확인일시가 아직 서버 저장 전(null)이라 sinceMs가 0이 되어,
        // "오늘 하루 GPS 기록 전체"로 검사했다 → 오전에 그 상차지 근처를 지나갔으면 수락하자마자
        // "상차지 다녀옴"으로 잘못 기록되어 5km 안에 들어와도 "상차지진입"이 안 떴다.
        // 수락 시각이 확정된 뒤에만, 그 이후 기록으로만 검사한다.
        const acceptMs = o.기사확인일시?.toMillis ? o.기사확인일시.toMillis() : null;
        if (!acceptMs) return;
        // 앞 오더를 하고 있던 동안의 기록은 제외 — 앞 오더 운송완료 시각 이후부터만 본다
        const prevDoneMs = Math.max(0, ...myOrders.filter(x => x.기사확인상태 === "완료" && x.기사완료일시?.toMillis).map(x => x.기사완료일시.toMillis()));
        const sinceMs = Math.max(acceptMs, prevDoneMs);
        const key = `${o._id}|${o.상차지주소}`;
        const lastChk = visitCheckedRef.current.get(key) || 0;
        if (Date.now() - lastChk < 120000) return;
        visitCheckedRef.current.set(key, Date.now());
        getDocs(query(collection(db, "gps_tracks"), where("driverId", "==", uid), where("date", "==", kstDateStr())))
          .then(snap => {
            const hit = snap.docs.some(d => {
              const p = d.data();
              const ms = p.timestamp?.toMillis ? p.timestamp.toMillis() : 0;
              return p.lat != null && ms >= sinceMs && haversineKm(p.lat, p.lng, g.lat, g.lng) <= 1;
            });
            if (hit) mark("GPS기록");
          })
          .catch(() => {});
      });
  }, [uid, myOrders, pos?.lat, pos?.lng, driver?.name]);

  // 이 기능 이전에 수락한 오더는 기준값이 없으므로, 지금 내용을 기준값으로 한 번 저장해둔다
  useEffect(() => {
    myOrders
      .filter(o => o.기사확인상태 === "수락" && !o.기사확인값 && o.배차상태 !== "배차취소")
      .forEach(o => {
        updateDoc(doc(db, o.__col || "orders", o._id), { 기사확인값: snapshotOrder(o) }).catch(() => {});
      });
  }, [myOrders]);

  // ⭐ 상차완료 — 누르면 상차 시각을 남기고, 이후 상태/버튼은 하차지 기준으로 바뀐다
  const handleLoadComplete = useCallback(async (o, 근거 = "기사버튼") => {
    if (!o?._id || o.상차완료일시) return;
    try {
      await updateOrderSafe(doc(db, o.__col || "orders", o._id), {
        상차완료일시: serverTimestamp(), 상차완료근거: 근거,
        ...(isPickupVisited(o) ? {} : { 상차지도착주소: o.상차지주소 || "", 상차지도착일시: serverTimestamp(), 상차지도착근거: 근거 }),
        ...tlLog("상차완료", driver?.name, { detail: 근거 }),
      });
      if (근거 === "기사버튼") showToast("상차완료되었습니다. 하차지로 이동해 주세요.");
    } catch (e) {
      showToast(`처리 중 오류가 발생했습니다${errCode(e)}`);
    }
  }, [driver?.name]);

  // ⭐ 상차지에 들렀다가 1km 밖으로 벗어나면(출발) 상차완료를 자동으로 기록한다
  const autoLoadRef = useRef(new Set());
  useEffect(() => {
    const cur = sortActiveOrders(myOrders)[0];
    if (!cur || cur.상차완료일시 || !isPickupVisited(cur) || autoLoadRef.current.has(cur._id)) return;
    // ⭐ 2026-11-10 실제로 상차지 반경 안에 들어와 머문 뒤 출발했을 때만 — 지나간 GPS 흔적·확인 안 한 오더 수정·재승인 직후는 자동 상차 안 함
    const g = getCachedGeo(cur.상차지주소);
    const distKm = g && pos?.lat != null ? haversineKm(pos.lat, pos.lng, g.lat, g.lng) : null;
    if (shouldAutoLoad({ order: cur, distKm, pendingChange: changedFields(cur).length > 0 })) { autoLoadRef.current.add(cur._id); handleLoadComplete(cur, "자동출발"); }
  }, [myOrders, pos?.lat, pos?.lng, handleLoadComplete]);

  // ⭐ 회전 운행 — 중간 회차 완료(마지막 회차는 운송완료로 처리)
  const handleRoundComplete = useCallback(async (o, k) => {
    if (orderActionLoading) return;
    setOrderActionLoading(true);
    try {
      await writeSoon(updateDoc(doc(db, o.__col || "orders", o._id), {
        완료회차: k,
        [`회차완료일시.${k}`]: serverTimestamp(),
        ...tlLog("회차완료", driver?.name, { detail: `${k}회차` }),
      }));
      showToast(`${k}회차를 마쳤습니다. 다음 회차 상차지로 이동해 주세요.`);
    } catch (e) {
      showToast("처리 중 오류가 발생했습니다");
    } finally {
      setOrderActionLoading(false);
    }
  }, [orderActionLoading, driver?.name]);

  const handleCompleteOrder = useCallback(async (orderId, col = "orders") => {
    if (orderActionLoading) return;
    setOrderActionLoading(true);
    try {
      await writeSoon(updateDoc(doc(db, col, orderId), {
        기사확인상태: "완료",
        기사완료일시: serverTimestamp(),
        ...tlLog("운송완료", driver?.name),
      }));
      setLastCompletedOrderId(orderId);
      setLastCompletedOrderCol(col);
      setDropPhotoAsk({ orderId, col });
    } catch (e) {
      showToast("처리 중 오류가 발생했습니다");
    } finally {
      setOrderActionLoading(false);
    }
  }, [orderActionLoading, driver?.name]);

  const copyText = useCallback((text, label) => {
    if (!text) return;
    navigator.clipboard?.writeText(text)
      .then(() => showToast(`${label || "내용"}을 복사했습니다`))
      .catch(() => showToast("복사에 실패했습니다"));
  }, []);

  // ⭐ 사용자 요청 — 지입 기사님이 사진 전송현황에서 올리는 상차/하차완료 사진이
  // PC 관리자 화면의 "첨부"(배차현황 4/5파트와 동일한 아이콘/뷰어)에도 그대로
  // 보여야 한다. driver_photo_logs(기사 개인 이력)에 남기던 것과 별개로, 오더
  // 문서의 attachments 서브컬렉션에도 같은 파일을 올려 PC 쪽 첨부 뷰어가
  // (attachCount/attachViewed 필드 기반) 그대로 집어내게 한다.
  const handleFleetPhotoFile = useCallback(async (file, actionType, orderId, col = "orders") => {
    if (!file || !uid || !orderId || fleetPhotoUploading) return;
    setFleetPhotoUploading(true);
    try {
      const base64 = await new Promise((res, rej) => {
        const img = new Image();
        const objUrl = URL.createObjectURL(file);
        img.onload = () => {
          URL.revokeObjectURL(objUrl);
          const MAX = 1200;
          let { width, height } = img;
          if (width > MAX || height > MAX) {
            if (width > height) { height = Math.round(height * MAX / width); width = MAX; }
            else { width = Math.round(width * MAX / height); height = MAX; }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width; canvas.height = height;
          canvas.getContext("2d").drawImage(img, 0, 0, width, height);
          res(canvas.toDataURL("image/jpeg", 0.75));
        };
        img.onerror = rej;
        img.src = objUrl;
      });
      const _now = new Date();
      const logDate = `${_now.getFullYear()}-${String(_now.getMonth()+1).padStart(2,"0")}-${String(_now.getDate()).padStart(2,"0")}`;
      await addDoc(collection(db, "driver_photo_logs"), {
        uid, driverName: driver?.name || "", carNo: driver?.carNo || "",
        actionType, imageBase64: base64, timestamp: serverTimestamp(), logDate,
        companyName: driver?.companyName || "", orderId,
      });
      const attId = doc(collection(db, col, orderId, "attachments")).id;
      await setDoc(doc(db, col, orderId, "attachments", attId), {
        url: base64, base64,
        name: `${actionType}_${driver?.carNo || ""}_${logDate}.jpg`,
        size: file.size, sizeKB: Math.round(file.size / 1024),
        uploadedBy: "driver", createdAt: serverTimestamp(),
      });
      const target = myOrders.find(x => x._id === orderId);
      await updateOrderSafe(doc(db, col, orderId), {
        attachCount: increment(1),
        ...tlLog("사진전송", driver?.name, { detail: actionType }),
        // 상차완료 사진을 보냈으면 상차한 것으로 본다(GPS가 늦게 잡혀도 운송완료가 막히지 않게)
        ...(actionType === "상차완료" && target && !isPickupVisited(target)
          ? { 상차지도착주소: target.상차지주소 || "", 상차지도착일시: serverTimestamp(), 상차지도착근거: "상차사진" } : {}),
        ...(actionType === "상차완료" && target && !target.상차완료일시 ? { 상차완료일시: serverTimestamp(), 상차완료근거: "상차사진" } : {}),
      });
      showToast(`${actionType} 사진이 전송되었습니다`);
    } catch (e) {
      showToast("사진 전송 중 오류가 발생했습니다");
    } finally {
      setFleetPhotoUploading(false);
    }
  }, [uid, driver, fleetPhotoUploading, myOrders]);

  // 사진 업로드 처리
  const handlePhotoUpload = useCallback(async (file) => {
    if (!file || !uid) return;
    setPhotoUploading(true);
    try {
      // Compress image before storing (Canvas resize → JPEG 0.75, max 1200px)
      const base64 = await new Promise((res, rej) => {
        const img = new Image();
        const objUrl = URL.createObjectURL(file);
        img.onload = () => {
          URL.revokeObjectURL(objUrl);
          const MAX = 1200;
          let { width, height } = img;
          if (width > MAX || height > MAX) {
            if (width > height) { height = Math.round(height * MAX / width); width = MAX; }
            else { width = Math.round(width * MAX / height); height = MAX; }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width; canvas.height = height;
          canvas.getContext("2d").drawImage(img, 0, 0, width, height);
          res(canvas.toDataURL("image/jpeg", 0.75));
        };
        img.onerror = rej;
        img.src = objUrl;
      });
      const _now = new Date();
      const logDate = `${_now.getFullYear()}-${String(_now.getMonth()+1).padStart(2,"0")}-${String(_now.getDate()).padStart(2,"0")}`;
      const actionType = photoModal.nextStatus === "운송중" ? "상차완료" : "하차완료";
      await addDoc(collection(db, "driver_photo_logs"), {
        uid,
        driverName: driver?.name || "",
        carNo: driver?.carNo || "",
        actionType,
        imageBase64: base64,
        timestamp: serverTimestamp(),
        logDate,
        companyName: driver?.companyName || "",
      });
      showToast(`${actionType} 사진이 전송되었습니다`);
      await updateStatus(photoModal.nextStatus);
      setPhotoModal(null);
    } catch (e) {
      showToast("사진 전송 중 오류가 발생했습니다");
    } finally {
      setPhotoUploading(false);
    }
  }, [uid, driver, photoModal, updateStatus]);

  // 긴급 알림 관리자에게 전송
  const handleSendEmergency = useCallback(async () => {
    if (!uid || emergencySent) return;
    try {
      await addDoc(collection(db, "emergency_alerts"), {
        uid,
        driverName: driver?.name || "",
        carNo: driver?.carNo || "",
        location: (pos && (pos.accuracy == null || pos.accuracy <= 100)) ? { lat: pos.lat, lng: pos.lng } : null,
        timestamp: serverTimestamp(),
        resolved: false,
        companyName: driver?.companyName || "",
      });
      setEmergencySent(true);
      showToast("관리자에게 긴급 알림이 전송되었습니다");
      setTimeout(() => setEmergencySent(false), 60000);
    } catch (_) {
      showToast("전송 중 오류가 발생했습니다");
    }
  }, [uid, driver, pos, emergencySent]);

  // 이전 상태로 되돌리기: 마지막 로그 삭제 후 이전 상태로 복원
  const handleUndoLastStatus = useCallback(async () => {
    if (!uid || statusLoading || todayLogs.length === 0) return;
    // 안전장치 — 수락/확인대기 오더가 있으면(운송 중) 되돌리기 불가
    if (isFleetGrade(driver?.등급) && myOrders.some(o => (o.기사확인상태 === "수락" || o.기사확인상태 === "대기") && o.배차상태 !== "배차취소" && o.상태 !== "취소")) {
      showToast("운송 중에는 이전 상태로 되돌릴 수 없습니다");
      return;
    }
    setStatusLoading(true);
    try {
      const sorted = [...todayLogs].sort((a, b) => {
        const at = a.timestamp?.toDate?.()?.getTime() || 0;
        const bt = b.timestamp?.toDate?.()?.getTime() || 0;
        return at - bt;
      });
      const lastLog = sorted[sorted.length - 1];
      const prevLog = sorted.length >= 2 ? sorted[sorted.length - 2] : null;
      const prevStatus = prevLog?.mainStatus || prevLog?.status || "대기";
      await deleteDoc(doc(db, "driver_logs", lastLog.id));
      const undoUpdate = {
        status: prevStatus,
        mainStatus: prevStatus,
        active: prevStatus !== "퇴근" && prevStatus !== "대기" && prevStatus !== "휴차",
        updatedAt: serverTimestamp(),
      };
      if (prevStatus === "출근") undoUpdate.isFinalCheckout = false;
      await updateDoc(doc(db, "drivers", uid), undoUpdate);
      showToast(`'${lastLog.status}' 취소 → '${prevStatus}'`);
    } catch (_) {
      showToast("되돌리기 중 오류가 발생했습니다");
    } finally {
      setStatusLoading(false);
    }
  }, [uid, statusLoading, todayLogs, driver?.등급, myOrders]);

  // 새로고침: tick 갱신 + 출근지 반경 내이면 자동 출근 시도
  const handleRefresh = useCallback(() => {
    setTick(t => t + 1);
    const status = driver?.status;
    if (!uid || statusLoading || (status && status !== "퇴근" && status !== "대기" && status !== "휴차")) {
      showToast("새로고침 완료");
      return;
    }
    if (driver?.isFinalCheckout && kstDateStr() === (driver?.workDate)) {
      showToast("새로고침 완료");
      return;
    }
    if (isFleetGrade(driver?.등급)) { showToast("새로고침 완료"); return; } // 지입차는 반경 기반 자동출근 없음
    if (odoOnRef.current && needOilConfirm(driver)) { showToast("새로고침 완료"); return; } // 오일 알림 확인 전 자동 출근 안 함
    const checkInLoc = driver?.checkInLocation || companyDefaultLoc;
    if (!checkInLoc?.lat || !checkInLoc?.lng || !pos || (pos.accuracy != null && pos.accuracy > 100)) {
      showToast("새로고침 완료");
      return;
    }
    const dist = calcDist(pos.lat, pos.lng, checkInLoc.lat, checkInLoc.lng);
    if (dist <= 0.5 && !autoCheckinDoneRef.current) {
      autoCheckinDoneRef.current = true;
      wasAwayFromCheckInRef.current = true;
      updateStatus("출근")
        .then(() => showToast("출근지에 도착해 출근 처리되었습니다."))
        .catch(() => { autoCheckinDoneRef.current = false; wasAwayFromCheckInRef.current = false; showToast("출근 처리 중 오류"); });
    } else {
      showToast("새로고침 완료");
    }
  }, [uid, statusLoading, driver, companyDefaultLoc, pos, updateStatus]);

  // 👀 관리자 보기 끝내기 — 관리자 로그인은 그대로 두고 기사 고르기 화면으로
  const exitView = () => { clearViewAs(); setViewOnly(false); window.location.replace("/driver-view"); };
  useEffect(() => {
    if (!viewAs) return undefined;
    const h = () => showToast("관리자 보기 전용이라 저장되지 않아요");
    window.addEventListener("kp:viewOnlyBlocked", h);
    return () => window.removeEventListener("kp:viewOnlyBlocked", h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const handleLogout = async () => {
    if (viewAs) { exitView(); return; }
    // 직접 로그아웃한 직후엔 로그인 화면에서 자동 로그인하지 않도록 표시
    try { sessionStorage.setItem("driverJustLoggedOut", "1"); } catch (_) {}
    await stopNativeTracking();
    // 🛠 2026-11-24 이 기기 알림 연결도 끊는다(한 휴대폰을 다른 기사가 이어 쓰면 앞 기사 오더 알림이 계속 오던 문제 · 최대 1.2초만 기다림)
    await Promise.race([clearFcmToken(auth.currentUser?.uid).catch(() => {}), new Promise((r) => setTimeout(r, 1200))]);
    if (uid) {
      try {
        // 🛠 2026-11-27 인터넷이 끊겨 있으면 서버 응답을 끝없이 기다려 로그아웃이 안 됐다 — 최대 1.5초만 기다림(저장은 연결되면 보내진다)
        await Promise.race([updateDoc(doc(db, "drivers", uid), { active: false, updatedAt: serverTimestamp() }), new Promise((r) => setTimeout(r, 1500))]);
      } catch (_) {}
    }
    // 🛠 2026-11-18 로그아웃 중엔 화면 안에서 로그인 화면을 먼저 그리지 않는다(App.jsx) — 새 버전 배포 뒤 예전 로그인 화면 파일을
    //  찾다가 "화면을 불러오는 중 오류"가 떴다. 로딩 점을 보인 채 새 페이지(/driver-login)로 바로 연다
    window.__kpDriverLeaving = true;
    await signOut(auth).catch(() => {});
    // 🛠 2026-11-24 기기 저장본(앞 기사 회사 오더 사본)까지 지운 뒤 로그인 화면으로(src/sessionPurge.js)
    await new Promise((r) => setTimeout(r, 350));
    await purgeOnSignOut(db, "/driver-login").catch(() => {});
    window.location.replace("/driver-login");
  };

  // ─────────── ⭐ 2026-11-05 기사앱 팝업·알림 ───────────
  // (1) 알림(푸시) 켜기 안내 — 아이폰은 홈 화면 앱 + 버튼 눌러 허용해야 토큰이 생긴다
  const computePushKind = () => {
    if (isNative() || typeof window === "undefined") return null;
    const ua = navigator.userAgent || "";
    const isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = window.navigator.standalone === true || !!window.matchMedia?.("(display-mode: standalone)")?.matches;
    if (isIOS && !standalone) return "ios-browser";
    if (typeof Notification === "undefined" || !("serviceWorker" in navigator)) return isIOS ? "ios-old" : null;
    if (Notification.permission === "default") return "default";
    if (Notification.permission === "denied") return "denied";
    return null;
  };
  const [pushKind, setPushKind] = useState(() => { try { return computePushKind(); } catch { return null; } });
  const [pushCardHidden, setPushCardHidden] = useState(() => { try { return Number(localStorage.getItem("kpPushCardHide") || 0) > Date.now(); } catch { return false; } });
  const hidePushCard = () => { setPushCardHidden(true); try { localStorage.setItem("kpPushCardHide", String(Date.now() + 24 * 3600e3)); } catch { /* 무시 */ } };
  const enablePush = async () => {
    let perm = "default";
    try { perm = await Notification.requestPermission(); } catch { /* 무시 */ } // 버튼 누른 그 순간에 바로 물어야 아이폰이 허용 창을 띄운다
    if (perm === "granted") {
      try { const { saveFcmToken } = await import("../firebase"); await saveFcmToken(auth.currentUser); showToast("알림이 켜졌습니다"); } catch { showToast("알림 등록 중 오류가 발생했습니다"); }
    } else showToast("알림이 허용되지 않았습니다");
    setPushKind(computePushKind());
  };
  // (2) 새 오더 팝업 — 수락 대기 오더를 가운데 큰 팝업으로(나중에 보기를 누른 오더는 이번 실행 동안 다시 안 띄움)
  const laterOrderIdsRef = useRef(new Set());
  const [, setLaterTick] = useState(0);
  const popupOrders = isFleetGrade(driver?.등급)
    ? myOrders.filter(o => o.기사확인상태 === "대기" && o.배차상태 !== "배차취소" && o.상태 !== "취소" && !laterOrderIdsRef.current.has(o._id))
    : [];
  const popupOrder = popupOrders[0] || null;
  // (2-1) ⭐ 2026-11-09 수정된 오더 재승인 팝업 — 수락한 오더를 담당자가 고치면 새 오더처럼 다시 띄운다
  //  "나중에 보기"는 그 수정 내용(바뀐 값 묶음)에 대해서만 — 담당자가 또 고치면 다시 뜬다
  const modSig = (o) => `${o._id}|${changeDiff(o).map((d) => d.label + ":" + d.after).join("|")}`;
  const modifiedOrders = myOrders.filter(o => o.기사확인상태 === "수락" && o.배차상태 !== "배차취소" && o.상태 !== "취소" && changedFields(o).length > 0 && !laterOrderIdsRef.current.has(modSig(o)));
  const modOrder = modifiedOrders[0] || null;
  // (3) 삭제된 오더 안내 — driver_notifications(deleted·popup, 아직 [확인] 안 누름)
  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(query(collection(db, "location_change_requests"), where("uid", "==", uid), limit(60)),
      (snap) => setFixReqs(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => r.kind === "checkoutFix")), () => {});
  }, [uid]);
  const deletedNotices = notifications.filter(n => n.deleted && n.popup && !n.popupAck);
  // 🔔 새 오더 · 수정 · 취소 팝업이 새로 생기면 앱 안에서 소리 · 진동(처음 화면을 열 때 이미 있던 것은 조용히)
  const alertSig = [...myOrders.filter(o => o.기사확인상태 === "대기" && o.배차상태 !== "배차취소" && o.상태 !== "취소").map(o => `n:${o._id}`), ...modifiedOrders.map(o => `m:${modSig(o)}`), ...deletedNotices.map(n => `d:${n.id}`)];
  const alertSeenRef = useRef(null);
  const alertSigRef = useRef(alertSig); alertSigRef.current = alertSig;
  useEffect(() => { const t = setTimeout(() => { if (alertSeenRef.current === null) alertSeenRef.current = new Set(alertSigRef.current); }, 5000); return () => clearTimeout(t); }, []);
  useEffect(() => {
    if (!uid) return;
    if (alertSeenRef.current === null) { if (myOrders.length || notifications.length) alertSeenRef.current = new Set(alertSig); return; }
    const fresh = alertSig.filter(k => !alertSeenRef.current.has(k));
    alertSig.forEach(k => alertSeenRef.current.add(k));
    if (fresh.length) inAppChime();
  }, [alertSig.join("|"), uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // 🟦 2026-11-26 안드로이드 홈 화면 위젯 — 지금 상태 · 다음 할 일을 위젯에 적어 둔다(KpWidgetPlugin · 새 APK 에서만)
  const widgetState = (() => {
    if (!driver) return null;
    const st = driver.status || "대기";
    const todayW = kstDateStr();
    const live = myOrders.filter(o => o.배차상태 !== "배차취소" && o.상태 !== "취소");
    const acc = sortActiveOrders(live);
    const cur = acc[0];
    const pend = live.filter(o => o.기사확인상태 === "대기").length;
    const todayCnt = live.filter(o => String(o.상차일 || "") === todayW).length;
    if (driver.isFinalCheckout && driver.workDate === todayW) return { title: "오늘 근무 끝", sub: "수고하셨어요", action: "open", label: "앱 열기" };
    if (st === "퇴근" || st === "대기" || !driver.status) return { title: "출근 전", sub: todayCnt ? `오늘 배차 ${todayCnt}건` : pend ? `새 오더 ${pend}건 · 확인해 주세요` : "오늘 배차를 기다리는 중", action: "checkin", label: "출근하기" };
    if (st === "휴차") return { title: "휴차 중", sub: "앱을 열어 출근할 수 있어요", action: "open", label: "앱 열기" };
    if (pend) return { title: `새 오더 ${pend}건`, sub: "수락 · 거절을 눌러 주세요", action: "open", label: "확인하기" };
    if (cur) return { title: cur.하차지명 ? `${cur.하차지명}(으)로` : "운송 중", sub: [cur.거래처명, cur.하차시간 ? `${cur.하차시간} 하차` : ""].filter(Boolean).join(" · "), action: "open", label: "앱 열기" };
    return { title: st === "출근" ? "출근 · 배차 대기" : st, sub: "새 오더가 오면 알려 드려요", action: "open", label: "앱 열기" };
  })();
  const widgetKey = widgetState ? JSON.stringify(widgetState) : "";
  useEffect(() => {
    if (!widgetState) return;
    try { if (!window.Capacitor?.isPluginAvailable?.("KpWidget")) return; } catch { return; }
    KpWidget.update(widgetState).catch(() => {});
  }, [widgetKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // 위젯 [출근하기]로 앱이 열리면 홈 탭의 [밀어서 출근]으로 데려가 반짝 표시
  useEffect(() => {
    let h = null;
    const goCheckin = (url) => {
      if (!/^logisweb-driver:\/\/checkin/.test(String(url || ""))) return;
      setActiveTab("home");
      setTimeout(() => {
        const el = document.getElementById("kp-checkin-slide");
        if (!el) return;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.animate?.([{ boxShadow: "0 0 0 0 rgba(111,160,255,.0)" }, { boxShadow: "0 0 0 10px rgba(111,160,255,.45)" }, { boxShadow: "0 0 0 0 rgba(111,160,255,.0)" }], { duration: 1400, iterations: 2 });
      }, 450);
    };
    try {
      if (!window.Capacitor?.isNativePlatform?.()) return undefined;
      NativeAppPlugin.getLaunchUrl?.().then((r) => goCheckin(r?.url)).catch(() => {});
      h = NativeAppPlugin.addListener("appUrlOpen", (e) => goCheckin(e?.url));
    } catch { h = null; }
    return () => { try { Promise.resolve(h).then((x) => x?.remove?.()); } catch { /* 무시 */ } };
  }, []);
  const [deletedBusy, setDeletedBusy] = useState(false);
  const confirmDeletedNotices = async () => {
    setDeletedBusy(true);
    try { await Promise.all(deletedNotices.map(n => updateDoc(doc(db, "driver_notifications", n.id), { popupAck: true, read: true }))); } catch { showToast("처리 중 오류가 발생했습니다"); }
    setDeletedBusy(false);
  };
  // (4) 출근 안내 — 출근 시간대인데 출근 안 했으면(나중에 = 30분 쉬었다가 다시)
  const [checkinSnoozeUntil, setCheckinSnoozeUntil] = useState(() => { try { return Number(localStorage.getItem("kpCheckinSnooze") || 0); } catch { return 0; } });
  const snoozeCheckin = (min = 30) => { const t = Date.now() + min * 60e3; setCheckinSnoozeUntil(t); try { localStorage.setItem("kpCheckinSnooze", String(t)); } catch { /* 무시 */ } };
  //  (c) 기본 출근지(내 출근지 → 회사 기본 출근지) 500m 안이면 "출근지에 도착하셨어요"로 안내
  const nearCheckIn = (() => {
    const loc = driver?.checkInLocation || companyDefaultLoc;
    if (!loc?.lat || !loc?.lng || !pos || (pos.accuracy != null && pos.accuracy > 100)) return false;
    return calcDist(pos.lat, pos.lng, loc.lat, loc.lng) <= 0.5;
  })();
  const showCheckinPrompt = !!driver && !statusLoading && Date.now() > checkinSnoozeUntil && shouldPromptCheckin(driver);
  const saveWorkStart = async (patch) => {
    if (!uid) return;
    try { await updateDoc(doc(db, "drivers", uid), patch); showToast(patch.출근시간 !== undefined ? (patch.출근시간 ? `매일 ${patch.출근시간} 출근 알림을 보내드려요` : "출근 알림 시간을 지웠습니다") : (patch.출근알림 ? "출근 알림을 켰습니다" : "출근 알림을 껐습니다")); }
    catch { showToast("저장 중 오류가 발생했습니다"); }
  };
  // (5) 긴급상황 전화 — 차량 담당자 → 회사 대표 연락처
  const emergencyContact = useEmergencyContact(driver, companyContact);
  const unreadNotifCount = notifications.filter(n => !n.read).length;

  // ⭐ 오더장 슬라이드 — 진행중(먼저 수락한) 오더 → 다음 오더 → 수락 대기 오더 순서.
  // 좌우로 밀거나 ‹ › 버튼으로 넘긴다. 새 오더(수락 대기)가 들어오면 그 오더장으로 자동 이동.
  const _canceled = (o) => o.배차상태 === "배차취소" || o.상태 === "취소";
  const slideOrders = [
    ...sortActiveOrders(myOrders).filter(o => !_canceled(o)),
    ...myOrders.filter(o => o.기사확인상태 === "대기" && !_canceled(o)),
  ];
  const slideKey = slideOrders.map(o => o._id).join(",");
  const [slideIdx, setSlideIdx] = useState(0);
  const seenSlidePendingRef = useRef(null);
  const touchXRef = useRef(null);
  useEffect(() => {
    const pendIds = slideOrders.filter(o => o.기사확인상태 === "대기").map(o => o._id);
    if (seenSlidePendingRef.current === null) { seenSlidePendingRef.current = new Set(pendIds); }
    const fresh = pendIds.find(id => !seenSlidePendingRef.current.has(id));
    pendIds.forEach(id => seenSlidePendingRef.current.add(id));
    if (fresh) { const i = slideOrders.findIndex(o => o._id === fresh); if (i >= 0) { setSlideIdx(i); return; } }
    setSlideIdx(i => Math.min(i, Math.max(0, slideOrders.length - 1)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slideKey]);

  // 📱 2026-11-24 안드로이드 뒤로가기 버튼 — 예전엔 아무 창이 열려 있어도 앱이 바로 닫혔다(기사앱은 화면 이동 기록이 없어 Capacitor 기본 동작 = 앱 종료).
  //  이제 ① 열린 창(알림함 · 사진 · 상세 · 시트 등)을 먼저 닫고 ② 다른 탭이면 홈 탭으로 ③ 홈 탭이면 "한 번 더 누르면 종료" 안내 후 2초 안에 다시 누르면 앱을 닫는다.
  //  꼭 답해야 하는 창(새 오더 · 변경 · 삭제 안내 · 출근 안내)은 뒤로가기로 닫지 않는다.
  const backRef = useRef(null);
  const backExitRef = useRef(0); // 마지막으로 홈에서 뒤로가기를 누른 시각
  useEffect(() => {
    backRef.current = () => {
      const sel = document.querySelector(".kp-msel-ov"); // 고르기 목록(MobileSelect 바텀시트)이 열려 있으면 그것부터 닫는다
      if (sel) { sel.click(); return; }
      if (photoModal) { if (!photoUploading) setPhotoModal(null); return; }
      if (dropPhotoAsk) { if (!fleetPhotoUploading) { setDropPhotoAsk(null); showToast("운송완료 처리되었습니다. 사진은 홈에서 나중에 올릴 수 있어요."); } return; }
      if (rejectModal) { setRejectModal(null); setRejectReason(""); return; }
      if (collisionAlert) { setCollisionAlert(null); return; }
      if (checkinWarning !== null) { setCheckinWarning(null); return; }
      if (emergencyModal) { setEmergencyModal(false); return; }
      if (logDetail) { setLogDetail(null); return; }
      if (calendarDayDetail) { setCalendarDayDetail(null); return; }
      if (changeSheet) { setChangeSheet(null); return; }
      if (odoSheet) { if (!odoBusy) setOdoSheet(null); return; }
      if (oilAlert) { if (!odoBusy) setOilAlert(null); return; }
      if (eduGate) { setEduGate(null); return; }
      if (eduOpen) { setEduOpen(false); return; }
      if (showNotifPanel) { setShowNotifPanel(false); return; }
      if (vehicleSetup && uid && !(driver && odoOn && needFirstOdo(driver)) && !(deletedNotices.length > 0 || popupOrder || modOrder)) { setVehicleSetup(false); return; } // 화면에 떠 있을 때만(아래 렌더 조건과 같게)
      if (activeTab !== "home") { setActiveTab("home"); return; }
      // 🛠 2026-11-24 홈 탭에서는 "한 번 더 누르면 종료"(사용자 요청) — 2초 안에 다시 누르면 앱을 닫는다. 위치 전송(네이티브 서비스)은 앱을 닫아도 계속된다
      const now = Date.now();
      if (now - (backExitRef.current || 0) < 2000) { try { Promise.resolve(NativeAppPlugin.exitApp()).catch(() => {}); } catch { /* 무시 */ } return; }
      backExitRef.current = now;
      showToast("뒤로 버튼을 한 번 더 누르면 앱이 종료돼요.");
    };
  });
  useEffect(() => {
    if (!isNative() || !window.Capacitor?.isPluginAvailable?.("App")) return undefined;
    let handle = null;
    let off = false;
    // ⚠️ 플러그인 객체는 Promise로 넘기지 않는다(위 KpLocation 주석) — addListener가 돌려주는 건 리스너 핸들이라 괜찮다
    Promise.resolve(NativeAppPlugin.addListener("backButton", () => { try { backRef.current?.(); } catch { /* 무시 */ } }))
      .then((h) => { if (off) h?.remove?.(); else handle = h; })
      .catch(() => {});
    return () => { off = true; try { handle?.remove?.(); } catch { /* 무시 */ } };
  }, []);

  if (!driver) {
    return (
      <div style={{ minHeight: "100vh", background: "#F2F5FA", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ width: 40, height: 40, border: "3px solid #1B2B4B", borderTopColor: "transparent", borderRadius: "50%", margin: "0 auto 12px", animation: "spin 0.8s linear infinite" }} />
          <div style={{ fontSize: 16.5, color: "#5B6B85" }}>불러오는 중이에요…</div>
          {loadStuck && (
            <div style={{ marginTop: 18 }}>
              <div style={{ fontSize: 14.5, color: "#5B6B85", marginBottom: 12, lineHeight: 1.6 }}>기사 정보를 불러오지 못했어요.<br />인터넷 연결을 확인하고 다시 시도해 주세요.</div>
              <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
                <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 44, padding: "0 18px", borderRadius: 12, border: "none", background: "#1B2B4B", color: "#fff", fontSize: 15, fontWeight: 800 }}>다시 시도</button>
                <button type="button" onClick={() => handleLogout()} style={{ minHeight: 44, padding: "0 18px", borderRadius: 12, border: "1.5px solid #C9D2E0", background: "#fff", color: "#0F1A30", fontSize: 15, fontWeight: 700 }}>로그아웃</button>
              </div>
            </div>
          )}
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  const currentStatus = driver.status || "대기";
  const statusCfg = STATUS_CONFIG[currentStatus] || STATUS_CONFIG["대기"];
  const isFleetDriver = isFleetGrade(driver.등급);
  // ⭐ 사용자 요청 — 지입 기사는 상단 상태를 "출근" 대신 관리자 화면과 같은 통합 상태로
  // (오더 없음=배차대기, 수락 전=오더확인중, 수락 후=운송중/상차지진입/도착/하차지진입/도착, 휴차)
  const fleetPhase = isFleetDriver
    ? computeFleetPhase({ driverStatus: currentStatus, orders: myOrders, location: pos })
    : null;
  // ⭐ 버그수정 — 관리자가 삭제(배차취소)한 오더는 기사확인상태가 남아 있어도 카드에서 뺀다.
  const isCanceledOrder = (o) => o.배차상태 === "배차취소" || o.상태 === "취소";
  const pendingOrders = isFleetDriver ? myOrders.filter(o => o.기사확인상태 === "대기" && !isCanceledOrder(o)) : [];
  // 먼저 수락한 오더가 맨 위(진행중), 나머지는 "다음 오더"
  const acceptedOrders = isFleetDriver ? sortActiveOrders(myOrders).filter(o => !isCanceledOrder(o)) : [];
  const hasActiveDispatch = pendingOrders.length > 0 || acceptedOrders.length > 0;
  // ⭐ 사용자 요청 — 지입 기사는 "상차 시작/퇴근" 같은 일반 기사 상태머신을 쓰지
  // 않는다. 출근 전이면 출근/휴차처리, 출근 후 오더 없으면 대기(오더대기중)만,
  // 오더가 대기/수락 중이면(출근 여부와 무관하게!) 아래 오더 카드가 액션을
  // 대신하므로 기본 액션 목록을 비운다. 휴차 상태에서는 "대기로 복귀"를 누르면
  // 바로 출근 상태로 돌아가야 한다(별도의 "대기" status를 거치면 다시 출근
  // 버튼이 나타나 버려서 헷갈린다는 피드백).
  let actions;
  if (isFleetDriver) {
    if (hasActiveDispatch) {
      actions = [];
    } else if (currentStatus === "휴차") {
      actions = [{ label: "대기로 복귀", status: "출근", primary: true }];
    } else if (currentStatus === "출근") {
      actions = [
        { label: "대기", status: "__대기중__", primary: true, disabled: true, pressed: true },
        // ⭐ 2026-11-10 출근 후에는 [휴차] 대신 [퇴근]만(휴차와 퇴근은 같은 뜻) — 휴차 처리는 출근 전에만
        { label: odoOn ? "퇴근 (키로수 입력)" : "퇴근", status: "퇴근", primary: false },
      ];
    } else {
      actions = [
        { label: "출근", status: "출근", primary: true },
        { label: "휴차 처리", status: "휴차", primary: false },
      ];
    }
  } else {
    actions = getActions(currentStatus, driver.isFinalCheckout);
  }
  // ⭐ 2026-11-05 차량 탭 배지 — 정비·만기 알림 개수
  const vehicleAlertCount = driver.care?.setupDone ? careSummary({ vehicle: vehicleDefaults(driver), care: driver.care || {} }).alerts.length : 0;
  const dateStr = `${_td.getFullYear()}.${String(_td.getMonth()+1).padStart(2,"0")}.${String(_td.getDate()).padStart(2,"0")}`;

  return (
    <div className={`kpd-root kpd-shell${drvDark ? " kpd-dark" : ""}`} style={{ display: "flex", flexDirection: "column", overflow: "hidden", fontFamily: '"Pretendard", "Noto Sans KR", sans-serif' }}>
      {drvDark && <style>{DRIVER_DARK_CSS}</style>}
      {netOff && (
        <div role="status" style={{ flexShrink: 0, padding: "calc(8px + env(safe-area-inset-top)) 14px 8px", background: "#B42318", color: "#fff", fontSize: 14, fontWeight: 800, textAlign: "center" }}>
          인터넷 연결이 끊겼어요 · 누른 내용은 연결되면 보내져요
        </div>
      )}
      {viewAs && (
        <div data-view-as style={{ position: "relative", zIndex: 2147483000, flexShrink: 0, display: "flex", alignItems: "center", gap: 10, padding: "calc(8px + env(safe-area-inset-top)) 14px 8px", background: "#0B1428", color: "#fff" }}>
          <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.12em", color: "#8FB0F0", whiteSpace: "nowrap" }}>관리자 보기</span>
          <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{viewAs.companyName} · {viewAs.name} {viewAs.carNo} <span style={{ color: "rgba(255,255,255,.55)", fontWeight: 700 }}>· 저장 안 됨</span></span>
          <button type="button" onClick={exitView} style={{ height: 32, padding: "0 12px", borderRadius: 10, background: "rgba(255,255,255,.12)", color: "#fff", fontSize: 12.5, fontWeight: 900, border: "1px solid rgba(255,255,255,.18)", whiteSpace: "nowrap" }} data-view-exit>나가기</button>
        </div>
      )}
      <style>{`@keyframes fmBlink { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }`}</style>

      {/* ⭐ 2026-11-05 가운데 큰 팝업 — 삭제된 오더 안내 > 새 오더 승인/거절 > 출근 안내 (한 번에 하나만) */}
      {deletedNotices.length > 0 ? (
        <DeletedOrdersPopup notices={deletedNotices} busy={deletedBusy} onConfirm={confirmDeletedNotices} />
      ) : popupOrder && !rejectModal ? (
        <NewOrderPopup order={popupOrder} count={popupOrders.length} loading={orderActionLoading}
          onAccept={() => handleAcceptOrder(popupOrder._id, popupOrder.__col)}
          onReject={(reason) => handleRejectOrderSubmit({ orderId: popupOrder._id, col: popupOrder.__col }, reason)}
          onLater={() => { laterOrderIdsRef.current.add(popupOrder._id); setLaterTick(t => t + 1); }} />
      ) : modOrder && !rejectModal ? (
        <ModifiedOrderPopup order={modOrder} diff={changeDiff(modOrder)} count={modifiedOrders.length} loading={orderActionLoading}
          onReapprove={() => handleConfirmChange(modOrder)}
          onReject={(reason) => handleRejectOrderSubmit({ orderId: modOrder._id, col: modOrder.__col, modified: true }, reason)}
          onLater={() => { laterOrderIdsRef.current.add(modSig(modOrder)); setLaterTick(t => t + 1); }} />
      ) : showCheckinPrompt && !collisionAlert ? (
        <CheckinPrompt driver={driver} nearCheckIn={nearCheckIn} loading={statusLoading}
          onCheckin={() => handleActionButton({ status: "출근" })}
          onLater={() => snoozeCheckin(30)}
          onSetTime={() => { snoozeCheckin(30); setActiveTab("settings"); }} />
      ) : null}

      {/* 충돌 감지 경고 모달 */}
      {collisionAlert && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 9997, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 20px" }}>
          <div style={{ background: "white", borderRadius: 18, padding: "28px 22px", maxWidth: 320, width: "100%", boxShadow: "0 8px 32px rgba(0,0,0,0.3)" }}>
            <div style={{ width: 48, height: 48, background: "#EEF3FB", borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>
              <svg width="26" height="26" fill="none" stroke="#0F1A30" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            </div>
            <div style={{ textAlign: "center", marginBottom: 6 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: "#0F1A30" }}>충격이 감지되었습니다</div>
              <div style={{ fontSize: 15.5, color: "#5B6B85", marginTop: 6, lineHeight: 1.6 }}>
                강한 충격이 감지되었습니다.<br />괜찮으신가요?
              </div>
            </div>
            <div style={{ display: "flex", gap: 10, marginTop: 22 }}>
              <button
                onClick={() => setCollisionAlert(null)}
                style={{ flex: 1, padding: "16px", borderRadius: 16, border: "1.5px solid #E1E7F0", background: "white", color: "#3A4A66", fontSize: 16.5, fontWeight: 700, cursor: "pointer" }}
              >
                괜찮습니다
              </button>
              <a
                href="tel:119"
                onClick={() => setCollisionAlert(null)}
                style={{ flex: 1, padding: "16px", borderRadius: 16, border: "none", background: "#0F1A30", color: "white", fontSize: 16.5, fontWeight: 700, cursor: "pointer", textDecoration: "none", display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                119 신고
              </a>
            </div>
          </div>
        </div>
      )}

      {/* 알림함 */}
      {showNotifPanel && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 9998, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "70px 16px 0" }} onClick={() => setShowNotifPanel(false)}>
          <div style={{ background: "white", borderRadius: 18, maxWidth: 420, width: "100%", maxHeight: "75vh", overflowY: "auto", boxShadow: "0 8px 32px rgba(0,0,0,0.25)" }} onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 18px", borderBottom: "1px solid #EEF2F8", position: "sticky", top: 0, background: "white" }}>
              <span style={{ fontSize: 17, fontWeight: 800, color: "#0F1A30" }}>알림</span>
              <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                {notifications.length > 0 && (
                  <button
                    onClick={async () => { if ((await kpConfirm("알림을 전체 삭제할까요?"))) deleteAllNotifications(); }}
                    style={{ border: "none", background: "transparent", fontSize: 14.5, fontWeight: 700, color: "#9AA9C3", cursor: "pointer" }}
                  >
                    전체삭제
                  </button>
                )}
                <button onClick={() => setShowNotifPanel(false)} style={{ border: "none", background: "transparent", fontSize: 19, color: "#9AA9C3", cursor: "pointer" }}>✕</button>
              </div>
            </div>
            {notifications.length === 0 ? (
              <div style={{ padding: "40px 20px", textAlign: "center", color: "#9AA9C3", fontSize: 15.5 }}>알림이 없습니다.</div>
            ) : (
              <div>
                {notifications.map(n => {
                  const t = n.createdAt?.toDate?.();
                  return (
                    <div key={n.id} style={{ padding: "13px 18px", borderBottom: "1px solid #EEF2F8", display: "flex", gap: 10, background: n.read ? "#fff" : "#EEF3FB" }}>
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: n.read ? "#C9D2E0" : KP_RED, marginTop: 5, flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 15.5, fontWeight: 800, color: "#0F1A30" }}>{n.title || "알림"}</div>
                        {n.body && <div style={{ fontSize: 14.5, color: "#5B6B85", marginTop: 2, wordBreak: "break-word" }}>{n.body}</div>}
                        {t && <div style={{ fontSize: 13.5, color: "#9AA9C3", marginTop: 3 }}>{formatTime(t)}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 오더 거절 사유 입력 모달 */}
      {rejectModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 9998, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 24px" }}>
          <div style={{ background: "white", borderRadius: 18, padding: "22px", maxWidth: 340, width: "100%", boxShadow: "0 8px 32px rgba(0,0,0,0.25)" }}>
            <div style={{ fontSize: 17, fontWeight: 800, color: "#0F1A30", marginBottom: 4 }}>오더 거절 사유</div>
            <div style={{ fontSize: 14.5, color: "#9AA9C3", marginBottom: 14 }}>거절 사유는 관리자에게 바로 전달됩니다. (비워도 됩니다)</div>
            <textarea
              value={rejectReason}
              onChange={e => setRejectReason(e.target.value)}
              placeholder="예: 차량 정비 중입니다 / 거리가 너무 멉니다 등"
              rows={4}
              style={{ width: "100%", border: "1.5px solid #E1E7F0", borderRadius: 14, padding: "11px 13px", fontSize: 16.5, outline: "none", resize: "none", fontFamily: "inherit", boxSizing: "border-box" }}
            />
            <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
              <button
                onClick={() => { setRejectModal(null); setRejectReason(""); }}
                disabled={orderActionLoading}
                style={{ flex: 1, padding: "16px", borderRadius: 16, border: "1.5px solid #E1E7F0", background: "white", color: "#3A4A66", fontSize: 16.5, fontWeight: 700, cursor: "pointer" }}
              >
                취소
              </button>
              <button
                onClick={() => handleRejectOrderSubmit()}
                disabled={orderActionLoading}
                style={{ flex: 1, padding: "16px", borderRadius: 16, border: "none", background: "#0F1A30", color: "white", fontSize: 16.5, fontWeight: 700, cursor: orderActionLoading ? "not-allowed" : "pointer", opacity: orderActionLoading ? 0.6 : 1 }}
              >
                최종 거절
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 출근지 1km 초과 경고 */}
      {checkinWarning !== null && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 9998, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 24px" }}>
          <div style={{ background: "white", borderRadius: 18, padding: "28px 22px", maxWidth: 320, width: "100%", boxShadow: "0 8px 32px rgba(0,0,0,0.2)" }}>
            <div style={{ fontSize: 17, fontWeight: 800, color: "#0F1A30", marginBottom: 10 }}>출근 불가</div>
            <div style={{ fontSize: 16.5, color: "#5B6B85", lineHeight: 1.7, marginBottom: 22 }}>
              출근지 반경 <strong style={{ color: "#1B2B4B" }}>500m 이내</strong>에서만 출근 처리가 가능합니다.<br />
              현재 출근지까지 거리: <strong style={{ color: "#3A4A66" }}>{checkinWarning.toFixed(1)} km</strong>
            </div>
            <button
              onClick={() => setCheckinWarning(null)}
              style={{ width: "100%", padding: "14px", borderRadius: 14, border: "none", background: "#1B2B4B", color: "white", fontSize: 17, fontWeight: 700, cursor: "pointer" }}
            >
              확인
            </button>
          </div>
        </div>
      )}

      {/* 토스트 */}
      {toast && (
        <div style={{
          position: "fixed", top: "calc(16px + env(safe-area-inset-top, 0px))", left: "50%", transform: "translateX(-50%)",
          background: "#1B2B4B", color: "white", fontSize: 15.5, fontWeight: 600,
          padding: "10px 20px", borderRadius: 24, zIndex: 10100, // ⭐ 2026-11-05 가운데 팝업(10050~) 위에도 보이게
          boxShadow: "0 4px 16px rgba(0,0,0,0.25)",
        }}>
          {toast}
        </div>
      )}

      {/* 새 배차 알림 배너 — 배차등록 팝업과 동일하게 상단 중앙에 떴다가 자동으로 사라진다 */}
      {orderBanner && (
        <div style={{
          position: "fixed", top: "calc(16px + env(safe-area-inset-top, 0px))", left: "50%", transform: "translateX(-50%)",
          background: "#1B2B4B", color: "white", fontSize: 16.5, fontWeight: 800,
          padding: "13px 22px", borderRadius: 20, zIndex: 10000,
          boxShadow: "0 8px 24px rgba(27,43,75,0.4)",
          display: "flex", alignItems: "center", gap: 8, whiteSpace: "nowrap",
        }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#8FB0F0", animation: "fmBlink 1.2s ease-in-out infinite", flexShrink: 0 }} />
          {orderBanner}
        </div>
      )}

      {/* 🦺 2026-11-24 출근 전 안전교육 안내 */}
      {eduGate && (
        <div style={{ position: "fixed", inset: 0, zIndex: 10050, background: "rgba(11,20,40,.5)", display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={() => setEduGate(null)}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 520, background: "#fff", borderRadius: "24px 24px 0 0", padding: "22px 18px calc(18px + env(safe-area-inset-bottom))" }}>
            <EduTile name="shield" size={48} />
            <div style={{ fontSize: 20, fontWeight: 900, color: "#0B1428", marginTop: 10 }}>아직 안 받은 안전교육이 {eduPending}개 있어요</div>
            <div style={{ fontSize: 15, color: "#6B7A93", marginTop: 6, lineHeight: 1.5 }}>회사가 정한 안전교육이에요. 지금 받거나, 출근한 뒤 홈 화면에서 받아도 돼요.</div>
            <button type="button" onClick={() => { setEduGate(null); setEduOpen(true); }} style={{ marginTop: 18, width: "100%", height: 54, borderRadius: 16, border: "none", background: "#1B2B4B", color: "#fff", fontSize: 17, fontWeight: 900 }}>지금 교육 받기</button>
            <button type="button" onClick={() => { const a = eduGate.action; setEduGate(null); handleActionButton(a, { eduOk: true }); }} style={{ marginTop: 8, width: "100%", height: 50, borderRadius: 16, border: "1px solid #E3E8F0", background: "#fff", color: "#1B2B4B", fontSize: 16, fontWeight: 800 }}>나중에 하고 출근하기</button>
          </div>
        </div>
      )}
      {eduOpen && (
        <div style={{ position: "fixed", inset: 0, zIndex: 10040, background: "#F6F8FB", display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "calc(12px + env(safe-area-inset-top)) 12px 12px", background: "#fff", borderBottom: "1px solid #E3E8F0" }}>
            <button type="button" onClick={() => setEduOpen(false)} aria-label="뒤로" style={{ width: 40, height: 40, borderRadius: 12, border: "none", background: "#F1F4F8", fontSize: 20, fontWeight: 900, color: "#1B2B4B" }}>‹</button>
            <div style={{ fontSize: 19, fontWeight: 900, color: "#0B1428" }}>안전교육</div>
          </div>
          <div style={{ flex: 1, overflowY: "auto", padding: 16 }}><SafetyEduMine user={eduUser} audience="driver" title="" /></div>
        </div>
      )}
      {/* ⭐ 2026-11-08 업체 요청 — 오일 알림 / 퇴근 키로수 / 오일·타이어 교환 기록 */}
      {odoOn && oilAlert && (
        <OilAlertSheet driver={driver} busy={odoBusy} actionLabel={oilAlert.action?.status === "출근" ? "출근" : "퇴근"}
          onConfirm={confirmOilAlert} onClose={() => setOilAlert(null)} onRecord={() => { setOilAlert(null); setChangeSheet("oil"); }} />
      )}
      {odoOn && odoSheet && (
        <OdoCheckoutSheet driver={driver} final={odoSheet.status === "최종퇴근"} busy={odoBusy} onSubmit={submitCheckoutKm} onClose={() => setOdoSheet(null)} />
      )}
      {odoOn && changeSheet && uid && (
        <ChangeRecordSheet uid={uid} driver={driver} kind={changeSheet} by={`${driver.name || "기사"}(기사)`} onClose={() => setChangeSheet(null)} onDone={(m) => { setChangeSheet(null); showToast(m); }} />
      )}

      {/* ⭐ 2026-11-08 운송완료 직후 — 하차(인수증) 사진 올리기 창. [나중에]를 누르면 홈에 다시 올리기 칸이 남는다 */}
      {dropPhotoAsk && (
        <div style={{ position: "fixed", inset: 0, zIndex: 10060, background: "rgba(8,14,28,0.62)", backdropFilter: "blur(4px)", WebkitBackdropFilter: "blur(4px)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div className="kpd-sheet" style={{ width: "100%", maxWidth: 520, background: "#fff", borderRadius: "28px 28px 0 0", overflowX: "hidden", overflowY: "auto", maxHeight: "calc(100dvh - 12px)", overscrollBehavior: "contain", paddingBottom: "max(18px, env(safe-area-inset-bottom))", boxShadow: "0 -20px 60px rgba(8,14,28,.45)" }}>
            <div style={{ padding: "22px 22px 20px", color: "#fff", background: "radial-gradient(420px 180px at 90% -30px, rgba(111,160,255,0.42), transparent 70%), linear-gradient(160deg, #070D1C 0%, #0F1D3A 52%, #1F3A6E 100%)" }}>
              <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: "0.16em", color: "#9DBDFF" }}>COMPLETE · 운송완료</div>
              <div style={{ fontSize: 25, fontWeight: 900, marginTop: 4 }}>운송완료 되었습니다 ✓</div>
              <div style={{ fontSize: 17, color: "rgba(255,255,255,.8)", marginTop: 6, lineHeight: 1.45 }}>하차 사진(인수증)을 찍어 올려주세요</div>
            </div>
            <div style={{ padding: "20px", display: "flex", flexDirection: "column", gap: 10 }}>
              <label style={{ width: "100%", minHeight: 68, borderRadius: 18, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, fontSize: 21, fontWeight: 900, color: "#fff", cursor: fleetPhotoUploading ? "default" : "pointer", background: fleetPhotoUploading ? "#B4C0D3" : "radial-gradient(260px 90px at 85% 0%, rgba(111,160,255,.45), transparent 70%), linear-gradient(135deg,#070D1C,#0F1D3A 50%,#2D4C82)", boxShadow: "0 14px 30px rgba(15,29,58,.35)" }}>
                📷 {fleetPhotoUploading ? "올리는 중..." : "사진 찍어 올리기"}
                <input type="file" accept="image/*" capture="environment" style={{ display: "none" }} disabled={fleetPhotoUploading}
                  onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const t = dropPhotoAsk; await handleFleetPhotoFile(f, "하차완료", t.orderId, t.col); setDropPhotoAsk(null); }} />
              </label>
              {/* ⭐ 2026-11-10 사진 보관함(앨범)에서 고르기 — 이미 찍어 둔 인수증 사진, 여러 장 가능 */}
              <label data-testid="drop-photo-album" style={{ width: "100%", minHeight: 60, borderRadius: 18, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, fontSize: 19, fontWeight: 900, color: "#1B2B4B", cursor: fleetPhotoUploading ? "default" : "pointer", background: "#EEF3FC", border: "2px solid #C9D6EA" }}>
                🖼 사진 보관함에서 선택
                <input type="file" accept="image/*" multiple style={{ display: "none" }} disabled={fleetPhotoUploading}
                  onChange={async (e) => { const files = [...(e.target.files || [])]; e.target.value = ""; if (!files.length) return; const t = dropPhotoAsk; for (const f of files) await handleFleetPhotoFile(f, "하차완료", t.orderId, t.col); setDropPhotoAsk(null); }} />
              </label>
              <button type="button" disabled={fleetPhotoUploading} onClick={() => { setDropPhotoAsk(null); showToast("운송완료 처리되었습니다. 사진은 홈에서 나중에 올릴 수 있어요."); }}
                style={{ width: "100%", minHeight: 56, borderRadius: 18, border: "2px solid #C9D6EA", background: "#fff", color: "#1B2B4B", fontSize: 18, fontWeight: 900, cursor: "pointer" }}>나중에 올리기</button>
            </div>
          </div>
        </div>
      )}

      {/* ⭐ 2026-11-05 업데이트 안내 띠 — 웹 새 버전 [업데이트] · APK 새 버전 [설치] */}
      <DriverUpdateBanner />

      {/* ─── 상단 헤더 ─── */}
      {/* ⭐ 2026-10-29 리디자인 — 운송사 PC와 같은 네이비 그라데이션 + 디지털 격자 */}
      {/* ⭐ 2026-11-08 리디자인 — 딥 네이비 + 빛 번짐 + 미세 격자 + 하단 스캔 라인(디지털 계기판 느낌), 아래 모서리 둥글게 */}
      <div style={{ background: "radial-gradient(520px 220px at 88% -40px, rgba(111,160,255,0.38), transparent 70%), linear-gradient(160deg, #070D1C 0%, #0F1D3A 52%, #1F3A6E 100%)", padding: activeTab === "home" ? "calc(14px + env(safe-area-inset-top, 0px)) 18px 18px" : "calc(12px + env(safe-area-inset-top, 0px)) 18px 14px", position: "relative", flexShrink: 0, zIndex: 100, boxShadow: "0 14px 36px rgba(7,13,28,0.38)", overflow: "hidden", borderRadius: "0 0 26px 26px" }}>
        <span style={{ position: "absolute", inset: 0, opacity: 0.07, pointerEvents: "none", backgroundImage: "linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)", backgroundSize: "22px 22px", maskImage: "linear-gradient(180deg,#000,transparent)", WebkitMaskImage: "linear-gradient(180deg,#000,transparent)" }} />
        <span className="kpd-amb" aria-hidden="true"><i /><i /></span>{/* 🟦 2026-11-26 은은한 빛(2차 시안) */}
        <span className="kpd-scan" />
        <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: activeTab === "home" ? 14 : 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
            {/* 🟦 2026-11-26 트럭 그림 자리에 로지스웹 로고(2차 시안) */}
            <div style={{ width: 44, height: 44, borderRadius: 14, background: "url(/icons/icon-192x192.png) center/cover", boxShadow: "0 6px 16px rgba(30,60,160,.45), inset 0 0 0 1px rgba(255,255,255,0.18)", flexShrink: 0 }} />
            <div style={{ minWidth: 0, overflow: "hidden" }}>
              <div style={{ fontSize: 12.5, color: "#8FB0F0", fontWeight: 800, letterSpacing: "0.26em", fontFamily: DRV_MONO, marginBottom: 4 }}><LogisTag height={7.5} text="DRIVER" /></div>
              <div style={{ fontSize: 20, fontWeight: 900, color: "white", letterSpacing: "-0.3px" }}>{driver.name || "-"}</div>
              <div style={{ fontSize: 14.5, color: "rgba(255,255,255,0.6)", marginTop: 1, fontFamily: DRV_MONO }}>{driver.carNo || "-"} {driver.vehicleType ? `· ${driver.vehicleType}` : ""}</div>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, flexShrink: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {/* SOS 긴급 버튼 */}
              <button
                className="kpd-keep" onClick={() => setEmergencyModal(true)}
                style={{ display: "flex", alignItems: "center", gap: 5, height: 44, padding: "0 14px", borderRadius: 14, background: "linear-gradient(180deg,#fff,#E9EFFA)", border: "none", color: "#0B1428", fontSize: 14.5, fontWeight: 900, cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,0.3)", letterSpacing: "0.06em", fontFamily: DRV_MONO }}
              >
                <svg width="13" height="13" fill="#0B1428" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>
                SOS
              </button>
              {/* 알림 종 */}
              <button onClick={() => { setShowNotifPanel(true); markNotificationsRead(); }} style={{ position: "relative", background: "rgba(255,255,255,0.10)", border: "1px solid rgba(160,190,255,0.22)", borderRadius: 14, width: 44, height: 44, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <svg width="21" height="21" fill="none" stroke={unreadNotifCount > 0 ? "#fff" : "rgba(255,255,255,0.8)"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                {/* ⭐ 2026-11-05 새 알림은 빨간 숫자 배지로(예전: 남색 점이라 안 보였다) */}
                {unreadNotifCount > 0 && <RedBadge n={unreadNotifCount} style={{ position: "absolute", top: -6, right: -8, boxShadow: "0 0 0 2px #1B2B4B" }} />}
              </button>
              {/* ⭐ 2026-11-08 헤더 설정 버튼은 뺐다(하단바 [설정]과 같음 · SOS가 이름 위를 가리던 문제) */}
            </div>
            <div style={{ fontSize: 13.5, color: "rgba(255,255,255,0.45)", fontFamily: DRV_MONO }}>{dateStr}</div>
          </div>
        </div>

        {/* 현재 상태 표시 — 홈 탭에서만(다른 탭은 헤더를 얇게 해서 내용을 넓게) */}
        {activeTab === "home" && (
        <div style={{
          position: "relative",
          background: "linear-gradient(135deg, rgba(255,255,255,0.10), rgba(255,255,255,0.04))", border: "1px solid rgba(160,190,255,0.22)", borderRadius: 20, padding: "14px 16px",
          display: "flex", alignItems: "center", justifyContent: "space-between",
          backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.10)",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div className={currentStatus !== "퇴근" && currentStatus !== "대기" ? "kpd-pulse" : ""} style={{
              width: 14, height: 14, borderRadius: "50%", background: currentStatus === "퇴근" || currentStatus === "대기" ? "rgba(255,255,255,0.45)" : "#6FA0FF",
              border: "2px solid rgba(255,255,255,0.85)",
              flexShrink: 0,
            }} />
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: "#8FB0F0", letterSpacing: "0.24em", fontFamily: DRV_MONO }}>LIVE STATUS</div>
              <div style={{ fontSize: 26, fontWeight: 900, color: "white", letterSpacing: "-0.6px", lineHeight: 1.15, marginTop: 2 }}>{fleetPhase || currentStatus}</div>
              {summary.checkInTime && (
                <div style={{ fontSize: 14.5, color: "rgba(255,255,255,0.7)", marginTop: 2, fontWeight: 700 }}>
                  출근 {formatTime(summary.checkInTime)}
                </div>
              )}
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            {permissionDenied ? (
              <div style={{ fontSize: 13.5, color: "#8FB0F0" }}>GPS 권한 필요</div>
            ) : pos ? (
              <div style={{ fontSize: 13.5, color: "rgba(207,224,255,0.75)", fontWeight: 800 }}>
                ● GPS 활성
                {typeof pos.speed === "number" && pos.speed >= 0 && (
                  <div style={{ fontSize: 20, fontWeight: 900, color: "#fff", marginTop: 2 }}>
                    {pos.speed > 0 ? `${Math.round(pos.speed * 3.6)} km/h` : "정지"}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ fontSize: 13.5, color: "rgba(255,255,255,0.55)", fontWeight: 700 }}>GPS 대기중...</div>
            )}
          </div>
        </div>
      )}
      </div>

      {/* ─── 내용(이 안에서만 스크롤) ─── */}
      {/* ⭐ 2026-11-10 WebkitOverflowScrolling(touch)을 뺐다 — 아이폰에서 이 상자 안의 고정 팝업(운행일지 상세·달력·사진 올리기)이
          상자와 같이 움직이거나 잘려 [닫기]까지 스크롤이 안 됐다(요즘 아이폰은 기본으로 관성 스크롤이라 없어도 된다) */}
      <div ref={scrollBoxRef} style={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden", overscrollBehavior: "contain", paddingBottom: 12 }}>

      {/* ─── 탭: 홈 ─── */}
      {activeTab === "docs" && <DriverDocBox uid={uid} inbox={inbox} companyName={driver?.companyName || ""} />}
      {activeTab === "home" && (
        <div className="kpd-fade" style={{ padding: "16px 16px 0" }}>
          {/* ⭐ 2026-11-05 새 오더 알림(푸시) 켜기 안내 — 아이폰: 홈 화면 앱으로 열고 [알림 켜기]를 눌러야 알림이 온다 */}
          {!pushCardHidden && <PushSetupCard kind={pushKind} onEnable={enablePush} onClose={hidePushCard} />}
          {docNeed > 0 && docNeed > docSeenN && (
            <button type="button" onClick={() => { try { sessionStorage.setItem("kpDocTab", "submit"); } catch (_) { /* 무시 */ } setActiveTab("docs"); }}
              style={{ width: "100%", textAlign: "left", marginBottom: 12, padding: "12px 14px", borderRadius: 20, border: "1px solid #F5C2C2", background: "#FFF8F8", display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ width: 34, height: 34, borderRadius: 10, background: "#B42318", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, flexShrink: 0 }}>{docNeed}</span>
              <span style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 16.5, color: "#0F1A30" }}>회사에 낼 서류가 있어요</b><br /><span style={{ fontSize: 14.5, color: "#5B6B85" }}>운전면허증·자격증·통장 사본 등 · 눌러서 찍어 올리기</span></span>
              <span style={{ fontWeight: 900, color: "#B42318" }}>›</span>
            </button>
          )}
          {inbox.unread > 0 && (
            <button type="button" onClick={() => { try { sessionStorage.setItem("kpDocTab", inbox.firstTab || "pay"); } catch (_) { /* 무시 */ } setActiveTab("docs"); }} style={{ width: "100%", textAlign: "left", marginBottom: 12, padding: "12px 14px", borderRadius: 20, border: "1px solid #C9D6EE", background: "#EEF3FC", color: "#0F1A30", cursor: "pointer", display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ width: 34, height: 34, borderRadius: 10, background: "#0F1A30", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900 }}>{inbox.unread}</span>
              <span style={{ flex: 1 }}><b style={{ fontSize: 16.5 }}>{inbox.unreadCt && !inbox.unreadPay && !inbox.unreadPen ? "계약서 서명 요청이 왔습니다" : "새 서류가 도착했습니다"}</b><br /><span style={{ fontSize: 14.5, color: "#5B6B85" }}>{inbox.label || "서류함"} · 눌러서 확인하세요</span></span>
              <span style={{ fontWeight: 900, color: "#2D4C82" }}>›</span>
            </button>
          )}

          {/* 🦺 2026-11-24 안전교육 — 안 받은 교육이 있으면 카드, 다 받았으면 작은 줄 */}
          <button type="button" onClick={() => setEduOpen(true)} style={eduPending > 0
            ? { width: "100%", textAlign: "left", marginBottom: 12, padding: "12px 14px", borderRadius: 20, border: "1px solid #1B2B4B", background: "#fff", display: "flex", alignItems: "center", gap: 10 }
            : { width: "100%", textAlign: "left", marginBottom: 12, padding: "10px 14px", borderRadius: 16, border: "1px solid #E3E8F0", background: "#fff", display: "flex", alignItems: "center", gap: 10 }}>
            <EduTile name="shield" size={38} done={!(eduPending > 0)} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 10.5, fontWeight: 800, letterSpacing: "0.1em", color: "#4B6CB7" }}>SAFETY TRAINING</span>
              <b style={{ fontSize: 16.5, color: "#0F1A30" }}>{eduPending > 0 ? `안전교육 ${eduPending}개를 받아 주세요` : "안전교육"}</b><br />
              <span style={{ fontSize: 14.5, color: "#5B6B85" }}>{eduPending > 0 ? "영상을 끝까지 보고 전자 서명하면 끝나요" : "올해 교육 이수 완료 · 이수증 보기"}</span>
            </span>
            <EduIcon name="chevron" size={18} stroke={2.4} style={{ color: "#1B2B4B" }} />
          </button>
          {/* ⭐ 2026-11-03 회사 공지사항 — 공개 대상에 "기사"가 들어간 공지(최신순) */}
          <DriverNotices companyName={driver?.companyName || ""} uid={uid} />
          <PhotoDueCard uid={uid} driver={driver} onOpen={() => setActiveTab("vehicle")} />{/* 🧾 2026-11-10 정기 차량 사진 마감 임박 */}

          {/* 🚚 차량 정비·만기 알림 — 누르면 차량 탭 */}
          {(() => {
            const cs = careSummary({ vehicle: vehicleDefaults(driver), care: driver.care || {} });
            if (!driver.care?.setupDone) return (
              <button type="button" onClick={() => setVehicleSetup(true)} style={{ width: "100%", textAlign: "left", marginBottom: 12, padding: "12px 14px", borderRadius: 20, border: "1px dashed #8FB0F0", background: "#F5F8FD", cursor: "pointer", display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 21 }}>▸</span>
                <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 16.5, fontWeight: 900, color: "#0F1A30", whiteSpace: "nowrap" }}>내 차량 기본 설정하기</span><span style={{ display: "block", fontSize: 14.5, color: "#5B6B85", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>주행거리·엔진오일을 넣으면 정비 시기를 알려드려요</span></span>
                <span style={{ color: "#4B6CB7", fontWeight: 900 }}>›</span>
              </button>
            );
            if (!cs.alerts.length) return null;
            return (
              <button type="button" onClick={() => setActiveTab("vehicle")} style={{ width: "100%", textAlign: "left", marginBottom: 12, padding: "12px 14px", borderRadius: 20, border: "1px solid #0F1A30", background: "#0F1A30", color: "#fff", cursor: "pointer" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontSize: 16.5, fontWeight: 900, whiteSpace: "nowrap" }}>▸ 차량 점검 알림 {cs.alerts.length}건</span>
                  <span style={{ fontSize: 14.5, color: "#8FB0F0", fontWeight: 800, whiteSpace: "nowrap" }}>확인하기 ›</span>
                </div>
                <div style={{ fontSize: 14.5, color: "rgba(255,255,255,.7)", marginTop: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{cs.alerts.slice(0, 3).map((a) => `${a.label} ${a.text}`).join(" · ")}</div>
              </button>
            );
          })()}


          {/* 오늘 요약 카드 */}
          <div style={{ borderRadius: 20, padding: "16px", marginBottom: 14, color: "#fff", boxShadow: "0 16px 32px rgba(11,20,40,0.28)", border: "1px solid #0B1428",
            background: "linear-gradient(rgba(143,176,240,.05) 1px, transparent 1px) 0 0/22px 22px, linear-gradient(90deg, rgba(143,176,240,.05) 1px, transparent 1px) 0 0/22px 22px, radial-gradient(360px 160px at 90% -10%, rgba(75,108,183,.45), transparent 60%), linear-gradient(160deg,#0B1428 0%,#111F3B 55%,#0E1830 100%)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7 }}><span style={{ width: 6, height: 6, background: "#8FB0F0", transform: "rotate(45deg)", boxShadow: "0 0 8px #8FB0F0" }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "rgba(207,224,255,.45)", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>TODAY</span><span style={{ fontSize: 16.5, fontWeight: 900, color: "#fff" }}>오늘 운행 현황</span></div>
              <button
                onClick={handleRefresh}
                style={{ background: "rgba(255,255,255,.06)", border: "1px solid rgba(143,176,240,.25)", borderRadius: 9, padding: "5px 10px", fontSize: 13.5, fontWeight: 700, color: "#CFE0FF", cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
                새로고침
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              {[
                { label: "총 이동거리", value: `${(driver.totalDistance || 0).toFixed(1)} km` },
                { label: "근무시간", value: summary.workMs > 0 ? formatDuration(summary.workMs) : "--" },
                { label: "운행 횟수", value: `${summary.tripCount}회` },
              ].map(({ label, value }) => (
                <div key={label} style={{ textAlign: "center", padding: "11px 4px", background: label === "운행 횟수" ? "linear-gradient(140deg, rgba(75,108,183,.55), rgba(45,76,130,.25))" : "rgba(255,255,255,.05)", border: `1px solid ${label === "운행 횟수" ? "rgba(143,176,240,.4)" : "rgba(143,176,240,.14)"}`, borderRadius: 14 }}>
                  <div style={{ fontSize: 18, fontWeight: 900, color: "#fff", fontFamily: DRV_MONO }}>{value}</div>
                  <div style={{ fontSize: 12.5, color: "rgba(207,224,255,.55)", marginTop: 3, fontWeight: 700 }}>{label}</div>
                </div>
              ))}
            </div>
          </div>

          {/* 연료비 추정 */}
          {(driver.totalDistance || 0) > 0.5 && (() => {
            const km = driver.totalDistance || 0;
            const vt = String(driver.vehicleType || "").replace(/\s/g,"");
            const eff = /25|28/.test(vt)?3.0:/11|15|18/.test(vt)?3.5:/1[^0-9]|2\.5|소형/.test(vt)?5.5:4.0;
            const liters = km / eff;
            const cost = Math.round(liters * 1750);
            return (
              <div style={{ background:"white", borderRadius:16, padding:"14px 16px", marginBottom:14, boxShadow:"0 1px 6px rgba(0,0,0,0.06)", border:"1px solid #E6EBF3" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom:10, paddingLeft: 4 }}><span style={{ width: 6, height: 6, background: "#2D4C82", transform: "rotate(45deg)" }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "#9AA9C3", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>FUEL</span><span style={{ fontSize: 15.5, fontWeight: 900, color: "#0F1A30" }}>오늘 연료비 추정</span></div>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:8 }}>
                  {[
                    { label:"이동거리", value:`${km.toFixed(1)} km` },
                    { label:"연료 소비", value:`${liters.toFixed(1)} L` },
                    { label:"연료비", value:`${cost.toLocaleString()}원` },
                  ].map(({label,value})=>(
                    <div key={label} style={{ textAlign:"center", padding:"10px 4px", background:"#F5F8FD", borderRadius:10 }}>
                      <div style={{ fontSize:17, fontWeight:800, color:"#1B2B4B" }}>{value}</div>
                      <div style={{ fontSize:12.5, color:"#9AA9C3", marginTop:3, fontWeight:600 }}>{label}</div>
                    </div>
                  ))}
                </div>
                <div style={{ fontSize:12.5, color:"#C9D2E0", marginTop:8, textAlign:"center" }}>
                  기준: {eff}km/L · 경유 1,750원/L
                </div>
              </div>
            );
          })()}

          {/* 📍 2026-11-26 관리자 [위치 설정 요청] → 설정 확인 창 */}
          {!viewAs && uid && driver && (() => {
            const ms = (t) => (t?.toMillis ? t.toMillis() : t?.seconds ? t.seconds * 1000 : 0);
            const ask = ms(driver.locFixAskAt);
            if (!ask || ms(driver.locFixDoneAt) >= ask || locFixClosedAt >= ask) return null;
            return <LocFixSheet uid={uid} askBy={driver.locFixAskBy} onDone={() => setLocFixClosedAt(ask)} />;
          })()}

          {/* GPS 경고 — 네이티브 앱은 "항상 허용"까지 가야 배차 추적이 끊기지 않으므로
              웹과 다른 안내 + 설정 바로가기 버튼을 보여준다 */}
          {permissionDenied && (
            <div style={{ background: "#EEF3FB", border: "1px solid #DCE3EF", borderRadius: 14, padding: "12px 16px", marginBottom: 14 }}>
              <div style={{ fontSize: 15.5, fontWeight: 700, color: "#0F1A30", marginBottom: 2 }}>위치 권한이 필요합니다</div>
              <div style={{ fontSize: 14.5, color: "#0F1A30" }}>
                {isNative()
                  ? "설정 > 권한 > 위치에서 \"항상 허용\"으로 바꿔주세요. \"앱 사용 중에만 허용\"이면 화면을 끄거나 다른 앱으로 전환하는 순간 배차 추적이 끊깁니다."
                  : "설정에서 위치 권한을 허용하면 실시간 추적 및 출근지 500m 이내 자동 출근이 가능합니다."}
              </div>
              {isNative() && (
                <button
                  onClick={openNativeAppSettings}
                  style={{ marginTop: 8, fontSize: 14.5, fontWeight: 700, color: "#0F1A30", background: "white", border: "1px solid #DCE3EF", borderRadius: 8, padding: "6px 12px", cursor: "pointer" }}
                >설정 열기</button>
              )}
            </div>
          )}

          {/* 지입 기사 — 배정된 오더(대기/수락) 카드: 다음 액션 바로 위에 노출 */}
          {isFleetDriver && hasActiveDispatch && (
            <div style={{ marginBottom: 14, display: "flex", flexDirection: "column", gap: 10 }}>
              {/* ⭐ 사용자 요청 — 수락/거절해서 더 이상 확인 대기중인 오더가 없으면
                  "새 배차 N건..." 안내 문구는 완전히 사라져야 한다(예전엔 "진행중인
                  배차"로 문구만 바뀌어 계속 떠 있었음). */}
              {(() => {
                const n = slideOrders.length;
                if (!n) return null;
                const idx = Math.min(slideIdx, n - 1);
                const o = slideOrders[idx];
                const qi = acceptedOrders.findIndex(x => x._id === o._id);
                const go = (d) => setSlideIdx(Math.max(0, Math.min(n - 1, idx + d)));
                const navBtn = (d, label, dis) => (
                  <button onClick={() => go(d)} disabled={dis}
                    style={{ width: 38, height: 38, borderRadius: 14, border: "1.5px solid #1B2B4B", background: dis ? "#EEF2F8" : "#fff", color: dis ? "#cbd5e1" : "#1B2B4B", fontSize: 21, fontWeight: 900, cursor: dis ? "default" : "pointer", borderColor: dis ? "#E3E8F0" : "#1B2B4B" }}>{label}</button>
                );
                return (
                  <div>
                    {n > 1 && (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                        {navBtn(-1, "‹", idx === 0)}
                        <div style={{ textAlign: "center" }}>
                          <div style={{ fontSize: 16.5, fontWeight: 900, color: "#0F1A30" }}>
                            {o.기사확인상태 === "대기" ? "새 오더 · 수락 대기" : qi === 0 ? "진행중 오더" : `다음 오더 (${qi + 1}번째)`}
                            <span style={{ color: "#5B6B85", fontWeight: 800 }}>  {idx + 1} / {n}</span>
                          </div>
                          <div style={{ display: "flex", gap: 5, justifyContent: "center", marginTop: 5 }}>
                            {slideOrders.map((x, i) => (
                              <span key={x._id} onClick={() => setSlideIdx(i)} style={{ width: i === idx ? 18 : 7, height: 7, borderRadius: 4, cursor: "pointer", transition: "width .2s",
                                background: i === idx ? "#1B2B4B" : x.기사확인상태 === "대기" ? "#4B6CB7" : "#cbd5e1" }} />
                            ))}
                          </div>
                        </div>
                        {navBtn(1, "›", idx === n - 1)}
                      </div>
                    )}
                    <div
                      onTouchStart={e => { touchXRef.current = e.touches[0].clientX; }}
                      onTouchEnd={e => {
                        const sx = touchXRef.current; touchXRef.current = null;
                        if (sx == null) return;
                        const dx = e.changedTouches[0].clientX - sx;
                        if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
                      }}
                    >
                      {o.기사확인상태 === "대기" ? (
                        <PendingOrderCard key={o._id} order={o} loading={orderActionLoading}
                          resting={driver?.status === "휴차" || driver?.mainStatus === "휴차"}
                          onAccept={() => handleAcceptOrder(o._id, o.__col)}
                          onReject={() => { setRejectModal({ orderId: o._id, col: o.__col }); setRejectReason(""); }}
                          onCopy={copyText} />
                      ) : (
                        <ActiveOrderCard key={o._id} order={o} loading={orderActionLoading} pos={pos} onConfirmChange={(x) => { laterOrderIdsRef.current.delete(modSig(x)); setLaterTick(t => t + 1); }}
                          queued={qi > 0} queueNo={qi + 1}
                          onComplete={() => handleCompleteOrder(o._id, o.__col)}
                          onLoadComplete={() => handleLoadComplete(o)}
                          onRoundComplete={(k) => handleRoundComplete(o, k)}
                          onCopy={copyText} />
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* 액션 버튼 */}
          {!(isFleetDriver && hasActiveDispatch) && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 15.5, fontWeight: 900, color: "#0F1A30", marginBottom: 10, paddingLeft: 4 }}>
              <span style={{ width: 6, height: 6, background: "#2D4C82", transform: "rotate(45deg)" }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "#9AA9C3", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>ACTION</span>
              {driver.isFinalCheckout ? "당일 근무 완료" : (currentStatus === "퇴근" || currentStatus === "대기" || !driver.status ? "오늘 업무 시작" : "다음 액션")}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {/* 🟦 2026-11-26 리디자인 — 첫 번째(주) 동작은 밀어서 확인, 나머지는 얇은 버튼 */}
              {actions.map((action, i) => (action.primary && !action.pressed ? (
                <div key={action.status} id={action.status === "출근" ? "kp-checkin-slide" : undefined}>
                  <SlideToConfirm label={`밀어서 ${action.label}`} loading={statusLoading} disabled={!!action.disabled}
                    onConfirm={() => handleActionButton(action)} />
                </div>
              ) :
                <button
                  key={action.status}
                  onClick={() => handleActionButton(action)}
                  disabled={statusLoading || action.disabled}
                  style={{
                    padding: action.primary ? "22px 20px" : "16px 20px",
                    minHeight: action.primary ? 68 : 56,
                    borderRadius: 20,
                    border: action.primary ? "1px solid rgba(111,160,255,.35)" : "1.5px solid #DCE4F0",
                    background: action.primary ? "radial-gradient(260px 90px at 85% 0%, rgba(111,160,255,.45), transparent 70%), linear-gradient(135deg,#070D1C,#0F1D3A 50%,#2D4C82)" : "#fff",
                    color: action.primary ? "white" : "#1B2B4B",
                    fontSize: action.primary ? 21 : 17.5,
                    fontWeight: 900,
                    cursor: (statusLoading || action.disabled) ? "not-allowed" : "pointer",
                    opacity: statusLoading ? 0.6 : 1,
                    transition: "all 0.15s",
                    textAlign: "center",
                    letterSpacing: "-0.3px",
                    boxShadow: action.primary ? "0 14px 30px rgba(15,29,58,0.35), inset 0 1px 0 rgba(255,255,255,.14)" : "0 2px 8px rgba(15,26,48,.05)",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
                  }}
                >
                  {action.pressed && <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#8FB0F0", animation: "fmBlink 1.4s ease-in-out infinite" }} />}
                  {statusLoading && i === 0 ? "처리중..." : action.label}
                  {action.pressed && <span style={{ fontSize: 14.5, fontWeight: 600, opacity: 0.7 }}>· 오더 대기중</span>}
                </button>
              ))}
            </div>
          </div>
          )}

          {/* 오늘 사진 업로드 현황 */}
          {(() => {
            // ⭐ 사용자 요청 — 지입 기사는 이 타일이 그냥 현황 표시가 아니라 실제
            // 업로드 버튼이어야 한다. 상차완료는 오더 수락(운송중) 중이면 언제든,
            // 하차완료는 운송완료를 누른 뒤에만 눌러서 바로 올릴 수 있다.
            if (isFleetDriver) {
              // ⭐ 진행중 오더의 사진은 각 오더 카드 안에서 올린다. 여기는 "방금 운송완료한 오더"의
              // 하차 사진을 아직 안 올린 경우에만 보여준다(완료하면 카드가 사라지므로).
              const lastDone = lastCompletedOrderId;
              const lastDropSent = lastDone ? todayPhotos.some(p => p.actionType === "하차완료" && p.orderId === lastDone) : true;
              // 완료 후 관리자가 기사취소/오더삭제했으면(내 오더 목록에서 사라졌거나 취소됨) 띄우지 않는다
              const lastStillMine = lastDone && myOrders.some(x => x._id === lastDone && x.기사확인상태 === "완료" && x.배차상태 !== "배차취소" && x.상태 !== "취소");
              if (!lastDone || lastDropSent || !lastStillMine) return null;
              const loadTargetId = null;
              const loadTargetCol = "orders";
              const dropTargetId = lastCompletedOrderId;
              const dropTargetCol = lastCompletedOrderCol;
              const loadedToday = loadTargetId ? todayPhotos.some(p => p.actionType === "상차완료" && p.orderId === loadTargetId) : false;
              const droppedToday = dropTargetId ? todayPhotos.some(p => p.actionType === "하차완료" && p.orderId === dropTargetId) : false;
              const canUploadLoad = !!loadTargetId && !loadedToday;
              const canUploadDrop = !!dropTargetId && !droppedToday;
              const tile = (label, sent, enabled, targetId, targetCol, actionType) => (
                <label key={label} style={{
                  flex: 1, padding: "10px 12px", borderRadius: 10, textAlign: "center", display: "block",
                  background: sent ? "rgba(255,255,255,0.15)" : enabled ? "rgba(45,76,130,0.18)" : "rgba(255,255,255,0.06)",
                  border: `1px solid ${sent ? "rgba(255,255,255,0.3)" : enabled ? "rgba(45,76,130,0.5)" : "rgba(255,255,255,0.1)"}`,
                  cursor: enabled && !fleetPhotoUploading ? "pointer" : "default",
                }}>
                  <div style={{ fontSize: 13.5, color: sent ? "rgba(255,255,255,0.7)" : enabled ? "#8FB0F0" : "rgba(255,255,255,0.4)", fontWeight: 700, marginBottom: 3 }}>{label}</div>
                  <div style={{ fontSize: 15.5, fontWeight: 800, color: sent ? "#ffffff" : enabled ? "#8FB0F0" : "rgba(255,255,255,0.35)" }}>
                    {sent ? "✓ 전송완료" : enabled ? (fleetPhotoUploading ? "전송중..." : "탭하여 업로드") : "미전송"}
                  </div>
                  {enabled && !sent && (
                    // ⭐ 2026-11-10 capture를 빼서 휴대폰이 "사진 찍기 / 사진 보관함" 중 고르게 한다
                    <input type="file" accept="image/*" style={{ display: "none" }}
                      onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) handleFleetPhotoFile(f, actionType, targetId, targetCol); }} />
                  )}
                </label>
              );
              return (
                <div style={{ background: "#1B2B4B", borderRadius: 20, padding: "14px 16px", marginBottom: 14, boxShadow: "0 4px 16px rgba(27,43,75,0.18)" }}>
                  <div style={{ fontSize: 14.5, fontWeight: 800, color: "rgba(255,255,255,0.8)", marginBottom: 10 }}>방금 운송완료한 오더예요. 하차 사진을 올려 주세요.</div>
                  <div style={{ display: "flex", gap: 10 }}>
                    {tile("하차완료", droppedToday, canUploadDrop, dropTargetId, dropTargetCol, "하차완료")}
                  </div>
                </div>
              );
            }
            const hasLoad = todayPhotos.some(p => p.actionType === "상차완료");
            const hasDrop = todayPhotos.some(p => p.actionType === "하차완료");
            return (
              <div style={{ background: "#1B2B4B", borderRadius: 20, padding: "14px 16px", marginBottom: 14, boxShadow: "0 4px 16px rgba(27,43,75,0.18)" }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: "rgba(255,255,255,0.5)", marginBottom: 10, letterSpacing: "0.06em" }}>오늘 사진 전송 현황</div>
                <div style={{ display: "flex", gap: 10 }}>
                  {[["상차완료", hasLoad], ["하차완료", hasDrop]].map(([label, sent]) => (
                    <div key={label} style={{
                      flex: 1, padding: "10px 12px", borderRadius: 10, textAlign: "center",
                      background: sent ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.06)",
                      border: `1px solid ${sent ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.1)"}`,
                    }}>
                      <div style={{ fontSize: 13.5, color: sent ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.4)", fontWeight: 700, marginBottom: 3 }}>{label}</div>
                      <div style={{ fontSize: 15.5, fontWeight: 800, color: sent ? "#ffffff" : "rgba(255,255,255,0.35)" }}>{sent ? "✓ 전송완료" : "미전송"}</div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* 이전 상태로 되돌리기 */}
          {/* ⭐ 지입 기사님이 오더를 받았거나 운송 중이면 되돌리기를 막는다
              (운송 중에 휴차/출근 등 이전 상태로 돌아가면 관리자 화면 상태가 꼬인다) */}
          {/* ⭐ 2026-11-10 사용자 요청 — "이전 상태로 되돌리기" 버튼은 없앤다(기록 꼬임 방지) */}
          {false && todayLogs.length > 0 && !driver.isFinalCheckout && !(isFleetDriver && hasActiveDispatch) && (
            <div style={{ marginBottom: 14 }}>
              <button
                onClick={handleUndoLastStatus}
                disabled={statusLoading}
                style={{
                  width: "100%", padding: "11px 20px", borderRadius: 14,
                  border: "1.5px solid #E1E7F0", background: "white",
                  color: "#5B6B85", fontSize: 15.5, fontWeight: 600,
                  cursor: statusLoading ? "not-allowed" : "pointer",
                  opacity: statusLoading ? 0.6 : 1,
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                }}
              >
                <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-3.36"/></svg>
                이전 상태로 되돌리기
              </button>
            </div>
          )}

          {/* 오늘 상태 로그 (최근 8개) */}
          {todayLogs.length > 0 && (
            <div style={{ background: "#fff", borderRadius: 22, padding: "18px", boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: "1px solid #E6EBF3" }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "#9AA9C3", marginBottom: 10, letterSpacing: "0.05em" }}>오늘 상태 기록</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
                {[...todayLogs].reverse().slice(0, 8).map((log, i, arr) => {
                  const t = log.timestamp?.toDate?.();
                  const cfg = STATUS_CONFIG[log.status] || STATUS_CONFIG["대기"];
                  return (
                    <div key={log.id} style={{
                      display: "flex", alignItems: "center", gap: 12,
                      padding: "9px 0",
                      borderBottom: i < arr.length - 1 ? "1px solid #EEF2F8" : "none",
                    }}>
                      <div style={{ width: 8, height: 8, borderRadius: "50%", background: cfg.color, flexShrink: 0 }} />
                      <div style={{ fontSize: 15.5, fontWeight: 700, color: "#1B2B4B", flex: 1 }}>{log.status}</div>
                      <div style={{ fontSize: 14.5, color: "#9AA9C3" }}>{t ? formatTime(t) : "--"}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ⭐ 2026-11-08 업체 요청 — 주행거리·엔진오일·타이어 카드(기능 켜진 회사만) · ⭐ 2026-11-10 홈 맨 아래 · 접힌 한 줄로 */}
          {odoOn && <div style={{ marginTop: 14 }}><OilTireCard driver={driver} onRecord={(k) => setChangeSheet(k)} /></div>}
        </div>
      )}

      {/* ─── 탭: 온도 관제 ─── */}
      {activeTab === "vehicle" && (
        <div style={{ padding: "16px 16px 24px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 10, paddingLeft: 4 }}><span style={{ width: 6, height: 6, background: "#2D4C82", transform: "rotate(45deg)" }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "#9AA9C3", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>VEHICLE</span><span style={{ fontSize: 16.5, fontWeight: 900, color: "#0F1A30", whiteSpace: "nowrap" }}>내 차량 관리</span><span style={{ marginLeft: "auto", fontSize: 14.5, fontWeight: 800, color: "#5B6B85", whiteSpace: "nowrap" }}>{driver.carNo || driver.차량번호 || ""}</span></div>
          <VehicleExpenseCards uid={uid} driver={driver} onToast={showToast} />{/* 🧾 2026-11-10 영수증 · 정기 사진(큰 버튼) */}
          <VehicleCarePanel driverId={uid} drv={driver} by={`${driver.name || driver.이름 || "기사"}(기사)`} onToast={showToast} />
        </div>
      )}

      {/* ⭐ 2026-11-10 처음 로그인 — 현재 키로수(필수)를 가장 먼저, 저장하면 아래 차량 기본 설정이 이어서 뜬다 */}
      {!viewAs && uid && driver && odoOn && needFirstOdo(driver) && ( /* 관리자 보기 — 기사 처음 설정 창은 띄우지 않는다 · 🛠 2026-11-28 키로수 기능을 켠 회사 기사만(사용자 요청 — 모든 운송사가 쓰는 기능이 아님) */
        <OdoFirstSheet uid={uid} by={`${driver.name || driver.이름 || "기사"}(기사)`} onDone={() => showToast("현재 키로수를 저장했습니다")} />
      )}
      {/* 🛠 2026-11-18 점검 — 새 오더 · 수정된 오더 · 삭제 안내 창이 떠 있으면 차량 설정은 기다린다(예전엔 설정 창이 오더 승인 창을 덮어 [승인]이 안 보였다) */}
      {vehicleSetup && uid && !(driver && odoOn && needFirstOdo(driver)) && !(deletedNotices.length > 0 || popupOrder || modOrder) && (
        <VehicleSetupWizard driverMode driverId={uid} drv={driver} by={`${driver.name || driver.이름 || "기사"}(기사)`} onClose={(done) => { setVehicleSetup(false); if (done) { showToast("차량 설정이 저장되었습니다"); setActiveTab("vehicle"); } }} />
      )}

      {activeTab === "temperature" && (
        <div style={{ padding: "16px" }}>
          {/* 헤더 */}
          <div style={{ background: "#1B2B4B", borderRadius: 20, padding: "16px 18px", marginBottom: 14, display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ width: 44, height: 44, borderRadius: 14, background: "rgba(255,255,255,0.15)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <svg width="22" height="22" fill="none" stroke="white" strokeWidth="2" viewBox="0 0 24 24"><path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/></svg>
            </div>
            <div>
              <div style={{ color: "white", fontWeight: 800, fontSize: 17 }}>적재함 온도</div>
              <div style={{ color: "rgba(255,255,255,0.6)", fontSize: 14.5, marginTop: 2 }}>IoT 센서 연결 시 실시간 표시</div>
            </div>
          </div>

          {cargoTemp && cargoTemp.temperature != null ? (() => {
            const temp = cargoTemp.temperature;
            const updAt = cargoTemp.updatedAt?.toDate?.() || (cargoTemp.updatedAt?.seconds ? new Date(cargoTemp.updatedAt.seconds * 1000) : null);
            const ago = updAt ? Math.round((Date.now() - updAt.getTime()) / 1000) : null;
            const isOnline = ago != null && ago < 300;
            let tempColor = "#1B2B4B", tempBg = "#EEF3FB";
            if (temp <= -18) { tempColor = "#4B6CB7"; tempBg = "#EEF3FB"; }
            else if (temp <= 0) { tempColor = "#06b6d4"; tempBg = "#ecfeff"; }
            else if (temp <= 10) { tempColor = "#2D4C82"; tempBg = "#EEF3FB"; }
            else if (temp > 25) { tempColor = "#0F1A30"; tempBg = "#EEF3FB"; }
            return (
              <div style={{ background: "white", borderRadius: 20, padding: "24px 20px", boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: `1.5px solid ${tempColor}30`, textAlign: "center", marginBottom: 14 }}>
                <div style={{ fontSize: 13.5, color: "#9AA9C3", fontWeight: 700, marginBottom: 6, letterSpacing: "0.05em" }}>현재 온도</div>
                <div style={{ fontSize: 52, fontWeight: 900, color: tempColor, lineHeight: 1, marginBottom: 8 }}>
                  {temp > 0 ? "+" : ""}{temp.toFixed(1)}°C
                </div>
                {cargoTemp.humidity != null && (
                  <div style={{ fontSize: 15.5, color: "#5B6B85", marginBottom: 8 }}>습도 {cargoTemp.humidity.toFixed(0)}%</div>
                )}
                <div style={{ fontSize: 13.5, color: isOnline ? "#2D4C82" : "#9AA9C3", fontWeight: 600 }}>
                  {isOnline ? `● 실시간 · ${ago}초 전 업데이트` : `● 오프라인 · ${updAt ? updAt.toLocaleTimeString("ko-KR") : "알 수 없음"}`}
                </div>
              </div>
            );
          })() : (
            <div style={{ background: "white", borderRadius: 20, padding: "32px 20px", boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: "1px solid #E6EBF3", textAlign: "center", marginBottom: 14 }}>
              <div style={{ width: 60, height: 60, borderRadius: 18, margin: "0 auto 12px", display: "flex", alignItems: "center", justifyContent: "center", background: "linear-gradient(135deg,#0F1A30,#1B2B4B 55%,#2D4C82)", boxShadow: "0 10px 22px rgba(15,26,48,0.25)" }}><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#CFE0FF" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/></svg></div>
              <div style={{ fontSize: 16.5, fontWeight: 700, color: "#3A4A66", marginBottom: 6 }}>센서 미연결</div>
              <div style={{ fontSize: 15.5, color: "#9AA9C3", lineHeight: 1.6 }}>IoT 온도 센서가 설치되면<br/>여기에 적재함 온도가 표시됩니다</div>
            </div>
          )}

          {/* 안내 */}
          <div style={{ background: "#F5F8FD", border: "1px solid #8FB0F0", borderRadius: 14, padding: "14px 16px" }}>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: "#1B2B4B", marginBottom: 6 }}>센서 연결 안내</div>
            <div style={{ fontSize: 14.5, color: "#5B6B85", lineHeight: 1.7 }}>
              Bluetooth 또는 WiFi 온도 센서 구매 후 차량에 부착하면 자동으로 연동됩니다. 관리자에게 문의하세요.
            </div>
          </div>
        </div>
      )}

      {/* ─── 탭: 정산(💰 2026-11-26 2차 시안 — 오더를 받는 기사만) ─── */}
      {activeTab === "pay" && isFleetDriver && (
        <div className="kpd-fade" style={{ padding: "16px" }}>
          <DriverPayTab orders={myOrders} onOpenDocs={() => setActiveTab("docs")} />
        </div>
      )}

      {/* ─── 탭: 연락처 ─── */}
      {activeTab === "contacts" && (
        <div style={{ padding: "16px" }}>
          {[
            ...((companyContact || emergencyContact?.kind === "manager") ? [{
              section: "회사 연락처",
              items: [
                // ⭐ 2026-11-05 기사관리에서 정한 내 차량 담당자를 맨 위에
                ...(emergencyContact?.kind === "manager" ? [{ name: emergencyContact.name, number: formatPhone(emergencyContact.phone), tel: String(emergencyContact.phone).replace(/[^0-9]/g, ""), desc: "내 차량 담당자" }] : []),
                ...(companyContact ? [{ name: companyContact.name, number: formatPhone(companyContact.phone), tel: companyContact.phone.replace(/[^0-9]/g, ""), desc: "회사 대표전화" }] : []),
              ],
            }] : []),
            {
              section: "긴급 연락처",
              items: [
                { name: "화재·구급", number: "119", tel: "119", desc: "소방서 / 구급대" },
                { name: "경찰", number: "112", tel: "112", desc: "사건·사고 신고" },
                { name: "응급의료정보", number: "1339", tel: "1339", desc: "응급의료정보센터" },
              ],
            },
            {
              section: "도로·운송 지원",
              items: [
                { name: "한국도로공사", number: "1588-2504", tel: "15882504", desc: "고속도로 긴급출동" },
                // 🚨 2026-11-10 경찰(112)과 겹쳐서 — 내 차량 보험사 사고접수 번호(차량 관리에서 보험사를 안 정했으면 빈칸)
                { name: "교통사고 접수", number: insurer?.phone ? formatPhone(insurer.phone) : "", tel: String(insurer?.phone || "").replace(/[^0-9]/g, ""), desc: insurer?.name ? `${insurer.name} 사고접수` : "보험사 미설정" },
                { name: "민원·행정 안내", number: "110", tel: "110", desc: "정부24 콜센터" },
              ],
            },
          ].map(({ section, items }) => (
            <div key={section} style={{ background: "#fff", borderRadius: 22, padding: "18px", boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: "1px solid #E6EBF3", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 15.5, fontWeight: 900, color: "#0F1A30", marginBottom: 12 }}><span style={{ width: 6, height: 6, background: "#2D4C82", transform: "rotate(45deg)", flexShrink: 0 }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "#9AA9C3", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>{section === "긴급 연락처" ? "EMERGENCY" : "SUPPORT"}</span>{section}</div>
              {items.map((item, i) => (
                <div key={item.name} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 0", borderBottom: i < items.length - 1 ? "1px solid #EEF2F8" : "none" }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 16.5, fontWeight: 700, color: "#0F1A30" }}>{item.name}</div>
                    <div style={{ fontSize: 13.5, color: "#9AA9C3", marginTop: 1 }}>{item.desc}</div>
                  </div>
                  <div style={{ fontSize: 16.5, fontWeight: 700, color: "#3A4A66", marginRight: 10, fontVariantNumeric: "tabular-nums" }}>{item.number}</div>
                  <a
                    href={item.tel ? `tel:${item.tel}` : undefined}
                    aria-disabled={!item.tel}
                    onClick={item.tel ? undefined : (e) => e.preventDefault()}
                    style={{
                      display: "inline-flex", alignItems: "center", justifyContent: "center",
                      width: 38, height: 38, borderRadius: 10,
                      background: item.tel ? "#1B2B4B" : "#C9D2E0", color: "white", pointerEvents: item.tel ? "auto" : "none",
                      textDecoration: "none", flexShrink: 0,
                    }}
                  >
                    <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 8.63a19.79 19.79 0 01-3.07-8.7A2 2 0 012 0h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.91 7.91a16 16 0 006.13 6.13l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/>
                    </svg>
                  </a>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* ─── 탭: 설정 ─── */}
      {activeTab === "settings" && (
        <div style={{ padding: "16px" }}>
          {/* 💰 2026-11-26 [정산] 탭이 생겨 아래 탭을 6개로 맞추려고 [연락처]는 [더보기](설정) 맨 위로 옮겼다(오더를 받는 기사) */}
          {isFleetDriver && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 18 }}>
              {[["contacts", "연락처", "긴급 · 회사 · 도로 지원", <path key="p" d="M5.5 4h3.5l1.8 4.6-2.3 1.4a10.5 10.5 0 0 0 5.5 5.5l1.4-2.3L20 15v3.5A1.8 1.8 0 0 1 18.2 20 15.5 15.5 0 0 1 4 5.8 1.8 1.8 0 0 1 5.5 4z" />],
                ["pay", "정산", "이번 달 기사운임", <path key="p" d="M3 7.5A2.5 2.5 0 0 1 5.5 5h13A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5zM7 10l1.4 4.5L10 10l1.6 4.5L13 10M15.5 12h3" />]].map(([k, t, d, ic]) => (
                <button key={k} type="button" onClick={() => setActiveTab(k)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 14px", borderRadius: 18, border: "1px solid #E6EBF3", background: "white", cursor: "pointer", textAlign: "left", fontFamily: "inherit" }}>
                  <span style={{ width: 38, height: 38, borderRadius: 12, flexShrink: 0, display: "grid", placeItems: "center", background: "linear-gradient(135deg,#0F1D3A,#2D4C82)", color: "#fff" }}>
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{ic}</svg>
                  </span>
                  <span style={{ minWidth: 0 }}><span style={{ display: "block", fontSize: 16, fontWeight: 800, color: "#0F1A30" }}>{t}</span><span style={{ display: "block", fontSize: 12.5, color: "#9AA9C3", marginTop: 1 }}>{d}</span></span>
                </button>
              ))}
            </div>
          )}

          {/* ⭐ 사용자 요청 — 차량종류/톤수/거주지/요청사항은 가입할 때만 입력하고 끝이
              아니라, 기사 본인이 언제든 다시 수정할 수 있어야 한다(관리자도 PC
              기사관리에서 동일하게 수정 가능). */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, paddingLeft: 4, paddingRight: 2 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, paddingLeft: 4 }}><span style={{ width: 6, height: 6, background: "#2D4C82", transform: "rotate(45deg)" }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "#9AA9C3", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>PROFILE</span><span style={{ fontSize: 15.5, fontWeight: 900, color: "#0F1A30" }}>내 정보</span></div>
            {!vehicleInfoEdit && (
              <button
                onClick={() => {
                  const parts = (driver.거주지 || "").split(" ");
                  const province = RESIDENCE_PROVINCES.includes(parts[0]) ? parts[0] : "";
                  const city = province && RESIDENCE_SUB_REGIONS[province] ? (parts.slice(1).join(" ") || "") : "";
                  setVehicleInfoEdit({
                    차량종류: driver.차량종류 || "",
                    차량톤수: driver.차량톤수 || "",
                    residenceProvince: province,
                    residenceCity: city,
                    요청사항: driver.요청사항 || "",
                  });
                }}
                style={{ height: 40, fontSize: 15.5, fontWeight: 800, color: "#1B2B4B", background: "#fff", border: "1.5px solid #C9D6EA", borderRadius: 12, padding: "0 16px", cursor: "pointer" }}
              >수정</button>
            )}
          </div>
          <div style={{ background: "white", borderRadius: 20, boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: "1px solid #E6EBF3", padding: "6px 18px", marginBottom: 20 }}>
            {!vehicleInfoEdit ? (
              <div style={{ display: "flex", flexDirection: "column" }}>
                {/* ⭐ 2026-11-08 기사 정보 + 차량/거주지 정보를 한 카드로 합침 */}
                {[
                  ["이름", driver.name || "-"],
                  ["차량번호", driver.carNo || "-"],
                  ["연락처", driver.phone ? formatPhone(driver.phone) : "-"],
                  ["현재 상태", currentStatus],
                  ["차량종류", driver.차량종류 || driver.vehicleType || "-"],
                  ["톤수", driver.차량톤수 || "-"],
                  ["거주지", driver.거주지 || "-"],
                  ["요청사항", driver.요청사항 || "-"],
                ].map(([label, value], i, arr) => (
                  <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: i < arr.length - 1 ? "1px solid #EEF2F8" : "none" }}>
                    <span style={{ fontSize: 16, color: "#5B6B85", fontWeight: 700, flexShrink: 0 }}>{label}</span>
                    <span style={{ fontSize: 16.5, color: "#0B1428", fontWeight: 800, textAlign: "right", wordBreak: "break-word", minWidth: 0 }}>{value}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {/* ⭐ 2026-11-02 "직접입력"을 고르면 글자 칸이 열린다(예전엔 "직접입력"이라는 글자 자체가 저장됐다) */}
                  {(() => {
                    const cur = vehicleInfoEdit.차량종류 || "";
                    const direct = vehicleInfoEdit.__vtDirect || (!!cur && !vehicleCats.includes(cur)) || cur === "직접입력";
                    return (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <MobileSelect title="차량종류" value={direct ? "직접입력" : cur}
                          onChange={e => { const v = e.target.value; setVehicleInfoEdit(p => v === "직접입력" ? ({ ...p, __vtDirect: true, 차량종류: vehicleCats.includes(p.차량종류 || "") ? "" : (p.차량종류 || "") }) : ({ ...p, __vtDirect: false, 차량종류: v })); }}
                          style={{ padding: "12px 12px", minHeight: 50, borderRadius: 12, border: "1px solid #E6EBF3", fontSize: 15.5, background: "white", color: "#0F1A30", width: "100%" }}>
                          <option value="">차량종류 선택</option>
                          {vehicleCats.map(t => <option key={t} value={t}>{t}</option>)}
                        </MobileSelect>
                        {direct && (
                          <input value={cur === "직접입력" ? "" : cur} placeholder="차량종류 입력 (예: 암롤)" autoFocus
                            onChange={e => setVehicleInfoEdit(p => ({ ...p, __vtDirect: true, 차량종류: e.target.value }))}
                            style={{ padding: "12px 12px", minHeight: 50, borderRadius: 12, border: "1px solid #C9D5EA", fontSize: 15.5, background: "white" }} />
                        )}
                      </div>
                    );
                  })()}
                  <MobileSelect title="톤수" value={vehicleInfoEdit.차량톤수} onChange={e => setVehicleInfoEdit(p => ({ ...p, 차량톤수: e.target.value }))}
                    style={{ padding: "12px 12px", minHeight: 50, borderRadius: 12, border: "1px solid #E6EBF3", fontSize: 15.5, background: "white", color: "#0F1A30", width: "100%" }}>
                    <option value="">톤수 선택</option>
                    {TON_OPTIONS.map(t => <option key={t} value={t}>{t}</option>)}
                  </MobileSelect>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <MobileSelect title="거주지 (시/도)" value={vehicleInfoEdit.residenceProvince}
                    onChange={e => setVehicleInfoEdit(p => ({ ...p, residenceProvince: e.target.value, residenceCity: "" }))}
                    style={{ padding: "12px 12px", minHeight: 50, borderRadius: 12, border: "1px solid #E6EBF3", fontSize: 15.5, background: "white", color: "#0F1A30", width: "100%" }}>
                    <option value="">거주지(시/도)</option>
                    {RESIDENCE_PROVINCES.map(t => <option key={t} value={t}>{t}</option>)}
                  </MobileSelect>
                  {RESIDENCE_SUB_REGIONS[vehicleInfoEdit.residenceProvince] ? (
                    <MobileSelect title="거주지 (시/군)" value={vehicleInfoEdit.residenceCity} onChange={e => setVehicleInfoEdit(p => ({ ...p, residenceCity: e.target.value }))}
                      style={{ padding: "12px 12px", minHeight: 50, borderRadius: 12, border: "1px solid #E6EBF3", fontSize: 15.5, background: "white", color: "#0F1A30", width: "100%" }}>
                      <option value="">시/군 선택</option>
                      {RESIDENCE_SUB_REGIONS[vehicleInfoEdit.residenceProvince].map(t => <option key={t} value={t}>{t}</option>)}
                    </MobileSelect>
                  ) : <div />}
                </div>
                <textarea value={vehicleInfoEdit.요청사항} onChange={e => setVehicleInfoEdit(p => ({ ...p, 요청사항: e.target.value }))}
                  rows={2} placeholder="요청사항"
                  style={{ padding: "12px 12px", minHeight: 50, borderRadius: 12, border: "1px solid #E6EBF3", fontSize: 15.5, resize: "none" }} />
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => setVehicleInfoEdit(null)}
                    style={{ flex: 1, minHeight: 54, padding: "12px", borderRadius: 14, border: "1px solid #E6EBF3", background: "white", color: "#5B6B85", fontSize: 15.5, fontWeight: 700, cursor: "pointer" }}>취소</button>
                  <button
                    onClick={async () => {
                      const residence = vehicleInfoEdit.residenceCity ? `${vehicleInfoEdit.residenceProvince} ${vehicleInfoEdit.residenceCity}` : vehicleInfoEdit.residenceProvince;
                      const patch = {
                        차량종류: vehicleInfoEdit.차량종류,
                        차량톤수: vehicleInfoEdit.차량톤수,
                        거주지: residence,
                        요청사항: vehicleInfoEdit.요청사항.trim(),
                        vehicleType: vehicleInfoEdit.차량종류 && vehicleInfoEdit.차량톤수 ? `${vehicleInfoEdit.차량종류} ${vehicleInfoEdit.차량톤수}` : driver.vehicleType || "",
                      };
                      try {
                        await updateDoc(doc(db, "drivers", uid), patch);
                        await updateDoc(doc(db, "users", uid), patch).catch(() => {});
                        showToast("저장되었습니다");
                        setVehicleInfoEdit(null);
                      } catch (_) { showToast("저장 중 오류가 발생했습니다"); }
                    }}
                    style={{ flex: 1, minHeight: 54, padding: "12px", borderRadius: 14, border: "none", background: "#1B2B4B", color: "white", fontSize: 15.5, fontWeight: 700, cursor: "pointer" }}>저장</button>
                </div>
              </div>
            )}
          </div>

          {uid && <DriverPayInfoCard uid={uid} driver={driver || {}} />}

          {/* ⭐ 2026-11-05 출근 알림 — 출근 시간을 정하면 10분 전·정시에 휴대폰 알림(서버 remindDriverCheckin) */}
          <WorkStartSetting driver={driver} onSave={saveWorkStart} />

          {/* ⭐ 사용자 요청 — 알림/푸시 on-off를 기사 본인이 설정에서 끄고 켤 수 있어야 한다 */}
          <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, paddingLeft: 4 }}><span style={{ width: 6, height: 6, background: "#2D4C82", transform: "rotate(45deg)" }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "#9AA9C3", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>ALERT</span><span style={{ fontSize: 15.5, fontWeight: 900, color: "#0F1A30" }}>알림 설정</span></div>
          <div style={{ background: "white", borderRadius: 20, boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: "1px solid #E6EBF3", overflow: "hidden", marginBottom: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "13px 16px" }}>
              <div>
                <div style={{ fontSize: 15.5, color: "#0F1A30", fontWeight: 700 }}>새 오더 알림(푸시)</div>
                <div style={{ fontSize: 13.5, color: "#9AA9C3", marginTop: 1 }}>꺼두면 휴대폰 알림창에 뜨지 않아요 · 앱을 켜 둔 동안에는 소리로 알려요</div>
              </div>
              <button
                onClick={togglePushEnabled}
                style={{ width: 46, height: 26, borderRadius: 13, border: "none", cursor: "pointer", position: "relative", background: pushEnabled ? "#4B6CD0" : "#E3E8F0", transition: "background 0.15s", flexShrink: 0 }}
              >
                <span className="kpd-keep" style={{ position: "absolute", top: 3, left: pushEnabled ? 23 : 3, width: 20, height: 20, borderRadius: "50%", background: "white", transition: "left 0.15s", boxShadow: "0 1px 3px rgba(0,0,0,0.3)" }} />
              </button>
            </div>
            {/* 🌙 2026-11-26 화면 밝기 — 어둡게(기본) / 밝게 */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "13px 16px", borderTop: "1px solid #EEF2F8" }}>
              <div>
                <div style={{ fontSize: 15.5, color: "#0F1A30", fontWeight: 700 }}>어두운 화면</div>
                <div style={{ fontSize: 13.5, color: "#9AA9C3", marginTop: 1 }}>밤에 눈이 편해요 · 끄면 밝은 화면</div>
              </div>
              <button
                onClick={toggleDrvDark}
                style={{ width: 46, height: 26, borderRadius: 13, border: "none", cursor: "pointer", position: "relative", background: drvDark ? "#4B6CD0" : "#E3E8F0", transition: "background 0.15s", flexShrink: 0 }}
              >
                <span className="kpd-keep" style={{ position: "absolute", top: 3, left: drvDark ? 23 : 3, width: 20, height: 20, borderRadius: "50%", background: "white", transition: "left 0.15s", boxShadow: "0 1px 3px rgba(0,0,0,0.3)" }} />
              </button>
            </div>
          </div>

          {/* 네이티브 앱에서만 의미 있음 — 배터리 최적화가 걸려 있으면 권한을 다 줘도
              OS가 임의로 추적을 꺼버리는 경우가 가장 흔한 "추적 끊김" 원인이다.
              플러그인에 배터리 최적화 제외를 직접 요청하는 API가 없어 앱 설정
              화면으로만 안내할 수 있다. */}
          {isNative() && (
            <>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "#9AA9C3", marginBottom: 8, letterSpacing: "0.06em", paddingLeft: 4 }}>위치 추적 안정화</div>
              <div style={{ background: "white", borderRadius: 20, boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: "1px solid #E6EBF3", padding: "14px 16px", marginBottom: 20 }}>
                <div style={{ fontSize: 15.5, color: "#0F1A30", fontWeight: 700, marginBottom: 4 }}>배터리 사용 제한 해제</div>
                <div style={{ fontSize: 14.5, color: "#5B6B85", lineHeight: 1.5, marginBottom: 10 }}>
                  배차 추적이 끊기지 않으려면 설정 &gt; 배터리에서 이 앱을 "제한 없음"으로 바꿔주세요.
                  꺼두면 화면이 꺼진 뒤 휴대폰이 추적을 강제로 멈출 수 있습니다.
                </div>
                <NativeTrackingStatus />
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    onClick={requestNativeIgnoreBattery}
                    style={{ fontSize: 14.5, fontWeight: 700, color: "#fff", background: "#1B2B4B", border: "none", borderRadius: 8, padding: "7px 12px", cursor: "pointer" }}
                  >배터리 제한 해제</button>
                  <button
                    onClick={openNativeAppSettings}
                    style={{ fontSize: 14.5, fontWeight: 700, color: "#1B2B4B", background: "#EEF3FB", border: "none", borderRadius: 8, padding: "7px 12px", cursor: "pointer" }}
                  >앱 설정 열기</button>
                </div>
              </div>
            </>
          )}

          {/* 위치 설정 */}
          <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, paddingLeft: 4 }}><span style={{ width: 6, height: 6, background: "#2D4C82", transform: "rotate(45deg)" }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "#9AA9C3", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>GPS</span><span style={{ fontSize: 15.5, fontWeight: 900, color: "#0F1A30" }}>위치 설정</span></div>
          <div style={{ background: "white", borderRadius: 20, boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: "1px solid #E6EBF3", overflow: "hidden", marginBottom: 20 }}>
            {/* ⭐ 사용자 요청 — 출발지/하차지 반경 개념은 고정노선으로 다니는 직영차 전용.
                지입차는 그날그날 배차를 받는 구조라 이 설정 자체가 필요 없어 숨긴다. */}
            {!isFleetGrade(driver.등급) && (<>
            {/* 출발지 */}
            <div style={{ padding: "14px 16px", borderBottom: "1px solid #EEF2F8" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: "#EEF3FB", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <svg width="16" height="16" fill="none" stroke="#4B6CB7" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                  </div>
                  <div>
                    <div style={{ fontSize: 15.5, fontWeight: 700, color: "#1B2B4B" }}>출발지 (출근지)</div>
                    <div style={{ fontSize: 13.5, color: "#9AA9C3", marginTop: 1 }}>
                      {(() => { const loc = driver.checkInLocation || companyDefaultLoc; return loc ? (loc.name || `${loc.lat?.toFixed(4)}, ${loc.lng?.toFixed(4)}`) : "미설정"; })()}
                    </div>
                  </div>
                </div>
                {locRequestSent ? (
                  <span style={{ fontSize: 13.5, color: "#2D4C82", fontWeight: 700 }}>요청됨 ✓</span>
                ) : (
                  <button
                    onClick={async () => {
                      try {
                        const loc = driver.checkInLocation || companyDefaultLoc;
                        await addDoc(collection(db, "location_change_requests"), { uid, driverName: driver?.name || "", carNo: driver?.carNo || "", currentLocation: loc || null, requestedAt: serverTimestamp(), status: "pending" });
                        setLocRequestSent(true);
                        setTimeout(() => setLocRequestSent(false), 30000);
                        showToast("관리자에게 변경 요청이 전송되었습니다");
                      } catch (_) { showToast("요청 전송 중 오류가 발생했습니다"); }
                    }}
                    style={{ fontSize: 14.5, fontWeight: 700, color: "#4B6CB7", background: "#EEF3FB", border: "none", borderRadius: 8, padding: "6px 12px", cursor: "pointer" }}
                  >
                    변경 요청
                  </button>
                )}
              </div>
            </div>
            {/* 하차지 */}
            <div style={{ padding: "14px 16px", borderBottom: "1px solid #EEF2F8" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 32, height: 32, borderRadius: 8, background: "#F5F8FD", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <svg width="16" height="16" fill="none" stroke="#4B6CB7" strokeWidth="2" viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
                  </div>
                  <div>
                    <div style={{ fontSize: 15.5, fontWeight: 700, color: "#1B2B4B" }}>하차지 설정</div>
                    <div style={{ fontSize: 13.5, color: "#9AA9C3", marginTop: 1 }}>
                      {driver.dropLocation ? `${driver.dropLocation.lat.toFixed(4)}, ${driver.dropLocation.lng.toFixed(4)}` : "미설정 · 100m 내 자동 하차"}
                    </div>
                  </div>
                </div>
                {pos ? (
                  <button
                    onClick={async () => {
                      if (pos.accuracy != null && pos.accuracy > 100) { showToast("GPS 정확도가 낮습니다"); return; }
                      try { await updateDoc(doc(db, "drivers", uid), { dropLocation: { lat: pos.lat, lng: pos.lng } }); showToast("하차지가 저장되었습니다"); }
                      catch (_) { showToast("저장 중 오류가 발생했습니다"); }
                    }}
                    style={{ fontSize: 14.5, fontWeight: 700, color: "#4B6CB7", background: "#F5F8FD", border: "none", borderRadius: 8, padding: "6px 12px", cursor: "pointer" }}
                  >현위치 저장</button>
                ) : (
                  <span style={{ fontSize: 13.5, color: "#9AA9C3" }}>GPS 대기중</span>
                )}
              </div>
              {driver.dropLocation && (
                <button
                  onClick={async () => { try { await updateDoc(doc(db, "drivers", uid), { dropLocation: null }); showToast("하차지가 초기화되었습니다"); } catch (_) {} }}
                  style={{ marginTop: 8, fontSize: 13.5, color: "#9AA9C3", background: "none", border: "none", cursor: "pointer", textDecoration: "underline" }}
                >하차지 초기화</button>
              )}
            </div>
            </>)}
            {/* GPS 현황 */}
            <div style={{ padding: "14px 16px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: pos ? "#EEF3FB" : "#F5F8FD", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <svg width="16" height="16" fill="none" stroke={pos ? "#2D4C82" : "#9AA9C3"} strokeWidth="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg>
                </div>
                <div>
                  <div style={{ fontSize: 15.5, fontWeight: 700, color: "#1B2B4B" }}>GPS 상태</div>
                  <div style={{ fontSize: 13.5, color: "#9AA9C3", marginTop: 1 }}>
                    {permissionDenied ? "위치 권한 없음" : pos ? `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)} · 정확도 ${pos.accuracy ? `${Math.round(pos.accuracy)}m` : "양호"}` : "신호 대기중..."}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 누적 통계 */}
          <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, paddingLeft: 4 }}><span style={{ width: 6, height: 6, background: "#2D4C82", transform: "rotate(45deg)" }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "#9AA9C3", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>STATS</span><span style={{ fontSize: 15.5, fontWeight: 900, color: "#0F1A30" }}>누적 통계</span></div>
          {(() => {
            const allSessions = [];
            let checkIn = null;
            const sorted = [...allLogs].sort((a,b)=>(a.timestamp?.toDate?.()?.getTime()||0)-(b.timestamp?.toDate?.()?.getTime()||0));
            sorted.forEach(l => {
              const s = l.status || l.mainStatus || "";
              if (s === "출근") checkIn = l.timestamp?.toDate?.();
              if ((s === "최종퇴근" || s === "퇴근") && checkIn) {
                const out = l.timestamp?.toDate?.(); if (out) allSessions.push(out.getTime() - checkIn.getTime()); if (s === "최종퇴근") checkIn = null;
              }
            });
            const totalWorkMs = allSessions.reduce((a,b)=>a+b, 0);
            const workDays = new Set(sorted.filter(l=>(l.status||l.mainStatus)==="출근").map(l=>{ const t=l.timestamp?.toDate?.(); return t?kstDateStr(t):""; })).size;
            return (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 20 }}>
                {[
                  ["누적 출근일", `${workDays}일`],
                  ["총 근무시간", totalWorkMs > 0 ? formatDuration(totalWorkMs) : "--"],
                  ["운행기록", `${allLogs.filter(l=>(l.status||l.mainStatus)==="운송중").length}회`],
                ].map(([label, value]) => (
                  <div key={label} style={{ textAlign: "center", padding: "14px 8px", background: "white", borderRadius: 14, border: "1px solid #E6EBF3", boxShadow: "0 1px 4px rgba(0,0,0,0.04)" }}>
                    <div style={{ fontSize: 19, fontWeight: 800, color: "#1B2B4B" }}>{value}</div>
                    <div style={{ fontSize: 12.5, color: "#9AA9C3", marginTop: 3, fontWeight: 600 }}>{label}</div>
                  </div>
                ))}
              </div>
            );
          })()}

          {/* 운행일지 달력 */}
          <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, paddingLeft: 4 }}><span style={{ width: 6, height: 6, background: "#2D4C82", transform: "rotate(45deg)" }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "#9AA9C3", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>LOGBOOK</span><span style={{ fontSize: 15.5, fontWeight: 900, color: "#0F1A30" }}>운행일지</span></div>
          {(() => {
            const { y, m } = calendarMonth;
            const daysInMonth = new Date(y, m + 1, 0).getDate();
            const firstDay = new Date(y, m, 1).getDay();
            const checkinDates = new Set(allLogs.filter(l => (l.status || l.mainStatus) === "출근").map(l => { const t = l.timestamp?.toDate?.(); return t ? kstDateStr(t) : ""; }).filter(Boolean));
            const logsByDate = {};
            allLogs.forEach(l => { const t = l.timestamp?.toDate?.(); if (!t) return; const ds = kstDateStr(t); if (!logsByDate[ds]) logsByDate[ds] = []; logsByDate[ds].push(l); });
            const DAYS = ["일","월","화","수","목","금","토"];
            return (
              <div style={{ background: "white", borderRadius: 20, padding: "20px", marginBottom: 20, boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: "1px solid #E6EBF3" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <button onClick={() => setCalendarMonth(({y,m}) => m===0 ? {y:y-1,m:11} : {y,m:m-1})} style={{ background: "none", border: "1px solid #E6EBF3", borderRadius: 7, padding: "3px 8px", fontSize: 15.5, cursor: "pointer", color: "#3A4A66" }}>‹</button>
                    <span style={{ fontSize: 15.5, fontWeight: 700, color: "#1B2B4B", minWidth: 72, textAlign: "center" }}>{y}년 {m+1}월</span>
                    <button onClick={() => setCalendarMonth(({y,m}) => m===11 ? {y:y+1,m:0} : {y,m:m+1})} style={{ background: "none", border: "1px solid #E6EBF3", borderRadius: 7, padding: "3px 8px", fontSize: 15.5, cursor: "pointer", color: "#3A4A66" }}>›</button>
                  </div>
                  <span style={{ fontSize: 13.5, color: "#9AA9C3" }}>출근일 {checkinDates.size}일</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2, marginBottom: 8 }}>
                  {DAYS.map(d => <div key={d} style={{ textAlign: "center", fontSize: 13.5, fontWeight: 700, color: "#9AA9C3", padding: "4px 0" }}>{d}</div>)}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3 }}>
                  {Array(firstDay).fill(null).map((_,i) => <div key={`e${i}`} />)}
                  {Array.from({length: daysInMonth}, (_,i) => {
                    const day = i + 1;
                    const ds = `${y}-${String(m+1).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
                    const hasCheckin = checkinDates.has(ds);
                    const isToday = ds === todayStr;
                    return (
                      <button key={ds}
                        onClick={() => hasCheckin && setCalendarDayDetail({ dateStr: ds, logs: (logsByDate[ds] || []).sort((a,b)=>(a.timestamp?.toDate?.()?.getTime()||0)-(b.timestamp?.toDate?.()?.getTime()||0)) })}
                        style={{ aspectRatio: "1", borderRadius: 8, border: "none", background: hasCheckin ? "#1B2B4B" : isToday ? "#f0f4f8" : "transparent", color: hasCheckin ? "white" : isToday ? "#1B2B4B" : "#3A4A66", fontSize: 15.5, fontWeight: hasCheckin||isToday ? 700 : 400, cursor: hasCheckin ? "pointer" : "default", display: "flex", alignItems: "center", justifyContent: "center", outline: isToday && !hasCheckin ? "1.5px solid #1B2B4B" : "none" }}
                      >{day}</button>
                    );
                  })}
                </div>
                <div style={{ fontSize: 12.5, color: "#9AA9C3", marginTop: 10, textAlign: "center" }}>출근한 날짜를 탭하면 상세 기록을 볼 수 있습니다</div>
              </div>
            );
          })()}

          {/* 달력 날짜 상세 팝업 */}
          {calendarDayDetail && (
            <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 100030, display: "flex", alignItems: "flex-end", justifyContent: "center" }} onClick={() => { setCalendarDayDetail(null); setFixForm(null); }}>
              <div style={{ background: "white", borderRadius: "20px 20px 0 0", padding: "0 0 32px", width: "100%", maxWidth: 480, boxShadow: "0 -8px 32px rgba(0,0,0,0.2)", maxHeight: "min(80vh, calc(100dvh - 24px))", overflowY: "auto", overscrollBehavior: "contain" }} onClick={e => e.stopPropagation()}>
                <div style={{ background: "#1B2B4B", padding: "18px 20px 16px", borderRadius: "20px 20px 0 0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ color: "white", fontWeight: 800, fontSize: 17 }}>{calendarDayDetail.dateStr}</div>
                  <button onClick={() => setCalendarDayDetail(null)} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.5)", fontSize: 23, cursor: "pointer", lineHeight: 1 }}>×</button>
                </div>
                {(() => {
                  const logs = calendarDayDetail.logs;
                  const { checkIn, checkOut, tripCount, workMs, working } = calcDaySummary(calendarDayDetail.dateStr, logs, allLogs, todayStr);
                  const noOut = !!checkIn && !checkOut && calendarDayDetail.dateStr !== todayStr; // 지난 날인데 퇴근 기록 없음
                  return (
                    <div style={{ padding: "16px" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
                        {[["출근 시각", checkIn ? formatTime(checkIn) : "--"], ["퇴근 시각", checkOut ? formatTime(checkOut) : working ? "근무중" : noOut ? "기록 없음" : "--"], ["근무 시간", workMs >= 60_000 ? formatDuration(workMs) : "--"], ["운행 횟수", `${tripCount}회`]].map(([label, value]) => (
                          <div key={label} style={{ background: "#F5F8FD", borderRadius: 10, padding: "12px", textAlign: "center" }}>
                            <div style={{ fontSize: 18, fontWeight: 900, color: "#0F1A30", fontFamily: DRV_MONO }}>{value}</div>
                            <div style={{ fontSize: 12.5, color: "#9AA9C3", marginTop: 3, fontWeight: 600 }}>{label}</div>
                          </div>
                        ))}
                      </div>
                      {noOut && (() => {
                        // 🕘 퇴근 정정 요청 — 조용한 한 줄 + 글자 링크(2차 시안). 이미 보낸 요청이 있으면 그 상태만
                        const req = fixReqs.filter((r) => r.date === calendarDayDetail.dateStr).sort((a, b) => (b.requestedOutMs || 0) - (a.requestedOutMs || 0))[0];
                        const hm = (ms) => (ms ? new Date(Number(ms) + 9 * 3600e3).toISOString().slice(11, 16) : "");
                        const send = async () => {
                          if (!fixForm?.time || fixForm.busy) return;
                          const [h, m] = fixForm.time.split(":").map(Number);
                          const base = Date.parse(`${calendarDayDetail.dateStr}T00:00:00+09:00`);
                          let ms = base + (h * 60 + m) * 60000;
                          if (ms <= checkIn.getTime()) ms += 86400000; // 출근보다 이르면 다음 날 새벽 퇴근
                          if (ms - checkIn.getTime() > 20 * 3600e3) { showToast("출근부터 20시간 안의 시각을 넣어 주세요"); return; }
                          setFixForm((f) => ({ ...f, busy: true }));
                          try {
                            await addDoc(collection(db, "location_change_requests"), { kind: "checkoutFix", uid, driverName: driver?.name || "", carNo: driver?.carNo || "", companyName: driver?.companyName || "", date: calendarDayDetail.dateStr, checkInMs: checkIn.getTime(), requestedOutMs: ms, memo: String(fixForm.memo || "").slice(0, 80), status: "pending", requestedAt: serverTimestamp() });
                            setFixForm(null); showToast("정정 요청을 보냈어요 · 운송사가 확인하면 반영돼요");
                          } catch { setFixForm((f) => ({ ...f, busy: false })); showToast("보내지 못했어요. 잠시 뒤 다시 눌러 주세요"); }
                        };
                        return (
                          <div style={{ marginBottom: 14, padding: "11px 2px", borderTop: "1px solid #EEF2F8", borderBottom: "1px solid #EEF2F8" }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 13.5 }}>
                              <span style={{ color: "#8A97B0", display: "flex", alignItems: "center", gap: 6 }}><i style={{ width: 6, height: 6, borderRadius: 3, background: "#E0B84C", display: "inline-block" }} />{req ? (req.status === "approved" ? `퇴근 ${hm(req.requestedOutMs)}로 반영됐어요` : req.status === "rejected" ? "정정 요청이 반려됐어요" : `퇴근 ${hm(req.requestedOutMs)} 정정 요청 · 확인 중`) : "퇴근 기록이 없어 근무 시간은 마지막 기록까지만 셌어요"}</span>
                              {(!req || req.status === "rejected") && !fixForm && <button type="button" onClick={() => setFixForm({ time: "", memo: "" })} style={{ flexShrink: 0, border: 0, background: "none", padding: 0, color: "#4B6CD0", fontWeight: 800, fontSize: 13.5, cursor: "pointer", fontFamily: "inherit" }}>정정 요청 ›</button>}
                            </div>
                            {fixForm && (
                              <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center" }}>
                                <input type="time" value={fixForm.time} onChange={(e) => setFixForm((f) => ({ ...f, time: e.target.value }))} aria-label="실제 퇴근 시각" style={{ width: 118, height: 42, borderRadius: 10, border: "1px solid #DCE3EE", padding: "0 10px", fontSize: 16, fontFamily: "inherit" }} />
                                <input value={fixForm.memo} onChange={(e) => setFixForm((f) => ({ ...f, memo: e.target.value }))} placeholder="메모(선택)" maxLength={80} style={{ flex: 1, minWidth: 0, height: 42, borderRadius: 10, border: "1px solid #DCE3EE", padding: "0 10px", fontSize: 15, fontFamily: "inherit" }} />
                                <button type="button" onClick={send} disabled={!fixForm.time || fixForm.busy} style={{ height: 42, padding: "0 14px", borderRadius: 10, border: 0, background: fixForm.time ? "#1B2B4B" : "#9AA9C3", color: "#fff", fontWeight: 800, fontSize: 15, cursor: "pointer", fontFamily: "inherit" }}>{fixForm.busy ? "…" : "보내기"}</button>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "#9AA9C3", marginBottom: 10, letterSpacing: "0.05em" }}>상태 기록</div>
                      {logs.map((log, i) => { const t = log.timestamp?.toDate?.(); const cfg = STATUS_CONFIG[log.status] || STATUS_CONFIG["대기"]; return (
                        <div key={log.id || i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: i<logs.length-1 ? "1px solid #EEF2F8" : "none" }}>
                          <div style={{ width: 8, height: 8, borderRadius: "50%", background: cfg.color, flexShrink: 0 }} />
                          <div style={{ flex: 1, fontSize: 15.5, fontWeight: 700, color: "#1B2B4B" }}>{log.status}</div>
                          <div style={{ fontSize: 14.5, color: "#9AA9C3" }}>{t ? formatTime(t) : "--"}</div>
                        </div>
                      ); })}
                      {(() => {
                        const dayPhotos = todayPhotos.filter(p => p.logDate === calendarDayDetail.dateStr);
                        if (!dayPhotos.length) return null;
                        return (
                          <div style={{ marginTop: 14 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 700, color: "#9AA9C3", marginBottom: 10, letterSpacing: "0.05em" }}>첨부 사진</div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                              {dayPhotos.map(p => (
                                <div key={p.id} style={{ borderRadius: 10, overflow: "hidden", border: "1px solid #E6EBF3" }}>
                                  <img src={p.imageBase64} alt={p.actionType} style={{ width: "100%", aspectRatio: "4/3", objectFit: "cover" }} />
                                  <div style={{ padding: "6px 8px", fontSize: 13.5, fontWeight: 700, color: "#1B2B4B", background: "#F5F8FD" }}>{p.actionType}</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* 앱 정보 & 로그아웃 */}
          <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8, paddingLeft: 4 }}><span style={{ width: 6, height: 6, background: "#2D4C82", transform: "rotate(45deg)" }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "#9AA9C3", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>APP</span><span style={{ fontSize: 15.5, fontWeight: 900, color: "#0F1A30" }}>앱 정보</span></div>
          <div style={{ background: "white", borderRadius: 20, boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: "1px solid #E6EBF3", overflow: "hidden", marginBottom: 20 }}>
            {[
              ["앱 이름", "LogisWeb 기사 앱"],
              ["회사", driver.companyName || "-"],
            ].map(([label, value], i, arr) => (
              <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "13px 16px", borderBottom: i < arr.length - 1 ? "1px solid #EEF2F8" : "none" }}>
                <span style={{ fontSize: 15.5, color: "#5B6B85", fontWeight: 600 }}>{label}</span>
                <span style={{ fontSize: 15.5, color: "#3A4A66", fontWeight: 600 }}>{value}</span>
              </div>
            ))}
          </div>

          <div style={{ background: "#EEF3FB", borderRadius: 20, padding: "16px 20px", marginBottom: 16, border: "1px solid #DCE3EF" }}>
            <div style={{ fontSize: 14.5, color: "#5B6B85", marginBottom: 10 }}>문제가 발생했을 때 로그아웃 후 재로그인하세요.</div>
            <button onClick={handleLogout} style={{ width: "100%", padding: "16px", borderRadius: 16, border: "1.5px solid #C9D2E0", background: "white", color: "#0F1A30", fontSize: 16.5, fontWeight: 700, cursor: "pointer" }}>
              로그아웃
            </button>
          </div>
        </div>
      )}

      {/* ─── 탭: 로그 ─── */}
      {activeTab === "logs" && (
        <div style={{ padding: "16px" }}>

          {/* 날짜 조회 */}
          <div style={{ background: "#fff", borderRadius: 22, padding: "18px", boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: "1px solid #E6EBF3", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 12, paddingLeft: 4 }}><span style={{ width: 6, height: 6, background: "#2D4C82", transform: "rotate(45deg)" }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "#9AA9C3", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>PERIOD</span><span style={{ fontSize: 15.5, fontWeight: 900, color: "#0F1A30" }}>날짜 조회</span></div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <CustomDatePicker showIcon
                value={logFrom}
                max={todayStr}
                onChange={e => setLogFrom(e.target.value)}
                style={{ flex: 1, minWidth: 120, padding: "9px 10px", border: "1px solid #E6EBF3", borderRadius: 10, fontSize: 16.5, color: "#1B2B4B", background: "#F5F8FD", outline: "none" }}
              />
              <span style={{ fontSize: 15.5, color: "#9AA9C3", flexShrink: 0 }}>~</span>
              <CustomDatePicker showIcon
                value={logTo}
                max={todayStr}
                onChange={e => setLogTo(e.target.value)}
                style={{ flex: 1, minWidth: 120, padding: "9px 10px", border: "1px solid #E6EBF3", borderRadius: 10, fontSize: 16.5, color: "#1B2B4B", background: "#F5F8FD", outline: "none" }}
              />
              <button
                onClick={() => setAppliedRange({ from: logFrom, to: logTo })}
                style={{ padding: "9px 18px", borderRadius: 10, border: "none", background: "#1B2B4B", color: "white", fontSize: 15.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}
              >
                조회
              </button>
            </div>
          </div>

          {/* 근무 요약 */}
          <div style={{ background: "#fff", borderRadius: 22, padding: "18px", boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: "1px solid #E6EBF3", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 15.5, fontWeight: 900, color: "#0F1A30", marginBottom: 14 }}>
              <span style={{ width: 6, height: 6, background: "#2D4C82", transform: "rotate(45deg)", flexShrink: 0 }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "#9AA9C3", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>SUMMARY</span>근무 요약 {appliedRange.from === appliedRange.to ? `(${appliedRange.from})` : `(${appliedRange.from} ~ ${appliedRange.to})`}
            </div>
            {[
              ["출근 시각", rangeSummary.checkInTime ? formatTime(rangeSummary.checkInTime) : "--"],
              ["총 근무시간", rangeSummary.workMs > 0 ? formatDuration(rangeSummary.workMs) : "--"],
              ["총 이동거리", appliedRange.from === todayStr && appliedRange.to === todayStr ? `${(driver.totalDistance || 0).toFixed(2)} km` : "--"],
              ["운행 횟수", `${rangeSummary.tripCount}회`],
            ].map(([label, value]) => (
              <div key={label} style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid #EEF2F8" }}>
                <span style={{ fontSize: 15.5, color: "#5B6B85", fontWeight: 600 }}>{label}</span>
                <span style={{ fontSize: 16.5, color: "#1B2B4B", fontWeight: 800 }}>{value}</span>
              </div>
            ))}
          </div>

          {/* ⭐ 사용자 요청 — 운행일지(증빙서류): 운송완료한 오더만, 언제 어떤 오더를
              누구(배차담당자)에게 받아 운송했는지 + 서류(사진) 업로드 여부를 한눈에
              보여준다. 위 날짜조회(appliedRange)와 같은 기간을 쓴다(기본값이 이미
              오늘이라 "항상 당일 기준" 요건을 그대로 만족). 5건씩 페이지네이션. */}
          {isFleetDriver && (() => {
            // ⭐ 버그수정 — 관리자가 삭제(=소프트 취소: 배차상태 "배차취소")한 오더는
            // 차량번호/기사확인상태가 그대로 남아 운행일지에 계속 보였다. 취소된 오더는 뺀다.
            const isDeleted = (o) => o.배차상태 === "배차취소" || o.상태 === "취소";
            const liveCompleted = myOrders.filter(o => o.기사확인상태 === "완료" && !isDeleted(o));
            // ⭐ 관리자가 완료된 오더를 삭제/기사취소하면 driver_completed_archive에
            // 스냅샷이 남는다. 원본 오더가 아직(어떤 이유로든) 살아있으면 중복 표시를
            // 피하려고 originalOrderId가 liveCompleted에 이미 있는 건 건너뛴다.
            // 예전에 "오더삭제"로 남겨진 스냅샷도 이제는 표시하지 않는다(기사취소 스냅샷만 유지).
            // ⭐ 수락 이후 결과는 모두 기록: 운송완료 / 배차취소(기사만 빠짐) / 오더취소(오더 삭제)
            const archivedForLog = archivedCompleted
              .filter(a => !liveCompleted.some(o => o._id === a.originalOrderId))
              .map(a => ({
                ...a,
                _id: a.originalOrderId,
                __archiveKey: a.id,
                __archived: true,
                archivedReason: a.archivedReason,
                거래처명: a.거래처명 || "",
                상차지명: a.상차지명 || "",
                하차지명: a.하차지명 || "",
                상차일: a.상차일 || "",
                하차일: a.하차일 || "",
                상차시간: a.상차시간 || "",
                하차시간: a.하차시간 || "",
                화물내용: a.화물내용 || "",
                차량톤수: a.차량톤수 || "",
                기사운임: a.기사운임 || "",
                기사완료일시: a.기사완료일시 || null,
                상차지주소: a.상차지주소 || "", 하차지주소: a.하차지주소 || "",
                차량종류: a.차량종류 || "", 지급방식: a.지급방식 || "",
                상차완료일시: a.상차완료일시 || null, 기사확인일시: a.기사확인일시 || null,
                등록자명: a.등록자명 || "", createdByName: a.createdByName || "",
              }));
            const completedOrders = [...liveCompleted, ...archivedForLog]
              .filter(o => { const d = o.상차일 || ""; return d >= appliedRange.from && d <= appliedRange.to; })
              .sort((a, b) => ((b.기사완료일시 || b.archivedAt)?.seconds || 0) - ((a.기사완료일시 || a.archivedAt)?.seconds || 0));
            const PAGE_SIZE = 5;
            const totalPages = Math.max(1, Math.ceil(completedOrders.length / PAGE_SIZE));
            const page = Math.min(logbookPage, totalPages - 1);
            const paged = completedOrders.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
            const fareSum = completedOrders.filter(o => orderResultOf(o).label === "운송완료").reduce((s, o) => s + (Number(String(o.기사운임 || 0).replace(/[^\d-]/g, "")) || 0), 0);
            const doneCount = completedOrders.filter(o => orderResultOf(o).label === "운송완료").length;
            const hasDocs = (orderId) => {
              const has = (t) => allPhotoLogs.some(p => p.orderId === orderId && p.actionType === t);
              return { load: has("상차완료"), drop: has("하차완료") };
            };
            const saveAsImage = async () => {
              if (!logbookRef.current || logbookSaving) return;
              setLogbookSaving(true);
              try {
                const canvas = await html2canvas(logbookRef.current, { backgroundColor: "#ffffff", scale: 2 });
                // ⭐ 2026-11-02 점검 — APK에서도 저장되도록 공용 저장 함수 사용(네이티브/모바일 공유/PC 다운로드)
                await saveCanvasImage(canvas, `운행일지_${driver.carNo || ""}_${appliedRange.from}${appliedRange.from !== appliedRange.to ? `~${appliedRange.to}` : ""}.png`, showToast);
              } catch (e) {
                showToast("이미지 저장에 실패했습니다");
              } finally {
                setLogbookSaving(false);
              }
            };
            return (
              <div ref={logbookRef} style={{ background: "#fff", borderRadius: 22, padding: "18px", boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: "1px solid #E6EBF3", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: "#3A4A66", display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                    <span style={{ width: 6, height: 6, background: "#2D4C82", transform: "rotate(45deg)", flexShrink: 0 }} /><span style={{ fontSize: 12.5, fontWeight: 800, color: "#9AA9C3", letterSpacing: "0.22em", fontFamily: DRV_MONO }}>LOGBOOK</span>운행일지 · 운송완료 {doneCount}건{completedOrders.length > doneCount ? ` · 취소 ${completedOrders.length - doneCount}건` : ""} · 기사운임 합계 {fareSum.toLocaleString()}원
                  </div>
                  <button onClick={saveAsImage} disabled={logbookSaving || !completedOrders.length}
                    style={{ whiteSpace: "nowrap", flexShrink: 0,  fontSize: 13.5, fontWeight: 700, color: "#1B2B4B", background: "#eef1f6", border: "none", borderRadius: 8, padding: "5px 10px", cursor: completedOrders.length ? "pointer" : "not-allowed" }}>
                    {logbookSaving ? "저장중..." : "이미지로 저장"}
                  </button>
                </div>
                {completedOrders.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "24px 0", fontSize: 15.5, color: "#C9D2E0" }}>해당 기간에 운송완료한 내역이 없습니다</div>
                ) : (
                  <>
                    {/* ⭐ 2026-11-08 리디자인 — PC형 표(가로 스크롤) → 모바일 카드. 카드를 한 번 누르면 상세 */}
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {paged.map((o, i) => {
                        const t = (o.기사완료일시 || o.archivedAt)?.toDate?.();
                        const docs = hasDocs(o._id);
                        const res = orderResultOf(o);
                        const fare = Number(String(o.기사운임 || 0).replace(/[^\d-]/g, "")) || 0;
                        const chip = (ok, label) => (
                          <span style={{ fontSize: 14, fontWeight: 800, padding: "4px 10px", borderRadius: 999, background: ok ? "#E8F0FF" : "#F3F5F9", color: ok ? "#1B3A7A" : "#8A97AD", border: `1px solid ${ok ? "#C9D8F5" : "#E6EBF3"}` }}>{label} {ok ? "✓" : "✗"}</span>
                        );
                        return (
                          <button type="button" key={o.__archiveKey || o._id || i} onClick={() => setLogDetail(o)} className="kpd-press"
                            style={{ textAlign: "left", width: "100%", background: "#fff", border: "1px solid #E6EBF3", borderRadius: 18, padding: "14px 16px", cursor: "pointer", boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 6px 18px rgba(15,26,48,.05)" }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                              <span style={{ fontSize: 14.5, fontWeight: 700, color: "#5B6B85" }}>{o.상차일 || "-"}{t ? ` · ${formatTime(t)}` : ""}</span>
                              <span style={{ fontSize: 14.5, fontWeight: 900, color: res.color, whiteSpace: "nowrap" }}>{res.label}</span>
                            </div>
                            <div style={{ fontSize: 18, fontWeight: 900, color: "#0F1A30", marginTop: 6, wordBreak: "break-word", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              {o.거래처명 || "-"}<RotTag o={o} style={{ fontSize: 12.5, padding: "1px 6px" }} />
                            </div>
                            <div style={{ fontSize: 16, fontWeight: 700, color: "#1B2B4B", marginTop: 4, wordBreak: "break-word" }}>{o.상차지명 || "-"} <span style={{ color: "#8FA3C8" }}>→</span> {o.하차지명 || "-"}</div>
                            {[o.차량톤수, o.화물내용].filter(Boolean).length > 0 && <div style={{ fontSize: 14.5, color: "#5B6B85", marginTop: 3 }}>{[o.차량톤수, o.화물내용].filter(Boolean).join(" · ")}</div>}
                            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                              {chip(docs.load, "상차")}{chip(docs.drop, "하차")}
                              <span style={{ marginLeft: "auto", fontSize: 18, fontWeight: 900, color: "#0B1428", fontVariantNumeric: "tabular-nums" }}>{fare ? `${fare.toLocaleString()}원` : "-"}</span>
                            </div>
                            <div style={{ fontSize: 13.5, color: "#8A97AD", marginTop: 6 }}>배차담당 {orderCreatorLabel(o)} · 눌러서 상세보기</div>
                          </button>
                        );
                      })}
                    </div>
                    {totalPages > 1 && (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, marginTop: 12 }}>
                        <button onClick={() => setLogbookPage(p => Math.max(0, p - 1))} disabled={page === 0}
                          style={{ fontSize: 14.5, fontWeight: 700, color: page === 0 ? "#C9D2E0" : "#1B2B4B", background: "none", border: "none", cursor: page === 0 ? "not-allowed" : "pointer" }}>← 이전</button>
                        <span style={{ fontSize: 14.5, color: "#9AA9C3" }}>{page + 1} / {totalPages}</span>
                        <button onClick={() => setLogbookPage(p => Math.min(totalPages - 1, p + 1))} disabled={page === totalPages - 1}
                          style={{ fontSize: 14.5, fontWeight: 700, color: page === totalPages - 1 ? "#C9D2E0" : "#1B2B4B", background: "none", border: "none", cursor: page === totalPages - 1 ? "not-allowed" : "pointer" }}>다음 →</button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })()}

          {/* ⭐ 운행일지 상세 팝업 — 운행일지 표에서 오더를 더블클릭 */}
          {logDetail && (() => {
            const o = logDetail;
            const t = o.기사완료일시?.toDate?.();
            const loadT = o.상차완료일시?.toDate?.();
            const acceptT = o.기사확인일시?.toDate?.();
            const fmtDT = (d) => d ? `${d.getMonth() + 1}/${d.getDate()} ${formatTime(d)}` : "-";
            const fare = Number(String(o.기사운임 || 0).replace(/[^\d-]/g, "")) || 0;
            const docs = { load: allPhotoLogs.some(p => p.orderId === o._id && p.actionType === "상차완료"), drop: allPhotoLogs.some(p => p.orderId === o._id && p.actionType === "하차완료") };
            const Row = ({ k, v, strong }) => (
              <div style={{ display: "flex", gap: 10, padding: "8px 0", borderBottom: "1px solid #EEF2F8" }}>
                <div style={{ width: 86, flexShrink: 0, fontSize: 15.5, fontWeight: 700, color: "#5B6B85" }}>{k}</div>
                <div style={{ flex: 1, fontSize: 16.5, fontWeight: strong ? 900 : 700, color: "#0F1A30", wordBreak: "break-word" }}>{v || "-"}</div>
              </div>
            );
            const Sec = ({ title, children }) => (
              <div style={{ marginTop: 12 }}>
                <div style={{ fontSize: 14.5, fontWeight: 900, color: "#1B2B4B", marginBottom: 2 }}>{title}</div>
                {children}
              </div>
            );
            const save = async () => {
              if (!logDetailRef.current) return;
              try {
                const canvas = await html2canvas(logDetailRef.current, { backgroundColor: "#ffffff", scale: 2 });
                // ⭐ 2026-11-02 점검 — APK에서도 저장되도록 공용 저장 함수 사용(네이티브/모바일 공유/PC 다운로드)
                await saveCanvasImage(canvas, `운행일지_${driver.carNo || ""}_${o.상차일 || ""}_${o.상차지명 || ""}.png`, showToast);
              } catch (_) { showToast("이미지 저장에 실패했습니다"); }
            };
            return (
              <div onClick={() => setLogDetail(null)} style={{ position: "fixed", inset: 0, zIndex: 100040, background: "rgba(15,23,42,.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
                <div onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth: 440, maxHeight: "min(88vh, calc(100dvh - 32px))", overflowY: "auto", overscrollBehavior: "contain", background: "#fff", borderRadius: 20 }}>
                  <div ref={logDetailRef} style={{ padding: "18px 18px 8px", background: "#fff" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <div style={{ fontSize: 19, fontWeight: 900, color: "#0F1A30" }}>운행일지</div>
                      <div style={{ fontSize: 16.5, fontWeight: 900, color: orderResultOf(o).color }}>{orderResultOf(o).label}</div>
                    </div>
                    <div style={{ fontSize: 15.5, fontWeight: 700, color: "#5B6B85", marginTop: 2 }}>{driver.name || ""} · {driver.carNo || ""}</div>
                    <Sec title="오더">
                      <Row k="거래처" v={o.거래처명} strong />
                      <Row k="운행일" v={o.상차일 && o.하차일 && o.하차일 !== o.상차일 ? `${o.상차일} ~ ${o.하차일}` : o.상차일} />
                      <Row k="배차담당자" v={orderCreatorLabel(o)} />
                    </Sec>
                    <Sec title="상차">
                      <Row k="상차지" v={o.상차지명} strong />
                      <Row k="주소" v={o.상차지주소} />
                      <Row k="담당자" v={[o.상차지담당자, o.상차지담당자번호].filter(Boolean).join(" ")} />
                      <Row k="상차시간" v={`${o.상차일 || ""} ${o.상차시간 || "즉시"}`} />
                      <Row k="상차완료" v={fmtDT(loadT)} />
                    </Sec>
                    <Sec title="하차">
                      <Row k="하차지" v={o.하차지명} strong />
                      <Row k="주소" v={o.하차지주소} />
                      <Row k="담당자" v={[o.하차지담당자, o.하차지담당자번호].filter(Boolean).join(" ")} />
                      <Row k="하차시간" v={`${o.하차일 || o.상차일 || ""} ${o.하차시간 || "즉시"}`} />
                      <Row k={orderResultOf(o).label === "운송완료" ? "운송완료" : "취소시각"} v={fmtDT(t || o.archivedAt?.toDate?.())} />
                    </Sec>
                    <Sec title="화물 · 운임">
                      <Row k="차량·톤수" v={[o.차량종류, o.차량톤수].filter(Boolean).join(" · ")} />
                      <Row k="화물내용" v={o.화물내용} />
                      {rotationLabel(o) && <Row k="회전" v={rotationLabel(o)} />}
                      <Row k="기사운임" v={fare ? `${fare.toLocaleString()}원` : "-"} strong />
                      <Row k="지급방식" v={o.지급방식} />
                    </Sec>
                    <Sec title="기록">
                      <Row k="오더수락" v={fmtDT(acceptT)} />
                      <Row k="서류" v={`상차 ${docs.load ? "✓ 전송" : "✗ 미전송"} · 하차 ${docs.drop ? "✓ 전송" : "✗ 미전송"}`} />
                      {o.전달사항 && <Row k="전달사항" v={o.전달사항} />}
                    </Sec>
                  </div>
                  <div style={{ display: "flex", gap: 8, padding: "10px 18px 18px" }}>
                    <button onClick={save} style={{ flex: 1, padding: "16px", borderRadius: 16, border: "1.5px solid #1B2B4B", background: "#fff", color: "#1B2B4B", fontWeight: 800, fontSize: 16.5 }}>이미지로 저장</button>
                    <button onClick={() => setLogDetail(null)} style={{ flex: 1, padding: "16px", borderRadius: 16, border: "none", background: "#1B2B4B", color: "#fff", fontWeight: 800, fontSize: 16.5 }}>닫기</button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 전체 상태 기록 */}
          <div style={{ background: "#fff", borderRadius: 22, padding: "18px", boxShadow: "0 1px 2px rgba(15,26,48,.04), 0 10px 28px rgba(15,26,48,.06)", border: "1px solid #E6EBF3" }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: "#9AA9C3", marginBottom: 12, letterSpacing: "0.05em" }}>전체 상태 기록 ({rangeLogs.length}건)</div>
            {rangeLogs.length === 0 ? (
              <div style={{ textAlign: "center", padding: "24px 0", fontSize: 15.5, color: "#C9D2E0" }}>해당 기간의 기록이 없습니다</div>
            ) : (
              <div>
                {[...rangeLogs].reverse().map((log, i) => {
                  const t = log.timestamp?.toDate?.();
                  const cfg = STATUS_CONFIG[log.status] || STATUS_CONFIG["대기"];
                  const isNewDay = i > 0 && (() => {
                    const prev = rangeLogs[rangeLogs.length - i]?.timestamp?.toDate?.();
                    return prev && t && prev.toDateString() !== t.toDateString();
                  })();
                  return (
                    <React.Fragment key={log.id}>
                      {isNewDay && (
                        <div style={{ fontSize: 13.5, fontWeight: 700, color: "#9AA9C3", padding: "8px 0 4px", borderTop: "1px solid #f0f2f5", marginTop: 4 }}>
                          {t ? `${t.getMonth()+1}/${t.getDate()}` : ""}
                        </div>
                      )}
                      <div style={{
                        display: "flex", alignItems: "center", gap: 12,
                        padding: "10px 0",
                        borderBottom: i < rangeLogs.length - 1 ? "1px solid #EEF2F8" : "none",
                      }}>
                        <div style={{ width: 8, height: 8, borderRadius: "50%", background: cfg.color, flexShrink: 0 }} />
                        <div style={{ flex: 1, fontSize: 15.5, fontWeight: 700, color: "#1B2B4B" }}>{log.status}</div>
                        <div style={{ fontSize: 14.5, color: "#9AA9C3" }}>
                          {t ? (appliedRange.from !== appliedRange.to
                            ? `${t.getMonth()+1}/${t.getDate()} ${formatTime(t)}`
                            : formatTime(t)
                          ) : "--"}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── 사진 업로드 모달 ─── */}
      {photoModal && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.55)", zIndex:100040, display:"flex", alignItems:"flex-end", justifyContent:"center" }}>
          <div style={{ background:"white", borderRadius:"20px 20px 0 0", width:"100%", maxWidth:480, boxShadow:"0 -8px 32px rgba(0,0,0,0.25)", paddingBottom:"max(24px, env(safe-area-inset-bottom))", maxHeight:"calc(100dvh - 12px)", overflowY:"auto", overscrollBehavior:"contain" }}>
            <div style={{ background:"#1B2B4B", padding:"18px 20px 16px", borderRadius:"20px 20px 0 0", display:"flex", alignItems:"center", justifyContent:"space-between" }}>
              <div>
                <div style={{ color:"white", fontWeight:800, fontSize:17 }}>{photoModal.actionLabel}</div>
                <div style={{ color:"rgba(255,255,255,0.6)", fontSize:14.5, marginTop:2 }}>사진을 업로드해야 다음 단계로 이동합니다</div>
              </div>
            </div>
            <div style={{ padding:"20px 20px 0" }}>
              <div style={{ fontSize:15.5, color:"#3A4A66", lineHeight:1.6, marginBottom:20 }}>
                {photoModal.nextStatus === "운송중" ? "상차가 완료된 상태를 사진으로 남겨주세요." : "하차가 완료된 상태를 사진으로 남겨주세요."}<br />
                <span style={{ fontSize:14.5, color:"#9AA9C3" }}>관리자가 실시간으로 확인할 수 있습니다.</span>
              </div>
              <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                {/* 카메라 직접 촬영 */}
                <label style={{ display:"block", width:"100%", padding:"15px", borderRadius:14, background:"#1B2B4B", color:"white", fontSize:17, fontWeight:700, textAlign:"center", cursor: photoUploading ? "not-allowed" : "pointer", opacity: photoUploading ? 0.6 : 1, boxShadow:"0 4px 16px rgba(27,43,75,0.25)" }}>
                  {photoUploading ? "업로드 중..." : "카메라로 촬영"}
                  <input type="file" accept="image/*" style={{ display:"none" }} disabled={photoUploading}
                    onChange={e => { const f = e.target.files?.[0]; if (f) handlePhotoUpload(f); e.target.value=""; }} />
                </label>
                {/* 앨범 선택 */}
                <label style={{ display:"block", width:"100%", padding:"13px", borderRadius:14, background:"white", color:"#1B2B4B", fontSize:17, fontWeight:700, textAlign:"center", cursor: photoUploading ? "not-allowed" : "pointer", border:"1.5px solid #1B2B4B" }}>
                  앨범에서 선택
                  <input type="file" accept="image/*" style={{ display:"none" }} disabled={photoUploading}
                    onChange={e => { const f = e.target.files?.[0]; if (f) handlePhotoUpload(f); e.target.value=""; }} />
                </label>
                {/* 건너뛰기 (경고 포함) */}
                <button
                  onClick={async () => {
                    if ((await kpConfirm("사진을 업로드하지 않으면 기록이 남지 않습니다.\n정말 건너뛰시겠습니까?"))) {
                      updateStatus(photoModal.nextStatus);
                      setPhotoModal(null);
                    }
                  }}
                  disabled={photoUploading}
                  style={{ width:"100%", padding:"12px", borderRadius:14, border:"1.5px solid #E1E7F0", background:"white", color:"#9AA9C3", fontSize:16.5, fontWeight:600, cursor: photoUploading ? "not-allowed" : "pointer" }}
                >
                  사진 없이 건너뛰기
                </button>
              </div>
            </div>
            <div style={{ padding:"16px 20px 0" }}>
              <div style={{ padding:"10px 14px", borderRadius:10, background:"#F5F8FD", border:"1px solid #DCE3EF" }}>
                <div style={{ fontSize:14.5, color:"#1B2B4B", fontWeight:600 }}>⚠ 사진 없이 건너뛰면 해당 시점 사진 기록이 남지 않습니다.</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── 긴급 SOS 모달 ─── */}
      {emergencyModal && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", zIndex: 99999, display: "flex", alignItems: "flex-end", justifyContent: "center" }}
          onClick={() => setEmergencyModal(false)}>
          <div style={{ background: "white", borderRadius: "24px 24px 0 0", width: "100%", maxWidth: 480, paddingBottom: "max(24px, env(safe-area-inset-bottom))", boxShadow: "0 -8px 40px rgba(0,0,0,0.3)" }}
            onClick={e => e.stopPropagation()}>
            {/* 헤더 */}
            <div style={{ background: "#0F1A30", padding: "20px 22px 18px", borderRadius: "24px 24px 0 0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{ width: 42, height: 42, borderRadius: "50%", background: "rgba(255,255,255,0.2)", display: "flex", alignItems: "center", justifyContent: "center", animation: "fmBlink 0.8s ease-in-out infinite" }}>
                  <svg width="22" height="22" fill="white" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"/></svg>
                </div>
                <div>
                  <div style={{ color: "white", fontWeight: 900, fontSize: 19 }}>긴급 상황</div>
                  <div style={{ color: "rgba(255,255,255,0.75)", fontSize: 14.5, marginTop: 2 }}>아래 버튼을 눌러 즉시 연결하세요</div>
                </div>
              </div>
              <button onClick={() => setEmergencyModal(false)} style={{ background: "rgba(255,255,255,0.2)", border: "none", borderRadius: 8, color: "white", fontSize: 21, width: 34, height: 34, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
            </div>

            {/* 즉시 전화 버튼 */}
            <div style={{ padding: "18px 20px 0" }}>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: "#9AA9C3", marginBottom: 10, letterSpacing: "0.05em" }}>즉시 전화 연결</div>
              {/* ⭐ 2026-11-05 누구에게 전화가 가는지 크게 보여준다 */}
              {emergencyContact ? (
                <a href={`tel:${String(emergencyContact.phone).replace(/[^0-9]/g, "")}`} style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderRadius: 20, background: "linear-gradient(135deg,#0F1A30,#1B2B4B 55%,#2D4C82)", color: "#fff", textDecoration: "none", marginBottom: 12, boxShadow: "0 8px 20px rgba(27,43,75,0.3)" }}>
                  <span style={{ width: 46, height: 46, borderRadius: "50%", background: "rgba(255,255,255,0.15)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <svg width="22" height="22" fill="none" stroke="white" strokeWidth="2" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 8.63a19.79 19.79 0 01-3.07-8.7A2 2 0 012 0h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.91 7.91a16 16 0 006.13 6.13l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/></svg>
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 17, color: "#8FB0F0", fontWeight: 800 }}>{emergencyContact.label}에게 전화</span>
                    <span style={{ display: "block", fontSize: 21, fontWeight: 900, marginTop: 2 }}>{emergencyContact.name}</span>
                    <span style={{ display: "block", fontSize: 18, fontWeight: 700, color: "rgba(255,255,255,0.85)", marginTop: 1 }}>{formatPhone(emergencyContact.phone)}</span>
                  </span>
                </a>
              ) : (
                <div style={{ fontSize: 17, color: "#5B6B85", background: "#F5F8FD", borderRadius: 14, padding: "12px 14px", marginBottom: 12 }}>담당자·회사 연락처가 아직 등록되지 않았습니다. 회사에 알려 주세요.</div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: emergencyContact ? "1fr 1fr 1fr" : "1fr 1fr", gap: 10, marginBottom: 16 }}>
                {[
                  { label: "119", sub: "화재·구급", tel: "119", color: "#0F1A30", bg: "#EEF3FB" },
                  { label: "112", sub: "경찰 신고", tel: "112", color: "#4B6CB7", bg: "#EEF3FB" },
                  // ⭐ 2026-11-05 예전엔 모든 회사가 고정 번호(1533-2525)로 걸렸다 → 이 차량 담당자(기사관리) → 없으면 회사 대표 연락처
                  ...(emergencyContact ? [{ label: emergencyContact.kind === "manager" ? "담당자" : "회사", sub: formatPhone(emergencyContact.phone), tel: String(emergencyContact.phone).replace(/[^0-9]/g, ""), color: "#1B2B4B", bg: "#EEF3FB" }] : []),
                ].map(({ label, sub, tel, color, bg }) => (
                  <a key={label} href={`tel:${tel}`} style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "16px 8px", borderRadius: 16, background: bg, border: `1.5px solid ${color}30`, textDecoration: "none", cursor: "pointer" }}>
                    <div style={{ width: 40, height: 40, borderRadius: "50%", background: color, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 8 }}>
                      <svg width="18" height="18" fill="none" stroke="white" strokeWidth="2" viewBox="0 0 24 24"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 8.63a19.79 19.79 0 01-3.07-8.7A2 2 0 012 0h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.91 7.91a16 16 0 006.13 6.13l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/></svg>
                    </div>
                    <div style={{ fontSize: 17, fontWeight: 900, color }}>{label}</div>
                    <div style={{ fontSize: 12.5, color: "#9AA9C3", marginTop: 2 }}>{sub}</div>
                  </a>
                ))}
              </div>

              {/* 관리자 긴급 알림 전송 */}
              <button
                onClick={async () => { await handleSendEmergency(); }}
                disabled={emergencySent}
                style={{ width: "100%", padding: "15px", borderRadius: 16, border: "none", background: emergencySent ? "#EEF2F8" : "linear-gradient(135deg, #0F1A30 0%, #0F1A30 100%)", color: emergencySent ? "#9AA9C3" : "white", fontSize: 17, fontWeight: 800, cursor: emergencySent ? "default" : "pointer", boxShadow: emergencySent ? "none" : "0 4px 16px rgba(15,26,48,0.35)", marginBottom: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
              >
                <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path d="M22 2L11 13"/><path d="M22 2L15 22l-4-9-9-4 20-7z"/></svg>
                {emergencySent ? "관리자에게 알림 전송됨 ✓" : "관리자에게 긴급 알림 전송"}
              </button>
              {pos && (
                <div style={{ fontSize: 13.5, color: "#9AA9C3", textAlign: "center", marginBottom: 6 }}>
                  현재 위치 ({pos.lat.toFixed(4)}, {pos.lng.toFixed(4)})가 함께 전송됩니다
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      </div>
      {/* ─── 하단 탭 바 ─── */}
      {/* ⭐ 2026-11-08 리디자인 — 화면 아래에 떠 있는 유리 독(dock), 글씨·아이콘 크게 */}
      <div style={{
        position: "relative", flexShrink: 0, zIndex: 200,
        padding: "8px 10px max(14px, calc(6px + env(safe-area-inset-bottom, 0px)))",
        background: drvDark ? "linear-gradient(180deg, rgba(7,12,28,0) 0%, rgba(7,12,28,.95) 40%)" : "linear-gradient(180deg, rgba(238,242,248,0) 0%, rgba(238,242,248,.95) 40%)", marginTop: -8,
      }}>
      <div style={{
        maxWidth: 560, margin: "0 auto",
        background: drvDark ? "rgba(16,24,50,0.78)" : "rgba(255,255,255,0.86)", border: drvDark ? "1px solid rgba(175,195,255,0.14)" : "1px solid rgba(214,224,240,0.9)", borderRadius: 24,
        backdropFilter: "blur(18px) saturate(1.6)", WebkitBackdropFilter: "blur(18px) saturate(1.6)",
        boxShadow: drvDark ? "0 16px 36px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.06)" : "0 12px 36px rgba(11,20,40,0.16), inset 0 1px 0 rgba(255,255,255,0.9)", display: "flex", padding: "6px 4px",
      }}>
        {[
          { key: "home", label: "홈", badge: pendingOrders.length, icon: (
            <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>
            </svg>
          )},
          { key: "logs", label: "운행기록", icon: (
            <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>
            </svg>
          )},
          { key: "vehicle", label: "차량", badge: vehicleAlertCount, icon: (
            <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="1" y="6" width="14" height="10" rx="1.5"/><path d="M15 10h4l3 3v3h-7z"/><circle cx="6" cy="18" r="1.8"/><circle cx="18" cy="18" r="1.8"/>
            </svg>
          )},
          { key: "docs", label: "서류함", badge: inbox.unread + docNeed, icon: (
            <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M8 13h8"/>
            </svg>
          )},
          // ⭐ 2026-11-05 사장님 요청 — 하단 탭에서 "온도" 탭은 뺐다(적재함 온도 화면 코드는 남겨 둠)
          // 💰 2026-11-26 오더를 받는 기사는 [정산]이 생기고 [연락처]는 [더보기](설정) 안으로
          ...(isFleetDriver ? [{ key: "pay", label: "정산", icon: (
            <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="5.5" width="18" height="13" rx="3" /><path d="M7 9.5l1.4 5 1.6-5 1.6 5 1.4-5M15.5 12h3" />
            </svg>
          ) }] : []),
          { key: "contacts", label: "연락처", hide: isFleetDriver, icon: (
            <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 8.63a19.79 19.79 0 01-3.07-8.7A2 2 0 012 0h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.91 7.91a16 16 0 006.13 6.13l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/>
            </svg>
          )},
          { key: "settings", label: isFleetDriver ? "더보기" : "설정", also: isFleetDriver ? ["contacts"] : [], icon: (
            <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
            </svg>
          )},
        ].filter((t) => !t.hide).sort((a, b) => TAB_ORDER.indexOf(a.key) - TAB_ORDER.indexOf(b.key)).map(({ key, label, icon, badge, also = [] }) => { const on = activeTab === key || also.includes(activeTab); return (
          <button key={key} onClick={() => setActiveTab(key)} style={{ position: "relative",
            flex: 1, minWidth: 0, padding: "4px 0 3px", border: "none", background: "none",
            cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", gap: 3,
            color: on ? (drvDark ? "#fff" : "#0B1428") : "#7D8BA3",
            fontWeight: on ? 900 : 700,
          }}>
            <span style={{
              width: 50, height: 34, borderRadius: 13, display: "flex", alignItems: "center", justifyContent: "center",
              color: on ? "#fff" : "#7D8BA3",
              background: on ? "linear-gradient(135deg,#0F1D3A,#2D4C82)" : "transparent",
              boxShadow: on ? "0 8px 18px rgba(27,43,75,0.32), inset 0 1px 0 rgba(255,255,255,.18)" : "none",
            }}>{icon}</span>
            {/* 📱 2026-11-24 360px 폭(탭 6개 = 칸 55px)에서 "운행기록"이 칸 밖으로 넘쳤다 — 좁은 화면에서는 글씨를 조금 줄인다 */}
            <span style={{ fontSize: "min(14.5px, 3.7vw)", letterSpacing: "-0.2px", whiteSpace: "nowrap" }}>{label}</span>
            {/* ⭐ 2026-11-05 카카오톡처럼 빨간 숫자 배지(#FF3B30 + 흰 숫자) */}
            <RedBadge n={badge} style={{ position: "absolute", top: 0, right: "calc(50% - 32px)" }} />
          </button>
        ); })}
      </div>
      </div>
    </div>
  );
}
