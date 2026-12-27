# Taste — 취향 아카이브

도서·영화·음악·패션·가구를 모아두고 다시 꺼내보는 개인 취향 아카이브.
햇살 드는 방 전경에서 오브젝트를 누르면 카테고리 선반으로 줌인되고,
선반에서는 책등·포스터·LP·옷을 밀어서 넘기다 가운데 항목을 눌러 꺼내 봅니다.

- **라이브 (설치형 PWA):** https://renascixxvi-cmd.github.io/taste-archive/
- **저장소:** `renascixxvi-cmd/taste-archive` (독립 저장소 · GitHub Pages `main` / 루트)
- **앱 이름:** `Taste` · 에스프레소 매트 `#221A14` · 가로(`landscape`) 전체화면 · 홈 화면에 추가하면 `standalone` 앱으로 실행됩니다.

> Antigravity 작업 안내: 이제 메인 배포 경로는 `renascixxvi-cmd/taste-archive` 입니다. (기존 공개 사이트 허브 저장소의 하위 폴더 배포본은 백업으로만 보존되어 있습니다)

## 구조

- **GitHub = 코드 + 배포.** `main`에 푸시하면 GitHub Pages(루트 `/`)로 자동 배포됩니다.
- **Supabase = 원본 DB.** 항목 데이터·로그인·이미지 저장·다른 AI 에이전트가 넣고 꺼내는 입구(`taste-import` · `taste-curate`)는 Supabase 프로젝트 `ynelintrgvgrgdisbmfe`가 담당합니다.
  `app.js` 상단 `CONFIG`의 URL/anon key가 비어 있으면 `data.js` 예시 데이터로 폴백합니다.

빌드 단계가 없는 정적 사이트입니다. 외부 의존성은 Supabase API와 커버 이미지 URL뿐입니다.

## 파일

| 파일 | 역할 |
| --- | --- |
| `index.html` | 방(SVG) · 선반 · 상세 화면 구조, PWA 메타(`manifest` · `theme-color` · apple-touch-icon) |
| `styles.css` | 가로 전체화면, 모션, 오버레이 |
| `app.js` | 방 줌인, 선반 관성 스와이프, 상세 전환, Supabase 연결 지점 |
| `data.js` | 예시 데이터 (Supabase 폴백) |
| `film-enhance.css` / `film-enhance.js` | 카테고리별 오브젝트 전환 모션(책 3D 펼침 · 영화 2.39:1 레터박스 · LP 슬리브 · 린넨 베일 · 램프 블룸) |
| `fashion3d.js` | 패션 3D 입체 렌더링 |
| `tilt-physics.js` | 자이로·포인터 기울기, 행거 흔들림 |
| `pwa.js` | 서비스 워커 등록 + 안드로이드 뒤로가기(`popstate`) 내비게이션 |
| `sw.js` | 서비스 워커 (`taste-v1`): 앱 셸 프리캐시, HTML/CSS/JS Network-First, 이미지 SWR, Supabase는 항상 Network-Only |
| `manifest.webmanifest` | PWA 매니페스트 (`Taste`, `standalone`, `landscape`, `#221A14`) |
| `icons/` | 앱 아이콘 — 192/512 `any` · 192/512 `maskable` · `apple-touch-icon` 180 · `favicon-32` |
| `assets/room/gallery-room-sunlit.webp` | 햇살 드는 방 배경 (백업: `gallery-room.webp`) |
| `assets/fashion/*.webp` | 패션 누끼 18장 |
| `supabase/schema.sql` | Supabase 스키마 |
| `HANDOVER.md` / `AGENT_HANDOVER.md` | 인수인계서 (앱 구조 / 에이전트 임포트 규격) |

## 설치 (PWA)

- **Android Chrome:** 메뉴 ⋮ → **홈 화면에 추가** → `Taste` 가 가로 standalone 앱으로 설치됩니다.
- **iOS Safari:** 공유 → **홈 화면에 추가**
- 앱 안에는 별도 설치 배너나 다른 앱으로 돌아가는 링크를 두지 않습니다(햇살 룸 미니멀 유지).

## 배포

1. 이 저장소 `main` 브랜치에 푸시합니다.
2. 저장소 **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch `main` / `/ (root)`**.
3. `main`에 푸시할 때마다 자동으로 배포됩니다.
4. 서비스 워커 캐시는 `sw.js`의 `VERSION`(현재 `taste-v1`)을 올려 갱신합니다. (구버전 `taste-*` 캐시는 `activate`에서 자동 정리)

## Supabase 연결 메모

- 공개 읽기: `items` 테이블 RLS로 `state = 'confirmed'` 행만 허용. `app.js`의 `CONFIG`에는 프로젝트 URL과 **anon key**(`sb_publishable_...`)만 둡니다.
- **service-role key 같은 비밀 키는 절대 이 저장소에 넣지 마세요.**
- 에이전트 임포트(`taste-import`)와 큐레이션(`taste-curate`)은 Supabase Edge Function이며, 서비스 워커는 Supabase 요청을 절대 캐시하지 않습니다(항상 네트워크).
- 자세한 임포트 규격은 `AGENT_HANDOVER.md`를 참고하세요.
