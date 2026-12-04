// ======================= src/pdfPaging.js =======================
// 🧾 2026-12-04 PDF 쪽 나누기 — 캡처한 그림(캔버스)을 A4 높이마다 "글줄 사이"에서 자른다.
//  예전엔 정확히 A4 높이에서 잘라 표 한 줄(오더)이 두 쪽에 반씩 찍혔다(거래명세서 PDF — 사용자 제보).
//  · 자를 곳 = 위아래 몇 줄(px)이 거의 똑같은 "조용한 줄" — 글자가 지나가지 않는 칸 여백 · 줄 사이.
//    표 칸 세로선 · 줄무늬 배경이 있어도 위아래가 같으면 조용한 줄로 본다(완전 흰 줄만 찾던 방식은 표에서 못 찾았다).
//  · 쪽 끝에서 위로 최대 search(기본 30%)까지 찾고, 그중 가장 아래(쪽을 많이 채우는) 곳을 고른다. 못 찾으면 원래 높이에서 자른다.

const SAMPLE = 6; // 가로로 몇 px마다 비교할지(속도)

// rows y-1, y, y+1 … (band 줄)이 모두 거의 같은지
function makeQuiet(data, W, top) {
  const same = (ya, yb) => {
    const a = (ya - top) * W * 4; const b = (yb - top) * W * 4;
    for (let x = 0; x < W * 4; x += 4 * SAMPLE) {
      if (Math.abs(data[a + x] - data[b + x]) > 10 || Math.abs(data[a + x + 1] - data[b + x + 1]) > 10 || Math.abs(data[a + x + 2] - data[b + x + 2]) > 10) return false;
    }
    return true;
  };
  return (y, band) => { for (let k = -band; k < band; k++) if (!same(y + k, y + k + 1)) return false; return true; };
}

// 한 쪽의 끝(자를 y) 찾기 — start부터 pageH 안에서
export function quietCutY(canvas, start, pageH, { search = 0.3 } = {}) {
  const end = Math.min(canvas.height, start + pageH);
  if (end >= canvas.height) return canvas.height;
  const W = canvas.width;
  const band = Math.max(2, Math.round(W / 600)); // 해상도에 맞춰(scale 2 → 3~4px)
  const minY = Math.max(start + Math.floor(pageH * (1 - search)), start + band + 1);
  const top = minY - band - 1; const h = end - top + band + 1;
  if (h <= 0) return end;
  let data;
  try { data = canvas.getContext("2d").getImageData(0, top, W, Math.min(h, canvas.height - top)).data; } catch { return end; }
  const quiet = makeQuiet(data, W, top);
  const maxY = Math.min(end, canvas.height - band - 1);
  for (let y = maxY; y > minY; y--) {
    if (!quiet(y, band)) continue;
    // 조용한 구간의 맨 위(바로 위가 줄 테두리 · 글자 끝)까지 올려 자른다 — 앞 쪽은 테두리로 끝나고, 다음 쪽은 칸 여백부터 시작
    //  · 조용한 구간 바로 위가 얇은 줄(테두리)이면 그 아래에서, 글자면 구간 맨 아래(다음 줄 테두리 바로 위)에서 자른다
    let t = y; while (t - band - 1 > minY && quiet(t - 1, band)) t -= 1;
    let u = t - 1; while (u - band - 1 > top && u > t - band * 8 && !quiet(u, band)) u -= 1;
    const thin = t - u <= band * 4 && u - band - 1 > top; // 위쪽 시끄러운 줄이 얇다 = 테두리
    return Math.min(end, Math.max(thin ? t - band + 1 : y - 1, start + 1));
  }
  return end;
}

// 캔버스 → 쪽마다 조각 캔버스 목록(pageH = 한 쪽 높이 px)
export function sliceCanvas(canvas, pageH, opts) {
  const out = [];
  let y = 0;
  while (y < canvas.height) {
    let cut = quietCutY(canvas, y, pageH, opts);
    if (cut <= y) cut = Math.min(canvas.height, y + pageH);
    const c = document.createElement("canvas");
    c.width = canvas.width; c.height = cut - y;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(canvas, 0, y, canvas.width, cut - y, 0, 0, canvas.width, cut - y);
    out.push(c);
    y = cut;
  }
  return out;
}

// 캔버스를 jsPDF에 여러 쪽으로 붙인다(A4 세로 기본) — margin(mm) 안쪽에 가로를 꽉 채워
//  · first: 첫 쪽을 새로 만들지 않고 지금 쪽에 그린다(기본 true — new jsPDF() 직후)
export function addCanvasPages(pdf, canvas, { format = "PNG", quality, margin = 0, pageW, pageH, first = true, search } = {}) {
  const PW = pageW || pdf.internal?.pageSize?.getWidth?.() || 210;
  const PH = pageH || pdf.internal?.pageSize?.getHeight?.() || 297;
  const W = PW - margin * 2; const H = PH - margin * 2;
  const pagePx = Math.floor((canvas.width * H) / W);
  const mime = format === "JPEG" ? "image/jpeg" : "image/png";
  sliceCanvas(canvas, pagePx, { search }).forEach((c, i) => {
    if (i > 0 || !first) pdf.addPage();
    const data = quality != null ? c.toDataURL(mime, quality) : c.toDataURL(mime);
    pdf.addImage(data, format, margin, margin, W, (c.height * W) / canvas.width);
  });
  return pdf;
}
