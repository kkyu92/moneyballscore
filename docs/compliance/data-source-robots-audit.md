# 데이터 소스 robots.txt / 약관 점검 (2026-12-10, cycle 4311)

이슈 #3268. 수집 코드(`packages/kbo-data/src/scrapers/`)가 실제 호출하는 호스트 전수 대상,
2026-12-10 각 `/robots.txt` 직접 조회 결과.

| 소스 | 우리가 쓰는 경로 | robots.txt | 판정 |
|---|---|---|---|
| koreabaseball.com (KBO 공식) | `/ws/Main.asmx/GetKboGameList`, `/Record/Player/PitcherBasic/Basic1.aspx`, `/Record/TeamRank/*` | `User-agent: * Disallow: /` (검색엔진 4종도 `/ws/` 차단). 주석: **"본 사이트의 데이터를 사전 승인 없이 자동 수집·크롤링·복제하는 행위를 금지합니다."** | **위반** — 명시적 금지 |
| m.sports.naver.com | (직접 호출 없음, Referer 용) | `*` Disallow `/` | 해당 없음 |
| api-gw.sports.naver.com (네이버 스포츠 API) | `/schedule/games`, `/schedule/games/{id}/record` | 404 (없음) | 비공개 API — robots 없음, 공식 이용 허가도 없음. 회색 |
| kbofancystats.com | `/leaders/`, `/elo/` | 404 (없음) | robots 없음 — 명시 금지 없음 |
| fangraphs.com | `/leaders/international/kbo`, `/leaders/major-league` | 해당 경로 Disallow 없음 | 허용 (KBO 호출은 2026-12-10 제거, #3274) |
| statsapi.mlb.com | `/api/v1/schedule` | 404 (없음) | 공개 API. MLB 저작권 고지상 상업적 사용은 별도 허가 대상 |
| baseballsavant.mlb.com | `/leaderboard/*` | `Disallow:` (빈 값 = 전체 허용) | 허용 |
| api.open-meteo.com / archive-api | `/v1/forecast`, `/v1/archive` | `*` Disallow `/` | 크롤러용 robots. API 자체는 프로그램 호출 용도 — 무료 플랜은 **비상업** 조건 |
| retrosheet.org | `/gamelogs/` | `Disallow: /gamelogs/` | 코드 존재(`mlb-historical-bootstrap.ts`), **호출처 없음**(미실행). 실행 전 재검토 필요 |

## 현재 준수 장치
- 요청 간 2초 간격 (`SCRAPER_RATE_LIMIT_DEFAULT_MS`, CLAUDE.md 규칙).
- 하루 수집 빈도: KBO 예측 파이프라인 경기일 수회 + 라이브 (경기 있는 날만, #3270).

## 결론 — 사용자 결정 필요
1. **KBO 공식 사이트는 사전 승인 없는 자동 수집을 명시적으로 금지.** 일정·선발·결과·투수 기록의
   1차 소스라 현재 구조에서 대체 불가. 선택지:
   - (a) KBO 에 데이터 이용 승인 요청
   - (b) 네이버 스포츠 API 로 일정/결과/선발 전환 (이미 14일 prefetch 경로에 사용 중) — 다만 네이버도
     공식 허가된 공개 API 는 아님
   - (c) 현행 유지 (위험 인지 상태로 운영)
2. 광고 수익화 시 open-meteo 무료 플랜 비상업 조건, MLB 데이터 상업 이용 조건 재확인 필요.
3. retrosheet `/gamelogs/` 는 robots 차단 — bootstrap 실행 전 다운로드 방식(공식 zip 배포 페이지) 재검토.

자동 수정은 하지 않음 — 핵심 데이터 소스 중단은 서비스 중단과 같아 사용자 판단 영역.
