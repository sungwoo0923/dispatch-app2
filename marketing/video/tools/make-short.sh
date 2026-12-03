#!/usr/bin/env bash
# 음성 없는 숏츠(자막 + 음악) 한 편 만들기
#   bash marketing/video/tools/make-short.sh intro-scan       → out/intro-scan.mp4
#   bash marketing/video/tools/make-short.sh fun-coffee-scan  → out/fun-coffee-scan.mp4
# 1) 장면 HTML 을 한 장씩 찍어 소리 없는 영상 만들기(render.mjs)
# 2) 음악 · 효과음 합성(tools/score_*.py, 장면과 같은 박자표)
# 3) 합치기 · 유튜브 기준 소리 크기(-14 LUFS, 최고 -1 dBTP)
# 준비: Pretendard 폰트가 컴퓨터에 깔려 있어야 한다(base.css 가 local() 로 찾는다). pip install numpy scipy
set -euo pipefail
cd "$(dirname "$0")/.."
NAME="$1"
case "$NAME" in
  intro-*)         SCORE=tools/score_intro.py; LEN=32; THUMB=4.5 ;;   # 소개형: 같은 박자표(장 전환 5.33 · 10.67 · 16 · 21.33 · 로고 26.67)
  fun-coffee-scan) SCORE=tools/score_fun.py;   LEN=26; THUMB=5.6 ;;
  fun-pov-monday)  SCORE=tools/score_pov.py;   LEN=25; THUMB=10.8 ;;
  *) echo "모르는 장면: $NAME"; exit 1 ;;
esac
TMP=$(mktemp -d)
[ "${SKIP_RENDER:-}" = 1 ] || node render.mjs "$NAME"
python3 "$SCORE" "$TMP/music.wav" "$LEN"
ffmpeg -y -loglevel error -i "out/$NAME.mp4" -i "$TMP/music.wav" -map 0:v -map 1:a -c:v copy \
  -af "loudnorm=I=-14:TP=-1.0:LRA=11,aresample=48000" -c:a aac -b:a 192k -t "$LEN" -movflags +faststart "$TMP/final.mp4"
mv "$TMP/final.mp4" "out/$NAME.mp4"
ffmpeg -y -loglevel error -ss "$THUMB" -i "out/$NAME.mp4" -frames:v 1 -q:v 3 "out/thumb-$NAME.jpg"
rm -rf "$TMP"
echo "완료 → marketing/video/out/$NAME.mp4"
