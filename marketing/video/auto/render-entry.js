// ======================= marketing/video/auto/render-entry.js =======================
// 🎬 2026-12-02 유튜브 숏츠 자동 올리기 — 숨은 크롬에서 영상 편집실과 같은 재생기(promoPlayer)로 영상 파일을 만든다
//  run.mjs 가 이 페이지를 열고 window.toProject / window.renderVideo 를 부른다
import { PromoPlayer, loadPromoFont } from "/src/promo/promoPlayer.js";
import { scriptToProject, newProject } from "/src/promo/promoKit.js";

const b64ToBlob = (b64, type) => { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type }); };
const blobToB64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = rej; r.readAsDataURL(blob); });

// 영상 편집실이 프로젝트를 열 때와 같은 규칙(VideoEditor.jsx Editor 참고)
window.toProject = (x) => {
  const sp = x.aiScript && !(x.scenes || []).length ? scriptToProject(x.aiScript, x.format || "shorts", x.title) : null;
  return JSON.parse(JSON.stringify({ ...newProject(x.format || "shorts"), ...(sp || {}), ...x, ...(sp ? { scenes: sp.scenes } : {}) }));
};

// voices: { 장면id: { b64(WAV), dur, key, url } } — url 은 저장용(Storage), 그리기는 b64 로 만든 blob 주소를 쓴다
window.renderVideo = async (P, voices = {}) => {
  await loadPromoFont();
  const draw = JSON.parse(JSON.stringify(P));
  draw.scenes.forEach((s) => { const v = voices[s.id]; if (v?.b64) s.voice = { url: URL.createObjectURL(b64ToBlob(v.b64, "audio/wav")), dur: v.dur, key: v.key }; });
  const pl = new PromoPlayer(document.getElementById("c"));
  pl.setProject(draw);
  await pl.ensure();
  const r = await pl.exportVideo({ speakers: false });
  // 썸네일 — 첫 장면이 다 나타난 뒤(1.2초)
  const th = await pl.snapshot(Math.min(1.2, pl.tl.total / 2));
  pl.destroy();
  return { b64: await blobToB64(r.blob), mime: r.mime, ext: r.ext, size: r.blob.size, total: pl.tl.total, thumb: th ? await blobToB64(th) : "" };
};
window.__ready = true;
