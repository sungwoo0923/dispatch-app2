// ======================= src/promo/designCompose.js =======================
// 🎨 2026-12-04 AI 디자인 — GPT가 그린 그림 위에 한글(제목 · 부제 · 핵심 3개 · 버튼)을 캔버스로 얹는다(DesignStudio.jsx)
//  한글을 이미지 AI가 그리면 글자가 틀리거나 깨지는 일이 잦아, 글씨는 화면이 정확하게 그린다
const FONT = `"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif`;
const hexA = (hex, a) => { const n = parseInt(String(hex || "#000000").slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };

// 글이 넘치면 줄을 나눈다(한글은 글자 단위로도 끊음)
function wrap(ctx, text, maxW) {
  const out = [];
  String(text || "").split("\n").forEach((para) => {
    let line = "";
    for (const ch of [...para]) {
      if (ctx.measureText(line + ch).width > maxW && line) { const sp = line.lastIndexOf(" "); if (sp > line.length * 0.5) { out.push(line.slice(0, sp)); line = line.slice(sp + 1) + ch; } else { out.push(line); line = ch; } } else line += ch;
    }
    out.push(line);
  });
  return out.filter((l, i, a) => l.trim() || (i && i < a.length - 1));
}

// 그림 위에 한글 얹기 — 글자 자리에 은은한 그라데이션 깔고 제목 · 부제 · 핵심 3개 · 행동 문구
export function composeDesign(canvas, img, d) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, W, H);
  if (d.textInImage) return;
  const dark = d.textColor !== "dark";
  const ink = dark ? "#FFFFFF" : "#0B1B3A", subInk = dark ? "rgba(255,255,255,.86)" : "rgba(11,27,58,.82)";
  const shade = dark ? "rgba(6,12,26," : "rgba(255,255,255,";
  const pal = d.palette?.length ? d.palette : ["#0B1B3A", "#1E3A6E", "#D7BC82"];
  const area = d.textArea || "bottom", side = area === "left" || area === "right";
  const pad = Math.round(Math.min(W, H) * 0.07);
  const box = side ? { x: area === "left" ? 0 : W * 0.48, y: 0, w: W * 0.52, h: H } : { x: 0, y: area === "top" ? 0 : area === "center" ? H * 0.25 : H * 0.48, w: W, h: area === "center" ? H * 0.5 : H * 0.52 };
  const g = side ? ctx.createLinearGradient(area === "left" ? 0 : W, 0, area === "left" ? box.w : W - box.w, 0)
    : area === "center" ? null : ctx.createLinearGradient(0, area === "top" ? 0 : H, 0, area === "top" ? box.h : H - box.h);
  if (g) { g.addColorStop(0, `${shade}.82)`); g.addColorStop(0.6, `${shade}.5)`); g.addColorStop(1, `${shade}0)`); ctx.fillStyle = g; } else ctx.fillStyle = `${shade}.55)`;
  ctx.fillRect(box.x, box.y, box.w, box.h);

  const maxW = box.w - pad * 2;
  const base = Math.min(W, H);
  const hSize = Math.round(base * (side ? 0.075 : 0.085)), sSize = Math.round(base * 0.034), pSize = Math.round(base * 0.03), cSize = Math.round(base * 0.032);
  ctx.textBaseline = "top";
  ctx.font = `900 ${hSize}px ${FONT}`; const hl = wrap(ctx, d.headline, maxW).slice(0, 3);
  ctx.font = `600 ${sSize}px ${FONT}`; const sl = wrap(ctx, d.sub, maxW).slice(0, 2);
  const pts = (d.points || []).filter(Boolean).slice(0, 3);
  const blockH = hl.length * hSize * 1.18 + (sl.length ? sSize * 0.9 + sl.length * sSize * 1.4 : 0) + (pts.length ? pSize * 0.9 + pts.length * pSize * 1.6 : 0) + (d.cta ? cSize * 1.2 + cSize * 2.2 : 0);
  let y = area === "top" ? pad : area === "center" ? (H - blockH) / 2 : side ? (H - blockH) / 2 : H - pad - blockH;
  const x = box.x + pad;
  ctx.fillStyle = pal[2]; ctx.fillRect(x, y - pad * 0.35, Math.round(base * 0.06), Math.max(4, Math.round(base * 0.007)));
  ctx.font = `900 ${hSize}px ${FONT}`; ctx.fillStyle = ink;
  hl.forEach((l) => { ctx.fillText(l, x, y); y += hSize * 1.18; });
  if (sl.length) { y += sSize * 0.9; ctx.font = `600 ${sSize}px ${FONT}`; ctx.fillStyle = subInk; sl.forEach((l) => { ctx.fillText(l, x, y); y += sSize * 1.4; }); }
  if (pts.length) {
    y += pSize * 0.9; ctx.font = `700 ${pSize}px ${FONT}`;
    pts.forEach((p) => { ctx.fillStyle = pal[2]; ctx.beginPath(); ctx.arc(x + pSize * 0.32, y + pSize * 0.55, pSize * 0.22, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = ink; ctx.fillText(p, x + pSize * 0.9, y); y += pSize * 1.6; });
  }
  if (d.cta) {
    y += cSize * 1.2; ctx.font = `900 ${cSize}px ${FONT}`;
    const tw = ctx.measureText(d.cta).width, bw = tw + cSize * 1.6, bh = cSize * 2.1, r = bh / 2;
    ctx.fillStyle = pal[2]; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, bw, bh, r) : ctx.rect(x, y, bw, bh); ctx.fill();
    ctx.fillStyle = "#1A1405"; ctx.fillText(d.cta, x + cSize * 0.8, y + (bh - cSize) / 2);
  }
  // 오른쪽 아래 작은 상표 글씨
  ctx.font = `800 ${Math.round(base * 0.022)}px ${FONT}`; ctx.fillStyle = hexA(dark ? "#FFFFFF" : "#0B1B3A", 0.7);
  const tag = "LogisWeb"; ctx.fillText(tag, W - pad - ctx.measureText(tag).width, H - pad * 0.7);
}

