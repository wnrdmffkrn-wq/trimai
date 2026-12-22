# TrimAI — 무료 AI 글 청소기 & AI 비용 계산기

글로벌 무료 웹 도구 **TrimAI**의 정적 사이트입니다. 서버·빌드 도구 없이 HTML/CSS/JS 파일만으로 동작하며, 모든 처리는 방문자의 브라우저 안에서만 이뤄집니다(붙여넣은 글은 어디에도 전송·저장되지 않음).

- 라이브 주소: https://wnrdmffkrn-wq.github.io/trimai/
- 저장소: https://github.com/wnrdmffkrn-wq/trimai

---

## 1. 파일 구조

```
trimai-site/
├── index.html              # 메인 허브 (글 청소기 + 비용 계산기 탭 전환)
├── clean.html              # AI Text Cleaner 전용 SEO 랜딩 (도구 + 사용법 + FAQ)
├── cost.html               # AI Cost Calculator 전용 SEO 랜딩 (도구 + 요금표 + FAQ + 주의사항)
├── chatgpt-paste-cleaner.html  # ChatGPT 복붙 정리 SEO 랜딩 (기본 프리셋: Plain text, FAQ 8개)
├── claude-vs-gpt-api-cost.html # Claude vs ChatGPT vs Gemini API 비용 비교 랜딩 (요금 비교표 + $20 손익분기 + FAQ 8개)
├── clean/index.html        # 짧은 주소 .../trimai/clean → clean.html 자동 리다이렉트
├── cost/index.html         # 짧은 주소 .../trimai/cost → cost.html 자동 리다이렉트
├── affiliate-disclosure.html   # 제휴·광고 고지 전문 (영/한)
├── privacy.html            # 개인정보처리방침 (영/한)
├── assets/
│   ├── style.css           # 공용 스타일 (라이트/다크 자동, 인디고 포인트)
│   ├── directory.css       # 디렉터리·법적 고지 페이지용 스타일
│   └── app.js              # 공용 스크립트 (한/영 i18n, 청소기, 계산기, 클립보드)
├── data/                   # 디렉터리 데이터(JSON): tools·models·categories·comparisons·sources
├── scripts/                # build_directory.py(생성기), check_links.py(내부 링크 검사)
├── tools/                  # [자동 생성] AI 도구 디렉터리(허브·카테고리·툴·비교)
├── models/                 # [자동 생성] API 모델 가격표·모델 비교
├── go/                     # [자동 생성] 외부 이동 스텁(noindex, 현재는 공식 페이지로 리다이렉트)
├── llms.txt                # [자동 생성] AI 검색용 사이트 요약
├── favicon.svg             # 사이트 아이콘 (인디고 타일 + 트림 마크)
├── apple-touch-icon.png    # iOS 홈 화면 아이콘 (180×180)
├── og-image.png            # OpenGraph/Twitter 공유 카드 이미지 (1200×630)
├── robots.txt              # 크롤링 허용 + 사이트맵 주소
├── sitemap.xml             # 전체 페이지 사이트맵(정적 7 + 디렉터리 41 = 48 URL)
└── README.md
```

### 페이지별 역할

| 페이지 | 주소 | 핵심 키워드 | 내용 |
|---|---|---|---|
| `index.html` | `/trimai/` | TrimAI, AI text cleaner, AI cost calculator | 두 도구를 첫 화면에서 탭으로 바로 사용, 전용 페이지 링크 카드 |
| `clean.html` | `/trimai/clean.html` | AI text cleaner, remove markdown asterisks from ChatGPT, AI 복붙 글 정리 | 청소기 도구가 최상단, 사용법 3단계 · 제거 항목 6개 · FAQ 7개 |
| `cost.html` | `/trimai/cost.html` | ChatGPT Plus vs API cost calculator, Claude Pro vs API calculator, AI 구독 비용 비교 | 계산기가 최상단(+가벼움/보통/헤비 원탭), 계산 방식 · 요금표 · 손익분기 설명 · FAQ 5개 · 추정치 주의사항 |
| `chatgpt-paste-cleaner.html` | `/trimai/chatgpt-paste-cleaner.html` | remove markdown from chatgpt paste, ChatGPT 복붙 줄바꿈 깨짐 정리 | 청소기 도구(Plain text 기본 프리셋) + 사용법 3단계 · 원인 설명 · 제거 항목 6개 · 프리셋 안내 4개 · FAQ 8개 · 프라이버시 |
| `claude-vs-gpt-api-cost.html` | `/trimai/claude-vs-gpt-api-cost.html` | claude vs chatgpt vs gemini api cost calculator, Claude GPT API 구독 비용 비교 | 계산기 도구(같은 모델·프리셋·원/달러 토글) + Claude·ChatGPT·제미나이 요금 비교표 · $20 손익분기 표 · 비교 포인트 6개 · FAQ 8개 · 추정치 주의사항 |

짧은 주소 `https://wnrdmffkrn-wq.github.io/trimai/clean`, `.../trimai/cost`로 들어와도 각각 `clean.html`, `cost.html`로 자동 이동합니다(`clean/index.html`, `cost/index.html` 리다이렉트 스텁). 검색 색인은 canonical이 가리키는 `clean.html` / `cost.html`로 모입니다.

### 기능 메모

- **언어**: 기본 HTML은 영어(글로벌 SEO). 첫 방문 시 브라우저 언어가 `ko*`면 자동으로 한국어로 전환되고, 상단 버튼(`한국어` ↔ `English`)으로 언제든 한 번에 바꿀 수 있습니다. 선택은 `localStorage`(`trimai_lang`)에 기억됩니다. `?lang=ko` / `?lang=en` 쿼리로 강제 지정도 가능합니다.
- **다크/라이트**: `prefers-color-scheme` 자동 (별도 토글 없음).
- **복사**: `navigator.clipboard.writeText` → 실패/미지원 시 `execCommand('copy')` → 그것도 실패하면 결과 영역 선택 + 안내 토스트 순서로 폴백합니다.
- **파일 저장 (.txt)**: 결과 영역의 `Download .txt` / `파일 저장 (.txt)` 버튼(`#btn-download`)은 정리된 텍스트를 서버 전송 없이 브라우저 `Blob` + `URL.createObjectURL`로 `trimai-clean-YYYY-MM-DD.txt` 파일로 내려받습니다 (`clean.html`, `chatgpt-paste-cleaner.html`, 허브의 청소기 탭 공통).
- **비용 계산기 모델 표**: `assets/app.js`의 `MODELS` 배열(입력·출력 100만 토큰당 USD, 정액 구독 `flatUsd`), 환율 `FX = 1400`, 글 길이 `TOKENS_MAP`에서 관리합니다. 요금은 2026년 12월에 OpenAI·Anthropic·Google Gemini 공식 요금 페이지에서 확인한 정가(GPT-6 Luna, Claude Haiku 5.5, Gemini 3.5 Flash-Lite, GPT-6.2 Sol, Claude Sonnet 5.5, Gemini Neon, Gemini Carbon, GPT-6.3 Astra, Claude Fable 5.2, ChatGPT Plus / Claude Pro $20)이며, 화면의 `Updated Dec 2026` / `2026년 12월 기준 확인` 배지(`k.updated`)로 확인일을 표시합니다. 요금을 바꾸면 `cost.html`·`claude-vs-gpt-api-cost.html`의 요금표(`table.price`)·손익분기 표와 FAQ 문장도 함께 맞춰 주세요.
- **상태 저장 키**: `trimai_lang`, `trimai_currency`, `trimai_preset`, `trimai_msgs`, `trimai_len`, `trimai_tab` (허브 탭).
- **페이지 기본 프리셋**: `<html data-default-preset="plain">`처럼 지정하면 저장된 선택이 없는 첫 방문에서 그 프리셋이 기본으로 켜집니다(`chatgpt-paste-cleaner.html`이 `plain` 사용). 저장된 선택이 있으면 그 값이 우선합니다.

---

## 2. 배포 방법

### A. GitHub Pages (현재 사용 중)

1. 공개 저장소 `wnrdmffkrn-wq/trimai`에 이 폴더의 내용을 `main` 브랜치 루트로 푸시합니다.
2. 저장소 → **Settings → Pages** → *Build and deployment*:
   - Source: **Deploy from a branch**
   - Branch: **main** / 폴더: **/(root)** → Save
3. 30~90초 뒤 아래 주소가 열립니다.
   - https://wnrdmffkrn-wq.github.io/trimai/
   - https://wnrdmffkrn-wq.github.io/trimai/clean.html
   - https://wnrdmffkrn-wq.github.io/trimai/cost.html

명령줄로 다시 올릴 때:

```bash
cd trimai-site
git add -A && git commit -m "Update TrimAI site" && git push origin main
```

> 파일을 수정하면 `main`에 푸시하는 것만으로 Pages가 자동 재배포됩니다. `_`로 시작하는 파일/폴더가 없다면 Jekyll 설정은 필요 없습니다. (필요 시 루트에 빈 `.nojekyll` 파일을 두면 Jekyll 처리를 완전히 끕니다.)

### B. Cloudflare Pages (대안 · 무료 · 더 빠른 글로벌 캐시)

1. Cloudflare 대시보드 → **Workers & Pages → Create → Pages → Connect to Git** (또는 **Upload assets**로 폴더 통째 업로드).
2. 저장소 `wnrdmffkrn-wq/trimai` 선택, 빌드 설정은 모두 비움(프레임워크 없음 · Build command 없음 · Output directory `/`).
3. 배포 후 `https://trimai.pages.dev` 형태 주소가 생깁니다. Cloudflare Pages는 확장자 없는 `/clean`, `/cost` 주소도 자동으로 열어 줍니다.

---

## 3. 커스텀 도메인 연결 (`trimai.app` 예시)

1. 도메인 등록기관(Cloudflare Registrar, Namecheap, 가비아 등)에서 도메인을 구입합니다.
2. **GitHub Pages**를 쓸 경우 — DNS에 아래 레코드를 추가합니다.
   - `A` `@` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - `CNAME` `www` → `wnrdmffkrn-wq.github.io`
   - 저장소 **Settings → Pages → Custom domain**에 `trimai.app` 입력 → 저장 후 **Enforce HTTPS** 체크.
   - (권장) 루트에 `CNAME` 파일을 만들어 `trimai.app` 한 줄을 적어 두면 배포 때마다 도메인 설정이 유지됩니다.
3. **Cloudflare Pages**를 쓸 경우 — Pages 프로젝트 → **Custom domains → Set up a domain**에서 `trimai.app`을 추가하고 안내되는 CNAME 레코드만 넣으면 SSL까지 자동입니다.
4. 도메인을 붙인 뒤 사이트 안의 절대 주소를 새 도메인으로 바꿉니다 (아래 4번의 치환 대상과 동일).

---

## 4. 배포 주소를 바꿀 때 수정할 곳 (placeholder)

현재 모든 절대 주소는 **`https://wnrdmffkrn-wq.github.io/trimai/`**로 박혀 있습니다. 사용자명·저장소 이름·커스텀 도메인이 바뀌면 아래 위치를 한 번에 치환하세요.

| 파일 | 들어 있는 값 |
|---|---|
| `index.html` | `canonical`, `og:url`, `og:image`, `twitter:image`, JSON-LD `WebSite`·`WebApplication`의 `url`/`@id`/`publisher.url` |
| `clean.html` | `canonical`, `og:url`, `og:image`, `twitter:image`, JSON-LD(`WebApplication`·`BreadcrumbList`·`FAQPage`) |
| `cost.html` | `canonical`, `og:url`, `og:image`, `twitter:image`, JSON-LD(`WebApplication`·`BreadcrumbList`·`FAQPage`) |
| `chatgpt-paste-cleaner.html` | `canonical`, `og:url`, `og:image`, `twitter:image`, JSON-LD(`WebApplication`·`BreadcrumbList`·`FAQPage`) |
| `claude-vs-gpt-api-cost.html` | `canonical`, `og:url`, `og:image`, `twitter:image`, JSON-LD(`WebApplication`·`BreadcrumbList`·`FAQPage`) |
| `clean/index.html`, `cost/index.html` | 리다이렉트 대상 절대 주소(리다이렉트 URL·canonical) |
| `robots.txt` | `Sitemap:` 주소 |
| `sitemap.xml` | 전체 `<loc>` (scripts/build_directory.py가 생성) |
| `data/*.json`, `scripts/*.py`, `tools/`, `models/`, `go/`, `llms.txt` | 생성기 `--base` 기본값(`https://wnrdmffkrn-wq.github.io/trimai/`)으로 만든 절대 주소 |

치환 예시 (저장소 루트에서):

```bash
# 현재 절대 주소 확인
grep -rn "wnrdmffkrn-wq.github.io" .

# 사용자명/저장소가 바뀐 경우 (예: 새 사용자명 newuser)
grep -rl "wnrdmffkrn-wq.github.io/trimai" . | xargs sed -i 's#https://wnrdmffkrn-wq.github.io/trimai#https://newuser.github.io/trimai#g'

# 커스텀 도메인(trimai.app)으로 옮기는 경우
grep -rl "https://wnrdmffkrn-wq.github.io/trimai" . | xargs sed -i 's#https://wnrdmffkrn-wq.github.io/trimai#https://trimai.app#g'
```

> 상대 링크(`clean.html`, `cost.html`, `assets/...`, `favicon.svg`)는 그대로 두면 되고, 위 절대 주소만 바꾸면 됩니다.
> `sitemap.xml`의 `<lastmod>`도 내용을 크게 고칠 때 오늘 날짜로 바꿔 주세요.

---

## 5. Google Search Console 체크리스트

- [ ] https://search.google.com/search-console → **속성 추가** → *URL 접두어* 방식으로 `https://wnrdmffkrn-wq.github.io/trimai/` 등록 (GitHub 계정이면 *도메인* 속성도 가능)
- [ ] 소유 확인 (HTML 태그 방식이면 `<head>`에 메타태그 한 줄 추가 후 푸시, 또는 GitHub 저장소 접근 권한 확인)
- [ ] **Sitemaps** → `sitemap.xml` 제출: `https://wnrdmffkrn-wq.github.io/trimai/sitemap.xml`
- [ ] **URL 검사**로 `clean.html`, `cost.html`, `chatgpt-paste-cleaner.html`, `claude-vs-gpt-api-cost.html` 각각 색인 요청
- [ ] 1~2주 뒤 **색인 → 페이지**에서 5개 페이지 색인 여부 확인
- [ ] `robots.txt`가 `200`으로 열리는지 확인 (Sitemap 줄 포함)
- [ ] 리치 결과 테스트: https://search.google.com/test/rich-results 에 URL 입력 → FAQ / Breadcrumb / WebApplication 인식 확인

---

## 6. Google AdSense 체크리스트 (방문자가 쌓인 뒤)

- [ ] **개인정보처리방침 페이지** 준비 — AdSense 승인에 사실상 필수입니다. `privacy.html`(2026-12-21 추가)에 쿠키·분석 도구 미사용·제휴 링크 시 제3자 쿠키 가능성·문의 이메일을 적어 두었고, 전 페이지 푸터에 링크했습니다. AdSense를 붙이면 `privacy.html`에 Google 광고 쿠키 고지를 추가하세요.
- [ ] 사이트 심사 신청: https://adsense.google.com → 사이트 추가 → `wnrdmffkrn-wq.github.io` (또는 커스텀 도메인) → 결제 정보·세금 정보 입력
- [ ] 승인 후 `ca-pub-XXXXXXXXXXXXXXXX`으로 시작하는 **광고 코드 스니펫**을 각 페이지 `<head>`에 추가
- [ ] 광고 지면 배치: 예) `index.html` 도구 아래, `clean.html` FAQ 상단, `cost.html` 요금표 아래
- [ ] 루트에 `ads.txt` 추가: `google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0`
- [ ] **승인 전 확인 사항**: 트래픽이 거의 없는 신규 사이트는 반려되기 쉬우니, 검색 유입을 먼저 만들고 / 콘텐츠(사용법·FAQ·비교 글)를 늘린 뒤 신청하는 편이 좋습니다.
- [ ] `consent`(동의) 문구 — EU 방문자 대상이라면 쿠키 동의 배너(예: Google CMP)를 검토하세요.

---

## 7. 운영 팁

- **요금 업데이트**: `assets/app.js`의 `MODELS`(모델명, `inPrice`, `outPrice`, 구독 `flatUsd`), `FX`, `TOKENS_MAP`을 고치고 `cost.html`·`claude-vs-gpt-api-cost.html`의 요금표·손익분기 표·FAQ·`lastmod`, `k.updated` 확인일을 맞춥니다. 모든 숫자는 추정치이며 공식 요금표 확인을 안내하고 있습니다.
- **문구 수정**: 화면 문구는 HTML 본문(영어 기본값)과 `assets/app.js`의 `I18N`(`en`/`ko`)에 한 쌍으로 들어 있습니다. 한쪽만 고치면 언어 전환 시 어긋나므로 둘 다 바꿔 주세요. `data-i18n="키"`로 연결되어 있습니다.
- **오프라인 동작**: 외부 폰트·CDN·분석 스크립트를 쓰지 않아 `file://`로 열어도 그대로 동작합니다(복사는 클립보드 권한이 되는 https에서 가장 매끄럽습니다).
- **색상 토큰**: `assets/style.css` 맨 위 `:root`(라이트)와 `@media (prefers-color-scheme: dark)`(다크)에 모여 있습니다. 인디고 포인트 `--accent: #4F46E5`.

---

## 8. AI 도구·API 가격 디렉터리 (자동 생성)

`data/*.json`을 원천으로 `scripts/build_directory.py`가 정적 HTML을 만듭니다(파이썬 표준 라이브러리만 사용, 네트워크 요청 없음).

```bash
cd trimai-site
python3 scripts/build_directory.py   # tools/ models/ go/ sitemap.xml llms.txt 재생성
python3 scripts/check_links.py       # 내부 링크·canonical 검사 (0 errors 확인)
```

- **생성 페이지**: `tools/`(허브) + 카테고리 6 + 툴 18 + 툴 비교 2 + `models/`(허브) + 모델 9 + 모델 비교 4 = 41개 색인 URL. `go/<slug>/` 18개는 `noindex,nofollow` 리다이렉트 스텁.
- **수익화 상태(2026-12-22)**: 승인된 제휴 링크는 **2개 도구(`systeme-io`, `fliki`)**에만 연결되어 있습니다(`data/tools.json`의 해당 `affiliate.affiliate_url`만 채움). 나머지 16개 도구는 `affiliate_url: null`이며 `/go/<slug>/`는 각 서비스의 공식 가격 페이지로 연결되는 **일반 공식 링크**(수수료 없음)입니다. 제휴 2곳은 `/go/<slug>/` 리다이렉트가 제휴 추적 URL로 이동하고, 툴 페이지·카드·비교 페이지에 “Affiliate link” 배지·제휴 고지·`rel="sponsored nofollow noopener"`가 반영되며, `affiliate-disclosure.html`·`privacy.html`·푸터 고지도 제휴 활성 상태에 맞춰 갱신했습니다. `systeme-io`의 가격 출처는 공식 가격 페이지(`https://systeme.io/pricing`, 2026-12-22 HTTP 200 확인)로 수정했습니다.
- **가격**: `pricing.price_verified_at`이 있는 경우에만 표시하며, 없는 툴은 “Price not yet verified”로 표시합니다.
- **스타일**: 생성 페이지는 `assets/style.css` + `assets/directory.css`를 링크합니다(인라인 CSS 없음).
