// ======================= src/HelpDemos.jsx =======================
// 🎬 2026-11-13 도움말 센터 — 움직이는 예시 화면(짧은 영상처럼 자동으로 넘어간다)
//  · 실제 화면을 단순하게 그린 가상 화면 위에서 마우스가 움직이며 단계별로 보여 준다(데이터는 모두 가짜)
//  · <HelpDemo id="order" />  — id 는 src/helpContent.js 의 demo 값
//  · 한 단계 = { c: [마우스 x%, y%], cap: 설명 }  ·  scene(i) = 그 단계의 화면
//  · 재생/멈춤 · 이전 · 다음 버튼, 마우스를 올리면 잠시 멈춤
import React from "react";

const NAVY = "linear-gradient(120deg,#0B1428 0%,#1B2B4B 60%,#2D4C82 100%)";
const pos = (x, y, w, h) => ({ position: "absolute", left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` });

// 입력칸 모양 — label(작은 글씨) + value. hi = 지금 설명하는 곳(테두리 강조)
// ⭐ 2026-11-17 tone — 이익 · 수수료 글자색(플러스 빨강 · 마이너스 파랑, 실제 화면과 같게)
const toneOf = (v) => { const t = String(v || "").trim(); if (!t || /^0원?$/.test(t)) return undefined; return /^[−-]/.test(t) ? "blue" : "red"; };
const TONE_COLOR = { red: "#E5484D", blue: "#2D6BE0", redL: "#FF8A8E", blueL: "#8FB0F0" };
function Bx({ r, label, value = "", hi = false, dark = false, center = false, muted = false, bold = true, tone }) {
  return (
    <div style={{ ...pos(...r), transition: "all .35s" }}
      className={`rounded-lg px-2 flex flex-col justify-center overflow-hidden ${dark ? "bg-[#0F1A30] text-white" : "bg-white text-[#0F1A30]"} ${hi ? "ring-2 ring-[#2D4C82] shadow-[0_0_0_5px_rgba(45,76,130,.18)] z-[2]" : "ring-1 ring-[#DCE3EE]"} ${center ? "items-center text-center" : ""}`}>
      {label && <div className={`text-[11px] font-bold leading-none mb-1 ${dark ? "text-white/60" : "text-[#8FA0BD]"}`}>{label}</div>}
      <div className={`text-[13.5px] leading-tight truncate ${bold ? "font-black" : "font-semibold"} ${muted ? "text-[#B5C0D3]" : ""}`} style={tone ? { color: TONE_COLOR[dark ? `${tone}L` : tone] } : undefined}>{value || " "}</div>
    </div>
  );
}
const Txt = ({ r, children, cls = "" }) => <div style={pos(...r)} className={`flex items-center text-[12.5px] font-bold text-[#3A4A66] truncate ${cls}`}>{children}</div>;
// 위쪽 메뉴줄
function TopBar({ on = "", items = ["HOME", "오더등록", "실시간배차현황", "배차현황", "기사관리", "정산관리"], hi = "" }) {
  return (
    <div style={{ ...pos(0, 0, 100, 13), background: NAVY }} className="flex items-center gap-1 px-2">
      <img src="/brand/logisweb-wordmark-light.png" alt="LOGISWEB" className="h-[9px] w-auto mr-1.5 shrink-0" />
      {items.map((m) => <span key={m} className={`px-1.5 h-[62%] rounded-md flex items-center text-[12px] font-bold whitespace-nowrap transition-all ${on === m ? "bg-white text-[#0F1A30]" : "text-white/70"} ${hi === m ? "ring-2 ring-[#8FB0F0]" : ""}`}>{m}</span>)}
      <span className="ml-auto px-1.5 h-[62%] rounded-md bg-white/10 text-white/80 text-[11.5px] font-bold flex items-center">검색 Ctrl K</span>
    </div>
  );
}
// 표 — cols: [이름, 폭%], rows: [[값…]], hiCell: [행, 열], hiRow
function Tbl({ r, cols, rows, hiCell = null, hiRow = -1, hiHead = -1, sortHead = -1, sortDir = "▲", checks = null }) {
  return (
    <div style={pos(...r)} className="rounded-lg overflow-hidden ring-1 ring-[#DCE3EE] bg-white flex flex-col">
      <div className="flex bg-[#0F1A30] text-white/85 text-[11.5px] font-extrabold shrink-0" style={{ height: `${100 / (rows.length + 1)}%` }}>
        {checks && <div className="w-[5%] flex items-center justify-center"><span className={`w-2.5 h-2.5 rounded-sm border border-white/60 ${checks.all ? "bg-white" : ""}`} /></div>}
        {cols.map(([n, w], ci) => <div key={n} style={{ width: `${w}%` }} className={`px-1.5 flex items-center truncate transition-all ${hiHead === ci ? "bg-[#2D4C82] text-white" : ""}`}>{n}{sortHead === ci ? ` ${sortDir}` : ""}</div>)}
      </div>
      {rows.map((row, ri) => (
        <div key={ri} className={`flex flex-1 border-t border-[#EEF1F6] text-[12.5px] font-semibold text-[#3A4A66] transition-all ${hiRow === ri ? "bg-[#EEF3FB]" : ""}`}>
          {checks && <div className="w-[5%] flex items-center justify-center"><span className={`w-2.5 h-2.5 rounded-sm border ${checks.rows?.includes(ri) ? "bg-[#0F1A30] border-[#0F1A30]" : "border-[#B5C0D3]"}`} /></div>}
          {row.map((v, ci) => <div key={ci} style={{ width: `${cols[ci][1]}%` }} className={`px-1.5 flex items-center truncate transition-all ${hiCell && hiCell[0] === ri && hiCell[1] === ci ? "ring-2 ring-inset ring-[#2D4C82] bg-white font-black text-[#0F1A30]" : ""}`}>{v}</div>)}
        </div>
      ))}
    </div>
  );
}
const Chip = ({ children, on = false }) => <span className={`inline-flex items-center h-[22px] px-2 rounded-md text-[11.5px] font-extrabold ${on ? "bg-[#0F1A30] text-white" : "bg-[#EEF3FB] text-[#1B2B4B]"}`}>{children}</span>;
const Btn = ({ r, children, hi = false, primary = true }) => <div style={pos(...r)} className={`rounded-lg flex items-center justify-center text-[12.5px] font-black transition-all ${primary ? "bg-[#0F1A30] text-white" : "bg-white text-[#1B2B4B] ring-1 ring-[#DCE3EE]"} ${hi ? "ring-2 ring-[#8FB0F0] shadow-[0_0_0_5px_rgba(45,76,130,.2)] z-[2]" : ""}`}>{children}</div>;
// 떠 있는 창
const Pop = ({ r, title, children }) => (
  <div style={pos(...r)} className="rounded-xl bg-white shadow-[0_14px_36px_rgba(11,20,40,.35)] ring-1 ring-[#DCE3EE] overflow-hidden z-[3] flex flex-col">
    {title && <div className="px-2.5 py-1.5 text-[12px] font-black text-white shrink-0" style={{ background: NAVY }}>{title}</div>}
    <div className="relative flex-1">{children}</div>
  </div>
);

// 왼쪽 메뉴(업무 매뉴얼 예시용) — items 중 on 번째가 지금 화면
const Side = ({ items, on = 0 }) => (
  <div style={{ ...pos(0, 13, 17, 87), background: NAVY }} className="flex flex-col gap-1 px-1.5 pt-2">
    {items.map((m, k) => <span key={m} className={`px-1.5 py-1 rounded-md text-[11.5px] font-bold truncate ${k === on ? "bg-white text-[#0F1A30]" : "text-white/70"}`}>{m}</span>)}
  </div>
);

const ORDER_COLS = [["상차일", 13], ["거래처", 19], ["상차지", 17], ["하차지", 17], ["차량번호", 16], ["기사", 10], ["상태", 8]];
const ORDER_ROWS = [["11-13", "한빛물류", "평택항", "이천센터", "", "", "배차중"], ["11-13", "대성유통", "김해단지", "청주오송", "경기81바1037", "이영희", "완료"], ["11-13", "동방스틸", "부산신항", "화성동탄", "", "", "배차중"]];

const DEMOS = {
  search: {
    steps: [
      { c: [93, 6], cap: "화면 위쪽 [검색]을 누르거나, 키보드에서 Ctrl 과 K 를 함께 누릅니다." },
      { c: [50, 36], cap: "검색창이 열리면 화면 이름을 입력합니다. 첫소리만 입력해도 됩니다. (ㅂㅊㅎㅎ)" },
      { c: [42, 55], cap: "‘배차현황’이 찾아졌습니다. Enter 를 누르거나 목록에서 누릅니다." },
      { c: [46, 6], cap: "배차현황 화면으로 바로 이동했습니다." },
    ],
    scene: (i) => (<>
      <TopBar on={i === 3 ? "배차현황" : "HOME"} />
      <Tbl r={[3, 20, 94, 72]} cols={ORDER_COLS} rows={ORDER_ROWS} />
      {(i === 1 || i === 2) && (
        <Pop r={[22, 24, 56, 52]} title="메뉴 · 기능 찾기">
          <Bx r={[4, 8, 92, 30]} value={i === 1 ? "ㅂㅊㅎㅎ▏" : "ㅂㅊㅎㅎ"} hi={i === 1} />
          <Bx r={[4, 46, 92, 22]} value="배차현황" hi={i === 2} dark={i === 2} />
          <Bx r={[4, 72, 92, 22]} value="배차현황 › 미배차현황" bold={false} />
        </Pop>
      )}
    </>),
  },
  favorite: {
    steps: [
      { c: [30, 20], cap: "지금 보고 있는 화면에서 [+ 지금 메뉴 넣기]를 누릅니다." },
      { c: [22, 20], cap: "자주 쓰는 메뉴 줄에 ‘배차현황’이 추가됐습니다." },
      { c: [22, 20], cap: "다음부터는 이 이름만 누르면 어느 화면에서든 바로 이동합니다." },
      { c: [29, 20], cap: "더 이상 필요 없으면 이름 옆 × 를 눌러 뺍니다." },
    ],
    scene: (i) => (<>
      <TopBar on="배차현황" />
      <div style={pos(2, 15, 96, 11)} className="flex items-center gap-1.5 px-1">
        <Chip>★ 자주 쓰는 메뉴</Chip>
        {i >= 1 && <span className={`inline-flex items-center h-[22px] px-2 rounded-md text-[11.5px] font-extrabold transition-all ${i === 1 || i === 2 ? "bg-[#0F1A30] text-white ring-2 ring-[#8FB0F0]" : "bg-white ring-1 ring-[#DCE3EE] text-[#1B2B4B]"}`}>배차현황 <span className={`ml-1 ${i === 3 ? "text-[#C2362B] font-black" : "opacity-50"}`}>×</span></span>}
        <span className={`inline-flex items-center h-[22px] px-2 rounded-md text-[11.5px] font-extrabold border border-dashed ${i === 0 ? "border-[#2D4C82] text-[#0F1A30] ring-2 ring-[#8FB0F0]" : "border-[#B5C0D3] text-[#7A89A3]"}`}>+ 지금 메뉴 넣기</span>
      </div>
      <Tbl r={[3, 30, 94, 62]} cols={ORDER_COLS} rows={ORDER_ROWS} />
    </>),
  },
  table: {
    steps: [
      { c: [10, 22], cap: "칸 이름(상차일)을 누르면 그 칸 기준으로 정렬됩니다." },
      { c: [10, 22], cap: "한 번 더 누르면 순서가 반대로 바뀝니다. (▲ → ▼)" },
      { c: [62, 22], cap: "칸 이름에서 마우스 오른쪽 버튼을 누르면 [이 칸 숨기기]가 나옵니다." },
      { c: [6, 46], cap: "줄 맨 왼쪽 네모를 눌러 여러 줄을 선택하면 한 번에 삭제 · 복사 · 수정할 수 있습니다." },
    ],
    scene: (i) => (<>
      <TopBar on="배차현황" />
      <Tbl r={[3, 17, 94, 76]} cols={ORDER_COLS} rows={i === 1 ? [...ORDER_ROWS].reverse() : ORDER_ROWS} hiHead={i <= 1 ? 0 : i === 2 ? 3 : -1} sortHead={i <= 1 ? 0 : -1} sortDir={i === 1 ? "▼" : "▲"} checks={{ rows: i === 3 ? [0, 1] : [] }} hiRow={-1} />
      {i === 2 && <Pop r={[58, 30, 26, 30]}><Bx r={[6, 10, 88, 36]} value="이 칸 숨기기" hi dark /><Bx r={[6, 54, 88, 36]} value="칸 순서 바꾸기" bold={false} /></Pop>}
    </>),
  },
  order: {
    steps: [
      { c: [14, 34], cap: "① 거래처 이름을 몇 글자 입력하고 목록에서 고릅니다." },
      { c: [40, 34], cap: "② 상차지 · 하차지를 고르면 주소와 담당자가 자동으로 채워집니다." },
      { c: [20, 56], cap: "③ 화물내용, 차량종류, 톤수를 입력합니다." },
      { c: [62, 56], cap: "④ 청구운임과 기사운임을 입력하면 수수료가 자동으로 계산됩니다." },
      { c: [40, 78], cap: "⑤ 지급방식을 고릅니다. 차량이 정해졌으면 차량번호도 입력합니다." },
      { c: [86, 80], cap: "⑥ [저장]을 누르고, 확인 창에서 [배차등록하기]를 누르면 끝납니다." },
    ],
    scene: (i) => (<>
      <TopBar on="오더등록" />
      <Txt r={[3, 15, 40, 8]} cls="!text-[13.5px] !font-black !text-[#0F1A30]">오더 정보</Txt>
      <Bx r={[3, 25, 24, 18]} label="거래처 *" value={i >= 0 ? (i === 0 ? "한빛▏" : "한빛물류센터") : ""} hi={i === 0} />
      <Bx r={[29, 25, 22, 18]} label="상차지 *" value={i >= 1 ? "평택항 터미널" : ""} hi={i === 1} />
      <Bx r={[53, 25, 22, 18]} label="하차지 *" value={i >= 1 ? "이천 물류센터" : ""} hi={i === 1} />
      <Bx r={[77, 25, 20, 18]} label="상차일" value="2026-11-13" />
      <Bx r={[3, 47, 16, 18]} label="화물내용 *" value={i >= 2 ? "12 파레트" : ""} hi={i === 2} />
      <Bx r={[21, 47, 15, 18]} label="차량종류" value={i >= 2 ? "윙바디" : ""} hi={i === 2} />
      <Bx r={[38, 47, 11, 18]} label="톤수 *" value={i >= 2 ? "5톤" : ""} hi={i === 2} />
      <Bx r={[51, 47, 15, 18]} label="청구운임" value={i >= 3 ? "350,000" : ""} hi={i === 3} />
      <Bx r={[68, 47, 15, 18]} label="기사운임" value={i >= 3 ? "300,000" : ""} hi={i === 3} />
      <Bx r={[85, 47, 12, 18]} label="수수료" value={i >= 3 ? "50,000" : ""} dark={i === 3} tone={i >= 3 ? "red" : undefined} />
      <Bx r={[3, 69, 20, 18]} label="차량번호" value={i >= 4 ? "경기81바1037" : ""} hi={i === 4} />
      <Bx r={[25, 69, 14, 18]} label="기사명" value={i >= 4 ? "이영희" : ""} muted={false} />
      <Bx r={[41, 69, 16, 18]} label="지급방식 *" value={i >= 4 ? "계산서" : "선택"} hi={i === 4} muted={i < 4} />
      <Btn r={[78, 71, 19, 15]} hi={i === 5}>✓ 저장</Btn>
      {i === 5 && <Pop r={[30, 30, 40, 44]} title="배차요청장"><Txt r={[6, 8, 88, 30]}>한빛물류센터 · 350,000원</Txt><Btn r={[10, 52, 80, 34]} hi>배차등록하기</Btn></Pop>}
    </>),
  },
  special: {
    steps: [
      { c: [22, 30], cap: "청구 20만 · 기사 20만 오더에 지게차 비용 10만 원을 넣는 예시입니다." },
      { c: [22, 56], cap: "[기사 차감] 기사운임에서 뺍니다. 기사 20만 → 10만, 수수료는 그대로 0." },
      { c: [50, 56], cap: "[회사 부담] 회사가 냅니다. 운임은 그대로이고 수수료가 0 → −10만." },
      { c: [78, 56], cap: "[추가 청구] 거래처에 더 받습니다. 청구 20만 → 30만, 수수료는 그대로 0." },
    ],
    scene: (i) => {
      const v = [["200,000", "200,000", "0"], ["200,000", "100,000", "0"], ["200,000", "200,000", "-100,000"], ["300,000", "200,000", "0"]][i];
      return (<>
        <div style={{ ...pos(0, 0, 100, 14), background: NAVY }} className="flex items-center px-3 text-[13px] font-black text-white">특수운임</div>
        <Bx r={[4, 20, 36, 20]} label="지게차비용" value="100,000 원" hi={i === 0} />
        <Txt r={[44, 20, 52, 20]} cls="!text-[12px] !text-[#7A89A3]">지게차 기사에게는 회사가 지급합니다</Txt>
        <Txt r={[4, 44, 40, 8]} cls="!text-[11.5px] !text-[#8FA0BD]">누가 부담하나요</Txt>
        <Btn r={[4, 53, 28, 16]} primary={i === 1} hi={i === 1}>기사 차감</Btn>
        <Btn r={[36, 53, 28, 16]} primary={i === 2} hi={i === 2}>회사 부담</Btn>
        <Btn r={[68, 53, 28, 16]} primary={i === 3} hi={i === 3}>추가 청구</Btn>
        <Bx r={[4, 75, 28, 20]} label="청구운임" value={v[0]} hi={i === 3} center />
        <Bx r={[36, 75, 28, 20]} label="기사운임" value={v[1]} hi={i === 1} center />
        <Bx r={[68, 75, 28, 20]} label="수수료(수익)" value={v[2]} hi={i === 2} dark center tone={toneOf(v[2])} />
      </>);
    },
  },
  assign: {
    steps: [
      { c: [70, 42], cap: "배차중인 오더의 차량번호 칸을 누릅니다." },
      { c: [70, 42], cap: "차량번호를 입력하고 Enter 를 누릅니다." },
      { c: [58, 62], cap: "등록된 기사라면 확인 창이 뜹니다. [확인 (배차완료)]를 누릅니다." },
      { c: [92, 42], cap: "기사 이름이 채워지고 상태가 ‘완료’로 바뀌었습니다." },
      { c: [70, 42], cap: "배차를 취소하려면 차량번호를 지우고 Enter 를 누르면 됩니다." },
    ],
    scene: (i) => {
      const rows = ORDER_ROWS.map((r) => [...r]);
      if (i === 1 || i === 2) rows[0][4] = "경기82바1074▏";
      if (i >= 3) { rows[0][4] = "경기82바1074"; rows[0][5] = "박민준"; rows[0][6] = "완료"; }
      return (<>
        <TopBar on="실시간배차현황" />
        <Tbl r={[3, 17, 94, 76]} cols={ORDER_COLS} rows={rows} hiCell={i <= 1 || i === 4 ? [0, 4] : i === 3 ? [0, 6] : null} hiRow={0} />
        {i === 2 && <Pop r={[28, 34, 44, 46]} title="기사 정보 확인"><Txt r={[6, 6, 88, 26]}>경기82바1074 · 박민준 · 010-7103-3003</Txt><Btn r={[42, 50, 52, 36]} hi>확인 (배차완료)</Btn><Btn r={[6, 50, 32, 36]} primary={false}>취소</Btn></Pop>}
      </>);
    },
  },
  edit: {
    steps: [
      { c: [30, 42], cap: "고칠 오더 줄을 빠르게 두 번 누릅니다." },
      { c: [78, 40], cap: "오른쪽에 수정 창이 열립니다. 바꿀 칸을 고칩니다. (청구운임 35만 → 42만)" },
      { c: [86, 22], cap: "[수정 저장]을 눌러야 저장됩니다. 그냥 닫으면 저장되지 않습니다." },
      { c: [30, 42], cap: "목록에 바뀐 내용이 바로 반영됩니다." },
    ],
    scene: (i) => (<>
      <TopBar on="배차현황" />
      <Tbl r={[3, 17, i === 1 || i === 2 ? 50 : 94, 76]} cols={i === 1 || i === 2 ? [["상차일", 22], ["거래처", 40], ["청구", 38]] : [["상차일", 13], ["거래처", 27], ["상차지", 20], ["하차지", 20], ["청구운임", 20]]}
        rows={i === 1 || i === 2 ? [["11-13", "한빛물류", "350,000"], ["11-13", "대성유통", "532,000"], ["11-13", "동방스틸", "238,000"]] : [["11-13", "한빛물류", "평택항", "이천센터", i === 3 ? "420,000" : "350,000"], ["11-13", "대성유통", "김해단지", "청주오송", "532,000"], ["11-13", "동방스틸", "부산신항", "화성동탄", "238,000"]]}
        hiRow={0} hiCell={i === 3 ? [0, 4] : null} />
      {(i === 1 || i === 2) && (
        <div style={pos(56, 13, 44, 87)} className="bg-[#F5F8FD] shadow-[-10px_0_24px_rgba(11,20,40,.25)] z-[3]">
          <div style={{ ...pos(0, 0, 100, 16), background: NAVY }} className="flex items-center px-2 text-[12px] font-black text-white">오더 복사 / 수정 패널</div>
          <Btn r={[52, 3, 30, 10]} primary={false} hi={i === 2}>수정 저장</Btn>
          <Bx r={[6, 22, 88, 18]} label="거래처" value="한빛물류센터" />
          <Bx r={[6, 44, 42, 18]} label="청구운임" value={i === 1 ? "420,000▏" : "420,000"} hi={i === 1} />
          <Bx r={[52, 44, 42, 18]} label="기사운임" value="300,000" />
          <Bx r={[6, 66, 88, 18]} label="차량번호" value="경기81바1037" />
        </div>
      )}
    </>),
  },
  context: {
    steps: [
      { c: [36, 44], cap: "오더 줄 위에서 마우스 오른쪽 버튼을 누릅니다." },
      { c: [50, 40], cap: "그 오더로 할 수 있는 일이 목록으로 나옵니다." },
      { c: [50, 52], cap: "예: [기사복사]를 누르면 기사에게 보낼 문장이 복사됩니다. 카카오톡에 붙여 넣어 보냅니다." },
      { c: [50, 88], cap: "여러 줄을 선택한 뒤 [일괄수정·복사]를 누르면 한꺼번에 고칠 수 있습니다." },
    ],
    scene: (i) => (<>
      <TopBar on="배차현황" />
      <Tbl r={[3, 17, 94, 76]} cols={ORDER_COLS} rows={ORDER_ROWS} hiRow={0} checks={{ rows: i === 3 ? [0, 2] : [] }} />
      {i >= 1 && (
        <Pop r={[38, 32, 28, 64]}>
          {["기사복사", "오더정보", "수정", "운임조회", "일괄수정·복사", "삭제"].map((t, k) => <Bx key={t} r={[5, 3 + k * 16, 90, 14]} value={t} bold={(i === 2 && k === 0) || (i === 3 && k === 4)} dark={(i === 2 && k === 0) || (i === 3 && k === 4)} />)}
        </Pop>
      )}
    </>),
  },
  driver: {
    steps: [
      { c: [86, 20], cap: "[등록·정리]를 누르고 → [기사 등록]을 고릅니다." },
      { c: [50, 42], cap: "차량번호, 이름, 전화번호를 입력합니다." },
      { c: [64, 82], cap: "[등록]을 누르면 목록에 추가됩니다." },
      { c: [40, 50], cap: "이제 오더에 이 차량번호만 입력해도 이름과 전화번호가 자동으로 채워집니다." },
    ],
    scene: (i) => (<>
      <TopBar on="기사관리" />
      <Btn r={[78, 15, 19, 11]} hi={i === 0}>등록·정리 ▾</Btn>
      <Tbl r={[3, 30, 94, 63]} cols={[["차량번호", 28], ["이름", 18], ["전화번호", 30], ["등급", 24]]} rows={[...(i === 3 ? [["경기77사1234", "김기사", "010-9876-5432", "일반"]] : []), ["경기81바1037", "이영희", "010-7101-3001", "지입"], ["부산90사2211", "최서연", "010-7203-3103", "일반"]].slice(0, 3)} hiRow={i === 3 ? 0 : -1} />
      {(i === 1 || i === 2) && (
        <Pop r={[26, 20, 48, 74]} title="신규 기사 등록">
          <Bx r={[6, 5, 88, 20]} label="차량번호 *" value="경기77사1234" hi={i === 1} />
          <Bx r={[6, 29, 88, 20]} label="이름" value="김기사" hi={i === 1} />
          <Bx r={[6, 53, 88, 20]} label="전화번호" value="010-9876-5432" hi={i === 1} />
          <Btn r={[54, 78, 40, 17]} hi={i === 2}>등록</Btn><Btn r={[6, 78, 40, 17]} primary={false}>취소</Btn>
        </Pop>
      )}
    </>),
  },
  place: {
    steps: [
      { c: [86, 20], cap: "[등록·정리]를 누르고 → [신규 등록]을 고릅니다." },
      { c: [50, 44], cap: "업체명, 주소, 담당자와 연락처를 입력하고 [등록]을 누릅니다." },
      { c: [30, 46], cap: "목록에 추가됐습니다. 줄을 두 번 누르면 언제든 고칠 수 있습니다." },
      { c: [40, 50], cap: "오더를 넣을 때 이 이름만 입력해도 주소와 담당자가 자동으로 채워집니다." },
    ],
    scene: (i) => (<>
      <TopBar on="거래처관리" items={["HOME", "오더등록", "배차현황", "기사관리", "거래처관리", "정산관리"]} />
      <Btn r={[78, 15, 19, 11]} hi={i === 0}>등록·정리 ▾</Btn>
      <Tbl r={[3, 30, 94, 63]} cols={[["업체명", 26], ["주소", 40], ["담당자", 14], ["담당자번호", 20]]} rows={[...(i >= 2 ? [["이천 물류센터", "경기 이천시 마장면 …", "서민아", "010-5530-2219"]] : []), ["평택항 터미널", "경기 평택시 포승읍 …", "강현우", "010-4021-3381"], ["김해 물류단지", "경남 김해시 상동면 …", "박지훈", "010-3300-1200"]].slice(0, 3)} hiRow={i >= 2 ? 0 : -1} />
      {i === 1 && (
        <Pop r={[24, 18, 52, 78]} title="신규 상하차지 등록">
          <Bx r={[6, 4, 88, 19]} label="업체명 *" value="이천 물류센터" hi />
          <Bx r={[6, 27, 88, 19]} label="주소 *" value="경기 이천시 마장면 서이천로 578" hi />
          <Bx r={[6, 50, 42, 19]} label="담당자" value="서민아" /><Bx r={[52, 50, 42, 19]} label="담당자번호" value="010-5530-2219" />
          <Btn r={[54, 76, 40, 18]} hi>등록</Btn><Btn r={[6, 76, 40, 18]} primary={false}>취소</Btn>
        </Pop>
      )}
    </>),
  },
  settle: {
    // ⭐ 2026-11-17 (2차) 구간은 한 줄 · 기사 칸을 [차량번호] [기사명] 둘로 · 미리보기 [크게 보기]
    // ⭐ 2026-11-17 왼쪽 거래처 목록을 넓히고 · 명세서 줄을 칸(날짜 · 구간 · 기사 · 금액)으로 나누고 · 구분별 명세서 줄을 넣었다
    steps: [
      { c: [14, 40], cap: "왼쪽 목록에서 거래처를 누릅니다." },
      { c: [60, 46], cap: "오른쪽에 그 달의 거래명세서가 열려요. 날짜 · 구간(상차 → 하차 한 줄) · 차량번호 · 기사명 · 금액이 칸마다 나뉘어 보여요." },
      { c: [52, 30], cap: "한 거래처에 구분(예: 녹수내수 · 녹수셔틀)이 여러 개면 [전체] 옆 구분을 눌러 그 구분만 따로 명세서를 만들어요." },
      { c: [70, 22], cap: "미리보기는 칸 폭에 맞춰 명세서 전체가 보여요. [크게 보기]를 누르면 화면 가득 커지고, 거기서 인쇄하거나 PDF 로 저장해요." },
      { c: [88, 22], cap: "정산월은 명세서 머리 ‹ › 로 바로 바꿔요. [작성] → [계산서 발행 기록] → [정산 완료] 버튼 하나로 단계를 진행해요." },
    ],
    scene: (i) => (<>
      <TopBar on="정산관리" />
      {["한빛물류센터", "대성유통", "동방스틸", "미래식품"].map((n, k) => <Bx key={n} r={[3, 17 + k * 19, 27, 16]} value={n} dark={k === 0 && i >= 0} hi={k === 0 && i === 0} />)}
      <div style={pos(32, 17, 65, 76)} className="rounded-lg bg-white ring-1 ring-[#DCE3EE]">
        <Txt r={[4, 4, 40, 12]} cls="!text-[13.5px] !font-black !text-[#0F1A30]">거래명세서 · 2026년 11월</Txt>
        <Btn r={[52, 4, 20, 12]} primary={false} hi={i === 3}>크게 보기</Btn>
        <Btn r={[76, 4, 20, 12]} hi={i === 4}>작성</Btn>
        <Btn r={[4, 19, 14, 10]} primary={i !== 2}>전체 5</Btn><Btn r={[20, 19, 18, 10]} primary={false}>센터내수 3</Btn><Btn r={[40, 19, 18, 10]} primary={i === 2} hi={i === 2}>셔틀 2</Btn>
        {/* ⭐ 2026-11-17 (3차) 차량번호는 전체(잘리지 않게) · 화물 칸은 좁게 + [더보기] */}
        <Tbl r={[4, 33, 92, 46]} cols={[["날짜", 10], ["구간", 26], ["차량번호", 20], ["기사명", 12], ["화물", 14], ["금액", 18]]} rows={i === 2 ? [["11-07", "평택항 → 화성동탄", "서울12가3456", "김민수", "건자재", "280,000"]] : [["11-03", "평택항 → 이천센터", "경기80바1234", "이영희", "냉동식품…", "350,000"], ["11-07", "평택항 → 화성동탄", "서울12가3456", "김민수", "건자재", "280,000"]]} hiRow={i === 1 ? 0 : -1} />
        <Txt r={[4, 82, 92, 12]} cls={`justify-end !text-[13.5px] !font-black ${i === 1 ? "!text-[#0F1A30]" : ""}`}>{i === 2 ? "셔틀 합계 280,000원 (VAT 별도)" : "합계 630,000원 (VAT 별도)"}</Txt>
      </div>
    </>),
  },
  // ─────────── 📘 2026-11-14 업무 매뉴얼(정산 · 회계 · 자금 · 비품) 예시 화면 — src/workManuals.js 의 demo 값 ───────────
  settleHome: {
    steps: [
      { c: [55, 24], cap: "정산 홈 위쪽은 정산 공정 6단계예요. 배차마감 → 명세서 작성 → 계산서 발행 → 거래처 입금 → 기사 지급 → 정산 완료." },
      { c: [30, 24], cap: "파란 테두리에 번호가 깜빡이는 칸이 지금 진행할 단계예요. 누르면 아래 표가 그 단계 미완료 거래처만 남아요." },
      { c: [55, 64], cap: "거래처별 정산 현황에서 거래처마다 어디까지 했는지 봐요. [명세서]를 누르면 그 거래처 명세서가 바로 열려요." },
      { c: [55, 40], cap: "위 [청구 현황판]을 누르면 미청구 · 청구완료 · 입금완료가 세 칸으로 나와요. 화주사 명세서와 개별오더를 한 번에 봐요." },
    ],
    scene: (i) => (i === 3 ? <>
      <TopBar on="정산관리" />
      <Side items={["정산 홈", "거래처정산", "용차지급관리", "OUT 오더 입금", "지입정산관리", "지게차 · 외부 지급"]} on={0} />
      <Txt r={[19, 13, 40, 7]} cls="!text-[13px] !font-black !text-[#0F1A30]">정산 진행 · [청구 현황판]</Txt>
      {[["미청구", "4줄 · 1,240,000"], ["청구완료", "6줄 · 3,180,000"], ["입금완료", "9줄 · 5,920,000"]].map(([l, v], k) => (
        <Bx key={l} r={[19 + k * 26.3, 23, 25, 16]} label={l} value={v} hi={k === 0} dark={k === 0} />
      ))}
      {[0, 1, 2].map((k) => <Tbl key={k} r={[19 + k * 26.3, 42, 25, 50]} cols={[["거래처", 60], ["금액", 40]]}
        rows={[[["화주사 녹수", "화주사 한빛", "개별오더 콜업체"][k], ["420,000", "880,000", "70,000"][k]], [["개별오더 원콜", "화주사 세진", "화주사 동해"][k], ["30,000", "1,200,000", "2,400,000"][k]]]} />)}
    </> : <>
      <TopBar on="정산관리" />
      <Side items={["정산 홈", "거래처정산", "용차지급관리", "OUT 오더 입금", "지입정산관리", "지게차 · 외부 지급"]} on={0} />
      {[["01 배차마감", "18/22곳"], ["02 명세서 작성", "12/22곳"], ["03 계산서 발행", "9/22곳"], ["04 거래처 입금", "6/22곳"]].map(([l, v], k) => (
        <Bx key={l} r={[19 + k * 19.7, 15, 18.5, 24]} label={l} value={v} hi={i === 1 && k === 1} dark={i === 1 && k === 1} />
      ))}
      <Txt r={[19, 43, 50, 7]} cls="!text-[13px] !font-black !text-[#0F1A30]">거래처별 정산 현황</Txt>
      <Tbl r={[19, 51, 78, 44]} cols={[["거래처", 28], ["배차마감", 16], ["명세서", 16], ["계산서", 16], ["입금", 24]]}
        rows={[["동해페이퍼", "✓ 마감", "✓ 작성", "미발행", "미입금"], ["세진로지스", "✓ 마감", "미작성", "미발행", "미입금"], ["한빛물류", "마감 전", "미작성", "미발행", "미입금"]]} hiRow={i === 2 ? 1 : -1} />
    </>),
  },
  settleBoard: {
    steps: [
      { c: [30, 22], cap: "거래처정산은 거래처마다 이번 달 거래명세서를 만드는 곳이에요. 위에서 달을 고를 수 있어요." },
      { c: [22, 50], cap: "거래처 옆 네모를 눌러 여러 곳을 한 번에 골라요." },
      { c: [62, 22], cap: "[일괄 작성]을 누르면 고른 거래처 명세서가 한 번에 ‘작성’으로 만들어져요." },
      { c: [86, 50], cap: "단계는 미작성 → 작성 → 계산서 발행 → 정산 완료 4개예요. 마감까지 오면 그 달 정산이 끝난 거예요." },
      { c: [70, 42], cap: "명세서를 작성한 뒤 금액이 바뀌면 ‘⚠ 금액 바뀜’이 떠요(작성 4,620,000 → 지금 4,780,000). 열어서 확인하고 [지금 금액으로 다시 저장]을 눌러요." },
      { c: [86, 90], cap: "다음 달로 넘길 오더는 명세서에서 체크를 해제하고 [이월 → 12월]을 눌러요. 12월 명세서에 ‘이월’ 표시와 함께 들어가요. 되돌릴 땐 [이월 취소]." },
    ],
    scene: (i) => (<>
      <TopBar on="정산관리" />
      <Side items={["정산 홈", "거래처정산", "용차지급관리", "OUT 오더 입금", "지입정산관리", "지게차 · 외부 지급"]} on={1} />
      <Bx r={[19, 15, 18, 13]} label="정산월" value="2026년 11월" hi={i === 0} />
      <Btn r={[52, 15, 13, 13]} hi={i === 2} primary={i >= 2}>일괄 작성</Btn><Btn r={[66, 15, 13, 13]} hi={i === 2} primary={false}>일괄 발행 기록</Btn><Btn r={[80, 15, 17, 13]} primary={false}>일괄 정산 완료</Btn>
      <Tbl r={[19, 33, 78, 62]} cols={[["거래처", 34], ["건수", 12], ["청구액", 24], ["단계", 30]]} checks={{ rows: i >= 1 ? [0, 1] : [], all: false }}
        rows={[["한빛물류센터", "14건", i === 4 ? "4,780,000" : "4,620,000", i === 4 ? "⚠ 금액 바뀜 · 작성" : "작성"], ["대성유통", "9건", "2,310,000", "작성"], ["동방스틸", "6건", "1,540,000", "계산서 발행"], ["미래식품", "3건", "690,000", "마감"]]} hiCell={i === 3 ? [2, 3] : i === 4 ? [0, 3] : null} />
      {i === 5 && <Btn r={[78, 84, 19, 10]} hi primary>이월 → 12월</Btn>}
    </>),
  },
  payout: {
    steps: [
      { c: [40, 22], cap: "용차지급관리는 외부 기사님께 드릴 운임을 정리하는 곳이에요. 위에서 기간을 골라요." },
      { c: [50, 40], cap: "위 칸에서 총 기사운임 · 미지급 건수 · 미지급 금액을 먼저 확인해요." },
      { c: [22, 66], cap: "지급할 줄을 골라 [지급완료]를 누르면 확인창에 이체 합계 · 지급일 · 출금 통장이 나와요. [네]를 누르면 지급일이 기록되고, 그 통장 잔액에서도 빠져요." },
      { c: [88, 22], cap: "[엑셀 다운로드]로 지급 목록을 내려받아 은행 이체에 쓸 수 있어요." },
      { c: [70, 22], cap: "선정산 마감 파일은 [지급 매칭 업로드]로 올려요. 오더를 저절로 찾아 ‘바로 반영’을 체크해 두니, 보고 [지급완료 처리]만 누르면 돼요." },
      { c: [86, 66], cap: "지급한 뒤 기사운임을 고치면 ‘지급 후 운임 변경 +N원’이 떠요. 장부는 그대로예요. 차액을 이체했으면 [추가 지급]을 누르면 장부에 들어가요." },
    ],
    scene: (i) => (<>
      <TopBar on="정산관리" />
      <Side items={["정산 홈", "거래처정산", "용차지급관리", "OUT 오더 입금", "지입정산관리", "지게차 · 외부 지급"]} on={2} />
      <Bx r={[19, 15, 30, 13]} label="조회 기간" value="2026-11-01 ~ 11-30" hi={i === 0} /><Btn r={[61, 15, 17, 13]} primary={false} hi={i === 4}>지급 매칭 업로드</Btn><Btn r={[80, 15, 17, 13]} primary={false} hi={i === 3}>엑셀 다운로드</Btn>
      {[["총 기사운임", "18,420,000"], ["미지급 건수", "12건"], ["미지급 금액", "3,960,000"]].map(([l, v], k) => <Bx key={l} r={[19 + k * 26.3, 32, 25, 15]} label={l} value={v} hi={i === 1} />)}
      <Tbl r={[19, 51, 78, 45]} cols={[["상차일", 14], ["기사명", 16], ["구간", 34], ["기사운임", 18], ["지급상태", 18]]} checks={{ rows: i >= 2 ? [0, 1] : [] }}
        rows={[["11-03", "이영희", "평택항 → 이천", i >= 5 ? "340,000" : "320,000", i >= 5 ? "운임 변경 +20,000" : i >= 2 ? "지급완료" : "미지급"], ["11-05", "김민수", "부산신항 → 화성", "410,000", i >= 2 ? "지급완료" : "미지급"], ["11-07", "박서준", "김해 → 청주", "280,000", "미지급"]]} hiRow={i === 5 ? 0 : -1} />
      {i === 5 && <Pop r={[52, 40, 44, 40]} title="추가 지급"><Bx r={[6, 12, 88, 34]} label="지급한 돈 → 지금 기사운임" value="320,000 → 340,000" hi /><Btn r={[46, 60, 48, 26]}>추가 지급 20,000</Btn></Pop>}
      {i === 4 && <Pop r={[30, 34, 56, 52]} title="선정산 파일 반영"><Bx r={[4, 10, 30, 30]} label="바로 반영" value="12장" hi /><Bx r={[36, 10, 30, 30]} label="확인 필요" value="2장" /><Bx r={[68, 10, 28, 30]} label="이미 반영" value="1장" /><Btn r={[46, 58, 50, 26]}>12건 지급완료 처리</Btn></Pop>}
    </>),
  },
  deposit: {
    steps: [
      { c: [40, 22], cap: "입금 확인은 우리가 받을 돈(OUT 오더)이 들어왔는지 체크하는 곳이에요." },
      { c: [22, 60], cap: "입금된 오더를 골라요. 30일이 넘은 건은 빨간 숫자로 따로 보여 줘요." },
      { c: [70, 22], cap: "[선택 건 입금완료]를 누르고 입금 메모(예: 11/12 농협 입금)를 적으면 끝이에요." },
      { c: [60, 75], cap: "입금완료로 바뀐 오더는 배차현황의 [정산] 칸과 정산 홈에도 바로 반영돼요." },
      { c: [90, 22], cap: "계산서는 기간 · 업체로 조회해 두고 [조회된 건 계산서 발행]을 누르면 한 번에 처리돼요." },
    ],
    scene: (i) => (<>
      <TopBar on="정산관리" />
      <Side items={["정산 홈", "거래처정산", "용차지급관리", "OUT 오더 입금", "지입정산관리", "지게차 · 외부 지급"]} on={3} />
      <Bx r={[19, 15, 22, 13]} label="입금 대기" value="7건 · 2,180,000원" hi={i === 0} /><Bx r={[43, 15, 18, 13]} label="30일 넘음" value="2건" />
      <Btn r={[63, 15, 16, 13]} hi={i === 2}>선택 건 입금완료</Btn>
      <Btn r={[81, 15, 16, 13]} hi={i === 4}>조회된 건 계산서 발행</Btn>
      <Tbl r={[19, 33, 78, 60]} cols={[["업체", 24], ["구간", 34], ["운임", 18], ["입금", 24]]} checks={{ rows: i >= 1 ? [0] : [] }}
        rows={[["한빛물류", "평택항 → 이천", "350,000", i >= 2 ? "입금완료 11/12" : "대기"], ["대성유통", "김해 → 청주", "280,000", "대기"], ["동방스틸", "부산 → 화성", "410,000", "대기"]]} hiRow={i === 3 ? 0 : -1} />
      {i === 2 && <Pop r={[40, 40, 40, 44]} title="입금완료 메모"><Bx r={[6, 10, 88, 36]} label="메모(필수)" value="11/12 농협 입금 확인" hi /><Btn r={[52, 60, 42, 28]}>입금완료</Btn></Pop>}
    </>),
  },
  forklift: {
    // 💳 2026-11-25 지게차 · 외부 지급 — 위쪽 [지게차 | 외부 지급] 탭
    steps: [
      { c: [40, 22], cap: "지게차 탭은 오더에 넣은 지게차비를 지게차 기사님별로 모아 보여 줘요." },
      { c: [40, 60], cap: "기사님별 미지급 합계를 확인하고, 지급한 줄을 골라 [지급완료]를 눌러요." },
      { c: [86, 22], cap: "[이체 엑셀]을 누르면 은행 대량이체 엑셀 양식(은행 · 계좌 · 예금주 · 금액)으로 받아요." },
      { c: [31, 21], cap: "[외부 지급] 탭은 특수운임 중 회사가 따로 주는 돈(인력 상하차비 · 주차비 등)을 받는 곳별로 모아요." },
      { c: [86, 22], cap: "지급일을 고르고 네모로 항목을 골라 [선택 지급완료]를 누르면, 장부에 항목별로 들어가요." },
      { c: [84, 47], cap: "지급한 뒤 금액이 바뀌면 ‘금액 변경’이 떠요. [추가 지급](더 드릴 때) · [환수 처리](돌려받을 때)를 누르면 차액만 장부에 들어가고 표시가 사라져요." },
    ],
    scene: (i) => { const ext = i >= 3; return (<>
      <TopBar on="정산관리" />
      <Side items={["정산 홈", "거래처정산", "용차지급관리", "OUT 오더 입금", "지입정산관리", "지게차 · 외부 지급"]} on={5} />
      <Btn r={[19, 15, 10, 13]} primary={!ext}>지게차</Btn><Btn r={[30, 15, 13, 13]} primary={ext} hi={i === 3}>외부 지급</Btn>
      <Bx r={[45, 15, 18, 13]} label={ext ? "지급일" : "기간"} value={ext ? "2026-11-25" : "2026년 11월"} hi={i === 0} />
      <Btn r={[65, 15, 13, 13]} primary={false}>엑셀</Btn><Btn r={[80, 15, 17, 13]} hi={i === 2 || i === 4}>{ext ? "선택 지급완료" : "이체 엑셀"}</Btn>
      {ext
        ? <Tbl r={[19, 33, 78, 60]} cols={[["받는 곳", 26], ["항목", 26], ["미지급", 22], ["상태", 26]]} checks={{ rows: i >= 4 ? [0, 1] : [] }}
            rows={[["한빛 인력", "수작업·인력", i === 5 ? "125,000" : "120,000", i === 5 ? <span className="truncate">변경 +5,000 <b className="ml-0.5 px-1 rounded ring-1 ring-[#C9D6EE] text-[#1B2B4B]">추가 지급</b></span> : i >= 4 ? "지급완료 11/25" : "미지급"], ["평택항 주차장", "주차비", "15,000", i >= 4 ? "지급완료 11/25" : "미지급"], ["박씨 상하차", "수작업·인력", "80,000", "미지급"]]} hiRow={i === 3 ? 0 : -1} hiCell={i === 5 ? [0, 3] : null} />
        : <Tbl r={[19, 33, 78, 60]} cols={[["지게차 기사", 26], ["건수", 14], ["미지급", 26], ["계좌", 34]]} checks={{ rows: i >= 1 ? [0] : [] }}
            rows={[["최지훈", "6건", "360,000", "국민 123-45…"], ["정우성", "3건", "180,000", "신한 110-2…"]]} hiRow={i === 1 ? 0 : -1} />}
    </>); },
  },
  acctOverview: {
    // ⭐ 2026-11-18 회계관리 · 자금관리 메뉴 잠금 — 들어갈 때 관리 비밀번호(예전 급여 비밀번호)
    steps: [
      { c: [58, 58], cap: "회계관리 · 자금관리는 들어갈 때 관리 비밀번호를 넣어요. 예전에 정한 급여 비밀번호와 같아요. 한 번 열면 다른 메뉴에 다녀와도 그대로 열려 있고, 30분 동안 사용하지 않거나 새로고침하면 다시 잠겨요." },
      { c: [40, 30], cap: "회계 개요는 올해 매출 · 이익 · 미수금 · 예상 부가세를 한 화면에 모아 보여 줘요." },
      { c: [86, 18], cap: "모르는 말이 나오면 오른쪽 위 [회계용어]를 눌러 보세요. 쉬운 말로 풀어 드려요." },
      { c: [35, 70], cap: "월별 그래프로 매출과 매입, 이익률이 어떻게 바뀌는지 볼 수 있어요." },
      { c: [78, 70], cap: "미수금 연령 분석에서는 오래 못 받은 돈이 얼마나 되는지 확인해요." },
    ],
    scene: (s) => { if (s === 0) return (<>
      <TopBar items={["HOME", "배차", "매출", "정산", "회계관리", "자금관리"]} on="회계관리" />
      <Pop r={[30, 22, 40, 70]} title="회계관리 잠금">
        <div style={pos(8, 10, 84, 18)} className="text-[12px] font-bold text-[#5B6B85] leading-snug">관리 비밀번호를 넣으면 열려요.<br />30분 동안 사용하지 않으면 다시 잠겨요.</div>
        <Bx r={[8, 36, 84, 20]} label="관리 비밀번호" value="••••••••" hi />
        <Btn r={[8, 64, 84, 18]}>잠금 해제</Btn>
      </Pop>
    </>); const i = s - 1; return (<>
      <TopBar items={["HOME", "배차", "매출", "정산", "회계관리", "자금관리"]} on="회계관리" />
      <Side items={["회계 개요", "회계 장부", "급여 계산", "퇴직 정산"]} on={0} />
      <Btn r={[80, 15, 17, 11]} hi={i === 1} primary={false}>📖 회계용어</Btn>
      {[["올해 매출(공급가)", "3.2억"], ["매출총이익", "4,820만"], ["미수금 / 미지급", "1,240만"], ["예상 부가세", "690만"]].map(([l, v], k) => <Bx key={l} r={[19 + k * 19.7, 29, 18.7, 18]} label={l} value={v} hi={i === 0} tone={l === "매출총이익" ? "red" : undefined} />)}
      <div style={pos(19, 52, 46, 44)} className={`rounded-lg bg-white ring-1 ${i === 2 ? "ring-2 ring-[#2D4C82]" : "ring-[#DCE3EE]"} flex items-end gap-[3%] px-[3%] pb-[4%]`}>{[40, 55, 48, 70, 62, 80].map((h, k) => <span key={k} style={{ height: `${h}%` }} className="flex-1 rounded-t bg-[#2D4C82]" />)}</div>
      <Tbl r={[67, 52, 30, 44]} cols={[["경과", 50], ["금액", 50]]} rows={[["30일 이내", "820만"], ["31~60일", "290만"], ["90일 초과", "130만"]]} hiRow={i === 3 ? 2 : -1} />
    </>); },
  },
  acctBook: {
    // ⭐ 2026-11-17 회계 장부를 진짜 장부(총계정원장) 모양으로 — 계정 코드 · 차변 · 대변 · 잔액 · 두 줄 밑줄 합계
    steps: [
      { c: [30, 22], cap: "회계 장부는 탭 4개예요. 탭마다 계정 코드가 붙어 있어요. 108 외상매출금 · 253 미지급금 · 255/135 부가세 · 451 매출원가." },
      { c: [60, 52], cap: "미수금 현황은 장부처럼 차변(청구) · 대변(수금) · 잔액(미수)으로 적혀요. 돈이 들어오면 [입금 처리]를 눌러요." },
      { c: [40, 45], cap: "거래처 줄을 누르면 거래처 원장이 열려요. 오더별 공급가액 · 부가세 · 입금 여부와 언제 얼마를 받았는지 볼 수 있어요." },
      { c: [60, 88], cap: "맨 아래 이중선이 합계예요. 누계 잔액은 위에서부터 미수금을 더한 값이에요." },
      { c: [52, 22], cap: "부가세 자료 탭에서 분기를 고르면 월별로 매출세액(대변 255) · 매입세액(차변 135) · 납부세액이 정리돼요. 달을 누르면 매출처 · 매입처 명세가 열리고, 엑셀로도 받을 수 있어요." },
      { c: [72, 22], cap: "원가 분석에서는 차량 종류 · 배차 방식 · 월별로 매출(401) · 원가(451) · 이익률을 봐요." },
    ],
    scene: (s) => { const i = s >= 3 ? s - 1 : s; const detail = s === 2; return (<>
      <TopBar items={["HOME", "배차", "매출", "정산", "회계관리", "자금관리"]} on="회계관리" />
      <Side items={["회계 개요", "회계 장부", "급여 계산", "퇴직 정산"]} on={1} />
      {detail && <Pop r={[44, 15, 53, 82]} title="108 외상매출금 · 거래처 원장: 한빛물류센터">
        {[["청구액", "4,620,000", ""], ["수금액", "3,300,000", "text-[#1F6F4A]"], ["미수금", "1,320,000", "text-[#B42318]"]].map(([l, v, c], k) => <div key={l} style={pos(3 + k * 32, 4, 30, 16)} className="rounded-md ring-1 ring-[#D3DBE8] px-1.5 flex flex-col justify-center"><span className="text-[10px] font-bold text-[#5B6B85] leading-none">{l}</span><b className={`text-[12px] ${c}`}>{v}</b></div>)}
        <Tbl r={[3, 26, 94, 68]} cols={[["상차일", 22], ["상차지 → 하차지", 38], ["합계", 22], ["입금", 18]]} rows={[["11.03", "평택항 → 이천", "1,650,000", "완료 11.10"], ["11.08", "평택항 → 오산", "1,320,000", "–"], ["11.12", "김해 → 청주", "1,650,000", "완료 11.15"]]} hiRow={1} />
      </Pop>}
      {[["108", "미수금 현황"], ["253", "지급 현황"], ["255·135", "부가세 자료"], ["451", "원가 분석"]].map(([code, t], k) => {
        const on = (i === 3 && k === 2) || (i === 4 && k === 3) || (i < 3 && k === 0);
        return <div key={t} style={{ ...pos(19 + k * 16, 15, 15, 12), boxShadow: on ? "inset 0 3px 0 #0F1A30" : undefined }} className={`rounded-t-lg px-1.5 flex flex-col justify-center transition-all ${on ? "bg-white ring-1 ring-[#D3DBE8]" : "bg-[#EEF2F8]"} ${i === 0 ? "ring-2 ring-[#2D4C82] z-[2]" : ""}`}><span className="text-[10px] font-black text-[#7A879C] leading-none">{code}</span><span className="text-[12px] font-black text-[#0F1A30] truncate">{t}</span></div>;
      })}
      <Tbl r={[19, 30, 78, 52]} cols={i === 3 ? [["일자", 16], ["공급가액", 22], ["대변 · 255", 20], ["차변 · 135", 20], ["납부세액", 22]] : [["No.", 7], ["코드", 11], ["거래처 · 적요", 26], ["차변 · 청구", 19], ["대변 · 수금", 19], ["잔액", 18]]}
        rows={i === 3 ? [["2026.10", "2,800만", "280만", "40만", "240만"], ["2026.11", "2,700만", "270만", "45만", "225만"], ["2026.12", "2,700만", "270만", "45만", "225만"]] : [["1", "108", "한빛물류센터", "4,620,000", "3,300,000", "1,320,000"], ["2", "108", "대성유통", "2,310,000", "2,310,000", "0"], ["3", "108", "동방스틸", "1,650,000", "", "1,650,000"]]} hiRow={i === 1 ? 0 : -1} hiCell={i === 3 ? [1, 4] : null} />
      <div style={{ ...pos(19, 83, 78, 10), borderTop: "1.5px solid #0F1A30", borderBottom: "4px double #0F1A30" }} className={`bg-[#F7F9FC] flex items-center px-2 text-[12.5px] font-black text-[#0F1A30] transition-all ${i === 2 && !detail ? "ring-2 ring-[#2D4C82] z-[2]" : ""}`}><span className="flex-1">합계 · 거래처 3곳</span><span className="w-[19%] text-right">8,580,000</span><span className="w-[19%] text-right">5,610,000</span><span className="w-[18%] text-right text-[#B42318]">2,970,000</span></div>
    </>); },
  },
  fleetSettle: {
    // ⭐ 2026-11-18 정산관리 › 지입정산관리 예시 화면
    steps: [
      { c: [30, 22], cap: "정산할 달을 골라요. 지입 차량마다 그 달 운임 합계가 나와요." },
      { c: [55, 55], cap: "주유비 · 지입료 · 할부금처럼 빼는 항목이 칸별로 정리되고, 실지급액이 계산돼요. 주유비는 [주유비 불러오기]로 엑셀을 올려요." },
      { c: [86, 55], cap: "[개별 정산서]로 한 대씩 확인하고 인쇄하거나 PDF로 저장해요." },
      { c: [84, 22], cap: "모든 차량에 한 번에 보내려면 [일괄 지급명세서 · 일괄 발송]을 눌러요." },
      { c: [86, 55], cap: "이체를 마치면 [지급 완료]를 눌러요. 그 달 오더가 지급완료로 바뀌어 청구 현황판 · 회계 미지급에서 빠지고, 장부엔 실지급액 한 줄이 들어가요." },
    ],
    scene: (i) => (<>
      <TopBar on="정산관리" />
      <Side items={["정산 홈", "거래처정산", "용차지급관리", "OUT 오더 입금", "지입정산관리", "지게차 · 외부 지급"]} on={4} />
      <Bx r={[19, 15, 22, 13]} label="정산월" value="2026년 11월" hi={i === 0} />
      <Btn r={[70, 15, 27, 13]} hi={i === 3}>일괄 지급명세서 · 일괄 발송</Btn>
      <Tbl r={[19, 33, 78, 60]} cols={[["차량번호", 18], ["기사", 12], ["운임 합계", 17], ["공제 합계", 17], ["실지급액", 17], ["", 19]]}
        rows={[["경기81바1037", "이영희", "6,400,000", "−820,000", "5,580,000", i === 4 ? "지급 완료 11.30" : "개별 정산서"], ["서울80사2231", "김철수", "5,900,000", "−760,000", "5,140,000", i === 4 ? "지급 완료" : "개별 정산서"], ["인천82아5512", "박민수", "4,800,000", "−690,000", "4,110,000", "개별 정산서"]]}
        hiCell={i === 1 ? [0, 3] : i === 2 || i === 4 ? [0, 5] : null} />
    </>),
  },
  retire: {
    // ⭐ 2026-11-18 회계관리 › 퇴직 정산 예시 화면
    steps: [
      { c: [28, 40], cap: "왼쪽에서 퇴사자를 골라요. 퇴사일과 퇴사 사유가 같이 보여요." },
      { c: [62, 30], cap: "퇴직금(1일 평균임금 × 30일 × 재직일수 ÷ 365)과 남은 연차수당이 자동으로 계산돼요." },
      { c: [62, 66], cap: "4대보험 상실 신고 · 이직확인서 · 퇴직소득 원천징수 같은 할 일이 기한(D-day)과 함께 나와요. 기한이 가까우면 빨갛게 보여요." },
      { c: [88, 66], cap: "처리한 일은 [완료]로 바꿔요. 퇴직금을 지급하면 수입·지출 장부에 지출로 기록돼요." },
    ],
    scene: (i) => (<>
      <TopBar items={["HOME", "배차", "매출", "정산", "회계관리", "자금관리"]} on="회계관리" />
      <Side items={["회계 개요", "회계 장부", "급여 계산", "퇴직 정산"]} on={3} />
      {["김대리 · 11.15 퇴사", "박주임 · 10.31 퇴사"].map((n, k) => <Bx key={n} r={[19, 15 + k * 14, 20, 12]} label={k === 0 ? "자진 퇴사" : "계약 만료"} value={n} dark={k === 0} hi={i === 0 && k === 0} />)}
      {[["퇴직금", "8,420,000원"], ["미사용 연차수당", "612,000원"], ["재직 기간", "2년 4개월"]].map(([l, v], k) => <Bx key={l} r={[41 + k * 19, 15, 18, 15]} label={l} value={v} hi={i === 1 && k < 2} />)}
      <Tbl r={[41, 36, 56, 58]} cols={[["할 일", 46], ["기한", 22], ["상태", 32]]}
        rows={[["4대보험 상실 신고", "D-3", "대기"], ["이직확인서 제출", "D-3", "대기"], ["퇴직금 지급", "D-11", "대기"], ["퇴직소득 원천징수", "12.10", "완료"]]}
        hiRow={i === 2 ? 0 : -1} hiCell={i === 3 ? [2, 2] : null} />
    </>),
  },
  payroll: {
    // ⭐ 2026-11-17 급여 한 화면 — 위 남색 줄(지급월 · 진행 단계 · 합계) + 직원 목록 | 급여 시트(지급 | 공제) | 명세서
    // ⭐ 2026-11-17 [확정발행] · [더보기]는 오른쪽 칸 머리(명세서 | 인건비 · 누계 옆) · 직원 서명하면 빨간 "서명완료" 도장
    steps: [
      { c: [30, 26], cap: "위 남색 줄에서 지급월을 골라요. 옆에 계산 → 확정 → 발행 → 지급 단계와 이 달 합계가 보여요." },
      { c: [25, 55], cap: "왼쪽에서 직원을 눌러요. ↑ ↓ 키로 옮기고 Enter 를 누르면 바로 입력칸으로 가요." },
      { c: [52, 60], cap: "가운데 급여 시트에 지급 · 공제가 장부처럼 나와요. 출근기록부 시간은 자동이고, 금액은 칸에서 바로 고쳐요. 국민연금 · 건강보험 · 고용보험도 공제 줄 칸에 이번 달 금액을 넣을 수 있어요." },
      { c: [83, 62], cap: "오른쪽 명세서와 아래 실지급액이 입력하는 대로 바로 바뀌어요. 직원이 확인 서명하면 빨간 ‘서명완료’ 도장이 찍혀요." },
      { c: [86, 41.5], cap: "다 됐으면 오른쪽 칸 머리(명세서 | 인건비 · 누계 옆) [확정발행]을 눌러요. 직원에게 알림이 가요. 통장에서 급여를 보낸 뒤엔 같은 자리 [지급 완료 기록]을 눌러요. 장부에 자동으로 적혀요." },
    ],
    scene: (i) => (<>
      <TopBar items={["HOME", "배차", "매출", "정산", "회계관리", "자금관리"]} on="회계관리" />
      <Side items={["회계 개요", "회계 장부", "급여 계산", "퇴직 정산"]} on={2} />
      <div style={{ ...pos(19, 15, 78, 20), background: NAVY }} className="rounded-lg" />
      {["월 급여 계산", "직원 설정", "신고 · 이체", "요율"].map((t, k) => <span key={t} style={pos(20 + k * 9, 16.5, 8.5, 6)} className={`rounded-md flex items-center justify-center text-[11px] font-black ${k === 0 ? "bg-white text-[#0F1A30]" : "text-white/70"}`}>{t}</span>)}
      {[["인원", "11명"], ["지급", "3,957만"], ["실지급", "3,442만"]].map(([l, v], k) => <span key={l} style={pos(66 + k * 10.3, 16, 9.8, 7.5)} className="rounded-md bg-white/10 px-1.5 flex flex-col justify-center text-white"><span className="text-[10px] text-white/60 leading-none">{l}</span><b className="text-[11.5px] leading-tight text-right">{v}</b></span>)}
      <Bx r={[20, 25.5, 15, 8]} value="2026년 11월" dark hi={i === 0} />
      {["1 계산", "2 확정", "3 발행", "4 지급"].map((t, k) => <span key={t} style={pos(36 + k * 7.2, 26, 6.8, 7)} className={`rounded-md flex items-center justify-center text-[11px] font-black ${k === 0 ? "bg-white text-[#0F1A30]" : "text-white/60"} ${i === 0 ? "ring-1 ring-[#8FB0F0]" : ""}`}>{t}</span>)}
      {["김경리", "박대리", "이주임", "최팀장"].map((n, k) => <Bx key={n} r={[19, 38 + k * 13, 16, 11.5]} label={["서명 11.17", "확정", "계산됨", "저장 전"][k]} value={`${n} · ${["271만", "287만", "372만", "393만"][k]}`} dark={k === (i >= 1 ? 1 : 0)} hi={i === 1 && k === 1} />)}
      <div style={pos(36.5, 38, 31, 57)} className={`rounded-lg bg-white ring-1 ${i === 2 ? "ring-2 ring-[#2D4C82] z-[2]" : "ring-[#DCE3EE]"} px-2 py-1.5 text-[11.5px] font-bold text-[#3A4A66] flex flex-col gap-1`}>
        <span className="text-[10.5px] font-black text-[#4B6CB7]">지급 항목</span>
        {[["기본급 · 자동", "2,800,000"], ["연장 6h · 자동", "120,500"], ["식대 · 비과세", "200,000"]].map(([l, v]) => <span key={l} className="flex justify-between"><span>{l}</span><b className="text-[#0F1A30]">{v}</b></span>)}
        <span className="text-[10.5px] font-black text-[#4B6CB7] mt-0.5">공제 항목</span>
        {[["4대보험", "−278,210"], ["소득세 · 지방세", "−34,630"]].map(([l, v]) => <span key={l} className="flex justify-between"><span>{l}</span><b className="text-[#0F1A30]">{v}</b></span>)}
        <span className={`mt-auto rounded-md bg-[#0F1A30] text-white px-1.5 py-1 flex justify-between ${i === 3 ? "ring-2 ring-[#8FB0F0]" : ""}`}><span>실지급</span><b>2,807,660</b></span>
      </div>
      <span style={pos(68.5, 38, 13.5, 7)} className="rounded-md bg-[#EEF1F6] flex items-center gap-0.5 p-0.5 text-[10.5px] font-black"><span className="flex-1 h-full rounded bg-white text-[#0F1A30] flex items-center justify-center">명세서</span><span className="flex-1 text-[#5B6B85] text-center truncate">인건비·누계</span></span>
      <Btn r={[82.5, 38, 8, 7]} hi={i === 4}>확정발행</Btn>
      <Btn r={[91, 38, 6, 7]} primary={false}>더보기</Btn>
      <div style={pos(68.5, 46.5, 28.5, 48.5)} className={`rounded-lg bg-white ring-1 ${i === 3 ? "ring-2 ring-[#2D4C82] z-[2]" : "ring-[#DCE3EE]"} px-2 py-1.5 text-[11.5px] font-bold text-[#3A4A66] leading-relaxed relative`}><span className="block rounded-md px-1.5 py-1 text-white text-[11px] font-black mb-1" style={{ background: NAVY }}>11월 급여명세서</span>실수령액<br /><b className="text-[15px] text-[#0F1A30]">2,807,660원</b><br />지급 3,120,500<br />공제 312,840<span className="absolute right-[6%] top-[36%] w-[46px] h-[46px] rounded-full border-2 border-[#D92D20] text-[#D92D20] bg-white grid place-items-center whitespace-nowrap text-[10px] font-black leading-[1.05] text-center rotate-[-12deg]">서명완료<br />11.17</span></div>
    </>),
  },
  funds: {
    steps: [
      { c: [86, 18], cap: "처음엔 [+ 통장·카드 등록]으로 통장 · 카드 · 현금 · 대출을 넣고, 오늘 잔액만 적어 주세요." },
      { c: [40, 34], cap: "그다음부턴 장부에서 통장이나 카드를 고르는 순간, 잔액이 알아서 늘고 줄어요." },
      { c: [60, 34], cap: "‘운영 가능 기간’은 지금 돈으로 몇 달을 버틸 수 있는지 보여 줘요." },
      { c: [40, 72], cap: "은행 앱 잔액과 다르면 그 통장의 [잔액 맞추기]를 눌러 오늘 실제 잔액을 적어요. 기록은 남아요." },
    ],
    scene: (i) => (<>
      <TopBar items={["HOME", "배차", "매출", "정산", "회계관리", "자금관리"]} on="자금관리" />
      <Side items={["자금 현황", "수입·지출 장부"]} on={0} />
      <Btn r={[78, 14, 19, 11]} hi={i === 0}>+ 통장·카드 등록</Btn>
      {[["보유 자금", "1억 2,400만"], ["이번 달 순현금흐름", "+840만"], ["운영 가능 기간", "7.3개월"], ["대출 잔액", "3,000만"]].map(([l, v], k) => <Bx key={l} r={[19 + k * 19.7, 28, 18.7, 17]} label={l} value={v} hi={(i === 1 && k <= 1) || (i === 2 && k === 2)} />)}
      <Tbl r={[19, 50, 78, 45]} cols={[["통장·카드", 34], ["종류", 18], ["지금 잔액", 26], ["", 22]]} rows={[["기업은행 운영자금", "보통예금", "84,200,000", "잔액 맞추기"], ["법인카드(신한)", "신용카드", "−1,320,000", ""], ["현금 시재", "현금", "380,000", ""]]} hiCell={i === 3 ? [0, 3] : null} />
    </>),
  },
  cashbook: {
    // ⭐ 2026-11-17 그래프(위로 수입 · 아래로 지출 · 누계 차액) + 장부 | 분석 2칸(계정과목별 지출 · 고정비)
    steps: [
      { c: [80, 18], cap: "[+ 지출] 또는 [+ 수입]을 눌러 날짜 · 계정과목 · 금액 · 결제수단을 적어요. 영수증 사진도 붙일 수 있어요." },
      { c: [42, 70], cap: "[영수증 사진으로 자동 채우기]를 누르면 날짜 · 금액 · 사용처를 읽고, 계정과목은 ‘주유 → 유류비’처럼 자동으로 골라 줘요." },
      { c: [30, 18], cap: "전자결재에서 승인된 지출결의서는 [가져오기] 한 번이면 장부에 들어가요." },
      { c: [55, 18], cap: "임대료 · 통신비처럼 매달 나가는 돈은 고정비로 등록해 두고, 매달 [반영]만 누르면 돼요." },
      { c: [55, 36], cap: "그래프는 위로 수입, 아래로 지출이에요. 아래 선은 1일부터 쌓인 누계 차액이에요. 마우스를 올리면 그날 숫자가 보여요." },
      { c: [83, 68], cap: "오른쪽 칸에서 계정과목별 지출 순위 · 비중(%) · 지난달 대비와, 고정비가 이번 달에 반영됐는지 봐요." },
      { c: [42, 82], cap: "‘증빙 없는 지출’ 숫자가 0이 되도록 영수증을 챙겨 주세요. 월말에 CSV로 내려받을 수 있어요." },
    ],
    scene: (i) => (<>
      <TopBar items={["HOME", "배차", "매출", "정산", "회계관리", "자금관리"]} on="자금관리" />
      <Side items={["자금 현황", "수입·지출 장부"]} on={1} />
      <Bx r={[19, 14, 24, 10]} label="✎ 승인된 지출결의" value="3건 가져오기" hi={i === 2} /><Bx r={[44, 14, 24, 10]} label="↻ 이번 달 고정비" value="4건 반영" hi={i === 3} />
      <Btn r={[70, 14, 13, 10]} hi={i === 0}>+ 지출</Btn><Btn r={[84, 14, 13, 10]} primary={false} hi={i === 0}>+ 수입</Btn>
      <div style={pos(19, 26, 78, 20)} className={`rounded-lg bg-white ring-1 transition-all ${i === 4 ? "ring-2 ring-[#2D4C82] z-[2]" : "ring-[#DCE3EE]"} flex items-center gap-[1.2%] px-[2%]`}>
        {[60, 0, 0, 40, 0, 0, 75, 0, 0, 30, 0, 0, 55, 0, 0, 70].map((h, k) => <div key={k} className="flex-1 h-full flex flex-col justify-center"><span className="block mx-auto w-[60%] rounded-t-sm bg-[#3F63B5]" style={{ height: `${h * 0.42}%` }} /><span className="block mx-auto w-[60%] rounded-b-sm bg-[#C8772F]" style={{ height: `${[18, 6, 6, 30, 6, 6, 12, 6, 40, 6, 6, 12, 6, 6, 20, 6][k] * 0.42}%` }} /></div>)}
      </div>
      <Tbl r={[19, 49, 48, 47]} cols={[["일자", 15], ["계정과목", 25], ["적요", 30], ["지출", 30]]} rows={[["11.03", "임차료", "사무실 월세", "1,500,000"], ["11.05", "소모품비", i === 6 ? "A4용지 · 증빙 없음 ⚠" : "A4용지", "38,000"], ["11.07", i === 1 ? "유류비 · 추천" : "유류비", "GS칼텍스 주유", "92,000"]]} hiRow={i === 6 ? 1 : i === 1 ? 2 : -1} />
      <div style={pos(69, 49, 28, 47)} className={`rounded-lg bg-white ring-1 transition-all ${i === 5 ? "ring-2 ring-[#2D4C82] z-[2]" : "ring-[#DCE3EE]"} px-2 py-1.5 flex flex-col gap-1`}>
        <span className="text-[11px] font-black text-[#4B6CB7]">계정과목별 지출</span>
        {[["임차료", 62], ["유류비", 21], ["소모품비", 9]].map(([n, p], k) => <div key={n}><div className="flex justify-between text-[11.5px] font-black text-[#1B2B4B]"><span>{k + 1}. {n}</span><span>{p}%</span></div><div className="h-1.5 rounded-full bg-[#EEF2F8]"><span className="block h-full rounded-full bg-[#2D4C82]" style={{ width: `${p}%` }} /></div></div>)}
        <span className="mt-auto text-[11px] font-bold text-[#5B6B85]">고정비 4건 · ✓ 3 반영됨</span>
      </div>
    </>),
  },
  assets: {
    steps: [
      { c: [86, 18], cap: "비품관리에 들어가면 바로 왼쪽 목록 · 가운데 입력칸 · 오른쪽 미리보기가 나와요. 품목 · 수량 · 위치 · 담당자 · 구입가를 적고 [등록]을 눌러요." },
      { c: [40, 34], cap: "구입가를 적으면 수입·지출 장부에 ‘비품구입’으로 자동 기록돼요." },
      { c: [70, 34], cap: "소모품은 최소 수량을 정해 두면, 그 아래로 떨어질 때 ‘재고 부족’으로 알려 줘요." },
      { c: [60, 72], cap: "품목을 눌러 [입고] · [출고]를 기록하면 수량이 바뀌고 이력이 남아요." },
    ],
    scene: (i) => (<>
      <TopBar items={["HOME", "배차", "회계관리", "자금관리", "비품관리"]} on="비품관리" />
      <Btn r={[78, 14, 19, 11]} hi={i === 0}>+ 새 비품</Btn>
      {[["관리 품목", "42종"], ["자산 금액", "1,860만"], ["재고 부족", "2종"], ["수리중", "1건"]].map(([l, v], k) => <Bx key={l} r={[3 + k * 24, 28, 23, 15]} label={l} value={v} hi={(i === 1 && k === 1) || (i === 2 && k === 2)} />)}
      <Tbl r={[3, 48, 94, 47]} cols={[["품목", 26], ["분류", 16], ["수량", 14], ["위치 · 담당", 28], ["", 16]]} rows={[["노트북", "IT기기", "8대", "2층 · 영업팀", "입고 · 출고"], ["A4용지", "소모품", "3박스 ⚠", "창고", "입고 · 출고"], ["복합기", "IT기기", "1대", "1층", ""]]} hiCell={i === 3 ? [1, 4] : null} hiRow={i === 2 ? 1 : -1} />
    </>),
  },
};
export const hasHelpDemo = (id) => !!DEMOS[id];

export function HelpDemo({ id }) {
  const d = DEMOS[id];
  const [i, setI] = React.useState(0);
  const [play, setPlay] = React.useState(true);
  const [hover, setHover] = React.useState(false);
  const n = d ? d.steps.length : 0;
  React.useEffect(() => { setI(0); setPlay(true); }, [id]);
  React.useEffect(() => {
    if (!d || !play || hover) return undefined;
    const t = setTimeout(() => setI((x) => (x + 1) % n), i === n - 1 ? 3800 : 3000);
    return () => clearTimeout(t);
  }, [d, play, hover, i, n]);
  if (!d) return null;
  const st = d.steps[i];
  return (
    <div className="rounded-2xl overflow-hidden border border-[#DCE3EE] bg-white" data-kp="help-demo" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div className="flex items-center gap-2 px-3.5 h-9 bg-[#0F1A30] text-white">
        <span className="w-1.5 h-1.5 rounded-full bg-[#8FB0F0] animate-pulse" />
        <span className="text-[11.5px] font-black tracking-wide">예시 화면</span>
        <span className="text-[11px] font-semibold text-white/50">실제 화면을 단순하게 그린 것입니다</span>
        <span className="ml-auto text-[11.5px] font-black tabular-nums text-white/80">{i + 1} / {n}</span>
      </div>
      <div className="relative w-full bg-[#F1F4F9] overflow-hidden select-none" style={{ aspectRatio: "16 / 6.6", minHeight: 210 }}>
        {d.scene(i)}
        {/* 마우스 */}
        <div className="absolute z-[5] pointer-events-none" style={{ left: `${st.c[0]}%`, top: `${st.c[1]}%`, transition: "left .8s cubic-bezier(.2,.8,.2,1), top .8s cubic-bezier(.2,.8,.2,1)" }}>
          <span key={i} className="absolute -left-3 -top-3 w-6 h-6 rounded-full bg-[#2D4C82]/30 animate-ping" style={{ animationIterationCount: 2, animationDelay: ".8s" }} />
          <svg width="20" height="22" viewBox="0 0 20 22" className="drop-shadow-[0_2px_3px_rgba(0,0,0,.45)]"><path d="M2 1.5l14.5 9.2-6.3 1.2 3.6 7-2.7 1.4-3.6-7L2 17.6z" fill="#0F1A30" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" /></svg>
        </div>
      </div>
      <div className="px-3.5 py-3 bg-white border-t border-[#E6EBF3] flex items-center gap-3">
        <span className="shrink-0 w-7 h-7 rounded-full bg-[#0F1A30] text-white text-[13px] font-black grid place-items-center tabular-nums">{i + 1}</span>
        <div className="flex-1 min-w-0 text-[14.5px] font-bold text-[#0F1A30] leading-snug">{st.cap}</div>
        <div className="shrink-0 flex items-center gap-1">
          <button type="button" onClick={() => { setPlay(false); setI((x) => (x - 1 + n) % n); }} className="h-8 px-2.5 rounded-lg border border-[#DCE3EE] text-[12.5px] font-black text-[#1B2B4B] hover:border-[#2D4C82]" aria-label="이전 단계">◀</button>
          <button type="button" onClick={() => setPlay((p) => !p)} className="h-8 px-3 rounded-lg border border-[#DCE3EE] text-[12.5px] font-black text-[#1B2B4B] hover:border-[#2D4C82] whitespace-nowrap">{play ? "멈춤" : "재생"}</button>
          <button type="button" onClick={() => { setPlay(false); setI((x) => (x + 1) % n); }} className="h-8 px-2.5 rounded-lg border border-[#DCE3EE] text-[12.5px] font-black text-[#1B2B4B] hover:border-[#2D4C82]" aria-label="다음 단계">▶</button>
        </div>
      </div>
      <div className="flex gap-1 px-3.5 pb-3 bg-white">
        {d.steps.map((_, k) => <button key={k} type="button" onClick={() => { setPlay(false); setI(k); }} aria-label={`${k + 1}단계`} className={`h-1.5 rounded-full transition-all ${k === i ? "flex-[2] bg-[#0F1A30]" : "flex-1 bg-[#DCE3EE] hover:bg-[#B5C0D3]"}`} />)}
      </div>
    </div>
  );
}
export default HelpDemo;
