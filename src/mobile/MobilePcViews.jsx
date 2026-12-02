// src/mobile/MobilePcViews.jsx — 모바일 앱에서 PC와 같은 화면을 그대로 쓰는 메뉴들
// ⭐ 사용자 요청(2026-10-31) — 매출관리·운임조회(전국운임조회·자사운임표)·단가표·지입차관리·전자결재를
//  PC와 같은 구성·디자인으로. PC 화면 컴포넌트를 그대로 불러오고, 휴대폰 폭에서는 PC의 왼쪽 메뉴가
//  위쪽 가로 탭(KpSubNav 휴대폰 모드)으로 바뀐다. 이 파일은 메뉴를 열 때만 불러온다(첫 로딩 속도 유지).
import React from "react";
import { approvalNavItems } from "../menuTree"; // ⭐ 2026-11-10 메뉴 통일
import { doc, setDoc, getDocs, updateDoc, deleteDoc, query, where, collection, serverTimestamp, onSnapshot } from "firebase/firestore";
import { db, DEFAULT_COMPANY } from "../firebase";
import { ExecModeContext } from "../execUi"; // 👑 2026-11-17 임원 화면 디자인 시스템
import KpSubNav from "../KpSubNav";
import { kpAlert, kpConfirm } from "../kpDialog"; // 📱 2026-11-17 휴대폰 기본 알림창 대신 앱 디자인 창
import FreightRateInquiry from "../FreightRateInquiry";
import RateCard from "../RateCard";
import FleetManagement from "../FleetManagement";
import ApprovalCenter, { useApprovalCounts } from "../Approval";
import HandoverCenter, { useHandoverUnread } from "../HandoverCenter";
import NoticeBoard, { canSeeNotice } from "../NoticeBoard";
import { useBoardNoticesWithPlatform } from "../PlatformNoticeBanner";
import { NoticeWriter, NOTICE_WRITER_ROLES, useNoticePolicy, canWriteNoticeFor, NoticePolicyPicker } from "../HomeWriters";
import DailyReport from "../DailyReport"; // 📊 2026-11-06 일일 경영 보고
const ExecAnalysis = React.lazy(() => import("../ExecAnalytics")); // 📈 2026-11-08 임원 화면 · 경영 분석 · 결재 대기 · 직원 정보
const ExecApprovalQueue = React.lazy(() => import("../ExecAnalytics").then((m) => ({ default: m.ExecApprovalQueue })));
const ExecStaffInfo = React.lazy(() => import("../ExecStaffInfo"));
const PrivateFareVault = React.lazy(() => import("../PrivateFareVault")); // 🔐 2026-11-18 비공개 운임(지정된 사람 · 비밀번호)
const ContractStudioM = React.lazy(() => import("../ContractStudio")); // ⭐ 2026-11-10 모바일 전자결재 › 계약서
import { OrderHistoryContext } from "../orderHistory";
import StaffManager from "../StaffManager";
import { DriverAccountsPage } from "../DriverAccounts"; // ⭐ 2026-11-05 모바일 기사 앱 계정(가입 승인)
import { ROLE_LABELS } from "../customRoles";
import DeptDashboard from "../DeptDashboard";
const SalesHub = React.lazy(() => import("../SalesHub")); // 💼 2026-11-10 영업관리
import DriverDocsReview from "../DriverDocsReview";
import { AssetManager } from "../OfficeBooks";
import { FundsWorkspace, FundsBoard, isCeoPosition } from "../FundsBoard";
import { LeaveLedger, OnboardingBoard, CertIssuer } from "../HrTools";
import { ExecApprovals, TeamSchedule, ExecScheduleBoard, canWriteExecSchedule } from "../ExecSuite";
import HrHub, { CompanyRules } from "../HrHub";
import { SafetyEduMine, eduBoardRole } from "../SafetyEdu"; // 🦺 2026-11-24 안전교육(내 교육)
import AttendanceBoard from "../AttendanceBoard";
import { useMyProfile, personName } from "../userNames";
import MobileFleetView from "./MobileFleetView";
import FareRulesSettings from "../FareRulesSettings"; // ⭐ 2026-11-02 운임규칙
import { canEditFareRules } from "../fareRules"; // 🔒 2026-11-27 운임 규칙 편집은 운송 · 경리 관리자만
import RouteSpecialPresets from "../RouteSpecialPresets"; // ⭐ 2026-11-17 노선별 고정 특수운임
import CargoUnitSettings from "../CargoUnitUi"; // 📦 2026-12-02 화물 단위
import { AcctMenuGate } from "../PayrollGate"; // ⭐ 2026-11-18 회계관리 · 자금관리 메뉴 잠금
import BoardPage, { BOARDS, canSeeBoard } from "../BoardPosts"; // ⭐ 2026-11-03 모바일 게시판
import { DetailScope } from "../DetailFilter"; // 🔎 2026-11-03 세부검색
import { useMobileDetailGetters } from "../detailGetters"; // ⭐ 2026-11-05 PC·모바일 일치 — 세부검색 배차담당자(직원 이름)·청구사업자(빈칸=기본 사업자)
import { BizScope } from "../companyBiz"; // ⭐ 2026-11-03 여러 사업자
import { MobileFixedRouteView } from "../FixedRouteStatus"; // ⭐ 2026-11-03 모바일 고정노선현황
import { useRouteCarrierFilter } from "../routeCarriers"; // ⭐ 2026-11-05 고정노선 운송업체 설정(끈 업체 오더는 정산·매출에서 뺌)

// 매출관리는 PC 배차 프로그램 안에 있는 화면이라 그 묶음을 필요할 때만 받아온다
const RolePermissionsPanel = React.lazy(() => import("../RolePermissionsPanel")); // ⭐ 2026-11-04 마스터 권한 관리(모바일)
const PcSettlement = React.lazy(() => Promise.all([import("../DispatchApp"), import("../dispatch/Settlement.jsx")]).then(([m]) => ({ default: m.PcSettlement }))); // 🧩 2026-11-27 화면 파일(src/dispatch)도 같이 받는다
// 🏢 경리·인사 모드 — PC 정산관리·회계관리·인사관리 화면
const PcSettleMobile = React.lazy(() => Promise.all([import("../DispatchApp"), import("../dispatch/ClientSettlement.jsx"), import("../dispatch/PaymentManagement.jsx")]).then(([m]) => ({ default: m.PcSettleMobile }))); // 🧩 2026-11-27 화면 파일(src/dispatch)도 같이 받는다
const PcAccounting = React.lazy(() => import("../DispatchApp").then((m) => ({ default: m.PcAccounting })));
// ⭐ 2026-11-06 직원 급여 · 급여명세서 · 연차 사용 촉진
const PayrollCenter = React.lazy(() => import("../Payroll"));
const MyPayslips = React.lazy(() => import("../Payroll").then((m) => ({ default: m.MyPayslips })));
import LeaveArea from "../LeaveArea"; // ⭐ 2026-11-07 연차 현황 + 연차 사용 촉진 한 화면
const MyLeavePlan = React.lazy(() => import("../LeavePromotion").then((m) => ({ default: m.MyLeavePlan })));
const PcHrPage = React.lazy(() => Promise.all([import("../DispatchApp"), import("../dispatch/HRManagementPage.jsx")]).then(([m]) => ({ default: m.PcHrPage }))); // 🧩 2026-11-27 화면 파일(src/dispatch)도 같이 받는다
// ⭐ 2026-11-05 PC·모바일 일치 — 기사관리·거래처관리(PC 화면 그대로)
const PcDriverMobile = React.lazy(() => Promise.all([import("../DispatchApp"), import("../dispatch/DriverManagement.jsx")]).then(([m]) => ({ default: m.PcDriverMobile }))); // 🧩 2026-11-27 화면 파일(src/dispatch)도 같이 받는다
const PcClientMobile = React.lazy(() => Promise.all([import("../DispatchApp"), import("../dispatch/ClientManagement.jsx")]).then(([m]) => ({ default: m.PcClientMobile }))); // 🧩 2026-11-27 화면 파일(src/dispatch)도 같이 받는다
// 휴대폰 폭 — PC 숫자 타일(6칸)을 3칸으로
// ⭐ 2026-11-06 가로로 밀어 보던 화면을 없앰 — 표는 카드 목록(mobile prop)으로 그리고, 팝업은 화면 폭에 맞춰 한 줄 배치
const KP_M_CM_CSS = `.kp-m-cm{overflow-x:hidden;max-width:100%}
.kp-m-cm .fixed > .shadow-2xl{max-width:94vw !important;max-height:90vh;overflow-y:auto}
.kp-m-cm .fixed > .shadow-2xl .grid-cols-2{grid-template-columns:minmax(0,1fr) !important}
.kp-m-cm .fixed > .shadow-2xl .col-span-2{grid-column:auto !important}
.kp-m-cm .grid:not(.kp-sheet-grid):has(> button){grid-template-columns:repeat(3,minmax(0,1fr)) !important;gap:8px !important}
.kp-m-cm .grid:not(.kp-sheet-grid):has(> button) > button{padding:10px 12px !important;border-radius:14px !important;min-width:0}
.kp-m-cm .grid:not(.kp-sheet-grid):has(> button) > button [class*="tracking-"]{letter-spacing:.08em !important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kp-m-cm .grid:has(> button) > button [class*="text-[28px]"]{font-size:20px !important}
.kp-m-cm > .p-4{padding:8px !important}`;
function ClientsView({ clients, places, userCompany, role }) {
  const [tab, setTab] = React.useState("하차지");
  return (
    <KpSubNav code="CLIENTS" title="거래처관리" icon="building" active={tab} onSelect={setTab}
      groups={[{ label: "거래처", items: [{ key: "하차지", label: "상하차지거래처", en: "PLACES", icon: "pin" }, { key: "기본", label: "기본거래처", en: "CLIENTS", icon: "building" }] }]}>
      <React.Suspense fallback={<Loading />}><style>{KP_M_CM_CSS}</style><div className="kp-m-pc kp-m-cm"><PcClientMobile clients={clients} places={places} userCompany={userCompany} role={role} isViewer={role === "viewer"} initialTab={tab} /></div></React.Suspense>
    </KpSubNav>
  );
}

const MONO = "'Noto Sans KR','Apple SD Gothic Neo','맑은 고딕','Malgun Gothic',sans-serif";

// ⭐ 2026-11-06 모바일 기사관리 — PC 기사관리처럼 [기사관리 · 과태료·사고 서류] (지입차관리에 있던 과태료 메뉴를 여기로)
function DriversView({ drivers, userCompany, role, myName, dispatchData }) {
  const [tab, setTab] = React.useState("drv");
  return (
    <KpSubNav code="DRIVERS" title="기사관리" icon="user" active={tab} onSelect={setTab}
      groups={[{ label: "기사관리", items: [{ key: "drv", label: "기사관리", en: "DRIVERS", icon: "user" }, { key: "penalty", label: "과태료 · 사고 서류", en: "DOC", icon: "file" }] }]}>
      {tab === "drv"
        ? <React.Suspense fallback={<Loading />}><style>{KP_M_CM_CSS}</style><div className="kp-m-pc kp-m-cm"><PcDriverMobile drivers={drivers || []} userCompany={userCompany} role={role} isViewer={role === "viewer"} myName={myName} /></div></React.Suspense>
        : <div className="kp-m-pc"><FleetManagement dispatchData={dispatchData} role={role} forceTab="penalty" hideChrome /></div>}
    </KpSubNav>
  );
}

function Loading() {
  return (
    <div className="py-24 flex flex-col items-center gap-3 text-[#7A879C]">
      <span className="w-6 h-6 border-[3px] border-[#DCE3EE] border-t-[#1B2B4B] rounded-full animate-spin" />
      <span className="text-[12.5px] font-bold">화면 불러오는 중…</span>
    </div>
  );
}

// ── 운임조회 — PC "운임조회"(전국운임조회 · 자사운임표)와 같은 화면 ──
// ⭐ 2026-11-04 입력 끊김 — 바깥(모바일 앱)은 오더가 바뀔 때마다 다시 그려지는데, 이 화면은 그 값들을 쓰지 않는다.
//   memo로 감싸 상/하차지를 치는 동안 운임조회 화면 전체가 덩달아 다시 그려지지 않게 한다.
const FareView = React.memo(function FareView({ initialTab = "전국운임조회" }) {
  const [tab, setTab] = React.useState(initialTab === "운임산출" ? "전국운임조회" : initialTab); // 🧭 2026-11-27 운임 산출 삭제
  return (
    <KpSubNav code="FARE LOOKUP" title="운임조회" icon="globe" active={tab} onSelect={setTab}
      groups={[{ label: "운임조회", items: [
        { key: "전국운임조회", label: "전국운임조회", en: "NATIONAL", icon: "globe" },
        { key: "자사운임표", label: "자사운임표", en: "COMPANY", icon: "money" },
      ] }]}>
      <div className="kp-m-pc"><FreightRateInquiry forceTab={tab} hideHeader /></div>
    </KpSubNav>
  );
});

// ── 지입차관리 — PC와 같은 10개 모듈. 관제현황은 지도 중심의 모바일 관제 화면을 쓴다 ──
const FLEET_MODULES = [
  { key: "tracking", label: "관제현황", en: "LIVE", icon: "pulse" },
  { key: "route", label: "노선관리", en: "ROUTE", icon: "route" },
  { key: "fixed", label: "고정노선", en: "FIXED", icon: "pin" },
  { key: "history", label: "이력 조회", en: "LOG", icon: "history" },
  { key: "attendance", label: "출근기록부", en: "ATT", icon: "clock" },
  // ⭐ 2026-11-05 온도 관제·적재함 카메라 메뉴 삭제
  { key: "vehicle", label: "차량 관리", en: "CARE", icon: "truck" },
  // ⭐ 2026-11-06 과태료·사고 서류는 PC처럼 기사관리 안으로 옮김(모바일 기사관리 › 과태료·사고 서류)
  { key: "expense", label: "차량 비용 영수증", en: "EXP", icon: "file" }, // 🧾 2026-11-10
  { key: "photos", label: "정기 차량 사진", en: "PHOTO", icon: "pin" },
  { key: "registration", label: "기사 등록 관리", en: "REG", icon: "user" },
];
function FleetView({ dispatchData, userCompany, role, onRegisterBack }) {
  const [tab, setTab] = React.useState(() => { try { const v = sessionStorage.getItem("mFleetTab") || "tracking"; return FLEET_MODULES.some((m) => m.key === v) ? v : "tracking"; } catch { return "tracking"; } }); // ⭐ 2026-11-05 없어진 메뉴(온도 관제 등)로 기억돼 있으면 관제현황
  const pick = (k) => { setTab(k); try { sessionStorage.setItem("mFleetTab", k); } catch { /* 무시 */ } };
  return (
    <KpSubNav code="FLEET CONTROL" title="지입차관리" icon="truck" active={tab} onSelect={pick}
      groups={[{ label: "모듈", items: FLEET_MODULES }]}>
      {tab === "tracking"
        ? <div className="-mx-3 -my-3"><MobileFleetView dispatchData={dispatchData} userCompany={userCompany} onRegisterBack={onRegisterBack} /></div>
        : <div className="kp-m-pc -mx-3 -my-3"><FleetManagement dispatchData={dispatchData} role={role} forceTab={tab} hideChrome dark /></div>}{/* 🛰 2026-11-25 휴대폰 지입차관리 속화면도 관제실 다크 */}
    </KpSubNav>
  );
}

// ── 전자결재 — PC 홈 › 전자결재와 같은 화면(신청·결재·내 기안함·결재선) ──
function ApprovalView({ company, me, initialPage = "inbox" }) {
  // ⭐ 2026-11-03 알림 팝업 [바로 가기] — 결재함/내 기안함/인수인계 중 그 화면으로(kpMApPage)
  const takePage = () => { try { const v = sessionStorage.getItem("kpMApPage"); sessionStorage.removeItem("kpMApPage"); return v || null; } catch { return null; } };
  const [page, setPage] = React.useState(() => takePage() || initialPage);
  // 임원 브리핑에서 누른 결재 문서를 바로 연다
  const [openId, setOpenId] = React.useState(() => { try { const v = sessionStorage.getItem("kpExecApOpen"); sessionStorage.removeItem("kpExecApOpen"); return v || null; } catch { return null; } });
  // 이미 전자결재 화면이 열려 있을 때도 알림 팝업에서 온 문서·화면으로
  React.useEffect(() => {
    const h = () => {
      const p = takePage(); if (p) setPage(p);
      try { const v = sessionStorage.getItem("kpExecApOpen"); if (v) { sessionStorage.removeItem("kpExecApOpen"); setOpenId(v); } } catch { /* 무시 */ }
      if (window.__kpOpenHandover) setTimeout(() => window.dispatchEvent(new Event("kp-open-handover")), 0);
    };
    window.addEventListener("kp-m-approval-open", h);
    return () => window.removeEventListener("kp-m-approval-open", h);
  }, []);
  // 💸 2026-11-15 경리(경리 화면 포함)는 지급 대기 지출결의도 결재함 숫자에(PC와 같게)
  const counts = useApprovalCounts({ role: me?.role, team: me?.team, company, view: (() => { try { return `${localStorage.getItem("kpAllMgrView")}|${localStorage.getItem("kpHrAcctView")}`; } catch { return ""; } })() });
  const hoUnread = useHandoverUnread(me?.uid);
  return (
    <KpSubNav code="E-APPROVAL" title="전자결재" icon="stamp" active={page} onSelect={setPage}
      groups={[{ label: "전자결재", items: approvalNavItems("", { inbox: { badge: (counts.todo || 0) + (counts.payTodo || 0) }, handover: { badge: hoUnread }, mine: { badge: counts.mineNew } }) }]}>{/* ⭐ 2026-11-10 메뉴 통일(menuTree) */}
      <div className="kp-m-pc kp-m-approval">
        {page === "contract"
          ? <React.Suspense fallback={null}><ContractStudioM company={company} me={me} /></React.Suspense>
          : page === "handover"
          ? <HandoverCenter company={company} me={me} isViewer={me?.role === "viewer"} />
          : <ApprovalCenter company={company} me={me} page={page} setPage={setPage} openId={openId} onOpened={() => setOpenId(null)} inSubNav />}
      </div>
    </KpSubNav>
  );
}

// ── 공지사항 — PC 홈 › 공지사항과 같은 목록(NoticeBoard)·작성 양식(NoticeWriter) ──
function NoticeView({ company, me }) {
  const [ownNotices, setNotices] = React.useState([]);
  const [writer, setWriter] = React.useState(null); // { initial }
  const [openId, setOpenId] = React.useState(null);
  // ⭐ 2026-11-03 알림 팝업 [공지사항에서 열기] — window.__kpOpenNotice의 글을 바로 연다(목록이 오면)
  const pendingOpen = React.useRef(null);
  React.useEffect(() => {
    const h = () => { if (window.__kpOpenNotice) { pendingOpen.current = window.__kpOpenNotice; window.__kpOpenNotice = ""; setOpenId(pendingOpen.current); } };
    h();
    window.addEventListener("kp:openNotice", h);
    return () => window.removeEventListener("kp:openNotice", h);
  }, []);
  // ⭐ 2026-11-02 최신 글이 위로(PC 홈과 같게)
  React.useEffect(() => onSnapshot(collection(db, "notices"), (s) => setNotices(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => ((b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)))), () => setNotices([])), []);
  // ⭐ 2026-11-02 관리자센터2 — 플랫폼 공지(우리 회사 대상)도 같은 목록에 "플랫폼 공지" 표시로
  // ⭐ 2026-11-03 팀·직원 지정 공지는 볼 수 있는 사람 것만 — 위 "전체 · 이번 달" 숫자도 같게
  const notices = useBoardNoticesWithPlatform(ownNotices, company).filter((n) => canSeeNotice(n, me));
  const isViewer = me?.role === "viewer";
  const noticePolicy = useNoticePolicy(company); // ⭐ 2026-11-03 공지 작성 권한(마스터가 정함)
  const canWrite = !isViewer && (canWriteNoticeFor(me, noticePolicy) || NOTICE_WRITER_ROLES.includes(me?.role));
  const canSetPolicy = me?.role === "totalMaster" || me?.isMaster === true;
  const thisMonth = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
  const monthN = notices.filter((n) => { const ms = n.createdAt?.toMillis ? n.createdAt.toMillis() : (n.createdAt?.seconds || 0) * 1000; return ms && new Date(ms).toISOString().slice(0, 7) === thisMonth; }).length;
  if (writer) return <div className="kp-m-pc"><NoticeWriter me={me} company={company} initial={writer.initial} onCancel={() => setWriter(null)} onSaved={() => setWriter(null)} /></div>;
  return (
    <div className="px-3 py-3 space-y-3 kp-m-pc">
      <div className="relative overflow-hidden rounded-[22px] px-4 py-4 text-white shadow-[0_14px_32px_rgba(15,26,48,0.25)]"
        style={{ background: "linear-gradient(rgba(143,176,240,.07) 1px, transparent 1px) 0 0/22px 22px, linear-gradient(90deg, rgba(143,176,240,.07) 1px, transparent 1px) 0 0/22px 22px, linear-gradient(120deg,#0B1428 0%,#1B2B4B 60%,#2D4C82 100%)" }}>
        <div className="text-[11px] font-extrabold tracking-[0.26em] text-[#8FB0F0]" style={{ fontFamily: MONO, fontVariantNumeric: "tabular-nums" }}>BOARD · NOTICE</div>
        <div className="text-[20px] font-black mt-0.5">공지사항</div>
        <div className="text-[12.5px] text-white/60 mt-0.5">회사 공지 및 주요 안내 사항을 확인합니다.</div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {[["전체", notices.length], ["이번 달", monthN]].map(([l, v]) => (
            <div key={l} className="flex-1 min-w-[72px] rounded-2xl bg-white/[0.08] ring-1 ring-white/15 px-3 py-1.5">
              <div className="text-[11.5px] font-bold text-white/60 whitespace-nowrap truncate">{l}</div>
              <div className="text-[19px] font-black tabular-nums" style={{ fontFamily: MONO, fontVariantNumeric: "tabular-nums" }}>{v}</div>
            </div>
          ))}
          {canWrite && <button type="button" onClick={() => setWriter({ initial: null })} className="h-12 px-4 rounded-2xl bg-white text-[#0F1A30] text-[14px] font-black shrink-0">+ 새로 등록</button>}
        </div>
        {canSetPolicy && <div className="mt-2.5 overflow-x-auto"><NoticePolicyPicker company={company} policy={noticePolicy} dark /></div>}
      </div>
      <div className="rounded-2xl bg-white border border-[#E3E8F0] p-3">
        <NoticeBoard notices={notices} me={me} canWrite={canWrite} isViewer={isViewer} openId={openId} setOpenId={setOpenId}
          onEdit={(n) => {
            if (n.category === "인사발령" && n.hrOrder) { kpAlert("인사발령 공문은 인사관리부 › 인사발령에서 [정정 발령] 또는 [발령 취소]로 처리해 주세요."); return; }
            setOpenId(null);
            setWriter({ initial: n });
          }}
          confirm={(message, onConfirm) => { kpConfirm(message, /삭제/.test(String(message)) ? { title: "삭제 확인", okText: "삭제", danger: true } : { title: "확인" }).then((ok) => { if (ok) onConfirm(); }); }} />
      </div>
    </div>
  );
}

// 🗂 2026-11-03 모바일 사내 게시판 — PC 게시판(BoardPosts)을 그대로 쓰고, 볼 수 있는 게시판만 위쪽 탭으로
function MobileBoard({ company, me }) {
  const list = Object.keys(BOARDS).filter((b) => canSeeBoard(b, me));
  const [b, setB] = React.useState(list[0] || "free");
  return (
    <div className="px-3 py-3 kp-m-pc">
      {list.length > 1 && (
        <div className="flex gap-1.5 mb-3 overflow-x-auto no-scrollbar">
          {list.map((k) => (
            <button key={k} type="button" onClick={() => setB(k)} className={`h-9 px-3.5 rounded-xl text-[13px] font-black whitespace-nowrap border ${b === k ? "bg-[#0F1A30] text-white border-[#0F1A30]" : "bg-white text-[#3A4A66] border-[#DCE3EE]"}`}>{BOARDS[k].label}</button>
          ))}
        </div>
      )}
      <BoardPage company={company} me={me} board={b} />
    </div>
  );
}

const frDateOf = (r) => String(r?.입고일 || r?.하차일 || r?.상차일 || "").slice(0, 10); // 고정노선은 입고일 기준
export default function MobilePcView({ kind, users = [], dispatchData = [], carrierPoolRows = null, fixedRows = [], clients = [], places = [], drivers = [], role = "", userCompany = "", me: meIn, loadRange, loadFullHistory, onRegisterBack, initial, onGo, deptMode }) {
  // ⭐ 이름은 본인 사용자 문서에서(계정 아이디로 적히던 문제)
  const prof = useMyProfile(meIn?.uid);
  const me = React.useMemo(() => (meIn ? { ...meIn, name: personName(prof) || meIn.name, team: prof?.team || meIn.team || "", position: prof?.position || meIn.position || "" } : meIn), [meIn, prof]);
  const history = React.useMemo(() => ({ loadRange: loadRange || (async () => []), loadFullHistory: loadFullHistory || (async () => {}) }), [loadRange, loadFullHistory]);
  // ⭐ 2026-11-05 매출관리·정산관리·경리/임원 대시보드는 운송업체 설정을 반영한 오더로(설정 전이면 그대로)
  const carrierF = useRouteCarrierFilter(userCompany);
  const salesData = React.useMemo(() => carrierF.filter(dispatchData) || [], [dispatchData, carrierF]);
  const detGet = useMobileDetailGetters(userCompany); // ⭐ 2026-11-05 PC useDetailGetters와 같은 값
  let body = null;
  if (kind === "fare") body = <FareView initialTab={initial || "전국운임조회"} />;
  else if (kind === "ratecard") body = <div className="kp-m-pc"><RateCard dispatchData={dispatchData} userCompany={userCompany} clients={clients} /></div>;
  else if (kind === "fixedroute") body = <DetailScope data={dispatchData} getters={detGet} dateOf={frDateOf} dateLabel="입고일 기준" title="세부검색 · 고정노선현황">{(detRows, detBtn) => <><div className="px-3 pt-3 flex justify-end">{detBtn}</div><MobileFixedRouteView company={userCompany} role={role} dispatchData={detRows} carrierPoolRows={carrierPoolRows} drivers={drivers || []} clients={clients} places={places} disabled={role === "viewer"} /></>}</DetailScope>;
  else if (kind === "perms") body = (
    <React.Suspense fallback={<Loading />}>
      <div className="kp-m-pc px-2 py-2 overflow-x-auto"><RolePermissionsPanel users={(users || []).filter((u) => String(u.companyName || "").trim() === String(userCompany || "").trim())} roleLabels={ROLE_LABELS} lockScope={String(userCompany || "").trim()} /></div>
    </React.Suspense>
  );
  else if (kind === "fleet") body = <FleetView dispatchData={dispatchData} userCompany={userCompany} role={role} onRegisterBack={onRegisterBack} />;
  else if (kind === "approval") body = <ApprovalView company={userCompany} me={me} initialPage={initial || "inbox"} />;
  else if (kind === "drivers") body = <DriversView drivers={drivers} userCompany={userCompany} role={role} myName={me?.name || ""} dispatchData={dispatchData} />;
  else if (kind === "clients") body = <ClientsView clients={clients} places={places} userCompany={userCompany} role={role} />;
  else if (kind === "drvacc") body = <div className="px-3 py-3 kp-m-pc"><DriverAccountsPage company={userCompany} isViewer={role === "viewer"} /></div>; // ⭐ 2026-11-05 기사 가입 승인은 여기서만
  else if (kind === "staff") body = <StaffManager company={userCompany} role={role} myUid={me?.uid} initialTab={initial || "pending"} compact={role === "test" || role === "hrManager"} />;
  else if (kind === "notice") body = <NoticeView company={userCompany} me={{ ...(me || {}), role: me?.role || role, isMaster: me?.isMaster === true || prof?.isMaster === true }} />;
  else if (String(kind).startsWith("dept")) {
    const k = String(kind).slice(5);
    const isViewer = role === "viewer";
    const wrap = (el) => <div className="px-3 py-3 kp-m-pc">{el}</div>;
    const lazy = (el) => <React.Suspense fallback={<Loading />}><div className="kp-m-pc">{el}</div></React.Suspense>;
    if (!k) body = deptMode === "exec"
      ? <div className="px-2 py-2"><DeptDashboard mode="exec" company={userCompany} dispatchData={salesData} onGo={onGo} me={me} /></div>
      : wrap(<DeptDashboard mode={deptMode || (role === "hrManager" ? "hr" : "acct")} company={userCompany} dispatchData={salesData} onGo={onGo} />);
    else if (k === "sales") body = lazy(<SalesHub company={userCompany} dispatchData={salesData} isViewer={isViewer} exec={deptMode === "exec"} onGo={onGo} />); // 💼 2026-11-10 영업관리(PC와 같은 화면)
    else if (k === "briefing") body = <DailyReport company={userCompany} dispatchData={salesData} drivers={drivers || []} me={me} role={role} profile={prof} onGo={(m) => onGo?.(m === "배차현황" ? "실시간배차현황" : m)} />; // 📊 2026-11-06 일일 경영 보고(권한은 MobileApp 메뉴에서)
    else if (deptMode === "exec" && ["analysis", "apqueue", "staffinfo"].includes(k)) body = <React.Suspense fallback={<Loading />}>{k === "analysis" ? <ExecAnalysis company={userCompany} dispatchData={salesData} drivers={drivers || []} loadRange={loadRange} canCash={isCeoPosition(me?.position || prof?.position)} /> : k === "apqueue" ? <ExecApprovalQueue company={userCompany} me={me} /> : <ExecStaffInfo company={userCompany} />}</React.Suspense>; // 📈 2026-11-08 임원 화면만(메뉴도 임원 화면에만)
    else if (k === "approvals") body = <div className="kp-m-pc kp-m-approval"><ExecApprovals company={userCompany} me={me} /></div>;
    else if (k === "schedule") body = wrap(<TeamSchedule company={userCompany} />);
    else if (k === "settle") body = lazy(<DetailScope data={salesData} getters={detGet} title="세부검색 · 정산관리">{(detRows) => <><PcSettleMobile dispatchData={detRows} companyName={userCompany} role={role} isViewer={isViewer} clients={clients} /></>}</DetailScope>);
    else if (k === "acct") body = <div className="px-3 py-3"><AcctMenuGate company={userCompany} menuLabel="회계관리">{lazy(<PcAccounting company={userCompany} fixedRows={fixedRows} clients={clients} drivers={drivers || []} isViewer={isViewer} role={role} />)}</AcctMenuGate></div>; // ⭐ 2026-11-18 메뉴 입구 비밀번호
    else if (k === "payroll") body = <React.Suspense fallback={<Loading />}><div className="px-3 py-3 kp-m-pc"><PayrollCenter company={userCompany} role={role} /></div></React.Suspense>;
    else if (k === "payslip") body = <React.Suspense fallback={<Loading />}><div className="px-3 py-3 kp-m-pc"><MyPayslips company={userCompany} uid={me?.uid} /></div></React.Suspense>;
    else if (k === "leaveplan") body = <React.Suspense fallback={<Loading />}><div className="px-3 py-3 kp-m-pc"><MyLeavePlan company={userCompany} uid={me?.uid} /></div></React.Suspense>;
    else if (k === "leavepromo") body = wrap(<LeaveArea company={userCompany} isViewer={isViewer} initial="promo" canManage={role === "hrManager" || role === "totalMaster"} promoManage={role === "hrManager" || role === "totalMaster" || role === "hrAcct" || role === "allMgr" || role === "hrStaff" || /인사/.test(String(me?.team || "")) || me?.isMaster === true} />);
    // ⭐ 2026-11-02 점검 — 모바일 인사관리부에도 me 전달(부고 알림 작성자 이름·uid 누락으로 본인 푸시/메일·타인 수정 가능 문제 수정, PC 와 동일)
    else if (k === "hr") body = <div className="kp-m-pc"><HrHub company={userCompany} me={{ uid: me?.uid, name: me?.name || me?.displayName || "" }} role={role} canManage={role === "hrManager" || role === "totalMaster" || role === "hrAcct" || (/인사/.test(String(me?.team || "")) && role !== "viewer")}
      renderRecord={(focusUid) => <React.Suspense fallback={<Loading />}><PcHrPage userCompany={userCompany} role={role} userId={me?.uid || ""} focusUid={focusUid} /></React.Suspense>}
      renderAttendance={() => <AttendanceBoard userCompany={userCompany} role={role} user={me} />} /></div>;
    else if (k === "cashbook") body = <div className="kp-m-pc"><AcctMenuGate company={userCompany} menuLabel="자금관리"><FundsWorkspace company={userCompany} isViewer={isViewer} /></AcctMenuGate></div>;
    else if (k === "myresume") body = <div className="kp-m-pc"><React.Suspense fallback={<Loading />}><PcHrPage userCompany={userCompany} role={role} userId={me?.uid || ""} selfOnly /></React.Suspense></div>;
    else if (k === "farerules") body = wrap(<FareRulesSettings company={userCompany} mobile canEdit={canEditFareRules(role, me?.isMaster === true || prof?.isMaster === true)} myName={me?.name || ""} />); // ⭐ 2026-11-02 운임규칙
    else if (k === "cargounit") body = wrap(<CargoUnitSettings company={userCompany} mobile canEdit={role !== "viewer"} orders={dispatchData || []} />); // 📦 2026-12-02 화물 단위
    else if (k === "routefare") body = wrap(<RouteSpecialPresets mobile canEdit={role !== "viewer"} canAdmin={["admin", "allMgr", "test", "totalMaster"].includes(role) || me?.isMaster === true} />); // ⭐ 2026-11-17 노선별 고정 특수운임
    else if (k === "board") body = <MobileBoard company={userCompany} me={{ ...(me || {}), role }} />;
    else if (k === "safety") body = wrap(<SafetyEduMine user={{ uid: me?.uid, name: me?.name || me?.displayName || "", companyName: userCompany, role: me?.role === "totalMaster" ? "totalMaster" : "staff" }} audience="staff" title="" showDriver board={eduBoardRole(role, me?.team) || deptMode === "hr" ? { company: userCompany, canManage: role !== "viewer" } : null} />);
    else if (k === "rules") body = wrap(<CompanyRules company={userCompany} canEdit={role === "hrManager" || role === "totalMaster"} />);
    else if (k === "funds") body = wrap(<FundsBoard company={userCompany} canEdit={false} />);
    else if (k === "pfvault") body = <React.Suspense fallback={<Loading />}><div className="px-2 py-2"><PrivateFareVault company={userCompany} dispatchData={salesData} /></div></React.Suspense>;
    else if (k === "execsched") body = <div className="px-2 py-2"><ExecScheduleBoard company={userCompany} me={me} canWrite={canWriteExecSchedule({ dept: deptMode, role, team: me?.team })} /></div>;
    else if (k === "assets") body = wrap(<AssetManager company={userCompany} isViewer={isViewer} />);
    else if (k === "leave") body = wrap(<LeaveArea company={userCompany} isViewer={isViewer} canManage={role === "hrManager" || role === "totalMaster"} promoManage={role === "hrManager" || role === "totalMaster" || role === "hrAcct" || role === "allMgr" || role === "hrStaff" || /인사/.test(String(me?.team || "")) || me?.isMaster === true} />);
    else if (k === "onboarding") body = wrap(<OnboardingBoard company={userCompany} isViewer={isViewer} />);
    else if (k === "cert") body = wrap(<CertIssuer company={userCompany} isViewer={isViewer} />);
    else if (k === "driverdocs") body = wrap(<DriverDocsReview company={userCompany} isViewer={isViewer} />);
  }
  else if (kind === "revenue") body = (
    <React.Suspense fallback={<Loading />}>
      <div className="kp-m-pc px-2 pt-2"><DetailScope data={salesData} getters={detGet} title="세부검색 · 매출관리">{(detRows) => <BizScope company={userCompany} data={detRows}>{(bizRows, bizSel) => <PcSettlement key={`ms-${bizSel || "all"}`} dispatchData={bizRows} fixedRows={fixedRows} clients={clients} places={places} role={role} isViewer={role === "viewer"} userCompany={userCompany} />}</BizScope>}</DetailScope></div>
    </React.Suspense>
  );
  // 👑 2026-11-17 임원 화면 — 임원 메뉴는 PC와 같은 남색 · 골드 디자인(src/execUi.jsx)
  const execSkin = deptMode === "exec" && String(kind).startsWith("dept:") && ["sales", "briefing", "analysis", "apqueue", "staffinfo", "approvals", "schedule", "funds", "pfvault", "execsched"].includes(String(kind).slice(5));
  return <OrderHistoryContext.Provider value={history}><ExecModeContext.Provider value={execSkin}>{execSkin ? <div className="kp-m-exec" style={{ background: "#050A16", minHeight: "100%" }}>{body}</div> : body}</ExecModeContext.Provider></OrderHistoryContext.Provider>;
}
