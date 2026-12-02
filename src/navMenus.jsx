// src/navMenus.jsx
// ⭐ 2026-11-01 상단 메뉴 마우스 올리면 세부 메뉴가 부드럽게 펼쳐진다(모든 팀 공통)
//  · MENU_SUBS: 상단 메뉴 → 그 화면 왼쪽 메뉴(KpSubNav code / AdminShell badgeLabel)의 항목
//  · 세부 메뉴를 누르면 그 메뉴 화면을 열고, 화면의 왼쪽 메뉴가 해당 항목으로 바로 이동한다(useSubnavTarget)
import React from "react";
import { createPortal } from "react-dom";
import { SWITCH_ROLES, readSwitchView } from "./customRoles";
import { approvalSubs } from "./menuTree";
import { useListKeys } from "./useListKeys";
import { menuName } from "./execMenus"; // 🏷 2026-11-10 배차관리 → 오더등록(보이는 이름)

const MONO = "'Noto Sans KR','Apple SD Gothic Neo','맑은 고딕','Malgun Gothic',sans-serif";

// ⭐ 2026-11-02 화면 점검 — 기본 세부 메뉴 이름을 실제 화면 왼쪽 메뉴 이름과 똑같이 맞춤(매출관리·전자결재·자금관리·인사관리부의 "A · B" → "A·B").
//   과태료·사고 서류는 지입차관리가 아니라 기사관리 › 서류관리로 옮겨졌으므로 지입차관리에는 넣지 않는다(FleetManagement.jsx 왼쪽 메뉴에 없음).
export const MENU_SUBS = {
  HOME: { code: "HOME", items: [["대시보드", "대시보드"], ["공지사항", "공지사항"], ["execsched", "임원 일정"], ["teamsched", "직원 일정"], ["rules", "사내 규정"], ...approvalSubs("ap:"), ["mail", "사내메일함"]] }, // ⭐ 2026-11-10 메뉴 통일 — 홈 왼쪽 메뉴와 같은 순서(게시판은 권한마다 달라 화면을 열면 등록)
  배차현황: { code: "DISPATCH", items: [["배차현황", "배차현황"], ["미배차현황", "미배차현황"], ["고정노선현황", "고정노선현황"], ["인수증관리", "인수증관리"]] }, // ⭐ 2026-11-10 인수증관리 탭 추가
  단가표: { code: "RATE CARD", items: [["노선별", "노선별 단가표"], ["다목적지", "다목적지 단가표"], ["manual", "직접 작성"], ["history", "발행 이력"]] },
  기사관리: { code: "DRIVERS", items: [["d:전체", "기사관리 › 전체 기사"], ["d:일반", "기사관리 › 일반"], ["d:직영", "기사관리 › 직영"], ["d:지입", "기사관리 › 지입"], ["d:임대", "기사관리 › 임대"], ["d:블랙", "기사관리 › 블랙"], ["acc:pending", "기사 앱 계정 › 가입 승인"], ["acc:drivers", "기사 앱 계정 › 승인된 기사"], ["fork", "지게차 기사"], ["docs:driver", "서류관리 › 기사 제출 서류"], ["docs:penalty", "서류관리 › 과태료 · 사고 서류"]] }, // ⭐ 2026-11-10 메뉴 통일 — 기사관리 왼쪽 메뉴(KpSubNav DRIVERS)와 같게
  거래처관리: { code: "CLIENTS", items: [["하차지거래처", "상하차지거래처"], ["기본거래처", "기본거래처"]] }, // ⭐ 2026-11-02 고정거래처관리 메뉴 제거 · 하차지거래처 → 상하차지거래처(key는 그대로)
  매출관리: { code: "REVENUE", items: [["dashboard", "매출 대시보드"], ["target", "목표·전망"], ["clients", "거래처 순위·신규"], ["trend", "거래처 동향 분석"], ["yearly", "연간 요약"], ["query", "거래처 기간 조회"]] },
  정산관리: { code: "SETTLEMENT", items: [["홈", "정산 홈"], ["거래처정산", "거래처정산"], ["지급관리", "용차지급관리"], ["지입정산관리", "지입정산관리"], ["지게차지급", "지게차 · 외부 지급"]] }, // ⭐ 2026-11-10 지게차 지급 추가 · 2026-11-25 외부 지급 탭
  전자결재: { code: "E-APPROVAL", items: approvalSubs() }, // ⭐ 2026-11-10 메뉴 통일 — src/menuTree.js 한 곳(계약서 포함)
  회계관리: { code: "ACCOUNTING", items: [["overview", "회계 개요"], ["book", "회계 장부"], ["payroll", "급여 계산"], ["retire", "퇴직 정산"]] }, // ⭐ 2026-11-10 급여 계산 추가(화면 왼쪽 메뉴와 같게)
  영업관리: { code: "SALES", items: [["overview", "영업 현황"], ["incentive", "인센티브"], ["ranking", "팀 순위"], ["pipeline", "영업 기회"], ["accounts", "거래처 담당"], ["activity", "영업 활동"], ["policy", "목표 · 규정"]] }, // 💼 2026-11-10 영업팀
  자금관리: { code: "FINANCE", items: [["funds", "자금 현황"], ["book", "수입·지출 장부"], ["bank", "통장 내역"]] }, // 🏦 2026-11-24 통장 내역 탭(FundsBoard 왼쪽 메뉴와 같게)
  인사관리부: { code: "HUMAN RESOURCES", items: [["edit", "인사관리 › 직원관리"], ["rec:이력서", "인사관리 › 이력서"], ["rec:근태/근속", "인사관리 › 근태 · 근속"], ["rec:인사발령", "인사관리 › 인사발령"], ["rec:인사발령 이력", "인사관리 › 인사발령 이력"], ["fleet:전체", "지입관리"], ["register", "직원 등록"], ["attendance", "출근기록부"], ["leave", "연차 관리"], ["safety", "안전교육"], ["settings", "직책·부서 설정"], ["obit", "부고 알림"]] }, // ⭐ 2026-11-10 메뉴 통일 · 🔎 2026-11-25 지입관리 · 안전교육도 검색 · 속메뉴에
  회사관리: { code: "COMPANY", items: [["회사정보", "회사정보"], ["조직도", "조직도"], ["운임 규칙", "운임 규칙"], ["내정보", "내정보"], ["내 이력서", "내 이력서"], ["출근기록부", "출근기록부"]] }, // ⭐ 2026-11-10 메뉴 통일 — 회사관리 왼쪽 메뉴와 같게(요금제·권한에 따라 빠지는 칸은 화면을 열면 맞춰짐)
  운임조회: { code: "FARE LOOKUP", items: [["전국운임조회", "전국운임조회"], ["자사운임표", "자사운임표"]] },
  지입차관리: { code: "FLEET CONTROL", items: [["tracking", "관제현황"], ["route", "노선관리"], ["fixed", "고정노선"], ["history", "이력 조회"], ["attendance", "기사 출근 현황"], ["vehicle", "차량 관리"], ["expense", "차량 비용 영수증"], ["photos", "정기 차량 사진"], ["registration", "기사 등록 관리"]] },
  관리자메뉴: { code: "ADMIN", items: [["members", "회원 관리"], ["linked", "연동 화주사"], ["transmit", "화주사 전송"], ["inquiries", "화주사 문의"], ["loginSessions", "로그인 관리"], ["billing", "구독 · 결제"], ["setup", "초기 설정 · 튜토리얼"], ["copyTemplate", "기사복사 문구"]] }, // 관리자메뉴는 권한마다 칸이 크게 달라 공통 칸만 — 화면을 한 번 열면 그 사람이 실제로 보는 칸으로 맞춰진다(registerSubnav)
};

// ⭐ 2026-11-06 점검 — 없어진 세부 메뉴가 상단 메뉴에 계속 보이던 문제
//   예전에 한 번 연 화면의 왼쪽 메뉴가 브라우저(localStorage)에 기억돼 있어서, 메뉴를 지운 뒤에도
//   온도 관제·적재함 카메라·고정거래처관리 등이 마우스를 올리면 그대로 펼쳐졌다.
//   · REMOVED_SUBS: 지운 세부 메뉴 key — 기억된 목록에서도 항상 뺀다
//   · 휴대폰 화면(KpSubNav 휴대폰 모드)은 PC와 탭 key·구성이 달라 기억하지 않는다(PC 상단 메뉴가 모바일 목록으로 바뀌던 문제)
export const REMOVED_SUBS = {
  "FLEET CONTROL": ["temperature", "cargo-camera", "penalty", "settlement", "temp", "camera"],
  CLIENTS: ["고정거래처관리", "고정노선관리", "하차지", "기본"],
  DRIVERS: [],
  "HUMAN RESOURCES": ["rules"], // 🧹 2026-12-02 사내 규정은 HOME 한 곳
};
const cleanFor = (code, items) => {
  const rm = new Set(REMOVED_SUBS[code] || []);
  return (items || []).filter((x) => x && x[0] && x[1] && !rm.has(String(x[0])) && !/온도\s*관제|적재함\s*카메라/.test(String(x[1])));
};
// PC 화면이 왼쪽 메뉴를 등록하지 않는 메뉴(지입차관리) — 예전에 휴대폰 화면이 남긴 목록은 쓰지 않고 항상 기본 목록
const NO_REG = new Set(["FLEET CONTROL"]);
const isPhoneWidth = () => { try { return window.innerWidth < 768; } catch { return false; } };

// ⭐ 실제 화면의 왼쪽 메뉴를 기억 — 팀·권한마다 보이는 항목이 달라서, 한 번이라도 연 화면은 그 사람이 실제로 보는 항목만 펼친다
const REG_KEY = (code) => { let r = ""; try { const rr = localStorage.getItem("role") || ""; r = rr + (SWITCH_ROLES[rr] ? `-${readSwitchView(rr)}` : ""); } catch { /* 무시 */ } return `kpSubnavReg:${r}:${code}`; }; // 화면 전환 역할(통합관리자·통합인사관리자)은 화면별로
const _reg = {};
export function registerSubnav(code, items) {
  if (!code || !Array.isArray(items) || !items.length) return;
  if (isPhoneWidth()) return; // ⭐ 2026-11-06 휴대폰 화면 목록은 PC 상단 메뉴에 쓰지 않는다
  const clean = cleanFor(code, items).map((x) => [String(x[0]), String(x[1])]);
  if (!clean.length) return;
  const j = JSON.stringify(clean);
  const k = REG_KEY(code);
  if (_reg[k] === j) return;
  _reg[k] = j;
  try { localStorage.setItem(k, j); } catch { /* 무시 */ }
}
function registeredItems(code) {
  if (NO_REG.has(code)) return null;
  try { const k = REG_KEY(code); const j = _reg[k] || localStorage.getItem(k); const v = j ? cleanFor(code, JSON.parse(j)) : null; return v && v.length ? v : null; } catch { return null; }
}

// 🔎 2026-11-12 통합 검색 · 도움말 센터(src/QuickNav.jsx) — 상단 메뉴의 세부 메뉴 { code, items }(이 계정이 실제로 본 목록이 있으면 그것)
export function subItemsOf(menu) {
  const base = MENU_SUBS[menu];
  if (!base) return null;
  const reg = registeredItems(base.code);
  return { code: base.code, items: reg && reg.length ? reg : cleanFor(base.code, base.items) };
}

// 세부 메뉴 이동 요청 — 화면이 아직 안 열렸으면 열린 뒤(3초 안) 적용
export function emitSubnav(code, key) {
  try { window.__kpPendingSub = { code, key, at: Date.now() }; } catch { /* 무시 */ } // 화면이 늦게 열려도(처음 불러오기) 10초 안이면 적용
  try { window.dispatchEvent(new CustomEvent("kp:subnav", { detail: { code, key } })); } catch { /* 무시 */ }
}
// KpSubNav · AdminShell에서 — 이 화면(code)의 항목(keys)으로 이동 요청이 오면 onSelect(key)
export function useSubnavTarget(code, keys, onSelect, labeled = null) {
  const ref = React.useRef({ keys, onSelect });
  ref.current = { keys, onSelect };
  const regJson = labeled ? JSON.stringify(labeled) : "";
  React.useEffect(() => { if (labeled) registerSubnav(code, labeled); }, [code, regJson]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    const apply = (d) => {
      if (!d || d.code !== code) return false;
      const ks = ref.current.keys || [];
      if (!ks.includes(d.key)) return false;
      ref.current.onSelect?.(d.key);
      return true;
    };
    const p = (() => { try { return window.__kpPendingSub; } catch { return null; } })();
    if (p && Date.now() - p.at < 10000 && apply(p)) { try { window.__kpPendingSub = null; } catch { /* 무시 */ } }
    const h = (e) => { if (apply(e.detail)) { try { window.__kpPendingSub = null; } catch { /* 무시 */ } } };
    window.addEventListener("kp:subnav", h);
    return () => window.removeEventListener("kp:subnav", h);
  }, [code]);
}

// 상단 메뉴 버튼을 감싸서 — 마우스를 올리면 아래로 세부 메뉴 패널이 부드럽게 펼쳐진다
// badges — 세부 메뉴 항목별 숫자/"N" ({ key: 3 | "N" }) — 2026-11-02
export function NavHover({ menu, label, disabled = false, onOpenMenu, badges = null, children }) {
  const base = MENU_SUBS[menu];
  const reg = base ? registeredItems(base.code) : null;
  // ⭐ 2026-11-01 세부 메뉴가 있는 메뉴는 처음부터 항상 펼친다(한 번 연 화면은 그 사람이 실제로 보는 항목으로)
  const conf = base ? { code: base.code, items: reg && reg.length ? reg : cleanFor(base.code, base.items) } : null;
  const anchorRef = React.useRef(null);
  const panelRef = React.useRef(null);
  const [open, setOpen] = React.useState(false);
  const [shown, setShown] = React.useState(false);
  const [pos, setPos] = React.useState({ left: 0, top: 0 });
  const tIn = React.useRef(null); const tOut = React.useRef(null);
  const clear = () => { clearTimeout(tIn.current); clearTimeout(tOut.current); };
  const enter = () => {
    if (!conf || disabled) return;
    clear();
    tIn.current = setTimeout(show, 120);
  };
  const show = () => {
    const r = anchorRef.current?.getBoundingClientRect();
    if (r) setPos({ left: Math.max(8, Math.min(window.innerWidth - 248, r.left + r.width / 2 - 120)), top: r.bottom + 8 });
    setOpen(true);
    requestAnimationFrame(() => setShown(true));
  };
  const kbd = React.useRef(false); // 키보드로 펼쳤을 때만 포커스가 떠나면 닫는다(마우스 동작은 그대로)
  React.useEffect(() => { if (!open) kbd.current = false; }, [open]);
  // ⌨ 2026-11-13 키보드 — 상단 메뉴 버튼에 포커스가 있을 때 ↓ 로 펼치고(첫 항목 강조) ↑/↓ 이동 · Enter 이동 · Esc 닫기
  const keys = useListKeys({ open: open && !!conf, count: conf ? conf.items.length : 0, loop: true, containerRef: panelRef, triggerRef: anchorRef,
    onOpen: conf && !disabled ? () => { clear(); show(); } : undefined,
    onClose: () => { clear(); setShown(false); setOpen(false); },
    onPick: (i) => { const it = conf?.items[i]; if (it) pick(it[0]); } });
  const leave = () => {
    clear();
    tOut.current = setTimeout(() => { setShown(false); tOut.current = setTimeout(() => setOpen(false), 180); }, 140);
  };
  React.useEffect(() => () => clear(), []);
  React.useEffect(() => {
    if (!open) return undefined;
    // ⭐ 세부 메뉴 안을 스크롤(휠·스크롤바)할 땐 닫지 않는다 — 바깥 화면이 스크롤될 때만 닫는다
    const close = (e) => { if (e && e.type === "scroll" && panelRef.current && e.target instanceof Node && panelRef.current.contains(e.target)) return; setShown(false); setOpen(false); };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); };
  }, [open]);
  const pick = (key) => { clear(); setShown(false); setOpen(false); onOpenMenu?.(); setTimeout(() => emitSubnav(conf.code, key), 0); };
  return (
    <span ref={anchorRef} className="inline-flex" onMouseEnter={enter} onMouseLeave={leave} onKeyDown={(e) => { if (keys.onKeyDown(e)) kbd.current = true; }}
      onBlur={(e) => { const to = e.relatedTarget; if (kbd.current && !panelRef.current?.matches?.(":hover") && !(to instanceof Node && (anchorRef.current?.contains(to) || panelRef.current?.contains(to)))) leave(); }}
      onClickCapture={(e) => {
        // ⭐ 2026-11-01 버그수정 — 세부 메뉴(포털) 안을 눌러도 이 캡처가 먼저 돌아 패널을 지워 버려, 세부 메뉴 버튼의 onClick이 실행되지 않았다(어느 메뉴든 이동 안 됨)
        if (panelRef.current && e.target instanceof Node && panelRef.current.contains(e.target)) return;
        clear(); setShown(false); setOpen(false); /* 상단 메뉴 버튼을 누르면 펼친 세부 메뉴는 닫힌다 */
      }}>
      {children}
      {open && conf && createPortal(
        <div ref={panelRef} onMouseEnter={() => clear()} onMouseLeave={leave}
          /* ⭐ 포털이라 휠이 상단 메뉴(nav)까지 올라가 메뉴줄이 옆으로 밀리며 닫혔다 — 여기서 멈춘다 */
          onWheel={(e) => e.stopPropagation()}
          style={{
            position: "fixed", left: pos.left, top: pos.top, width: 240, zIndex: 2147482000,
            opacity: shown ? 1 : 0, transform: shown ? "translateY(0) scale(1)" : "translateY(-6px) scale(0.98)",
            transformOrigin: "50% 0", transition: "opacity 180ms ease, transform 200ms cubic-bezier(.2,.8,.2,1)",
            pointerEvents: shown ? "auto" : "none",
          }}>
          <div style={{ position: "absolute", top: -8, left: 0, right: 0, height: 8 }} />
          <div className="rounded-2xl overflow-hidden shadow-[0_24px_60px_rgba(5,10,25,0.45)] ring-1 ring-white/10" style={{ background: "linear-gradient(160deg,#0F1A30 0%,#152340 60%,#1B2B4B 100%)" }}>
            <div className="px-4 pt-3 pb-2 border-b border-white/10">
              <div className="text-[9.5px] font-extrabold tracking-[0.26em] text-[#8FB0F0]" style={{ fontFamily: MONO, fontVariantNumeric: "tabular-nums" }}>{conf.code}</div>
              <div className="text-[14px] font-black text-white mt-0.5">{label || menuName(menu)}</div>
            </div>
            <div className="p-1.5 overflow-y-auto" style={{ maxHeight: "min(70vh, 520px)", overscrollBehavior: "contain" }}>
              {conf.items.map(([key, l], i) => (
                <button key={key} type="button" {...keys.itemProps(i)} onClick={() => pick(key)}
                  className={`w-full flex items-center gap-2.5 px-3 h-10 rounded-xl text-left text-[13.5px] font-bold hover:text-white hover:bg-white/[0.08] transition ${keys.active(i) ? "text-white bg-white/[0.08]" : "text-white/80"}`}
                  style={{ transitionDelay: shown ? `${i * 18}ms` : "0ms" }}>
                  <span className="w-1.5 h-1.5 rotate-45 bg-[#8FB0F0]/70 shrink-0" />
                  <span className="truncate flex-1">{l}</span>
                  {(() => { const b = badges?.[key]; const on = typeof b === "string" ? !!b : b > 0; return on ? <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-[#FF3B30] text-white text-[11px] font-extrabold grid place-items-center tabular-nums shadow-[0_1px_2px_rgba(0,0,0,.18)]">{typeof b === "number" && b > 99 ? "99+" : b}</span> : null; })()}
                </button>
              ))}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </span>
  );
}

// ══════════════ 상단 메뉴 묶음(2026-11-14) ══════════════
//  홈 / 배차 / 운임 / 기사관리 / 거래처 / 매출 / 정산 / 지입차관리 / 부서 메뉴 / 회사관리
//  · 권한으로 보이는 메뉴만 묶는다. 묶음 안에 보이는 메뉴가 1개면 묶지 않고 그 메뉴를 그대로 보여 준다.
//  · PC 왼쪽 ≡ 메뉴 · 모바일 메뉴도 같은 묶음을 쓴다.
export const NAV_GROUPS = [
  { key: "home", label: "홈", items: ["HOME"] },
  { key: "dispatch", label: "배차", items: ["배차관리", "실시간배차현황", "배차현황"], prefix: ["biz:inland:"], biz: ["new", "live", "list", "pending", "deadline", "handoff", "dash"] },
  { key: "fare", label: "운임", items: ["단가표", "운임조회"], biz: ["fare"] },
  { key: "drivers", label: "기사관리", items: ["기사관리"] },
  { key: "clients", label: "거래처", items: ["거래처관리"] },
  { key: "revenue", label: "매출", items: ["매출관리", "인사이트"], biz: ["pnl"] },
  { key: "settle", label: "정산", items: ["정산관리"], biz: ["settle"] },
  { key: "fleet", label: "지입차관리", items: ["지입차관리"] },
  // 🧭 2026-11-14 관리자메뉴는 회사관리 안에서 빼서 바로 옆에 따로(최고관리자의 관리센터는 관리자메뉴 묶음 안)
  { key: "company", label: "회사관리", items: ["회사관리"] },
  { key: "admin", label: "관리자메뉴", items: ["관리자메뉴", "관리센터"] },
];
// 보이는 메뉴 목록 → [{ group, label, menus:[...] }] (묶음에 없는 메뉴는 제자리에 하나짜리로)
export function groupNavMenus(menus) {
  const used = new Set(); const out = []; const at = new Map();
  // 🎨 2026-11-18 컨테이너 · 해상 · 항공 메뉴("biz:container:new")도 내륙과 같은 묶음으로(통합 현황 group 은 제외)
  const bizPage = (m) => { const [a, b, c] = String(m).split(":"); return a === "biz" && b !== "group" && b !== "inland" ? c : ""; };
  const gOf = (m) => NAV_GROUPS.find((g) => g.items.includes(m) || (g.prefix || []).some((p) => String(m).startsWith(p)) || (bizPage(m) && (g.biz || []).includes(bizPage(m))));
  // 묶음 순서를 먼저 잡고(홈 … 지입차관리), 묶음에 없는 메뉴(부서 메뉴)는 회사관리 앞에 둔다
  const slots = [];
  NAV_GROUPS.forEach((g) => { const ms = menus.filter((m) => gOf(m) === g); if (ms.length) { slots.push({ group: g.key, label: g.label, menus: ms }); ms.forEach((m) => used.add(m)); } });
  const rest = menus.filter((m) => !used.has(m)).map((m) => ({ group: null, label: null, menus: [m] }));
  const ci = slots.findIndex((s) => s.group === "company" || s.group === "admin");
  const merged = ci < 0 ? slots.concat(rest) : slots.slice(0, ci).concat(rest, slots.slice(ci));
  merged.forEach((s) => { out.push(s); at.set(s.group, s); });
  return out;
}
export const navFlatPref = () => { try { return localStorage.getItem("kpNavFlat") === "1"; } catch { return false; } };

// 묶음 버튼을 감싼다 — 올리면 묶음 안 메뉴가 칸칸이, 그 아래 속메뉴가 펼쳐진다
// members: [{ menu, label, disabled, badge, subBadges }] · onOpen(menu)
export function NavGroupHover({ code, label, members = [], onOpen, children }) {
  const anchorRef = React.useRef(null); const panelRef = React.useRef(null);
  const [open, setOpen] = React.useState(false); const [shown, setShown] = React.useState(false);
  const [pos, setPos] = React.useState({ left: 0, top: 0 });
  const tIn = React.useRef(null); const tOut = React.useRef(null);
  const clear = () => { clearTimeout(tIn.current); clearTimeout(tOut.current); };
  const cols = members.map((mb) => { const s = mb.disabled ? null : subItemsOf(mb.menu); return { ...mb, code: s?.code, items: s?.items || [] }; });
  const flat = []; cols.forEach((c, ci) => { flat.push({ ci, head: true }); c.items.forEach((it) => flat.push({ ci, key: it[0] })); });
  const W = 248;
  const show = () => { const r = anchorRef.current?.getBoundingClientRect(); if (r) setPos({ left: Math.max(8, Math.min(window.innerWidth - W - 8, r.left + r.width / 2 - W / 2)), top: r.bottom + 8 }); setOpen(true); requestAnimationFrame(() => setShown(true)); };
  const close = () => { clear(); setShown(false); setOpen(false); };
  const enter = () => { clear(); tIn.current = setTimeout(show, 120); };
  const leave = () => { clear(); tOut.current = setTimeout(() => { setShown(false); tOut.current = setTimeout(() => setOpen(false), 180); }, 140); };
  const go = (c, key) => { if (c.disabled) return; close(); onOpen?.(c.menu); if (key !== undefined && c.code) setTimeout(() => emitSubnav(c.code, key), 0); };
  const kbd = React.useRef(false);
  React.useEffect(() => { if (!open) kbd.current = false; }, [open]);
  const keys = useListKeys({ open, count: flat.length, loop: true, containerRef: panelRef, triggerRef: anchorRef, onOpen: () => { clear(); show(); }, onClose: close,
    onPick: (i) => { const f = flat[i]; if (f) go(cols[f.ci], f.head ? undefined : f.key); } });
  React.useEffect(() => () => clear(), []);
  React.useEffect(() => {
    if (!open) return undefined;
    const c = (e) => { if (e && e.type === "scroll" && panelRef.current && e.target instanceof Node && panelRef.current.contains(e.target)) return; setShown(false); setOpen(false); };
    window.addEventListener("scroll", c, true); window.addEventListener("resize", c);
    return () => { window.removeEventListener("scroll", c, true); window.removeEventListener("resize", c); };
  }, [open]);
  let fi = -1;
  return (
    <span ref={anchorRef} className="inline-flex" onMouseEnter={enter} onMouseLeave={leave} onKeyDown={(e) => { if (keys.onKeyDown(e)) kbd.current = true; }}
      onBlur={(e) => { const to = e.relatedTarget; if (kbd.current && !panelRef.current?.matches?.(":hover") && !(to instanceof Node && (anchorRef.current?.contains(to) || panelRef.current?.contains(to)))) leave(); }}
      onClickCapture={(e) => { if (panelRef.current && e.target instanceof Node && panelRef.current.contains(e.target)) return; close(); }}>
      {children}
      {open && createPortal(
        <div ref={panelRef} data-kp="nav-group-panel" onMouseEnter={() => clear()} onMouseLeave={leave} onWheel={(e) => e.stopPropagation()}
          style={{ position: "fixed", left: pos.left, top: pos.top, width: W, zIndex: 2147482000, opacity: shown ? 1 : 0, transform: shown ? "translateY(0) scale(1)" : "translateY(-6px) scale(0.98)", transformOrigin: "50% 0", transition: "opacity 180ms ease, transform 200ms cubic-bezier(.2,.8,.2,1)", pointerEvents: shown ? "auto" : "none" }}>
          <div style={{ position: "absolute", top: -8, left: 0, right: 0, height: 8 }} />
          <div className="rounded-2xl overflow-hidden shadow-[0_24px_60px_rgba(5,10,25,0.45)] ring-1 ring-white/10" style={{ background: "linear-gradient(160deg,#0F1A30 0%,#152340 60%,#1B2B4B 100%)" }}>
            <div className="px-4 pt-3 pb-2 border-b border-white/10">
              <div className="text-[9.5px] font-extrabold tracking-[0.26em] text-[#8FB0F0]" style={{ fontFamily: MONO }}>{code}</div>
              <div className="text-[14px] font-black text-white mt-0.5">{label}</div>
            </div>
            {/* 기존 속메뉴 창과 같은 모양 — 메뉴 이름(굵게) 아래에 그 메뉴의 속메뉴를 들여 쓴다 */}
            <div className="p-1.5 overflow-y-auto" style={{ maxHeight: "min(74vh, 600px)", overscrollBehavior: "contain" }}>
              {cols.map((c, ci) => {
                const hi = ++fi;
                return (
                  <div key={c.menu} className={ci ? "mt-1 pt-1 border-t border-white/[0.07]" : ""}>
                    <button type="button" disabled={c.disabled} {...keys.itemProps(hi)} onClick={() => go(c)}
                      className={`w-full flex items-center gap-2.5 px-3 h-10 rounded-xl text-left text-[13.5px] font-black transition ${c.disabled ? "text-white/25 cursor-not-allowed" : keys.active(hi) ? "text-white bg-white/[0.1]" : "text-white hover:bg-white/[0.08]"}`}>
                      <span className={`w-1.5 h-1.5 rotate-45 shrink-0 ${c.disabled ? "bg-white/20" : "bg-[#8FB0F0]"}`} />
                      <span className="truncate flex-1">{c.label}</span>
                      {c.badge > 0 && !c.items.length && <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-[#FF3B30] text-white text-[11px] font-extrabold grid place-items-center tabular-nums">{c.badge > 99 ? "99+" : c.badge}</span>}
                    </button>
                    {c.items.map(([key, l]) => {
                      const ii = ++fi; const b = c.subBadges?.[key]; const on = typeof b === "string" ? !!b : b > 0;
                      return (
                        <button key={key} type="button" {...keys.itemProps(ii)} onClick={() => go(c, key)}
                          className={`w-full flex items-center gap-2.5 pl-[30px] pr-3 h-9 rounded-xl text-left text-[13px] font-semibold hover:text-white hover:bg-white/[0.08] transition ${keys.active(ii) ? "text-white bg-white/[0.08]" : "text-white/65"}`}>
                          <span className="truncate flex-1">{l}</span>
                          {on && <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-[#FF3B30] text-white text-[11px] font-extrabold grid place-items-center tabular-nums">{typeof b === "string" ? b : b > 99 ? "99+" : b}</span>}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>, document.body)}
    </span>
  );
}
