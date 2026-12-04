// ======================= src/RolePermissionsPanel.jsx =======================
// 역할별 메뉴 권한과 소속 직원 편집, 역할 간 권한 비교.
// ⭐ 2026-11-11 운송사 마스터에게도 연다(자기 회사 적용값만) — 설명은 아래 lockScope
//  · 역할 목록은 "기본" 하나(예전: 기본 · 직접 만든 · 고정) — 최고관리자가 만든 역할도 기본이다
//  · 기본 역할은 아무도 삭제할 수 없다. 이름 · 공통 권한은 최고관리자만, 운송사 마스터는 자기 회사 메뉴 권한(숨김 · 조회 · 수정)만 바꾼다
//  · [적용 범위] 줄과 [새 역할 만들기]는 최고관리자에게만 보인다(새 역할은 늘 전체 운송사 공통)
// 저장 형식은 예전과 같다(customRoles/{역할키} = { label, menus }) — 실제 메뉴 차단은 DispatchApp이 그대로 읽는다.
import React from "react";
import { kpConfirm } from "./kpDialog";
import { imeFocusRef } from "./imeFocus";
import { db } from "./firebase";
import { collection, doc, getDocs, updateDoc } from "firebase/firestore";
import {
  CUSTOMIZABLE_MENUS,
  defaultMenuAccess,
  builtinDefaultMenuAccess,
  BUILTIN_EDITABLE_ROLES,
  useGlobalCustomRoles,
  useCompanyRoleOverride,
  mergeCompanyRoles,
  saveCompanyRole,
  deleteCompanyRole,
  saveCustomRole,
  deleteCustomRole,
  roleScreen,
  ROLE_SCREENS,
  ROLE_LABELS,
  rolesForTeam,
} from "./customRoles";
import { CustomSelect } from "./CustomSelect";
import { menuName } from "./execMenus"; // 🏷 2026-11-10 배차관리 → 오더등록(보이는 이름)

const genRoleKey = () => `role_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ⭐ 2026-10-31 최신화 — 전자결재 · 경리(회계·자금·비품) · 인사(인사관리부·증명서) · 일정
const MENU_GROUPS = [
  // ⭐ 2026-11-14 상단 메뉴 묶음과 같은 순서 · 같은 이름(홈/배차/운임/기사관리/거래처/매출/정산/지입차관리)
  { title: "홈 · 결재", menus: ["HOME", "전자결재"] },
  { title: "배차", menus: ["배차관리", "실시간배차현황", "배차현황"] },
  { title: "운임", menus: ["단가표", "운임조회"] },
  { title: "기사관리", menus: ["기사관리"] },
  { title: "거래처", menus: ["거래처관리"] },
  { title: "매출", menus: ["매출관리", "인사이트"] },
  { title: "정산", menus: ["정산관리"] },
  { title: "지입차관리", menus: ["지입차관리"] },
  { title: "영업", menus: ["영업관리"] }, // 💼 2026-11-10
  { title: "경리", menus: ["회계관리", "자금관리", "비품관리", "급여관리"] },
  { title: "인사 · 일정", menus: ["인사관리부", "증명서발급", "직원일정"] },
  { title: "회사관리", menus: ["회사관리"] },
];
const MENU_DESC = {
  HOME: "첫 화면 대시보드", 배차관리: "오더 등록 · 수정", 실시간배차현황: "진행 중인 배차 모니터링", 배차현황: "전체 배차 목록 · 검색",
  단가표: "노선별 단가표 · 견적서 작성", 운임조회: "운임 조회 · 운임 산출", 기사관리: "기사 · 차량 정보", 거래처관리: "거래처 · 상하차지",
  지입차관리: "지입차 운영", 매출관리: "매출 · 매출이익 리포트", 정산관리: "청구 · 기사 지급", 회사관리: "회사정보 · 조직도 · 내정보",
  전자결재: "결재함 · 기안 (홈 안에도 있음)", 인사이트: "마진 분석", 회계관리: "회계 개요 · 장부 · 퇴직 정산", 자금관리: "자금 현황 · 수입·지출 장부",
  비품관리: "비품 · 자산 · 입출고", 인사관리부: "인사 기록 · 직원 정보 · 연차 · 규정", 증명서발급: "재직 · 경력증명서", 직원일정: "연차 · 외근 · 출장 달력",
  급여관리: "직원 급여 계산 · 명세서 발행(본인 명세서는 누구나)", // ⭐ 2026-11-06
  영업관리: "영업 현황 · 영업 기회 · 거래처 담당 · 인센티브", // 💼 2026-11-10
};
const ROLE_DESC = {
  admin: "운송 업무 전체(배차·운임·기사·거래처·관리자메뉴)", hrManager: "인사 화면: 인사관리부·증명서·직원 승인", user: "배차 실무 담당",
  test: "경리 화면: 정산·회계·자금·비품", viewer: "보기만 가능",
  // ⭐ 2026-11-04 통합 역할·부서 사무원·법무·개발
  allMgr: "운송 ↔ 영업 ↔ 경리 ↔ 인사 화면 전환: 각 화면 메뉴 중 여기서 켠 것만. 부서가 임원이면 로그인할 때 경영 브리핑부터", hrAcct: "경리 ↔ 인사 화면 전환: 각 화면 메뉴 중 여기서 켠 것만",
  acctStaff: "경리 화면: 경리관리자 메뉴 중 여기서 켠 것만", hrStaff: "인사 화면: 인사관리자 메뉴 중 여기서 켠 것만",
  salesMgr: "영업 화면: 영업관리(인센티브 규정·거래처 담당 지정)·단가표·운임조회(견적서 작성·발행 이력)", salesStaff: "영업 화면: 영업관리자 메뉴 중 여기서 켠 것만(본인 실적·인센티브·견적서 작성)",
  legalMgr: "법무팀: 일반 화면, 여기서 켠 메뉴만", legalStaff: "법무팀: 일반 화면, 여기서 켠 메뉴만",
  devMgr: "개발팀: 일반 화면, 여기서 켠 메뉴만", devStaff: "개발팀: 일반 화면, 여기서 켠 메뉴만",
};
const FIXED_ROLES = [
  { key: "totalMaster", label: "최고관리자", desc: "모든 메뉴 · 모든 회사 (변경 불가)" },
  { key: "driver", label: "기사", desc: "기사앱 전용" },
  { key: "shipper", label: "화주", desc: "화주 프로그램 전용" },
];
const LEVELS = [
  { v: "hidden", label: "숨김" },
  { v: "read", label: "조회" },
  { v: "write", label: "수정" },
];
const PRESETS = [
  { label: "전체 수정 가능", make: () => Object.fromEntries(CUSTOMIZABLE_MENUS.map((m) => [m, "write"])) },
  { label: "전체 조회만", make: () => Object.fromEntries(CUSTOMIZABLE_MENUS.map((m) => [m, "read"])) },
  { label: "모두 숨김", make: () => Object.fromEntries(CUSTOMIZABLE_MENUS.map((m) => [m, m === "HOME" ? "read" : "hidden"])) },
];

function effectiveMenus(key, customRoles) {
  const saved = customRoles.find((r) => r.key === key);
  const isBuiltin = BUILTIN_EDITABLE_ROLES.some((b) => b.key === key);
  const base = isBuiltin ? builtinDefaultMenuAccess(key) : defaultMenuAccess();
  return { ...base, ...(saved?.menus || {}) };
}

const LEVEL_STYLE = {
  write: "bg-[#1B2B4B] text-white",
  read: "bg-[#E7EFFC] text-[#2D4C82]",
  hidden: "bg-gray-100 text-gray-600",
};

function PermissionSelect({ label, value, onChange }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`w-24 rounded-md px-2 py-1.5 text-[12px] font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2D4C82] ${LEVEL_STYLE[value] || "border border-gray-200 bg-white text-gray-600"}`}
    >
      {!value && <option value="" disabled>혼합</option>}
      {LEVELS.map((level) => <option key={level.v} value={level.v}>{level.label}</option>)}
    </select>
  );
}

export default function RolePermissionsPanel({ users: allUsers = [], roleLabels = {}, lockScope = "" }) {
  // 🏢 2026-11-01 적용 범위 — "" = 전체 운송사(공통), 운송사명 = 그 운송사만(운송사 설정이 공통 설정보다 먼저)
  // ⭐ 2026-11-04 lockScope — 회사 마스터용: 자기 회사 전용 설정만(범위 바꾸기·공통 설정 수정 불가)
  const [scopeState, setScope] = React.useState(lockScope || "");
  const scope = lockScope || scopeState;
  const [scopeQ, setScopeQ] = React.useState("");
  const [scopeOpen, setScopeOpen] = React.useState(false);
  const globalRoles = useGlobalCustomRoles();
  const ov = useCompanyRoleOverride(scope);
  const customRoles = React.useMemo(() => (scope ? mergeCompanyRoles(globalRoles, ov) : globalRoles), [scope, globalRoles, ov]);
  const ovRoles = (scope && ov?.roles) || {};
  // 운송사 목록 — 가입 승인된 운송사(transportApplications) + 직원 목록의 회사명
  const [appCos, setAppCos] = React.useState([]);
  React.useEffect(() => {
    if (lockScope) return;
    getDocs(collection(db, "transportApplications")).then((sn) => setAppCos(sn.docs.map((d) => d.data()).filter((a) => a.status !== "rejected").map((a) => String(a.companyName || "").trim()).filter(Boolean))).catch(() => setAppCos([]));
  }, [lockScope]);
  const companies = React.useMemo(() => [...new Set([...appCos, ...allUsers.map((u) => String(u.companyName || "").trim())].filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko")), [allUsers, appCos]);
  const users = scope ? allUsers.filter((u) => String(u.companyName || "").trim() === scope) : allUsers;
  const [view, setView] = React.useState("edit"); // edit | matrix
  const [selectedKey, setSelectedKey] = React.useState("admin");
  const [menuQ, setMenuQ] = React.useState("");
  const [levelFilter, setLevelFilter] = React.useState("");
  const [openGroups, setOpenGroups] = React.useState({ "홈 · 결재": true, 배차: true });
  const [compareKeys, setCompareKeys] = React.useState(null);
  const [differencesOnly, setDifferencesOnly] = React.useState(false);
  const [draft, setDraft] = React.useState(null);
  const [tab, setTab] = React.useState("menus"); // menus | members
  const [creating, setCreating] = React.useState(false);
  const [newLabel, setNewLabel] = React.useState("");
  const [copyFrom, setCopyFrom] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [toast, setToast] = React.useState("");

  const customOnly = customRoles.filter((r) => !BUILTIN_EDITABLE_ROLES.some((b) => b.key === r.key));
  const allEditable = [...BUILTIN_EDITABLE_ROLES.map((b) => ({ key: b.key, label: customRoles.find((r) => r.key === b.key)?.label || b.label, builtin: true })),
    ...customOnly.map((r) => ({ key: r.key, label: r.label || r.key, builtin: false }))];
  const isBuiltin = BUILTIN_EDITABLE_ROLES.some((b) => b.key === selectedKey);
  const saved = customRoles.find((r) => r.key === selectedKey) || null;
  const current = allEditable.find((r) => r.key === selectedKey);
  const memberCount = (key) => users.filter((u) => (u.role || "user") === key).length;
  const members = users.filter((u) => (u.role || "user") === selectedKey);

  const initDraft = () => ({ label: current.label, menus: effectiveMenus(selectedKey, customRoles), screen: isBuiltin ? "" : roleScreen({ ...(saved || {}), key: selectedKey, label: current.label }) });
  // 선택한 역할의 저장된 값으로 편집본을 만든다(저장된 값이 바뀌면 다시 맞춘다)
  const savedSig = JSON.stringify(saved || null);
  React.useEffect(() => {
    if (!current) { setDraft(null); return; }
    setDraft(initDraft());
  }, [scope, selectedKey, savedSig]); // eslint-disable-line react-hooks/exhaustive-deps

  const baseline = current ? JSON.stringify(initDraft()) : "";
  const baselineMenus = current ? effectiveMenus(selectedKey, customRoles) : {};
  const changedMenus = draft ? CUSTOMIZABLE_MENUS.filter((menu) => draft.menus[menu] !== baselineMenus[menu]) : [];
  const dirty = !!draft && JSON.stringify(draft) !== baseline;
  const flash = (t) => { setToast(t); setTimeout(() => setToast(""), 2200); };

  const pick = async (key) => {
    if (key === selectedKey) return true;
    if (saving || (dirty && !(await kpConfirm("저장하지 않은 변경이 있습니다. 버리고 다른 역할로 이동할까요?", { okText: "버리고 이동" })))) return;
    setSelectedKey(key); setTab("menus");
    return true;
  };
  const pickScope = async (company) => {
    if (saving || (company !== scope && dirty && !(await kpConfirm("저장하지 않은 변경이 있습니다. 버리고 적용 범위를 바꿀까요?", { okText: "버리고 이동" })))) return;
    if (company !== scope) {
      setScope(company);
      setSelectedKey("admin");
      setTab("menus");
    }
    setScopeQ("");
    setScopeOpen(false);
  };
  const setMenu = (m, v) => setDraft((d) => ({ ...d, menus: { ...d.menus, [m]: v } }));
  const setGroup = (g, v) => setDraft((d) => ({ ...d, menus: { ...d.menus, ...Object.fromEntries(g.menus.map((m) => [m, v])) } }));

  const save = async () => {
    if (!draft || !draft.label.trim()) return alert("역할 이름을 입력하세요.");
    setSaving(true);
    try {
      if (scope) await saveCompanyRole(scope, selectedKey, { label: lockScope ? current.label : draft.label.trim(), menus: draft.menus, ...(isBuiltin ? {} : { screen: draft.screen || "" }) });
      else await saveCustomRole(selectedKey, { label: draft.label.trim(), menus: draft.menus, ...(isBuiltin ? {} : { screen: draft.screen || "" }) });
      flash(scope ? `${scope} 전용으로 저장했습니다` : "저장했습니다");
    } catch (e) { alert(`저장 실패: ${e?.message || e}`); } finally { setSaving(false); }
  };
  const resetOrDelete = async () => {
    // 운송사 범위: 그 운송사 설정만 지우고 공통 설정으로 되돌린다(공통 역할 자체는 지우지 않음)
    if (scope && ovRoles[selectedKey]) {
      const onlyHere = !globalRoles.some((r) => r.key === selectedKey) && !isBuiltin;
      if (onlyHere && lockScope) return alert("역할 삭제는 최고관리자만 할 수 있습니다."); // ⭐ 2026-11-11
      if (!await kpConfirm(onlyHere ? `"${current?.label}"은 ${scope} 전용 역할입니다. 삭제할까요?` : `${scope}의 "${current?.label}" 설정을 지우고 전체 운송사 공통 설정으로 되돌릴까요?`)) return;
      await deleteCompanyRole(scope, selectedKey);
      if (onlyHere) setSelectedKey("admin");
      flash("운송사 설정을 지웠습니다");
      return;
    }
    if (scope) return alert("이 역할은 이 운송사 전용 설정이 없습니다(공통 설정을 따르는 중). 공통 설정은 위에서 '전체 운송사'를 고른 뒤 바꿔 주세요.");
    if (!isBuiltin) return alert("기본 역할은 삭제할 수 없습니다."); // ⭐ 2026-11-11 최고관리자가 만든 역할도 기본 — 삭제 잠금
    if (!await kpConfirm(`"${current?.label}" 역할을 처음 기본값으로 되돌릴까요?`)) return;
    await deleteCustomRole(selectedKey);
    flash("기본값으로 되돌렸습니다");
  };
  const createRole = async () => {
    const label = newLabel.trim();
    if (!label) return alert("새 역할 이름을 입력하세요.");
    const key = genRoleKey();
    const menus = copyFrom ? effectiveMenus(copyFrom, customRoles) : defaultMenuAccess();
    if (lockScope) return; // 새 역할은 최고관리자만
    await saveCustomRole(key, { label, menus }); // ⭐ 2026-11-11 늘 전체 운송사 공통(기본) 역할로 만든다
    setCreating(false); setNewLabel(""); setCopyFrom("");
    setSelectedKey(key); setTab("menus");
    flash("새 역할을 만들었습니다");
  };
  const changeUserRole = async (u, role) => {
    const lb = allEditable.find((r) => r.key === role)?.label || roleLabels[role] || ROLE_LABELS[role] || role;
    if (!await kpConfirm(`${u.name || u.email}님의 역할을 "${lb}"(으)로 바꿀까요?`)) return;
    try { await updateDoc(doc(db, "users", u.id), { role }); flash("역할을 바꿨습니다"); } catch (e) { alert(`변경 실패: ${e?.message || e}`); }
  };

  const renderRole = (r) => {
    const active = r.key === selectedKey;
    return (
      <button key={r.key} type="button" onClick={() => pick(r.key)} aria-pressed={active}
        title={ROLE_DESC[r.key] || "기본 역할"}
        className={`flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[13px] transition ${active ? "bg-[#E7EFFC] font-bold text-[#1B2B4B]" : "text-gray-700 hover:bg-gray-50"}`}>
        <span className="min-w-0 flex-1 truncate">{r.label}</span>
        <span className="shrink-0 text-[12px] tabular-nums text-gray-500">{memberCount(r.key)}명</span>
      </button>
    );
  };
  const [roleQ, setRoleQ] = React.useState("");
  const qMatch = (r) => String(r.label).includes(roleQ.trim());
  const fixedMatches = FIXED_ROLES.filter(qMatch);
  const menuQuery = menuQ.trim().toLocaleLowerCase();
  const filteredGroups = draft ? MENU_GROUPS.map((group) => ({
    ...group,
    visibleMenus: group.menus.filter((menu) =>
      (!levelFilter || (draft.menus[menu] || "hidden") === levelFilter) &&
      [group.title, menuName(menu), MENU_DESC[menu]].some((value) => value?.toLocaleLowerCase().includes(menuQuery))
    ),
  })).filter((group) => group.visibleMenus.length) : [];
  const comparisonRoles = [{ key: "totalMaster", label: "최고관리자" }, ...allEditable];
  const activeCompareKeys = compareKeys ?? comparisonRoles.map((role) => role.key);
  const compared = comparisonRoles.filter((role) => activeCompareKeys.includes(role.key)).map((role) => ({
    ...role,
    menus: role.key === "totalMaster"
      ? Object.fromEntries(CUSTOMIZABLE_MENUS.map((menu) => [menu, "write"]))
      : effectiveMenus(role.key, customRoles),
  }));
  const comparisonGroups = MENU_GROUPS.map((group) => ({
    ...group,
    menus: group.menus.filter((menu) => !differencesOnly || new Set(compared.map((role) => role.menus[menu] || "hidden")).size > 1),
  })).filter((group) => group.menus.length);

  return (
    <div className="space-y-4">
      {toast && <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[99999] bg-[#1B2B4B] text-white px-5 py-2.5 rounded-xl shadow-lg text-[13px] font-semibold">{toast}</div>}

      {/* 🏢 적용 범위 — 전체 운송사 공통 / 특정 운송사 전용 (⭐ 2026-11-11 최고관리자에게만 보인다) */}
      {!lockScope && <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#DCE3EE] bg-white px-4 py-3 text-[#1B2B4B]">
        <div className="min-w-0">
          <div className="text-[12px] font-bold text-gray-500">적용 범위</div>
          <div className="text-[17px] font-black">{scope ? `${scope} 전용 권한` : "전체 운송사 공통 권한"}</div>
          <div className="text-[12px] text-gray-500">{scope ? "여기서 바꾼 내용은 이 운송사에만 적용되고, 바꾸지 않은 역할은 공통 설정을 그대로 따릅니다" : "운송사를 고르면 그 운송사만 따로 권한을 바꿀 수 있습니다(예: A운송사만 관리자에게 인사관리부 열기)"}</div>
        </div>
        {!lockScope && <div className="ml-auto flex items-center gap-2 relative">
          {scope && <button onClick={() => pickScope("")} className="h-10 px-4 rounded-xl bg-white border border-[#DCE3EE] text-[13px] font-bold">전체 운송사로</button>}
          <div className="relative">
            <input value={scopeQ} onChange={(e) => { setScopeQ(e.target.value); setScopeOpen(true); }} onFocus={() => setScopeOpen(true)} placeholder="운송사 검색해서 고르기" className="h-10 w-[240px] px-3.5 rounded-xl border border-[#DCE3EE] bg-white text-[#0F1A30] text-[13.5px] font-semibold outline-none" />
            {scopeOpen && (
              <div className="absolute right-0 top-11 z-50 w-[280px] max-h-[320px] overflow-y-auto rounded-xl bg-white border border-gray-200 shadow-xl p-1" onMouseLeave={() => setScopeOpen(false)}>
                {companies.filter((c) => !scopeQ.trim() || c.includes(scopeQ.trim())).map((c) => (
                  <button key={c} onClick={() => pickScope(c)} className={`w-full text-left px-3 py-2 rounded-lg text-[13.5px] font-bold ${scope === c ? "bg-[#EEF3FB] text-[#1B2B4B]" : "text-gray-700 hover:bg-gray-50"}`}>
                    {c}<span className="ml-2 text-[11.5px] font-semibold text-gray-400">{allUsers.filter((u) => String(u.companyName || "").trim() === c).length}명</span>
                  </button>
                ))}
                {!companies.filter((c) => !scopeQ.trim() || c.includes(scopeQ.trim())).length && <div className="px-3 py-4 text-center text-[12.5px] text-gray-400">검색 결과가 없습니다</div>}
              </div>
            )}
          </div>
        </div>}
      </div>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-black text-[#1B2B4B]">권한 관리</h1>
        <div className="inline-flex rounded-lg bg-gray-100 p-1">
          {[["edit", "역할별 설정"], ["matrix", "한눈에 비교"]].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
              className={`rounded-md px-4 py-1.5 text-[13px] font-bold ${view === key ? "bg-white text-[#1B2B4B] shadow-sm" : "text-gray-600"}`}>{label}</button>
          ))}
        </div>
      </div>

      {view === "matrix" ? (
        <div className="rounded-xl border border-[#DCE3EE] bg-white">
          <div className="flex flex-wrap items-start gap-4 border-b border-gray-100 p-4 text-[13px]">
            <details className="rounded-lg border border-[#DCE3EE] px-3 py-2">
              <summary className="cursor-pointer font-bold">비교할 역할 · {compared.length}개</summary>
              <div className="mt-3 flex gap-3 text-[#2D4C82]">
                <button type="button" onClick={() => setCompareKeys(null)}>전체 선택</button>
                <button type="button" onClick={() => setCompareKeys([])}>선택 해제</button>
              </div>
              <div className="mt-2 grid max-h-56 gap-2 overflow-y-auto sm:grid-cols-2">
                {comparisonRoles.map((role) => (
                  <label key={role.key} className="flex items-center gap-2">
                    <input type="checkbox" checked={activeCompareKeys.includes(role.key)} onChange={(e) => {
                      const checked = e.target.checked;
                      setCompareKeys((keys) => checked
                        ? [...(keys ?? activeCompareKeys), role.key]
                        : (keys ?? activeCompareKeys).filter((key) => key !== role.key));
                    }} />
                    {role.label}
                  </label>
                ))}
              </div>
            </details>
            <label className="flex items-center gap-2 py-2">
              <input type="checkbox" checked={differencesOnly} onChange={(e) => setDifferencesOnly(e.target.checked)} /> 차이만 보기
            </label>
          </div>
          {!compared.length || !comparisonGroups.length ? (
            <p className="p-8 text-center text-[13px] text-gray-500">{!compared.length ? "비교할 역할을 선택하세요." : "선택한 역할의 권한 차이가 없습니다."}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-[#1B2B4B] text-white">
                  <tr>
                    <th scope="col" className="px-4 py-3 text-left">메뉴</th>
                    {compared.map((role) => <th scope="col" key={role.key} className="whitespace-nowrap px-3 py-3">{role.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {comparisonGroups.map((group) => (
                    <React.Fragment key={group.title}>
                      <tr className="bg-gray-50"><th colSpan={compared.length + 1} className="px-4 py-2 text-left text-[#1B2B4B]">{group.title}</th></tr>
                      {group.menus.map((menu) => (
                        <tr key={menu} className="border-t border-gray-100">
                          <th scope="row" className="whitespace-nowrap px-4 py-2.5 text-left">{menuName(menu)}</th>
                          {compared.map((role) => {
                            const value = role.menus[menu] || "hidden";
                            const label = LEVELS.find((level) => level.v === value)?.label;
                            const style = `inline-block rounded-md px-2 py-1 text-[12px] font-bold ${LEVEL_STYLE[value]}`;
                            return (
                              <td key={role.key} className="px-3 py-2 text-center">
                                {role.key === "totalMaster" ? <span className={style}>{label}</span> :
                                  <button type="button" data-no-lookup-toast title={`${role.label} 설정 열기`} className={style}
                                    onClick={async () => { if (await pick(role.key)) setView("edit"); }}>{label}</button>}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 items-start lg:grid-cols-[minmax(220px,25%)_minmax(0,1fr)]">
          <div className="flex flex-col overflow-hidden rounded-xl border border-[#DCE3EE] bg-white lg:sticky lg:top-3 lg:max-h-[calc(100vh-140px)]">
            <div className="space-y-3 border-b border-gray-100 px-4 py-3">
              <h2 className="text-[15px] font-black text-[#1B2B4B]">역할 {allEditable.length + FIXED_ROLES.length}개</h2>
              <input value={roleQ} onChange={(e) => setRoleQ(e.target.value)} aria-label="역할 이름 검색" placeholder="역할 이름 검색" autoComplete="off"
                className="w-full rounded-lg border border-[#DCE3EE] px-3 py-2 text-[13px]" />
            </div>
            <div className="max-h-72 flex-1 overflow-y-auto p-2 lg:max-h-none">
              {/* ⭐ 2026-11-11 역할 목록은 "기본" 하나 — 새 역할 만들기는 최고관리자만 */}
              {!lockScope && !creating && (
                <button onClick={() => setCreating(true)} className="mb-2 w-full rounded-lg border border-[#DCE3EE] py-2 text-[13px] font-bold text-[#1B2B4B] hover:bg-gray-50">+ 새 역할 만들기</button>
              )}
              {!lockScope && creating && (
                <div className="rounded-xl border border-[#1B2B4B]/30 bg-white p-3 space-y-2 mb-2">
                  <input ref={imeFocusRef} autoComplete="off" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="역할 이름 (예: 부관리자)" className="w-full border border-[#DCE3EE] rounded-lg px-3 py-2 text-[13px] outline-none focus:border-[#1B2B4B]" />
                  <CustomSelect value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} className="w-full border border-[#DCE3EE] rounded-lg px-3 py-2 text-[13px] outline-none bg-white">
                    <option value="">처음부터 (HOME만 보이게)</option>
                    {allEditable.map((r) => <option key={r.key} value={r.key}>{r.label} 권한 복사해서 시작</option>)}
                  </CustomSelect>
                  <div className="text-[11.5px] text-[#7A8AA8]">새 역할은 모든 운송사에 기본 역할로 들어갑니다.</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => { setCreating(false); setNewLabel(""); }} className="py-2 rounded-lg border border-[#DCE3EE] text-[12.5px] font-bold text-gray-600">취소</button>
                    <button onClick={createRole} className="py-2 rounded-lg bg-[#1B2B4B] text-white text-[12.5px] font-bold">만들기</button>
                  </div>
                </div>
              )}
              {allEditable.filter(qMatch).map(renderRole)}
              {fixedMatches.length > 0 && (
                <details key={roleQ.trim()} open={roleQ.trim() ? true : undefined} className="mt-2 border-t border-gray-100 px-3 py-2.5">
                  <summary className="cursor-pointer text-[13px] font-bold text-gray-600">고정 역할 {fixedMatches.length}개</summary>
                  <ul className="mt-2 space-y-2">
                    {fixedMatches.map((role) => (
                      <li key={role.key} className="text-[12px] text-gray-500">
                        <div className="flex justify-between gap-2"><strong className="text-[#1B2B4B]">{role.label}</strong>{memberCount(role.key)}명</div>
                        <div>{role.desc}</div>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {!fixedMatches.length && !allEditable.some(qMatch) && <p className="px-3 py-2 text-[13px] text-gray-500">검색 결과가 없습니다.</p>}
            </div>
          </div>

          {/* 오른쪽: 편집 */}
          {!draft ? (
            <div className="bg-white rounded-2xl border border-gray-200 text-center py-20 text-[13px] text-gray-500">왼쪽에서 역할을 고르세요.</div>
          ) : (
            <div className="bg-white rounded-xl border border-[#DCE3EE]">
              <div className="px-4 sm:px-6 py-4 border-b border-gray-100 flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1 basis-full sm:basis-auto">{/* 📱 2026-11-10 휴대폰 — 역할 이름 한 줄 전체, 버튼은 아래 줄 */}
                  <input aria-label="역할 이름" value={draft.label} readOnly={!!lockScope} title={lockScope ? "역할 이름은 최고관리자만 바꿉니다" : undefined} onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
                    className="text-[19px] font-black text-[#1B2B4B] outline-none border-b-2 border-transparent focus:border-[#1B2B4B] bg-transparent w-full max-w-[320px]" />
                  <div className="text-[12px] text-gray-500 mt-0.5">기본 역할{lockScope ? " · 우리 회사 적용" : ""} · 직원 {members.length}명{dirty && <span className="ml-2 text-amber-600 font-bold">● 저장 안 됨</span>}</div>
                </div>
                {(scope ? (!!ovRoles[selectedKey] && !(lockScope && !isBuiltin && !globalRoles.some((r) => r.key === selectedKey))) : (saved && isBuiltin)) && (
                  <button onClick={resetOrDelete} className="text-[12.5px] font-bold text-gray-500 hover:text-red-600 whitespace-nowrap">{scope ? (lockScope ? "기본값으로 되돌리기" : "이 운송사 설정 지우기") : "기본값으로"}</button>
                )}
                {scope && !ovRoles[selectedKey] && <span className="text-[12px] font-bold text-gray-400 whitespace-nowrap">기본 설정 그대로</span>}
              </div>

              <div className="px-6 pt-3 flex gap-1 border-b border-gray-100">
                {[["menus", "메뉴 권한"], ["members", `소속 직원 ${members.length}`]].map(([k, l]) => (
                  <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-[13px] font-bold border-b-2 -mb-px ${tab === k ? "border-[#1B2B4B] text-[#1B2B4B]" : "border-transparent text-gray-500"}`}>{l}</button>
                ))}
              </div>

              {tab === "menus" ? (
                <div className="space-y-4 p-4 sm:p-6">
                  {!isBuiltin && !lockScope && (
                    <div className="rounded-xl border border-gray-200 px-4 py-3 flex flex-wrap items-center gap-3">
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-black text-[#1B2B4B]">로그인하면 보이는 화면</div>
                        <div className="text-[11.5px] text-gray-500">경영 브리핑 화면 = 경영 브리핑·일일 경영 보고·결재 대기·임원 스케줄·직원 정보 (상단 [전체 메뉴]를 누르면 아래 메뉴 권한 화면으로 바뀌어요)</div>{/* ⭐ 2026-11-17 "임원 화면" 낱말 정리 */}
                      </div>
                      <div className="ml-auto inline-flex rounded-xl bg-gray-100 p-1">
                        {ROLE_SCREENS.map(([k, l]) => <button key={k || "normal"} onClick={() => setDraft((d) => ({ ...d, screen: k }))} className={`px-3.5 py-1.5 rounded-lg text-[12.5px] font-bold ${(draft.screen || "") === k ? "bg-white text-[#1B2B4B] shadow-sm" : "text-gray-500"}`}>{l}</button>)}
                      </div>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {LEVELS.slice().reverse().map((level) => (
                      <span key={level.v} className={`rounded-md px-2 py-1 text-[12px] font-bold tabular-nums ${LEVEL_STYLE[level.v]}`}>
                        {level.label} {CUSTOMIZABLE_MENUS.filter((menu) => (draft.menus[menu] || "hidden") === level.v).length}
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <input value={menuQ} onChange={(e) => setMenuQ(e.target.value)} aria-label="메뉴 검색" placeholder="메뉴 검색"
                      className="min-w-36 flex-1 rounded-lg border border-[#DCE3EE] px-3 py-2" />
                    <select aria-label="권한 상태 필터" value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className="rounded-lg border border-[#DCE3EE] bg-white px-2 py-2">
                      <option value="">권한 상태 · 전체</option>
                      {LEVELS.map((level) => <option key={level.v} value={level.v}>{level.label}</option>)}
                    </select>
                    <select aria-label="일괄 설정" value="" onChange={(e) => {
                      const action = e.target.value;
                      const separator = action.indexOf(":");
                      const type = action.slice(0, separator);
                      const value = action.slice(separator + 1);
                      if (type === "preset") setDraft((d) => ({ ...d, menus: PRESETS[Number(value)].make() }));
                      if (type === "copy") setDraft((d) => ({ ...d, menus: effectiveMenus(value, customRoles) }));
                    }} className="max-w-full rounded-lg border border-[#DCE3EE] bg-white px-2 py-2">
                      <option value="">일괄 설정</option>
                      <optgroup label="모든 메뉴">{PRESETS.map((preset, index) => <option key={preset.label} value={`preset:${index}`}>{preset.label}</option>)}</optgroup>
                      <optgroup label="다른 역할 권한 복사">
                        {allEditable.filter((role) => role.key !== selectedKey).map((role) => <option key={role.key} value={`copy:${role.key}`}>{role.label}</option>)}
                      </optgroup>
                    </select>
                  </div>
                  <div className="overflow-hidden rounded-xl border border-[#DCE3EE]">
                    <table className="w-full text-[13px]">
                      <thead className="bg-gray-50 text-[#1B2B4B]">
                        <tr><th scope="col" className="px-4 py-2.5 text-left">메뉴</th><th scope="col" className="w-28 px-3 py-2.5 text-right">권한</th></tr>
                      </thead>
                      {filteredGroups.map((group) => {
                        const filtering = !!(menuQuery || levelFilter);
                        const expanded = filtering || !!openGroups[group.title];
                        const first = draft.menus[group.menus[0]] || "hidden";
                        const uniform = group.menus.every((menu) => (draft.menus[menu] || "hidden") === first);
                        return (
                          <tbody key={group.title} className="border-t border-[#DCE3EE]">
                            <tr className="bg-[#F5F7FA]">
                              <th scope="rowgroup" className="text-left">
                                <button type="button" aria-expanded={expanded} disabled={filtering} onClick={() => setOpenGroups((groups) => ({ ...groups, [group.title]: !expanded }))}
                                  className="flex w-full items-center gap-2 px-4 py-2.5 text-left font-bold text-[#1B2B4B]">
                                  <span aria-hidden="true">{expanded ? "▾" : "▸"}</span>{group.title}
                                  <span className="text-[11px] font-normal text-gray-500">{group.visibleMenus.length}개</span>
                                </button>
                              </th>
                              <td className="px-3 py-1 text-right">
                                {expanded && !filtering && <PermissionSelect label={`${group.title} 묶음 권한`} value={uniform ? first : ""} onChange={(value) => setGroup(group, value)} />}
                              </td>
                            </tr>
                            {expanded && group.visibleMenus.map((menu) => (
                              <tr key={menu} className="border-t border-gray-100">
                                <th scope="row" className="px-4 py-2.5 pl-8 text-left font-bold text-gray-800">
                                  {menuName(menu)}
                                  <div className="text-[11.5px] font-normal text-gray-500">{MENU_DESC[menu]}</div>
                                </th>
                                <td className="px-3 py-2 text-right">
                                  <PermissionSelect label={`${menuName(menu)} 권한`} value={draft.menus[menu] || "hidden"} onChange={(value) => setMenu(menu, value)} />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        );
                      })}
                    </table>
                    {!filteredGroups.length && <p className="p-6 text-center text-[13px] text-gray-500">조건에 맞는 메뉴가 없습니다.</p>}
                  </div>
                  <div className="text-[12px] text-gray-500">※ 관리자메뉴·관리자센터는 권한을 다루는 화면이라 여기서 열 수 없습니다(최고관리자·관리자 전용).</div>
                </div>
              ) : (
                <div className="overflow-x-auto p-4 sm:p-6">
                  {members.length === 0 ? (
                    <div className="text-center py-12 text-[13px] text-gray-500">이 역할을 쓰는 직원이 없습니다. 아래 다른 역할의 직원을 이 역할로 옮기려면 그 역할을 선택해 "소속 직원"에서 바꾸세요.</div>
                  ) : (
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="text-gray-500 text-[12px] border-b border-gray-200">
                          {["이름", "이메일", "회사", "부서 · 직책", "역할 바꾸기"].map((h) => <th key={h} className="py-2 text-left font-semibold">{h}</th>)}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {members.map((u) => (
                          <tr key={u.id}>
                            <td className="py-2.5 font-bold text-gray-800">{u.name || "-"}</td>
                            <td className="py-2.5 text-gray-500">{u.email}</td>
                            <td className="py-2.5 text-gray-600">{u.companyName || "-"}</td>
                            <td className="py-2.5 text-gray-600">{[u.team, u.position].filter(Boolean).join(" · ") || "-"}</td>
                            <td className="py-2.5">
                              <CustomSelect value={u.role || "user"} onChange={(e) => changeUserRole(u, e.target.value)} className="border border-[#DCE3EE] rounded-lg px-2 py-1 text-[12.5px] bg-white">
                                {/* 🏢 2026-11-04 부서에 맞는 역할만(지금 역할은 늘 남김) */}
                                {(() => { const l = rolesForTeam(u.team, allEditable.map((r) => [r.key, r.label]), customRoles); return l.some(([k]) => k === (u.role || "user")) ? l : [[u.role || "user", current?.label || u.role], ...l]; })().map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                              </CustomSelect>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
              {dirty && (
                <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 border-t border-[#DCE3EE] bg-white px-4 py-3 text-[13px]">
                  {changedMenus.length > 0 ? (
                    <details className="mr-auto">
                      <summary className="cursor-pointer font-bold text-[#2D4C82]">메뉴 권한 변경 {changedMenus.length}개</summary>
                      <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-[12px] text-gray-600">
                        {changedMenus.map((menu) => <li key={menu}>{menuName(menu)} · {LEVELS.find((level) => level.v === (baselineMenus[menu] || "hidden"))?.label} → {LEVELS.find((level) => level.v === (draft.menus[menu] || "hidden"))?.label}</li>)}
                      </ul>
                    </details>
                  ) : <span className="mr-auto font-bold text-[#2D4C82]">역할 설정 변경</span>}
                  <button type="button" onClick={() => setDraft(initDraft())} disabled={saving} className="rounded-lg border border-[#DCE3EE] px-4 py-2 font-bold text-gray-600 disabled:opacity-50">되돌리기</button>
                  <button type="button" onClick={save} disabled={saving} className="rounded-lg bg-[#1B2B4B] px-5 py-2 font-bold text-white disabled:opacity-50">{saving ? "저장 중…" : "저장"}</button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
