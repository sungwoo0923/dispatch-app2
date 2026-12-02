// ======================= src/SmsPreviewModal.jsx =======================
// 💬 2026-12-01 로지스웹 문자(팝빌) 보내기 전 미리보기 · 고치기 — 사용자 요청
//  [문자] → 이 창이 먼저 뜬다 → 받는 사람 휴대폰에 보일 모습(맨 앞 [회사명] 포함)을 보고 내용을 고친 뒤 [보내기]
//  · 단문(90바이트 이하) · 장문(LMS) 구분과 바이트 수는 서버(functions/smsSend.js)와 같은 계산
//  · Esc 취소 · Ctrl+Enter 보내기(그냥 Enter는 줄바꿈)
//  openSmsPreview({ list, body, company, title }) → 고친 내용(string) · 취소면 null
import React from "react";
import { createRoot } from "react-dom/client";

const SMS_MAX = 90;
const LMS_MAX = 2000;
export const smsBytesOf = (s) => [...String(s || "")].reduce((a, ch) => a + (ch.charCodeAt(0) > 127 ? 2 : 1), 0);
// 서버 withCompanyTag 와 같은 규칙 — 맨 앞에 [회사명](이미 있으면 그대로)
export const tagged = (text, co) => { const t = String(text || "").trim(); const tag = `[${String(co || "").trim()}]`; return !co || t.startsWith(tag) ? t : `${tag} ${t}`; };
const fmt = (n) => String(n || "").replace(/^(\d{2,3})(\d{3,4})(\d{4})$/, "$1-$2-$3");

function PreviewDialog({ list, body, company, title, onDone }) {
  const [text, setText] = React.useState(String(body || ""));
  const ref = React.useRef(null);
  const sent = tagged(text, company);
  const bytes = smsBytesOf(sent);
  const lms = bytes > SMS_MAX;
  const over = bytes > LMS_MAX;
  const empty = !String(text || "").trim();
  const go = React.useCallback(() => { if (!empty && !over) onDone(String(text || "").trim()); }, [empty, over, text, onDone]);
  React.useEffect(() => { const el = ref.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, []);
  React.useEffect(() => {
    const k = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onDone(null); }
      else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); go(); }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [go, onDone]);
  const chip = { display: "inline-flex", alignItems: "center", gap: 6, height: 28, padding: "0 10px", borderRadius: 8, background: "#F3F6FB", border: "1px solid #E3E8F0", fontSize: 13, fontWeight: 700, color: "#1B2B4B", whiteSpace: "nowrap" };
  const btn = { height: 46, borderRadius: 14, fontSize: 15, fontWeight: 900, cursor: "pointer" };
  return (
    <div data-kp-dialog="1" data-testid="sms-preview" style={{ position: "fixed", inset: 0, zIndex: 2147483646, background: "rgba(11,20,40,.55)", backdropFilter: "blur(2px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontFamily: "'Noto Sans KR',sans-serif" }}>
      <div role="dialog" aria-modal="true" aria-label="문자 미리보기" style={{ width: "min(560px,100%)", maxHeight: "calc(100vh - 32px)", display: "flex", flexDirection: "column", borderRadius: 22, overflow: "hidden", background: "#fff", boxShadow: "0 30px 80px rgba(11,20,40,.45)" }}>
        <div style={{ padding: "18px 22px 14px", color: "#fff", background: "linear-gradient(120deg,#0B1428 0%,#1B2B4B 65%,#2D4C82 100%)", flexShrink: 0 }}>
          <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.26em", color: "#8FB0F0" }}>PREVIEW · SMS</div>
          <div style={{ fontSize: 18, fontWeight: 900, marginTop: 2 }}>{title || "문자 보내기"}</div>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,.7)", marginTop: 2 }}>받는 사람에게 보일 모습을 확인하고, 필요하면 고친 뒤 보내요</div>
        </div>
        <div style={{ padding: "16px 22px", overflowY: "auto", display: "grid", gap: 14 }}>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 900, color: "#3A4A66", marginBottom: 6 }}>받는 사람 {list.length}명</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, maxHeight: 76, overflowY: "auto" }}>
              {list.map((r) => <span key={r.phone} style={chip}>{r.name ? `${r.name} · ` : ""}<span style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(r.phone)}</span></span>)}
            </div>
          </div>
          <label style={{ display: "block" }}>
            <div style={{ display: "flex", alignItems: "baseline", marginBottom: 6 }}>
              <span style={{ fontSize: 12.5, fontWeight: 900, color: "#3A4A66" }}>내용</span>
              <span style={{ marginLeft: "auto", fontSize: 12.5, fontWeight: 800, color: over ? "#B4342A" : "#7A879C", fontVariantNumeric: "tabular-nums" }} data-testid="sms-preview-bytes">
                {lms ? "장문(LMS)" : "단문(SMS)"} · {bytes.toLocaleString()} / {lms ? LMS_MAX.toLocaleString() : SMS_MAX}바이트
              </span>
            </div>
            <textarea ref={ref} value={text} onChange={(e) => setText(e.target.value)} rows={6} data-testid="sms-preview-text"
              style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", borderRadius: 12, border: `1px solid ${over ? "#E8A39B" : "#DCE3EE"}`, fontSize: 14.5, lineHeight: 1.65, color: "#0F1A30", fontFamily: "inherit", resize: "vertical", outline: "none" }} />
            {!lms && <div style={{ marginTop: 4, fontSize: 12, color: "#9AA9C3" }}>한글 45자(90바이트)를 넘으면 장문으로 보내요</div>}
            {over && <div style={{ marginTop: 4, fontSize: 12.5, fontWeight: 800, color: "#B4342A" }}>장문은 2,000바이트(한글 1,000자)까지예요. 조금 줄여 주세요</div>}
          </label>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 900, color: "#3A4A66", marginBottom: 6 }}>받는 사람 휴대폰에는 이렇게 보여요</div>
            <div style={{ borderRadius: 16, background: "#EEF1F6", padding: 14 }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: "#7A879C", marginBottom: 6 }}>{lms ? "[Web발신] 장문 문자" : "[Web발신] 문자"} · 로지스웹 대표번호</div>
              <div data-testid="sms-preview-bubble" style={{ display: "inline-block", maxWidth: "100%", background: "#fff", borderRadius: "4px 16px 16px 16px", padding: "10px 13px", fontSize: 14, lineHeight: 1.65, color: "#0F1A30", whiteSpace: "pre-wrap", wordBreak: "break-word", boxShadow: "0 1px 2px rgba(16,24,40,.06)" }}>
                {empty ? <span style={{ color: "#9AA9C3" }}>내용을 넣어 주세요</span> : sent}
              </div>
            </div>
            {company && <div style={{ marginTop: 6, fontSize: 12, color: "#7A879C" }}>누가 보냈는지 알 수 있게 맨 앞에 [{company}]이 자동으로 붙어요 · 요금은 로지스웹이 내요(무료)</div>}
          </div>
        </div>
        <div style={{ padding: "12px 22px 18px", display: "grid", gridTemplateColumns: "1fr 2fr", gap: 10, borderTop: "1px solid #EEF1F6", flexShrink: 0 }}>
          <button type="button" onClick={() => onDone(null)} style={{ ...btn, background: "#fff", border: "1px solid #DCE3EE", color: "#1B2B4B" }}>취소 <span style={{ fontSize: 11, opacity: 0.6 }}>Esc</span></button>
          <button type="button" onClick={go} disabled={empty || over} data-testid="sms-preview-send" style={{ ...btn, border: "none", background: "#1B2B4B", color: "#fff", opacity: empty || over ? 0.45 : 1 }}>
            {list.length}명에게 보내기 <span style={{ fontSize: 11, opacity: 0.65 }}>Ctrl+Enter</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function openSmsPreview({ list, body, company = "", title = "" }) {
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const end = (v) => { resolve(v); setTimeout(() => { root.unmount(); host.remove(); }, 0); };
    root.render(<PreviewDialog list={list} body={body} company={company} title={title} onDone={end} />);
  });
}
