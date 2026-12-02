// ======================= functions/loginGuardCore.mjs =======================
// 🛡 2026-12-02 보안 1단계 — 로그인 무차별 시도 차단(판정만 · 서버 functions/loginGuard.js · 테스트 scripts/loginGuard.test.mjs 가 같이 쓴다)
//  · IP: 5분 안에 비밀번호를 10번 틀리면 그 IP를 30분 막는다(같은 사무실 여러 직원이 한 IP를 쓰니 넉넉하게)
//  · 계정(이메일): 15분 안에 10번 틀리면 그 계정 로그인을 15분 막는다(IP를 바꿔 가며 한 계정을 노리는 경우)
//  · 맞게 로그인하면 그 계정의 틀린 기록은 지운다(IP 기록은 그대로 — 다른 계정을 노리는 중일 수 있다)
//  · 저장 모양(securityGate/{키}): { kind: "ip"|"email", fails: [ms…], blockedUntil: ms, blocks: 횟수, lastAt }
//  ⚠ 다른 파일을 가져오지 않는다(node 테스트에서 그대로 읽음)

export const IP_WINDOW_MS = 5 * 60 * 1000;
export const IP_LIMIT = 10;
export const IP_BLOCK_MS = 30 * 60 * 1000;
export const EMAIL_WINDOW_MS = 15 * 60 * 1000;
export const EMAIL_LIMIT = 10;
export const EMAIL_BLOCK_MS = 15 * 60 * 1000;
const KEEP = 30; // 기록은 최근 30개만

const RULE = {
  ip: { win: IP_WINDOW_MS, limit: IP_LIMIT, block: IP_BLOCK_MS },
  email: { win: EMAIL_WINDOW_MS, limit: EMAIL_LIMIT, block: EMAIL_BLOCK_MS },
};

// 지금 막혀 있는지 → { blocked, until, leftMs }
export function blockState(doc = {}, now = Date.now()) {
  const until = Number(doc?.blockedUntil) || 0;
  return until > now ? { blocked: true, until, leftMs: until - now } : { blocked: false, until: 0, leftMs: 0 };
}

// 비밀번호 틀림 한 번 → { doc(새 상태), justBlocked(이번에 막혔는지), count(창 안 틀린 횟수) }
export function onFail(doc = {}, kind = "ip", now = Date.now()) {
  const r = RULE[kind] || RULE.ip;
  const fails = [...(Array.isArray(doc?.fails) ? doc.fails : []).filter((t) => Number(t) > now - r.win), now].slice(-KEEP);
  const was = blockState(doc, now).blocked;
  const hit = fails.length >= r.limit;
  const blockedUntil = was ? Number(doc.blockedUntil) : hit ? now + r.block : 0;
  return {
    doc: { kind, fails: hit && !was ? [] : fails, blockedUntil, blocks: (Number(doc?.blocks) || 0) + (hit && !was ? 1 : 0), lastAt: now },
    justBlocked: hit && !was, count: fails.length,
  };
}
// 맞게 로그인 → 계정 기록 지우기
export const onSuccess = (doc = {}, now = Date.now()) => ({ ...doc, fails: [], lastOkAt: now });

// 키(문서 ID) — IP · 이메일을 그대로 쓰지 않고 짧은 지문으로(호출하는 쪽이 sha256 을 넘긴다)
export const keyOf = (kind, hash) => `${kind === "email" ? "em" : "ip"}_${String(hash || "").slice(0, 32)}`;
export const normEmail = (v) => String(v || "").trim().toLowerCase();
// 사용자에게 보여 줄 남은 시간("28분")
export const leftText = (ms) => { const m = Math.max(1, Math.ceil((Number(ms) || 0) / 60000)); return m >= 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m}분`; };
export const dayKey = (now = Date.now()) => new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
