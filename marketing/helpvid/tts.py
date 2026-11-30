# ======================= marketing/helpvid/tts.py =======================
# 🎙 2026-11-30 교육 영상 새 문장 목소리 — Chatterbox Multilingual(Resemble AI · MIT 라이선스, 상업 사용 가능 · 내 컴퓨터에서 무료)
#  기존 영상 나레이터 목소리(음악을 뺀 깨끗한 목소리 10초)를 본보기로 넣어 같은 목소리 · 높이로 읽는다(기존 문장은 그대로 다시 쓴다)
#  설치(한 번): python3 -m venv /root/cbx && /root/cbx/bin/pip install chatterbox-tts "setuptools<81"
#  사용: /root/cbx/bin/python marketing/helpvid/tts.py <본보기.wav> <캐시 폴더> <문장 목록.json>
#   문장 목록 = ["문장", ...] → 캐시 폴더/<sha1 16자리>.wav (이미 있으면 건너뜀)
import sys, json, hashlib, os, time
import torch, torchaudio as ta
from chatterbox.mtl_tts import ChatterboxMultilingualTTS

ref, cache, listf = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(cache, exist_ok=True)
texts = json.load(open(listf, encoding="utf-8"))
key = lambda t: hashlib.sha1(("cbx1|" + t).encode()).hexdigest()[:16]
todo = [t for t in texts if not os.path.exists(os.path.join(cache, key(t) + ".wav"))]
print(f"새로 만들 문장 {len(todo)} / {len(texts)}", flush=True)
# 🔎 받아쓰기 검사 — 만든 목소리를 받아써서(faster-whisper · MIT) 원문과 85% 넘게 같으면 통과, 아니면 두 번까지 다시 읽고 가장 나은 것을 쓴다
import difflib, re
norm = lambda x: re.sub(r"[^가-힣a-zA-Z0-9]", "", x)
try:
    from faster_whisper import WhisperModel
    asr = WhisperModel("small", device="cpu", compute_type="int8")
except Exception:
    asr = None
def heard(w, sr):
    if asr is None: return ""
    x = ta.functional.resample(w.mean(0), sr, 16000).numpy().astype("float32")
    return " ".join(s.text.strip() for s in asr.transcribe(x, language="ko", beam_size=5)[0])
if todo:
    m = ChatterboxMultilingualTTS.from_pretrained(device="cpu")
    for i, t in enumerate(todo):
        best = None
        for tryn in range(int(os.environ.get("TTS_TRIES", "3"))):
            t0 = time.time(); torch.manual_seed(7 + tryn * 101)
            # exaggeration · cfg_weight: 기본값보다 차분하게(설명 영상) — 같은 값으로 모든 문장을 읽어 말투를 맞춘다
            w = m.generate(t, language_id="ko", audio_prompt_path=ref, exaggeration=0.45, cfg_weight=0.5, temperature=0.7)
            h = heard(w, m.sr); score = difflib.SequenceMatcher(None, norm(t), norm(h)).ratio() if h else 1.0
            print(f"  {i + 1}/{len(todo)} [{tryn + 1}] {time.time() - t0:.0f}초 · {w.shape[-1] / m.sr:.1f}초 · 받아쓰기 {score:.0%} · {t[:24]}", flush=True)
            if best is None or score > best[0]: best = (score, w)
            if score >= float(os.environ.get("TTS_PASS", "0.85")): break
        ta.save(os.path.join(cache, key(t) + ".wav"), best[1], m.sr)
