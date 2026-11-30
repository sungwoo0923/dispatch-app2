#!/usr/bin/env python3
"""로지스웹 대표 영상 내레이션 녹음 — narration.json → audio/vo-<id>.flac
줄마다 TAKES 번 녹음하고, Gemini 오디오 감독이 대본 일치 · 자연스러움 · 고급스러움을 비교해서 가장 좋은 테이크를 골라요.
이미 고른 줄(원고가 같으면)은 건너뛰어요. 다시 녹음하려면 audio/vo-<id>.flac 를 지우세요.
사용: python3 marketing/film/tools/voice.py [줄번호 ...]
(클라우드 작업환경에서는 프록시가 API 키를 넣어 줘요. 다른 곳에서는 GEMINI_API_KEY 를 넣으세요.)"""
import json, os, sys, base64, hashlib, subprocess, urllib.request, urllib.error, time, re
import concurrent.futures as cf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUD = os.path.join(ROOT, "audio"); os.makedirs(AUD, exist_ok=True)
N = json.load(open(os.path.join(ROOT, "narration.json"), encoding="utf8"))
KEY = os.environ.get("GEMINI_API_KEY", "proxy")
TAKES = int(os.environ.get("TAKES", "3"))
JUDGE = os.environ.get("JUDGE", "gemini-3.1-pro-preview")
API = "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent"


def call(model, body, timeout=300):
    req = urllib.request.Request(API.format(model), data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", "x-goog-api-key": KEY})
    for a in range(5):
        try:
            return json.load(urllib.request.urlopen(req, timeout=timeout))
        except urllib.error.HTTPError as e:
            if e.code == 402: sys.exit("크레딧 부족(402) — 멈춰요")
            print("  다시 시도", model, e.code); time.sleep(4 * (a + 1))
        except Exception as e:
            print("  다시 시도", model, str(e)[:80]); time.sleep(4 * (a + 1))
    raise RuntimeError("응답 없음")


def record(text, out):
    gen = {"responseModalities": ["AUDIO"], "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": N["voice"]}}}}
    d = call(N["model"], {"contents": [{"parts": [{"text": f"{N['style']}\n\n{text}"}]}], "generationConfig": gen})
    p = d["candidates"][0]["content"]["parts"][0]["inlineData"]; mt = p["mimeType"]
    sr = mt.split("rate=")[1].split(";")[0] if "rate=" in mt else "24000"
    inp = ["-i", "-"] if mt.startswith("audio/wav") else ["-f", "s16le", "-ar", sr, "-ac", "1", "-i", "-"]
    # 앞뒤 무음만 잘라요(문장 안의 쉼은 그대로)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *inp, "-af",
                    "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse",
                    out], input=base64.b64decode(p["data"]), check=True)
    return out


def pick(text, files):
    parts = []
    for i, f in enumerate(files):
        parts += [{"text": f"[테이크 {i + 1}]"}, {"inlineData": {"mimeType": "audio/wav", "data": base64.b64encode(open(f, "rb").read()).decode()}}]
    parts.append({"text": f"""당신은 깐깐한 광고 오디오 디렉터입니다. 위 테이크들은 운송 IT 기업의 프리미엄 브랜드 필름 내레이션입니다.
대본: "{text}"
1) 대본과 한 글자라도 다르게 읽은 테이크는 탈락. 2) 남은 것 중 실제 전문 성우처럼 자연스러운 억양 · 문장 끝 처리 · 쉼, 깊이와 품격, AI 티가 적은 것을 고르세요.
JSON만: {{"best": 번호, "reason": "한 줄", "rejected": [탈락 번호]}}"""})
    d = call(JUDGE, {"contents": [{"parts": parts}], "generationConfig": {"temperature": 0.1, "responseMimeType": "application/json"}}, 600)
    r = json.loads(d["candidates"][0]["content"]["parts"][-1]["text"])
    if isinstance(r, list): r = r[0]
    return r


def dur(f):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout)


def one(line):
    lid, text = line["id"], line["ko"]
    h = hashlib.md5((N["model"] + N["voice"] + N["style"] + text).encode()).hexdigest()[:10]
    out = os.path.join(AUD, f"vo-{lid}.flac"); tag = out + ".src"
    force = os.environ.get("FORCE") == "1"
    if not force and os.path.exists(out) and os.path.exists(tag) and open(tag).read().strip() == h:
        return lid, "건너뜀"
    tmp = os.path.join(AUD, ".takes"); os.makedirs(tmp, exist_ok=True)
    takes = [record(text, os.path.join(tmp, f"{lid}-r{int(time.time())}-t{i + 1}.wav")) for i in range(TAKES)]
    # 다시 녹음할 때는 지금 쓰는 테이크도 후보에 넣어 함께 겨뤄요(더 나빠지지 않게)
    if force and os.path.exists(out) and os.path.exists(tag) and open(tag).read().strip() == h:
        keep = os.path.join(tmp, f"{lid}-current.wav")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", out, keep], check=True)
        takes = [keep] + takes
    r = pick(text, takes)
    best = takes[int(r["best"]) - 1]
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", best, "-c:a", "flac", out], check=True)
    open(tag, "w").write(h)
    return lid, f"테이크 {r['best']} · {r.get('reason', '')}"


only = set(sys.argv[1:])
todo = [l for l in N["lines"] if not only or l["id"] in only]
with cf.ThreadPoolExecutor(4) as ex:
    for lid, msg in ex.map(one, todo):
        print(lid, msg)
lens = {l["id"]: round(dur(os.path.join(AUD, f"vo-{l['id']}.flac")), 2) for l in N["lines"] if os.path.exists(os.path.join(AUD, f"vo-{l['id']}.flac"))}
json.dump(lens, open(os.path.join(AUD, "durations.json"), "w"), indent=1)
print(json.dumps(lens), "합계", round(sum(lens.values()), 1), "초")
