// ======================= src/BulkUploadChooser.jsx =======================
// 📥 배차현황 › 대용량 업로드 — "양식 다운로드 / 엑셀 업로드" 중 고르는 창
import React from "react";
import { Camera, Download, FileSpreadsheet, Upload, X } from "lucide-react";

const MONO = "'Noto Sans KR','Apple SD Gothic Neo','맑은 고딕','Malgun Gothic',sans-serif";

const DEFAULT_TEXT = {
  title: "대용량 업로드",
  subtitle: "엑셀로 오더를 한꺼번에 등록합니다. 처음이면 양식부터 받아 주세요.",
  templateDesc: "열 이름과 예시 2줄, 작성 안내가 들어 있는 엑셀 파일을 받습니다.",
  templateTips: ['시간은 "오전 9시", "오후 3시 30분"', "차량번호·기사명·전화번호 입력 시 배차완료"],
  uploadDesc: "작성한 양식(.xlsx)을 고르면 건수·기간·운임 합계를 먼저 보여드리고, 확인 후 등록합니다.",
  uploadTips: ["빈 줄은 자동으로 건너뜀", "수수료(청구-기사운임) 자동 계산"],
};

// 기사관리·거래처관리 등 다른 화면에서도 같은 창을 쓴다 — 문구만 바꿔 넘기면 된다
// 📸 2026-11-30 onPhoto 를 넘기면 세 번째 칸 [사진으로 등록](운행기록 · 화면 캡처 사진 → AI 표 → 대량 등록) — 배차현황만
// 🧾 2026-12-01 onDriverSheet 를 넘기면 [기사 엑셀로 등록](기사님 운행기록 엑셀 그대로 — 차량번호 · 출발지 · 도착지 양식) — 배차현황만
export default function BulkUploadChooser({ onClose, onTemplate, onFile, onPhoto = null, onDriverSheet = null, ...text }) {
  const extra = (onPhoto ? 1 : 0) + (onDriverSheet ? 1 : 0);
  const T = { ...DEFAULT_TEXT, ...Object.fromEntries(Object.entries(text).filter(([, v]) => v != null)) };
  const fileRef = React.useRef(null);
  React.useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  const card = "group relative text-left rounded-[22px] p-6 border transition-all duration-200 overflow-hidden";
  return (
    <div className="fixed inset-0 z-[100040] bg-[#0B1428]/70 backdrop-blur-[3px] flex items-center justify-center p-4">
      <div className={`relative w-full ${extra === 2 ? "max-w-[1320px]" : extra ? "max-w-[1080px]" : "max-w-[780px]"} max-h-[94vh] overflow-y-auto rounded-[28px] text-white shadow-[0_40px_100px_rgba(0,0,0,0.5)]`} style={{ background: "linear-gradient(135deg,#0B1428 0%,#1B2B4B 60%,#2D4C82 100%)" }}>
        <span className="absolute inset-0 opacity-[0.06] pointer-events-none" style={{ backgroundImage: "linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)", backgroundSize: "24px 24px" }} />
        <div className="relative px-8 pt-7 pb-8">
          <div className="flex items-start justify-between">
            <div>
              <div className="text-[10.5px] font-extrabold tracking-[0.3em] text-[#8FB0F0]" style={{ fontFamily: MONO, fontVariantNumeric: "tabular-nums" }}>BULK · IMPORT</div>
              <div className="text-[24px] font-black mt-1">{T.title}</div>
              <div className="text-[13px] text-white/60 mt-1">{T.subtitle}</div>
            </div>
            <button type="button" onClick={onClose} className="h-9 px-3.5 rounded-xl bg-white/10 border border-white/20 text-[12.5px] font-bold hover:bg-white/20 inline-flex items-center gap-1">닫기 <X size={14} strokeWidth={2.4} /></button>
          </div>
          <div className={`grid gap-4 mt-6 ${extra === 2 ? "sm:grid-cols-2 lg:grid-cols-4" : extra ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            <button type="button" onClick={onTemplate} className={`${card} bg-white/[0.04] border-white/15 hover:bg-white/[0.08] hover:border-[#8FB0F0]/60`}>
              <div className="text-[10.5px] font-extrabold tracking-[0.26em] text-[#8FB0F0]" style={{ fontFamily: MONO, fontVariantNumeric: "tabular-nums" }}>STEP 01 · TEMPLATE</div>
              <div className="text-[19px] font-black mt-1.5">양식 다운로드</div>
              <div className="text-[12.5px] text-white/60 mt-1 leading-relaxed">{T.templateDesc}</div>
              <ul className="mt-4 space-y-1.5 text-[12.5px] font-semibold text-white/85">
                {T.templateTips.map((t) => <li key={t} className="flex gap-2"><span className="mt-[6px] w-1.5 h-1.5 rotate-45 bg-[#8FB0F0] shrink-0" />{t}</li>)}
              </ul>
              <div className="mt-5 inline-flex h-10 items-center px-4 rounded-xl border border-white/25 text-[13px] font-black group-hover:bg-white group-hover:text-[#0F1A30] transition gap-1.5"><Download size={15} strokeWidth={2.2} />양식 받기</div>
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className={`${card} bg-white text-[#0F1A30] border-white hover:-translate-y-0.5 shadow-[0_18px_40px_rgba(0,0,0,0.3)]`}>
              <div className="text-[10.5px] font-extrabold tracking-[0.26em] text-[#2D4C82]" style={{ fontFamily: MONO, fontVariantNumeric: "tabular-nums" }}>STEP 02 · UPLOAD</div>
              <div className="text-[19px] font-black mt-1.5">엑셀 업로드</div>
              <div className="text-[12.5px] text-[#5B6B85] mt-1 leading-relaxed">{T.uploadDesc}</div>
              <ul className="mt-4 space-y-1.5 text-[12.5px] font-semibold text-[#1B2B4B]">
                {T.uploadTips.map((t) => <li key={t} className="flex gap-2"><span className="mt-[6px] w-1.5 h-1.5 rotate-45 bg-[#2D4C82] shrink-0" />{t}</li>)}
              </ul>
              <div className="mt-5 inline-flex h-10 items-center px-4 rounded-xl bg-[#0F1A30] text-white text-[13px] font-black gap-1.5"><Upload size={15} strokeWidth={2.2} />파일 선택</div>
              <input ref={fileRef} type="file" accept=".xlsx,.xls" hidden onChange={onFile} />
            </button>
            {onPhoto && (
              <button type="button" onClick={onPhoto} className={`${card} bg-white/[0.06] border-[#8FB0F0]/35 hover:bg-white/[0.1] hover:border-[#8FB0F0]/70 hover:-translate-y-0.5`}>
                <span className="absolute top-4 right-4 px-2 py-0.5 rounded-md border border-[#8FB0F0]/60 text-[#BFD3F7] text-[10px] font-black tracking-[0.18em]" style={{ fontFamily: MONO }}>NEW</span>
                <div className="text-[10.5px] font-extrabold tracking-[0.26em] text-[#8FB0F0]" style={{ fontFamily: MONO, fontVariantNumeric: "tabular-nums" }}>PHOTO · AI</div>
                <div className="text-[19px] font-black mt-1.5">사진으로 등록</div>
                <div className="text-[12.5px] text-white/60 mt-1 leading-relaxed">기사님 운행기록(종이) · 다른 프로그램 화면을 찍은 사진을 여러 장 넣으면 AI가 표로 정리해요.</div>
                <ul className="mt-4 space-y-1.5 text-[12.5px] font-semibold text-white/85">
                  {["사진 한 장에 오더 최대 40건", "기사를 고르면 모두 배차완료로", "글씨가 애매한 칸은 노란색 · 이미 있는 오더는 중복 표시"].map((t) => <li key={t} className="flex gap-2"><span className="mt-[6px] w-1.5 h-1.5 rotate-45 bg-[#8FB0F0] shrink-0" />{t}</li>)}
                </ul>
                <div className="mt-5 inline-flex h-10 items-center px-4 rounded-xl border border-white/25 text-[13px] font-black group-hover:bg-white group-hover:text-[#0F1A30] transition gap-1.5"><Camera size={15} strokeWidth={2.2} />사진 고르기</div>
              </button>
            )}
            {onDriverSheet && (
              <button type="button" onClick={onDriverSheet} className={`${card} bg-white/[0.06] border-[#8FB0F0]/35 hover:bg-white/[0.1] hover:border-[#8FB0F0]/70 hover:-translate-y-0.5`}>
                <span className="absolute top-4 right-4 px-2 py-0.5 rounded-md border border-[#8FB0F0]/60 text-[#BFD3F7] text-[10px] font-black tracking-[0.18em]" style={{ fontFamily: MONO }}>NEW</span>
                <div className="text-[10.5px] font-extrabold tracking-[0.26em] text-[#8FB0F0]" style={{ fontFamily: MONO, fontVariantNumeric: "tabular-nums" }}>DRIVER · SHEET</div>
                <div className="text-[19px] font-black mt-1.5">기사 엑셀로 등록</div>
                <div className="text-[12.5px] text-white/60 mt-1 leading-relaxed">기사님이 낸 운행기록 엑셀(맨 위 차량번호 · 기사, 출발지 · 도착지 · 구분 · 수량)을 양식 그대로 넣어요.</div>
                <ul className="mt-4 space-y-1.5 text-[12.5px] font-semibold text-white/85">
                  {["파일 여러 개 · 시트 여러 장 한 번에", "차량번호로 기사를 찾아 배차완료로", "같은 송장번호는 중복 표시"].map((t) => <li key={t} className="flex gap-2"><span className="mt-[6px] w-1.5 h-1.5 rotate-45 bg-[#8FB0F0] shrink-0" />{t}</li>)}
                </ul>
                <div className="mt-5 inline-flex h-10 items-center px-4 rounded-xl border border-white/25 text-[13px] font-black group-hover:bg-white group-hover:text-[#0F1A30] transition gap-1.5"><FileSpreadsheet size={15} strokeWidth={2.2} />기사 엑셀 고르기</div>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// 양식 엑셀 만들기(오더 외 화면 공용) — cols: 열 이름, samples: 예시 줄, guide: [항목, 설명] 목록
export function downloadTemplateXlsx(XLSX, fileName, sheetName, cols, samples = [], guide = []) {
  const ws = XLSX.utils.aoa_to_sheet([cols, ...samples]);
  ws["!cols"] = cols.map((c) => ({ wch: /주소|메모|사항/.test(c) ? 32 : Math.max(12, c.length * 2 + 4) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  if (guide.length) {
    const g = XLSX.utils.aoa_to_sheet([["항목", "작성 방법"], ...guide]);
    g["!cols"] = [{ wch: 24 }, { wch: 90 }];
    XLSX.utils.book_append_sheet(wb, g, "작성 안내");
  }
  XLSX.writeFile(wb, fileName);
}
