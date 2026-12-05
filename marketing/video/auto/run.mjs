// ======================= marketing/video/auto/run.mjs =======================
// 📺 2026-12-02 유튜브 숏츠 자동 올리기 (GitHub 자동 작업 "유튜브 숏츠 자동 올리기"가 매시간 실행)
//  1) 영상 편집실(mktVideos)에서 올릴 차례인 영상을 찾는다
//     · 매주 월요일 서버가 만든 숏츠 대본(auto: "weekly") · 화면에서 [자동으로 올리기]를 누른 영상(ytQueue: true)
//     · 이미 유튜브에 올렸거나(youtube.uploads) 3번 실패한 영상은 건너뛴다
//  2) 대본 → 장면, 장면마다 Gemini 음성(functions/promoTts.js) → Storage marketing/voice/
//  3) 숨은 크롬에서 영상 파일 만들기(renderer.mjs) → Storage marketing/renders/
//  4) 유튜브에 올리기(재사용 토큰 YT_REFRESH_TOKEN) → mktVideos · siteConfig/mktSettings.ytAutoLast 에 기록
//  사용: GOOGLE_APPLICATION_CREDENTIALS=서비스계정.json YT_CLIENT_ID=… YT_CLIENT_SECRET=… YT_REFRESH_TOKEN=… node marketing/video/auto/run.mjs
//        --check : 올릴 영상이 있는지만 본다(GITHUB_OUTPUT 에 need=1/0)
import fs from "node:fs"; import path from "node:path"; import crypto from "node:crypto";
import { createRequire } from "node:module";
import { ROOT } from "./renderer.mjs";
const require = createRequire(import.meta.url);
const admin = require("firebase-admin");
const { geminiKey, runTts } = require(path.join(ROOT, "functions/promoTts.js"));

const BUCKET = "dispatch-app-9b92f.firebasestorage.app";
admin.initializeApp({ credential: admin.credential.applicationDefault(), storageBucket: BUCKET });
const db = admin.firestore(); const bucket = admin.storage().bucket();
const CHECK = process.argv.includes("--check");
const out = (k, v) => { if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`); };
const SITE = "https://www.logisweb.co.kr";
const voiceKey = (p, s) => `${p.voice?.name}|${p.voice?.style}|${s.narration}`; // src/promo/promoKit.js 와 같아야 한다

const setLast = (x) => db.doc("siteConfig/mktSettings").set({ ytAutoLast: { ...x, at: Date.now() } }, { merge: true }).catch(() => {});

async function save(file, buf, type) {
  const token = crypto.randomUUID();
  await bucket.file(file).save(buf, { contentType: type, metadata: { cacheControl: "public,max-age=31536000", metadata: { firebaseStorageDownloadTokens: token } } });
  return `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(file)}?alt=media&token=${token}`;
}

async function ytToken() {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.YT_CLIENT_ID, client_secret: process.env.YT_CLIENT_SECRET, refresh_token: process.env.YT_REFRESH_TOKEN, grant_type: "refresh_token" }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    if (j.error === "invalid_grant") throw new Error("유튜브 연결이 끊겼어요(재사용 토큰 만료). 구글 OAuth 동의 화면이 '테스트' 상태면 7일마다 끊겨요 — '프로덕션'으로 바꾸고 토큰을 다시 받아 GitHub 비밀값 YT_REFRESH_TOKEN 에 넣어 주세요.");
    throw new Error(`유튜브 로그인 실패(${j.error || r.status}: ${j.error_description || ""})`);
  }
  return j.access_token;
}

async function ytUpload(token, buf, mime, meta) {
  const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": mime, "X-Upload-Content-Length": String(buf.length) },
    body: JSON.stringify({
      snippet: { title: meta.title, description: meta.description, tags: meta.tags, categoryId: "28", defaultLanguage: "ko", defaultAudioLanguage: "ko" },
      status: { privacyStatus: meta.privacy, selfDeclaredMadeForKids: false, embeddable: true },
    }),
  });
  if (!init.ok) { const j = await init.json().catch(() => ({})); throw new Error(`유튜브 업로드 준비 실패(${j?.error?.errors?.[0]?.reason || init.status}: ${j?.error?.message || ""})`); }
  const loc = init.headers.get("Location");
  const put = await fetch(loc, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": mime }, body: buf });
  const v = await put.json().catch(() => ({}));
  if (!put.ok || !v.id) throw new Error(`유튜브 업로드 실패(${put.status}: ${v?.error?.message || ""})`);
  return v;
}

function makeMeta(P, post, s) {
  let title = String(P.youtube?.title || P.title || post?.title || "LogisWeb").replace(/\s+/g, " ").trim();
  if (P.format !== "wide" && !/#shorts/i.test(title)) title = `${title.slice(0, 91)} #Shorts`;
  const tags = [...new Set([...(post?.tags || []), "로지스웹", "LogisWeb", "배차프로그램", "운송사", "화물운송", "TMS"])].map((t) => String(t).replace(/^#/, "").trim()).filter(Boolean).slice(0, 15);
  const lines = [
    P.youtube?.description || post?.summary || P.aiScript?.scenes?.map((x) => x.narration).filter(Boolean).slice(0, 3).join(" ") || "",
    "",
    `무료 체험 👉 ${SITE}/?utm_source=youtube&utm_medium=shorts#inquiry-form`,
    post?.status === "publish" && post?.slug ? `블로그 글 👉 ${SITE}/blog/${post.slug}/` : "",
    "",
    tags.slice(0, 6).map((t) => `#${t.replace(/\s+/g, "")}`).join(" "),
  ];
  return { title: title.slice(0, 100), description: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 4900), tags, privacy: ["public", "unlisted", "private"].includes(s.ytAutoPrivacy) ? s.ytAutoPrivacy : "public" };
}

// ── 올릴 차례 찾기 ──
const sSnap = await db.doc("siteConfig/mktSettings").get();
const S = sSnap.exists ? sSnap.data() : {};
const all = (await db.collection("mktVideos").get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const ms = (x) => x?.toMillis?.() || Number(x) || 0;
const todo = all
  .filter((p) => !p.ytSkip && (p.ytQueue === true || (p.auto === "weekly" && S.autoYoutube !== false)) && !(p.youtube?.uploads || []).length && !p.ytAuto?.videoId && (p.ytAuto?.tries || 0) < 3)
  .sort((a, b) => (b.ytQueue === true) - (a.ytQueue === true) || ms(b.createdAt) - ms(a.createdAt));
const keys = ["YT_CLIENT_ID", "YT_CLIENT_SECRET", "YT_REFRESH_TOKEN"].filter((k) => !String(process.env[k] || "").trim());
console.log(`올릴 차례 ${todo.length}개${keys.length ? ` · 빠진 비밀값: ${keys.join(", ")}` : ""}`);
if (CHECK) { out("need", todo.length && !keys.length ? 1 : 0); if (todo.length && keys.length) await setLast({ ok: false, msg: `GitHub 비밀값 ${keys.join(" · ")} 이 없어 유튜브에 올리지 못했어요. 홍보 설정 › 유튜브 자동 올리기의 순서대로 넣어 주세요.` }); process.exit(0); }
if (!todo.length) process.exit(0);
if (keys.length) { await setLast({ ok: false, msg: `GitHub 비밀값 ${keys.join(" · ")} 이 없어요.` }); process.exit(1); }

const doc = todo[0]; const ref = db.collection("mktVideos").doc(doc.id);
const { startRenderer } = await import("./renderer.mjs");
const R = await startRenderer();
try {
  console.log("영상:", doc.id, doc.title);
  // 1) 장면
  const { createdAt: _c, updatedAt: _u, id: _i, ...plain } = doc; // 날짜(Timestamp)는 넘기지 않는다
  const P = await R.toProject(JSON.parse(JSON.stringify(plain)));
  // 2) 음성 — 이미 맞는 음성이 있으면 그대로 쓴다
  const key = await geminiKey(db);
  if (!key) throw new Error("Gemini API 키가 없어요(관리자센터 › 홍보 › 홍보 설정 › 나레이션).");
  const voices = {};
  for (const s of P.scenes) {
    if (!String(s.narration || "").trim()) continue;
    const k = voiceKey(P, s);
    if (s.voice?.url && s.voice.key === k) {
      const r = await fetch(s.voice.url); if (r.ok) { voices[s.id] = { b64: Buffer.from(await r.arrayBuffer()).toString("base64"), dur: s.voice.dur, key: k }; continue; }
    }
    const t = await runTts({ db, text: s.narration, voice: P.voice?.name, style: P.voice?.style });
    const url = await save(`marketing/voice/${doc.id}/${s.id}-auto-${Date.now()}.wav`, Buffer.from(t.wav, "base64"), "audio/wav");
    s.voice = { url, dur: t.dur, key: k }; voices[s.id] = { b64: t.wav, dur: t.dur, key: k };
    console.log(`  음성 ${s.id} ${t.dur}초`);
  }
  // 3) 영상 파일
  const t0 = Date.now(); const v = await R.render(P, voices);
  const buf = Buffer.from(v.b64, "base64");
  console.log(`  영상 ${v.mime} ${(buf.length / 1e6).toFixed(1)}MB · ${v.total.toFixed(1)}초 · 만드는 데 ${((Date.now() - t0) / 1000).toFixed(0)}초`);
  if (buf.length < 50000) throw new Error("영상 파일이 비어 있어요.");
  const renderUrl = await save(`marketing/renders/${doc.id}-auto-${Date.now()}.${v.ext}`, buf, v.mime);
  const thumb = v.thumb ? await save(`marketing/thumbs/${doc.id}-auto-${Date.now()}.jpg`, Buffer.from(v.thumb, "base64"), "image/jpeg") : P.thumb || "";
  // 4) 유튜브
  const post = P.fromBlog ? (await db.collection("mktBlog").doc(P.fromBlog).get().catch(() => null))?.data() : null;
  const meta = makeMeta(P, post, S);
  const token = await ytToken();
  const yt = await ytUpload(token, buf, v.mime, meta);
  const url = `https://youtu.be/${yt.id}`;
  if (v.thumb) await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${yt.id}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/jpeg" }, body: Buffer.from(v.thumb, "base64") }).catch(() => null);
  const privacy = yt.status?.privacyStatus || meta.privacy;
  const { aiScript: _drop, ...rest } = P;
  await ref.set({
    ...JSON.parse(JSON.stringify(rest)), aiScript: admin.firestore.FieldValue.delete(), status: "uploaded", ytQueue: false, thumb,
    renders: [{ url: renderUrl, at: Date.now(), ext: v.ext, size: buf.length, auto: true }, ...(doc.renders || [])].slice(0, 10),
    youtube: { ...(P.youtube || {}), title: meta.title, description: meta.description, tags: meta.tags.join(", "), privacy: meta.privacy, uploads: [{ id: yt.id, url, at: Date.now(), privacy, auto: true }] },
    ytAuto: { videoId: yt.id, at: Date.now(), tries: (doc.ytAuto?.tries || 0) + 1 },
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
  const locked = meta.privacy !== "private" && privacy === "private";
  await setLast({ ok: true, title: meta.title, url, privacy, msg: locked ? "올렸지만 유튜브가 '비공개'로 묶었어요 — 구글 심사(감사) 전 프로젝트라 그래요. 유튜브 스튜디오에서 공개로 바꾸거나 심사를 신청해 주세요." : "" });
  console.log("올림:", url, privacy);
} catch (e) {
  console.error("실패:", e?.stack || e);
  await ref.set({ ytAuto: { tries: (doc.ytAuto?.tries || 0) + 1, error: String(e?.message || e).slice(0, 300), at: Date.now() } }, { merge: true }).catch(() => {});
  await setLast({ ok: false, title: doc.title || "", msg: String(e?.message || e).slice(0, 300) });
  process.exitCode = 1;
} finally { await R.close(); }
process.exit(process.exitCode || 0);
