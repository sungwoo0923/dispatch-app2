import React from "react";
import { createPortal } from "react-dom";
import { cameByTab, tabFrom } from "./tabOpen"; // ⌨ 2026-11-30 Tab 으로 들어오면 목록 열기

const CustomSelect = React.forwardRef(function CustomSelect(
  { value, onChange, className = "", disabled = false, children, placeholder, onFocus, onBlur, onKeyDown, id, name, openOnFocus = false, arrowNav = false, style, title, tabOpen = true, tabField = false, enterNext = false },
  ref
) {
  const [open, setOpen] = React.useState(false);
  const [menuRect, setMenuRect] = React.useState(null);
  const wrapRef = React.useRef(null);
  const btnRef = React.useRef(null);
  const menuRef = React.useRef(null);
  // openOnFocus가 켜진 셀렉트를 마우스로 처음 클릭하면: mousedown이 버튼에 포커스를
  // 주면서 onFocus가 먼저 발생해 목록을 여는데, 뒤이어 발생하는 click 이벤트의 토글
  // 로직이 그걸 즉시 다시 닫아버려 "한 번 클릭하면 열렸다 바로 닫히고, 다시 눌러야
  // 열리는" 버그가 있었다. 포커스가 방금 목록을 열었다는 걸 기록해뒀다가, 바로 이어지는
  // click에서는 토글을 건너뛰어(이미 열려있는 상태 유지) 이 경합을 없앤다.
  const justOpenedByFocusRef = React.useRef(false);
  // 목록을 연 뒤 사용자가 실제로 항목을 고르고 있었는지(방향키/마우스 이동). Tab으로 그냥
  // 지나갈 때(openOnFocus로 열렸다가 바로 Tab) 첫 항목이 멋대로 선택되던 문제를 막는다.
  const navigatedRef = React.useRef(false);
  React.useImperativeHandle(ref, () => ({
    focus: () => btnRef.current?.focus(),
    scrollIntoView: (opts) => btnRef.current?.scrollIntoView(opts),
    value,
  }));

  // <option>과 <optgroup>(그룹 머리줄 + 그 안의 option) 모두 지원 — 그룹 머리줄은 선택 불가 항목으로 둔다.
  const toOpt = (c) => ({
    value: c.props.value !== undefined ? c.props.value : (typeof c.props.children === "string" ? c.props.children : ""),
    label: c.props.children,
    disabled: !!c.props.disabled,
  });
  const options = [];
  React.Children.toArray(children).forEach((c) => {
    if (!c || typeof c !== "object") return;
    if (c.type === "option") options.push(toOpt(c));
    else if (c.type === "optgroup") {
      options.push({ value: `__group__${c.props.label}`, label: c.props.label, disabled: true, header: true });
      React.Children.toArray(c.props.children).forEach((o) => { if (o && o.type === "option") options.push(toOpt(o)); });
    }
  });
  const current = options.find((o) => !o.header && String(o.value) === String(value ?? ""));
  const startIdx = () => {
    const i = options.findIndex((o) => !o.header && String(o.value) === String(value ?? ""));
    if (i >= 0) return i;
    const j = options.findIndex((o) => !o.disabled);
    return j >= 0 ? j : 0;
  };
  const [activeIdx, setActiveIdx] = React.useState(-1);

  // 옵션 글자 길이에 맞춰 드롭다운 목록 폭을 넉넉히 잡는다 — 트리거(닫힌 버튼)가
  // 좁은 칸에 들어있어도(예: 오더복사수정패널의 그리드 칸) 목록을 열었을 때 긴
  // 옵션명("냉장/냉동탑", "24시(외부업체)" 등)이 잘리지 않게 한다.
  const menuMaxContentWidth = React.useMemo(() => {
    let maxLen = 0;
    options.forEach((o) => {
      const text = typeof o.label === "string" ? o.label : "";
      let w = 0;
      for (const ch of text) w += /[ㄱ-힝]/.test(ch) ? 14 : 8;
      if (w > maxLen) maxLen = w;
    });
    return Math.min(480, Math.max(200, maxLen + 56));
  }, [options]);

  // 옵션 목록은 트리거 바로 아래가 아니라 document.body에 fixed로 올려서 그린다 —
  // 이전에는 트리거의 부모를 기준으로 absolute 배치했는데, 부모가 스크롤 가능한
  // 패널(오더복사/수정 패널 등)이면 그 패널의 overflow에 목록이 잘려서 안 보이거나
  // (오더복사수정패널에서 보고된 문제), 반대로 패널 폭을 넘어가며 화면 밖으로
  // 삐져나가는 문제(다른 화면에서 보고된 문제)가 있었다. 화면 좌표 기준으로 직접
  // 위치를 계산하면 어느 스크롤 컨테이너 안에 있든 항상 트리거 바로 아래에 잘리지
  // 않고 뜬다.
  const updateMenuRect = React.useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    const openUp = spaceBelow < 220 && r.top > spaceBelow;
    setMenuRect({
      left: r.left,
      width: r.width,
      top: openUp ? undefined : r.bottom + 4,
      bottom: openUp ? window.innerHeight - r.top + 4 : undefined,
      // 옵션이 많은 목록(시간 선택 등)이 화면 여유 공간을 다 채워 펼쳐지지 않도록
      // 항상 최대 높이를 캡(약 8개 항목)해서 나머지는 스크롤로 보게 한다.
      maxHeight: Math.min(288, Math.max(120, (openUp ? r.top : spaceBelow) - 12)),
    });
  }, []);

  React.useEffect(() => {
    if (!open) return;
    navigatedRef.current = false;
    updateMenuRect();
    // 목록 자체의 overflow-auto 스크롤도 캡처 단계에서 "scroll" 이벤트를 발생시키므로,
    // 타겟을 가리지 않고 반응하면 목록 안에서 스크롤만 해도 오작동한다(무시).
    // 그 외 배경(트리거를 담은 모달/패널 등)이 스크롤될 때는 예전엔 그냥 닫아버렸는데,
    // 그러면 "밖에서 스크롤하면 드롭다운이 사라진다"는 문제가 생긴다. 트리거 버튼도
    // 배경과 함께 움직이므로, 닫는 대신 트리거의 새 위치를 다시 재서 드롭다운이
    // 트리거를 계속 따라다니게 한다(항상 열려있는 상태로 위/아래 스크롤 가능).
    const reposition = (e) => {
      if (menuRef.current && e?.target && menuRef.current.contains(e.target)) return;
      updateMenuRect();
    };
    const onDocDown = (e) => {
      if (wrapRef.current && wrapRef.current.contains(e.target)) return;
      if (menuRef.current && menuRef.current.contains(e.target)) return;
      justOpenedByFocusRef.current = false;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDocDown);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
    };
  }, [open, updateMenuRect]);

  // 방향키로 activeIdx가 바뀔 때마다, 목록이 길어 스크롤이 생겼어도 항상 활성
  // 항목이 보이는 위치로 자동 스크롤한다 — 이게 없으면 방향키를 눌러도 상태(하이라이트
  // 위치)는 바뀌지만 화면에 보이는 스크롤 위치는 그대로라 "방향키가 안 먹는 것"처럼 보인다.
  React.useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    if (!menu) return;
    const item = menu.children[activeIdx];
    if (!item) return;
    const itemTop = item.offsetTop;
    const itemBottom = itemTop + item.offsetHeight;
    const viewTop = menu.scrollTop;
    const viewBottom = viewTop + menu.clientHeight;
    if (itemBottom > viewBottom) menu.scrollTop = itemBottom - menu.clientHeight;
    if (itemTop < viewTop) menu.scrollTop = itemTop;
  }, [activeIdx, open]);

  // className에 이미 absolute/fixed/relative/sticky 중 하나가 있으면(위치 지정 기준을
  // 이미 스스로 정하고 있는 경우, 예: 배차현황 선택수정 패널처럼 셀렉트 자체가
  // absolute로 입력창 위에 겹쳐지는 구조) 여기서 relative를 추가로 붙이면 안 된다 —
  // 같은 position 속성을 겨루는 유틸리티 클래스가 둘 다 있으면 Tailwind 컴파일
  // 순서상 relative가 항상 이겨서 absolute 배치가 조용히 깨져버린다. 화살표 아이콘
  // 위치 기준은 absolute/fixed/relative/sticky 무엇이든 이미 있으면 충분하다.
  const needsRelative = !/\b(absolute|fixed|relative|sticky)\b/.test(className);

  return (
    // display:contents — 이 래퍼가 실제 레이아웃 박스를 만들지 않게 한다. 코드베이스 안에
    // 이 자리에 select를 쓰던 곳들이 크게 두 가지 방식으로 되어 있었다: (a) select를 담는
    // 별도의 absolute wrapper div가 이미 있는 방식, (b) select 자체에 absolute/h-[30px]/
    // top-1/2 같은 위치·크기 클래스를 직접 준 방식. 여기서 relative/h-full이 있는 진짜
    // div로 감싸면 (b) 방식에서 새 블록 박스가 하나 더 생겨 버튼이 그 박스 안에서 다시
    // 중앙정렬되면서 세로 공간이 두 배로 늘어나 버튼이 칸 아래로 삐져나오는 원인이 됐다.
    // display:contents면 이 div는 레이아웃에 전혀 관여하지 않아 button의 className이
    // 래퍼가 아예 없는 것처럼(원래 select가 있던 자리 그대로) 동작한다.
    <div className="contents" ref={wrapRef}>
      <button
        type="button"
        id={id}
        name={name}
        title={title}
        style={style}
        ref={btnRef}
        disabled={disabled}
        data-arrownav={arrowNav ? "true" : undefined}
        // ⌨ 2026-12-03 사용자 요청 — tabField: 화면 자체 Tab 순서(오더등록 [data-tab-field])에 이 드롭다운도 넣는다(화물내용 · 차량톤수 단위)
        data-tab-field={tabField ? "" : undefined}
        aria-haspopup={tabField ? "listbox" : undefined}
        aria-expanded={tabField ? open : undefined}
        onFocus={(e) => {
          // openOnFocus가 켜진 곳(예: 3파트 화물내용/차량톤수 단위 선택)은 탭으로
          // 포커스만 옮겨도 방향키 없이 바로 목록이 펼쳐져야 한다는 요구사항 대응.
          // 기본값은 false로 기존 동작(클릭/방향키로만 열림)을 그대로 유지한다.
          // ⌨ 2026-11-30 사용자 요청 — Tab 으로 들어온 드롭다운은 어디서나 바로 펼친다(끄려면 tabOpen={false})
          if ((openOnFocus || (tabOpen && cameByTab())) && !disabled) {
            setOpen(true);
            justOpenedByFocusRef.current = true;
            setActiveIdx(startIdx());
          }
          onFocus?.(e);
        }}
        onBlur={(e) => {
          justOpenedByFocusRef.current = false;
          // 포커스가 목록 밖으로 나가면(Shift+Tab, 다른 칸 클릭 등) 목록도 닫는다 — 예전엔 열린 채 남았다.
          if (!(menuRef.current && e.relatedTarget && menuRef.current.contains(e.relatedTarget))) setOpen(false);
          onBlur?.(e);
        }}
        onClick={() => {
          if (disabled) return;
          if (justOpenedByFocusRef.current) {
            // 이번 클릭은 방금 포커스가 이미 연 것과 같은 상호작용 — 다시 닫지 않는다.
            justOpenedByFocusRef.current = false;
            setActiveIdx(startIdx());
            return;
          }
          setOpen((v) => !v);
          setActiveIdx(startIdx());
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (disabled || e.defaultPrevented) return;
          if (["ArrowDown", "ArrowUp", "Enter", " ", "Escape"].includes(e.key)) e.preventDefault();
          if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) { setOpen(true); setActiveIdx(startIdx()); return; }
          // ⭐ arrowNav — 좌우 방향키로 필드 사이를 이동할 때, 이 드롭다운 칸에
          // 도착하면 먼저 목록이 열리고(위/아래로 훑어볼 수 있게), 선택 없이 같은
          // 방향키를 한 번 더 누르면 목록을 닫고 옆 칸으로 계속 이동한다. 여기서는
          // 열고/닫기만 처리하고, 옆 칸으로의 실제 포커스 이동은 이 버튼에 걸린
          // data-arrownav 마킹을 보고 상위(폼) 레벨의 위임 핸들러가 수행한다.
          if (arrowNav && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
            if (!open) {
              setOpen(true);
              setActiveIdx(startIdx());
              e.stopPropagation(); // 여는 동작 — 위임 핸들러까지 버블링되어 옆 칸으로 넘어가지 않게 막는다
              return;
            }
            setOpen(false);
            return; // 닫는 동작 — stopPropagation 하지 않아 위임 핸들러가 옆 칸으로 이동시킨다
          }
          if (!open) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") navigatedRef.current = true;
          if (e.key === "ArrowDown") {
            setActiveIdx((i) => {
              let next = i;
              for (let k = i + 1; k < options.length; k++) { if (!options[k].disabled) { next = k; break; } }
              const o = options[next];
              // 값이 빈 문자열("없음"/"선택" 등 플레이스홀더성 옵션)로 지나가는 중에는
              // onChange를 쏘지 않는다 — 일부 필드는 값이 비워지는 순간 다른 입력창으로
              // 포커스를 옮기는 등의 부수효과가 있어, 단순히 화살표로 훑고 지나가기만
              // 해도 그 부수효과가 실행되어 방향키 탐색이 끊겨버렸다. 빈 값은 Enter나
              // 클릭으로 확정할 때만 반영한다.
              if (o && !o.disabled && o.value !== "") onChange?.({ target: { value: o.value } });
              return next;
            });
          } else if (e.key === "ArrowUp") {
            setActiveIdx((i) => {
              let next = i;
              for (let k = i - 1; k >= 0; k--) { if (!options[k].disabled) { next = k; break; } }
              const o = options[next];
              if (o && !o.disabled && o.value !== "") onChange?.({ target: { value: o.value } });
              return next;
            });
          } else if (e.key === "Enter") {
            const o = options[activeIdx];
            if (o && !o.disabled) onChange?.({ target: { value: o.value } });
            setOpen(false);
            // ⌨ 2026-12-03 enterNext: 고르고 나면 Tab 처럼 다음 칸으로(오더등록 화물내용 · 차량톤수 단위)
            if (enterNext && !e.shiftKey) { const el = btnRef.current; setTimeout(() => { if (el && document.activeElement === el) tabFrom(el); }, 0); }
          } else if (e.key === "Escape") setOpen(false);
          else if (e.key === "Tab") {
            // 드롭다운이 열린 채로 Tab을 누르면 선택 없이 바로 다음 칸으로 넘어가
            // 버렸다 — 먼저 현재 활성 항목을 선택(Enter와 동일)한 뒤, Tab의 기본
            // 동작(다음 입력창으로 포커스 이동)은 그대로 이어지게 둔다.
            // 단, 목록을 훑지 않고 Tab으로 지나가기만 한 경우엔 값을 바꾸지 않는다.
            const o = options[activeIdx];
            if (navigatedRef.current && o && !o.disabled) onChange?.({ target: { value: o.value } });
            setOpen(false);
          }
        }}
        className={`${className}${needsRelative ? " relative" : ""} text-left overflow-hidden text-ellipsis whitespace-nowrap`}
      >
        <span className="pr-4">{current ? current.label : (placeholder || "")}</span>
        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none opacity-80">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && menuRect && createPortal(
        <div
          data-kp-popup="1"
          ref={menuRef}
          onMouseDown={(e) => e.preventDefault()}
          style={{
            position: "fixed",
            left: menuRect.left,
            top: menuRect.top,
            bottom: menuRect.bottom,
            minWidth: menuRect.width,
            maxWidth: Math.max(menuRect.width, menuMaxContentWidth),
            maxHeight: menuRect.maxHeight,
          }}
          // ⭐ 2026-11-10 목록은 어떤 창(모달 z-2147482000 등)보다 위에 — 예전 z-999999라 기사 승인 창 안의 드롭다운이 창 뒤에 숨었다
          data-cs-menu=""
          className="z-[2147483100] overflow-auto bg-white border border-gray-200 rounded-lg shadow-xl py-1"
        >
          {options.length === 0 && (
            <div className="px-3 py-2 text-[13px] text-gray-400">항목 없음</div>
          )}
          {options.map((o, i) => (
            <div
              key={i}
              onMouseEnter={() => { if (!o.disabled) { setActiveIdx(i); navigatedRef.current = true; } }}
              onMouseDown={(e) => {
                e.preventDefault();
                if (o.disabled) return;
                onChange?.({ target: { value: o.value } });
                setOpen(false);
              }}
              className={o.header ? "px-3 pt-2 pb-1 text-[11px] font-extrabold tracking-wide text-gray-400 cursor-default select-none" : `px-3 py-2 text-[13px] cursor-pointer whitespace-nowrap ${
                o.disabled
                  ? "text-gray-300 cursor-not-allowed"
                  : i === activeIdx
                  ? "bg-[#1B2B4B] text-white font-semibold"
                  : String(o.value) === String(value ?? "")
                  ? "bg-gray-100 text-gray-800 font-semibold"
                  : "text-gray-700"
              }`}
            >
              {o.label}
            </div>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
});

export default CustomSelect;
export { CustomSelect };
