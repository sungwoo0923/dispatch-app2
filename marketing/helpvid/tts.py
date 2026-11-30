# ======================= marketing/helpvid/tts.py =======================
# 🎙 교육 영상 새 문장 목소리 — Chatterbox Multilingual(Resemble AI · MIT 라이선스, 상업 사용 가능 · 내 컴퓨터에서 무료)
#  기존 영상 나레이터 목소리(음악을 뺀 깨끗한 목소리 10초)를 본보기로 넣어 같은 목소리로 읽는다(기존 문장은 그대로 다시 쓴다)
#  2026-11-30 v2(사용자: "중간에 목소리가 바뀌고 말이 빨라 어색하다")
#   · 설정은 목소리 지문(Resemblyzer)으로 12가지를 비교해 원래 나레이터와 가장 가까운 값(유사도 0.933 — 원래 목소리끼리 0.92~0.95)
#     본보기 .voice/ref.wav(2편 첫 문장) · cfg_weight 0.5 · exaggeration 0.35
#   · 문장마다 따로 읽고 사이에 0.38초 쉼(문맥 · 띄어 읽기) → 원래 영상 속도(초당 4.8음절)에 맞춰 늦춘다(최대 12%)
#   · 문장마다 받아쓰기(faster-whisper)로 확인, 85% 미만이면 다시 읽어 가장 나은 것(숫자는 글자로 바꿔 비교)
#  설치(한 번): python3 -m venv /root/cbx && /root/cbx/bin/pip install chatterbox-tts "setuptools<81" faster-whisper
#  사용: /root/cbx/bin/python marketing/helpvid/tts.py <본보기.wav> <캐시 폴더> <문장 목록.json>
#   문장 목록 = ["문장", ...] → 캐시 폴더/<sha1 16자리>.wav (이미 있으면 건너뜀)
import sys, json, hashlib, os, time, re, difflib, subprocess
import torch, torchaudio as ta
from chatterbox.mtl_tts import ChatterboxMultilingualTTS

ref, cache, listf = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(cache, exist_ok=True)
texts = json.load(open(listf, encoding="utf-8"))
VER = "cbx2|"
key = lambda t: hashlib.sha1((VER + t).encode()).hexdigest()[:16]
todo = [t for t in texts if not os.path.exists(os.path.join(cache, key(t) + ".wav"))]
print(f"새로 만들 문장 {len(todo)} / {len(texts)}", flush=True)
CFG, EXA, TEMP = 0.5, 0.35, 0.7
RATE = 4.8          # 원래 영상 말 빠르기(초당 음절)
GAP = 0.38          # 문장 사이 쉼(초)
TRIES = int(os.environ.get("TTS_TRIES", "3")); PASS = float(os.environ.get("TTS_PASS", "0.85"))

# 받아쓰기 비교용 — 숫자를 한글로(받아쓰기는 25일처럼 숫자로 적는다)
DIG = "영일이삼사오육칠팔구"
def num_ko(n):
    n = int(n); out = ""
    for v, u in ((10000, "만"), (1000, "천"), (100, "백"), (10, "십")):
        q, n = divmod(n, v)
        if q: out += ("" if q == 1 else DIG[q]) + u
    return out + (DIG[n] if n else "") or "영"
norm = lambda x: re.sub(r"[^가-힣a-zA-Z]", "", re.sub(r"\d+", lambda m: num_ko(m.group()), x))
try:
    from faster_whisper import WhisperModel
    asr = WhisperModel("small", device="cpu", compute_type="int8")
except Exception:
    asr = None
def heard(w, sr):
    if asr is None: return ""
    x = ta.functional.resample(w.mean(0), sr, 16000).numpy().astype("float32")
    return " ".join(s.text.strip() for s in asr.transcribe(x, language="ko", beam_size=5)[0])
# 문장 나누기 — 마침표 · 물음표 · 느낌표 뒤(따옴표 안 제외)
split = lambda t: [s.strip() for s in re.split(r"(?<=[.?!])\s+", t.strip()) if s.strip()]
def trim(w, thr=0.01):
    a = w.abs().mean(0); idx = (a > thr).nonzero()
    if not len(idx): return w
    s, e = max(0, int(idx[0]) - 1200), min(w.shape[-1], int(idx[-1]) + 2400)
    return w[:, s:e]

if todo:
    m = ChatterboxMultilingualTTS.from_pretrained(device="cpu")
    sr = m.sr
    for i, t in enumerate(todo):
        parts = []
        for j, sent in enumerate(split(t)):
            best = None
            for tryn in range(TRIES):
                t0 = time.time(); torch.manual_seed(7 + tryn * 101)
                w = trim(m.generate(sent, language_id="ko", audio_prompt_path=ref, exaggeration=EXA, cfg_weight=CFG, temperature=TEMP))
                h = heard(w, sr); score = difflib.SequenceMatcher(None, norm(sent), norm(h)).ratio() if h else 1.0
                print(f"  {i + 1}/{len(todo)}-{j + 1} [{tryn + 1}] {time.time() - t0:.0f}초 · 받아쓰기 {score:.0%} · {sent[:24]}", flush=True)
                if best is None or score > best[0]: best = (score, w)
                if score >= PASS: break
            parts.append(best[1])
        gap = torch.zeros(1, int(GAP * sr))
        w = torch.cat([x for p in parts for x in (p, gap)][:-1], dim=-1)
        # 원래 영상 속도로(빠를 때만, 최대 12% 늦춤) — ffmpeg atempo(높낮이 그대로)
        syl = len(re.sub(r"[^가-힣]", "", t)); speech = w.shape[-1] / sr - GAP * (len(parts) - 1)
        tempo = max(0.88, min(1.0, (syl / max(0.1, speech)) and RATE / (syl / max(0.1, speech))))
        out = os.path.join(cache, key(t) + ".wav"); tmp = out + ".raw.wav"
        ta.save(tmp, w, sr)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp, "-af", f"atempo={tempo:.4f}", out], check=True); os.remove(tmp)
        print(f"  ✓ {i + 1}/{len(todo)} 문장 {len(parts)}개 · 속도 ×{tempo:.2f} · {t[:30]}", flush=True)
