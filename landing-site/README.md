# LogisWeb 홈페이지 (별도 사이트)

배차관리 프로그램(dispatch-app2)과는 완전히 분리된, 로그인 없이 검색엔진을 통해
유입되는 방문자를 위한 소개용 정적 홈페이지입니다. 빌드 과정이 없는 순수
HTML/CSS/JS라 어디에든 그대로 올릴 수 있습니다.

- 도입 문의 폼은 배차관리 프로그램과 **같은 Firebase 프로젝트**의
  `landingInquiries` 컬렉션에 저장되며, 관리자메뉴 → "도입 문의" 탭에서 확인합니다.
- 로그인 버튼은 실제 프로그램 주소(`https://dispatch-app2.vercel.app/login`)로
  새 탭에서 연결됩니다. 나중에 프로그램 자체에 별도 도메인을 연결하면 이 링크만
  바꿔주면 됩니다.

## 홈페이지 편집기 (관리자센터 › 운영 › 홈페이지)

- 최고관리자가 관리센터에서 홈페이지의 모든 글자·사진·메뉴·신청서·섹션 순서·위치·크기·색을 바꾸고 [게시하기]를 누르면 바로 반영된다(다시 배포할 필요 없음).
- 저장 위치: 임시본 `siteConfig/homepageDraft` · 게시본 `siteConfig/landing` 문서의 `homepage` 칸 · 이력 `siteConfig/homepageHistory`(최근 15개)
- 홈페이지 쪽 엔진: `kp-site.js` — 방문자가 열면 게시본을 읽어 적용, `?kpedit=1`로 열면 편집 모드
- 모든 요소에 `data-k="eN"` 번호가 있다. **index.html을 직접 고친 뒤에는 꼭** `node landing-site/tools/add-keys.mjs`를 실행(파이썬이 있으면 `python3 landing-site/tools/add-keys.py`도 같음)(새 요소에만 번호를 붙이고 기존 번호는 그대로 둔다 — 기존 번호를 바꾸면 저장된 편집이 엉뚱한 곳에 붙는다).
- 사진 올리기는 Firebase Storage `siteConfig/homepage-*` 경로를 쓴다(기존 랜딩페이지 편집과 같은 위치).

## 2026-12-01 홈 간소화

- `index.html`(홈)은 핵심만: 대표영상(15초 반복 · [대표영상 보기]는 유튜브 `data-film`) → 한눈에 3칸(새 소식 · 도입 4단계 · 도입 상담) → 핵심 기능 4카드 → 숫자 띠 → 요금 한눈에 → 다운로드 → 문의 폼
- 긴 기능 설명(만든 이유 · 업무 흐름 · 관제 · 배차 · AI 음성 · 정산 · 전자결재 · 모바일 · 허브 · 메신저 · 요금 표 · FAQ)은 `features.html`(기능 자세히 보기)로 옮김 — 번호(data-k)는 그대로라 편집기에서 고친 글이 그대로 적용된다
- 새 소식은 `index.html` 의 `.qnews` 목록을 고친다(맨 위가 최신)
- `tools/add-keys` 는 두 파일의 번호를 함께 보고 새 번호를 준다

## 2026-11-03 전면 개편

- `index.html` + `home.css` — 새 홈페이지(로그인 화면 `login.html`은 기존 `style.css` 그대로 사용)
- `img/` — 실제 프로그램에 가상 운송사 데이터를 넣고 찍은 화면(PC `real-*.jpg`, 모바일 `m-*.jpg`)
  - 다시 찍는 방법: `docs/landing-capture/README.md`
- 다운로드: PC는 설치형 웹앱(크롬·엣지 "앱 설치" 안내 창), 기사앱은 GitHub 릴리즈 APK 직접 링크 + QR(`img/qr-driver-apk.svg`)
- 홈택스 연동은 "준비 중"으로 표시(연동되면 `index.html`의 ERP 카드·FAQ 문구만 바꾸면 됨)

## 현재 배포 (2026-10-29)

- Vercel 프로젝트 `dispatch-app2-vskk` ← GitHub `sungwoo0923/dispatch-app2` 연결
  - Root Directory `landing-site`, Framework Other, 빌드 명령 없음, Output `.`
  - main에 push하면 자동 배포. `landing-site` 안의 파일이 바뀐 때만 빌드한다(`vercel.json`의 ignoreCommand).
- 주소: https://dispatch-app2-vskk.vercel.app
- 검색 등록용 파일: `robots.txt`, `sitemap.xml`, `og-image.png`(링크 미리보기). 네이버 서치어드바이저
  소유확인 코드는 `index.html`의 `naver-site-verification` 주석 자리에 넣는다.

## 새 Vercel 프로젝트로 배포하기 (기존 프로그램과 완전히 분리)

1. https://vercel.com 에서 "Add New… → Project" 클릭
2. 이 GitHub 저장소(dispatch-app2)를 선택하되, **Root Directory를 `landing-site`로 지정**
3. Framework Preset은 "Other"(정적 사이트)로 선택 — 빌드 명령 없음, Output Directory는 비워두거나 `.`
4. Deploy 클릭 → 새로운 별도 주소(예: `kpflow-home.vercel.app`)가 생성됩니다.
5. 구매한 도메인이 있으면 Vercel 프로젝트 Settings → Domains 에서 그 새 프로젝트에
   연결하세요. **배차관리 프로그램이 붙어있는 프로젝트/도메인과는 반드시 다른
   프로젝트**로 만들어야 완전히 분리됩니다.

## 다른 방법 (Vercel CLI)

```
cd landing-site
npx vercel --prod
```

프롬프트에서 새 프로젝트로 생성하면 됩니다(기존 dispatch-app2 프로젝트와 연결하지
않도록 주의).
