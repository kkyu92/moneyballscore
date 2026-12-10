// 사이트 base URL — silent drift family wave 152 (cycle 1381) 단일 source.
// KBO 공식 도메인 — silent drift family wave 162 (cycle 1395) 단일 source.
export { SITE_URL, SITE_HOST, KBO_OFFICIAL_URL, KBO_SCHEDULE_URL } from './site';

// 사이트 연락 이메일 — silent drift family wave 159 (cycle 1391) 단일 source.
// contact/page.tsx + privacy/page.tsx (mailto + 본문) 공유.
export const CONTACT_EMAIL = 'moneyballscore777@gmail.com';

// Google Analytics 측정 ID — silent drift family wave 160 (cycle 1392) 단일 source.
// layout.tsx GoogleAnalytics gaId prop 단일 소비자.
export const GA_MEASUREMENT_ID = 'G-2886XKWG4Y';

// Google AdSense 발행자 ID — silent drift family wave 160 (cycle 1392) 단일 source.
// layout.tsx metadata.verification + adsbygoogle script client param 2 소비자.
export const ADSENSE_CLIENT_ID = 'ca-pub-9964930444224182';

// 라이벌리 정의 re-export (빅매치 rivalry_bonus 가산점 source)
export { KBO_RIVALRIES, isRivalry } from './rivalries';

// MLB 30팀 + division mapping — Plan B Tier C+D Task 3 prerequisite helper sprint
export {
  MLB_TEAMS,
  MLB_DIVISIONS,
  MLB_TEAMS_PRE_RENDER,
  MLB_STATSAPI_TEAM_ALIASES,
  normalizeMlbTeamCode,
  toMlbStatsApiCode,
  mlbShortTeamName,
  mlbTeamDivision,
} from './mlb-teams';
export type { MlbTeamCode, MlbLeagueSide, MlbDivisionSide } from './mlb-teams';

// MLB 팀 수 / division 수 — wave 80 (cycle 1284) "30팀 / 30 teams / 6 division(s) / 6 디비전" 하드코딩 sweep 단일 source.
// MLB_TEAMS / MLB_DIVISIONS 변경 시 자동 동기.
import { MLB_TEAMS as _MLB_TEAMS, MLB_DIVISIONS as _MLB_DIVISIONS } from './mlb-teams';
export const MLB_TEAM_COUNT = Object.keys(_MLB_TEAMS).length;
export const MLB_DIVISION_COUNT =
  Object.keys(_MLB_DIVISIONS.AL).length + Object.keys(_MLB_DIVISIONS.NL).length;

// MLB 리그별 팀 수 — silent drift family wave 268 (cycle 1576) "AL 15팀 + NL 15팀" 하드코딩 sweep 단일 source.
// MLB_DIVISIONS 변경 (팀 이동 / expansion) 시 자동 동기.
export const MLB_AL_TEAM_COUNT =
  Object.values(_MLB_DIVISIONS.AL).reduce((sum, arr) => sum + arr.length, 0);
export const MLB_NL_TEAM_COUNT =
  Object.values(_MLB_DIVISIONS.NL).reduce((sum, arr) => sum + arr.length, 0);

/**
 * MLB 팀 간 head-to-head 페어 조합 수 — matchup 허브 (/mlb/matchup index page) "435가지
 * 맞대결 조합" 하드코딩 sweep 용 단일 source. KBO_HEAD_TO_HEAD_PAIRS (wave 107) 패턴의
 * MLB 팀 차원 확장. C(MLB_TEAM_COUNT, 2) — MLB_TEAM_COUNT 변경 시 자동 동기.
 */
export const MLB_HEAD_TO_HEAD_PAIRS =
  (MLB_TEAM_COUNT * (MLB_TEAM_COUNT - 1)) / 2;

// 한국어 조사 자동 선택 helper (받침 유무 판별)
export { hasJongsung, josa, ro } from './korean';
import { josa, ro } from './korean';

// Server-side feature flags (apps + pipelines 공유 단일 source — cycle 1127 plan-v17 candidate N Tier 2 callsite swap)
export {
  isBigMatchEnabled,
  isV2ModelEnabled,
  isV21BShadowEnabled,
  isDebateEnabled,
  isPostviewEnabled,
} from './feature-flags';

// supabase `.error` 미체크 silent drift 가드 helper (cycle 147 — 양쪽 package 공유)
// cycle 168 — write 측 sub-family 진입 (assertWriteOk 추가)
export { assertSelectOk, assertWriteOk } from './db-error';
export type { SelectResult, WriteResult } from './db-error';

// model_version / scoring_rule 라벨 단일 source (cycle 448 통합 + cycle 475
// ALL_SCORING_RULES tuple 도출)
export {
  ALL_SCORING_RULES,
  CURRENT_SCORING_RULE,
  PRODUCTION_COHORT_RULES,
  PRODUCTION_ERA_HISTORY,
  SHADOW_SCORING_RULE,
  SHADOW_V20_SCORING_RULE,
  TABPFN_SCORING_RULE,
  MLB_SCORING_RULE,
  MLB_PRODUCTION_COHORT_RULES,
  QUANT_PREGAME_VERSION,
  QUANT_POSTVIEW_VERSION,
  QUANT_LIVE_VERSION,
  LLM_DEBATE_VERSION,
  LLM_POSTVIEW_VERSION,
  LLM_ACTIVE_VERSIONS,
  DEBATE_VERSION_PREGAME,
  DEBATE_VERSION_POSTVIEW,
  V2_PROMOTION_COHORT_N,
} from './model-version-labels';
export type { ScoringRule, ModelVersion, DebateVersion } from './model-version-labels';

// review 하이라이트 배지 라벨 단일 source (cycle 3274 통합)
export {
  REVIEW_BADGE_CLOSE_HIT,
  REVIEW_BADGE_HIGH_CONFIDENCE_HIT,
  REVIEW_BADGE_BIG_MISS,
} from './review-badge-labels';
export type { ReviewHighlightBadge } from './review-badge-labels';

// KBO 팀 코드 (KBO 공식 API 코드 기준)
// parkPf: 구장 보정 계수 index (100 = 중립, 100+ 타자 친화, 100- 투수 친화).
// parkNote: 사용자 가시 구장 특성 설명 — 팩터 수렴 픽 구장 대결 UI 표시 (wave-422).
// `~/moneyball_debate/personas/teams.yaml` 기반.
export const KBO_TEAMS = {
  SK: { name: 'SSG 랜더스', stadium: '인천SSG랜더스필드', color: '#CE0E2D', parkPf: 105, parkNote: '타자 친화 (짧은 펜스)' },
  HT: { name: 'KIA 타이거즈', stadium: '광주-기아 챔피언스 필드', color: '#EA0029', parkPf: 100, parkNote: '중립' },
  LG: { name: 'LG 트윈스', stadium: '서울종합운동장 야구장', color: '#C30452', parkPf: 95, parkNote: '투수 친화 (장타 억제)' },
  OB: { name: '두산 베어스', stadium: '서울종합운동장 야구장', color: '#131230', parkPf: 95, parkNote: '투수 친화 (LG와 공유)' },
  KT: { name: 'KT 위즈', stadium: '수원KT위즈파크', color: '#000000', parkPf: 98, parkNote: '중립~약 투수 친화' },
  SS: { name: '삼성 라이온즈', stadium: '대구삼성라이온즈파크', color: '#074CA1', parkPf: 108, parkNote: '극단적 타자 친화 (홈런↑)' },
  LT: { name: '롯데 자이언츠', stadium: '부산사직야구장', color: '#002B5C', parkPf: 103, parkNote: '약 타자 친화' },
  HH: { name: '한화 이글스', stadium: '대전한화생명이글스파크', color: '#FF6600', parkPf: 101, parkNote: '중립~약 타자 친화 (2025 신축, 표본 좁음)' },
  NC: { name: 'NC 다이노스', stadium: '창원NC파크', color: '#315288', parkPf: 100, parkNote: '중립' },
  WO: { name: '키움 히어로즈', stadium: '서울고척스카이돔', color: '#570514', parkPf: 92, parkNote: '극단적 투수 친화 (KBO 유일 돔)' },
} as const;

export type TeamCode = keyof typeof KBO_TEAMS;

/**
 * KBO 팀 수 — 사이트 전반 metadata/OG/JSX 에서 "KBO 10팀" / "10 teams" 하드코딩 sweep 용 단일 source.
 * silent drift family wave 76 (cycle 1278) — wave 67-75 MLB_FACTOR_COUNTS 패턴의 KBO 차원 확장.
 * KBO_TEAMS 변경 시 자동 동기 (Object.keys length).
 */
export const KBO_TEAM_COUNT = Object.keys(KBO_TEAMS).length;

/**
 * KBO 포스트시즌(가을야구) 진출 팀 수 — 2015 시즌부터 와일드카드 포함 5팀 체제.
 * cycle 2287 explore-idea(heavy) — 매직넘버 위젯 신규 (standings 5위/6위 경계 계산용).
 */
export const KBO_PLAYOFF_TEAM_COUNT = 5;

/**
 * 구장 유형 분류 임계값 — parkPf ≥ PARK_FACTOR_HITTER_MIN = 타자 친화, ≤ PARK_FACTOR_PITCHER_MAX = 투수 친화.
 * silent drift family wave 298 (cycle 1626) — teams/mlb 8파일 16 occurrence sweep 단일 source.
 * KBO_TEAMS.SS=108 / SK=105 (타자 친화) / WO=92 / LG=95 / OB=95 (투수 친화) 기준 정합.
 * 변경 시 analysis/page.tsx + computeCompositeDuel.ts callsite 동시 조정.
 * wave-514: computeCompositeDuel.ts park factor callsite 추가 (cycle 1881).
 * wave-516: analysis/page.tsx 오늘 AI 예측 카드 직접 대결 배지 callsite 추가 (cycle 1883).
 * wave-519: analysis/page.tsx 이번 주 남은 경기 카드 구장 직접 대결 배지 callsite 추가 (cycle 1889).
 */
export const PARK_FACTOR_HITTER_MIN = 105;
export const PARK_FACTOR_PITCHER_MAX = 95;

/**
 * buildGameOverview park_factor 케이스 narrative 임계 — DEFAULT_PARK_FACTORS 의 decimal ratio 기준.
 * wave-352 (cycle 1689) silent drift 추출.
 *
 * PARK_FACTOR_HITTER_MIN(105)/PITCHER_MAX(95) 와 단위 다름:
 *   - KBO_TEAMS.parkPf = index-100 형식 (105, 95 등)
 *   - DEFAULT_PARK_FACTORS = decimal ratio 형식 (1.05, 0.95 등)
 *   - narrative 임계는 decimal ratio 기준 더 보수적 값 사용 (1.02 / 0.98)
 *   - 비교 연산자는 strict (>／<) — 임계값 자체와 일치하는 구장은 "중립" 처리 (경계 대칭)
 *     → 대구(1.03), 광주(1.05) 2구장만 "타자 친화" 표시 (잠실 1.02 는 임계값과 동일해 중립)
 *     → 대전(0.97), 고척(0.95) 2구장만 "투수 친화" 표시 (인천 0.98 는 임계값과 동일해 중립)
 *
 * 변경 시 factor-explanations.ts park_factor 케이스 narrative 동기 필요.
 *
 * 2 occurrence 분포 (cycle 1689 최초 박제):
 *   - apps/moneyball/src/lib/analysis/factor-explanations.ts 2건
 */
export const PARK_FACTOR_NARRATIVE_HITTER_MIN = 1.02;
export const PARK_FACTOR_NARRATIVE_PITCHER_MAX = 0.98;

/**
 * buildGameOverview H2H summary 내 강세 팀 언급 임계 — |homePct - 50| ≥ 이 값 시 H2H 강세 문구 추가.
 * wave-352 (cycle 1689) silent drift 추출.
 *
 * homePct = Math.round(h2hRate * 100). 50+20=70 이상 승률 = "강세" 표현.
 * WIN_PROB_DOMINANT_HI(0.6, 60%) 보다 높은 임계 — H2H 시즌 기록은 표본 소음이 크므로
 * 70%+ 이상 명확한 패턴에만 narrative 추가 (false positives 억제).
 *
 * 1 occurrence 분포 (cycle 1689 최초 박제):
 *   - apps/moneyball/src/lib/analysis/factor-explanations.ts 1건
 */
export const H2H_NARRATIVE_DOMINANT_PCT_GAP = 20;

/**
 * KBO 팀 간 head-to-head 페어 조합 수 — matchup 허브 (page + opengraph-image + twitter-image)
 * 3 surface 에 "45가지 맞대결 조합" / "45 head-to-head combos" 하드코딩 sweep 용 단일 source.
 * silent drift family wave 107 (cycle 1321) — wave 76 (KBO_TEAM_COUNT) / wave 83 (KBO_FACTOR_COUNT) /
 * wave 86 (KBO_SEASON_YEAR) / wave 87 (KBO_PREDICT_DAILY_TIME_KST) 패턴의 KBO 팀 차원 derived 확장.
 * C(KBO_TEAM_COUNT, 2) — KBO_TEAM_COUNT 변경 시 자동 동기.
 */
export const KBO_HEAD_TO_HEAD_PAIRS =
  (KBO_TEAM_COUNT * (KBO_TEAM_COUNT - 1)) / 2;

/**
 * KBO 팀당 정규시즌 경기 수 — 리그 정책 상수 (10팀 * 상대팀 9 * 16회 = 144).
 * silent drift family wave 266 (cycle 1573) — wave 107 (KBO_HEAD_TO_HEAD_PAIRS) 패턴의
 * KBO 시즌 스케줄 차원 확장. 리그 스케줄 변경 시 본 상수 1 라인 갱신.
 */
export const KBO_GAMES_PER_TEAM = 144;

/**
 * KBO 한 시즌 총 경기 수 — methodology 표본 크기 설명 하드코딩 sweep 용 단일 source.
 * silent drift family wave 266 (cycle 1573) — (KBO_TEAM_COUNT * KBO_GAMES_PER_TEAM) / 2.
 * KBO_TEAM_COUNT 또는 KBO_GAMES_PER_TEAM 변경 시 자동 동기.
 */
export const KBO_REGULAR_SEASON_GAMES =
  (KBO_TEAM_COUNT * KBO_GAMES_PER_TEAM) / 2;

/**
 * MLB 팀당 정규시즌 경기 수 — 리그 정책 상수 (30팀 * 162경기).
 * silent drift family wave 266 (cycle 1573) — mlb/OG/twitter/page/wild-card/postseason/team
 * 10 file 17 surface "162 games" / "162경기" / "162-game" / "162game" 하드코딩 sweep 용 단일 source.
 * 리그 스케줄 변경 시 본 상수 1 라인 갱신.
 */
export const MLB_GAMES_PER_TEAM = 162;

/**
 * MLB 한 시즌 총 경기 수 — methodology 표본 크기 설명 하드코딩 sweep 용 단일 source.
 * silent drift family wave 266 (cycle 1573) — (MLB_TEAM_COUNT * MLB_GAMES_PER_TEAM) / 2.
 * MLB_TEAM_COUNT 또는 MLB_GAMES_PER_TEAM 변경 시 자동 동기.
 */
export const MLB_REGULAR_SEASON_GAMES =
  (MLB_TEAM_COUNT * MLB_GAMES_PER_TEAM) / 2;

/**
 * 리그당 Wild Card 진출 팀 수 — MLB 포스트시즌 규정 상수 (division 1위 3팀 외 3장).
 * cycle 2305 explore-idea — /mlb/wild-card 라이브 데이터 통합 (division-standings.ts
 * buildMlbWildcardStandings 단일 source). 규정 변경 시 본 상수 1 라인 갱신.
 */
export const MLB_WILDCARD_COUNT = 3;

/**
 * 구장 짧은 이름 — UI 노출용. KBO_TEAMS.stadium 은 정식 명칭이라 UI 에 길고,
 * KBO 공식 API S_NM 은 짧은 지역명 ("대구", "잠실") 을 리턴. Naver basic
 * 응답처럼 stadium 필드가 비어 있을 때 fallback 용 상수.
 * wave-422 (cycle 1775): 팩터 수렴 픽 구장 대결 카드 주 표시 경로로 승격 —
 * park_factor 수렴 팩터 포함 시 `{stadiumShort} {parkNote}` 형식으로 구장명 표시.
 */
export const KBO_STADIUM_SHORT: Record<TeamCode, string> = {
  SK: '인천', HT: '광주', LG: '잠실', OB: '잠실',
  KT: '수원', SS: '대구', LT: '부산', HH: '대전',
  NC: '창원', WO: '고척',
};

/**
 * 팀 단축 이름 — 모든 UI 에서 일관 사용. `KBO_TEAMS[code].name.split(' ')[0]`
 * 로 흩어져 있던 패턴을 중앙 상수로 대체. split 실패 / undefined team code /
 * 한글 공백 등 엣지케이스 방지.
 * 이미지 기준 (사용자 요구): 한화 / 두산 / SSG / KIA / NC / LG / 롯데 / 삼성 / KT / 키움
 */
export const KBO_TEAM_SHORT_NAME: Record<TeamCode, string> = {
  SK: 'SSG', HT: 'KIA', LG: 'LG', OB: '두산', KT: 'KT',
  SS: '삼성', LT: '롯데', HH: '한화', NC: 'NC', WO: '키움',
};

/**
 * 팀 단축 이름 안전 조회. 미지 / null code 는 그대로 문자열 반환 (crash 방지).
 */
export function shortTeamName(code: TeamCode | string | null | undefined): string {
  if (!code) return '';
  if (code in KBO_TEAM_SHORT_NAME) return KBO_TEAM_SHORT_NAME[code as TeamCode];
  return String(code);
}

/**
 * 구장 좌표 — 날씨 API (Open-Meteo) 조회용.
 * 키는 TeamCode (홈팀). 실측 위도/경도 (소수점 4자리 = ~11m 정확).
 */
export const KBO_STADIUM_COORDS: Record<TeamCode, { lat: number; lng: number }> = {
  SK: { lat: 37.4372, lng: 126.6932 }, // 인천SSG랜더스필드
  HT: { lat: 35.1682, lng: 126.8887 }, // 광주-기아 챔피언스 필드
  LG: { lat: 37.5121, lng: 127.0719 }, // 잠실
  OB: { lat: 37.5121, lng: 127.0719 }, // 잠실 (LG/OB 공유)
  KT: { lat: 37.2997, lng: 127.0097 }, // 수원KT위즈파크
  SS: { lat: 35.8414, lng: 128.6811 }, // 대구삼성라이온즈파크
  LT: { lat: 35.1942, lng: 129.0615 }, // 부산사직야구장
  HH: { lat: 36.3172, lng: 127.4292 }, // 대전한화생명이글스파크
  NC: { lat: 35.2225, lng: 128.5827 }, // 창원NC파크
  WO: { lat: 37.4982, lng: 126.8670 }, // 서울고척스카이돔 (돔구장 — 날씨 영향 없음 주의)
};

// 경기 상태 — ALL_GAME_STATUSES tuple (line 246+) 로 통합 (cycle 1021 autoplan Eng-C2 fix)

// 예측 엔진 가중치 v1.8 — head_to_head 노이즈 감축 + Elo 보상
//
// 2026-05-12 cycle 335 변경 — W20/W21 실측 데이터 기반 선제 조정 (Sunday cap 선례).
//
// head_to_head noise 누적 증거:
//   W20: 방향 적중률 35.3% (n=17) — 랜덤(50%) 이하. 역전 패턴 발견
//        낮은 h2h 구간(0.0~0.33)에서 저확신이 오히려 정답 (63.2% vs 37.5%)
//   W21: head_to_head noise 재확인 (cycle 333 lesson)
//   v2.0 후보 (cycle 231 정보가치 분석): head_to_head Δ=-0.10 (음의 기여)
//
// Elo 근거:
//   v2.0 후보 정보가치 Δ=+0.30 (최강). 13% 목표치 대비 단계적 증가.
//
// 변경: head_to_head 5%→3% (-2pp) / elo 8%→10% (+2pp). 합계 0.85 유지.
// Sunday cap (cycle 309) 와 동일 선례 — n=150 전 방향 명확 시 선제 적용.
// cycle 1447 (2026-07-06) — n=178 crossed n=150 threshold, plan #16 2차 fire
// DEFAULT vs SHADOW_V20 Brier 차이 < 0.01pp → v1.8 유지 확정.
// v2.0 full 후보 (elo 13%, bullpen_fip 14% 등) 재확정 = 소진된 카드 (v2.1-B rejected Brier 0.4635 evidence).
//
// v1.8 가중치:
//   선발FIP 15% / 선발xFIP 5% / 타선wOBA 15% / 불펜FIP 10% / 최근폼 10%
//   WAR 8% / 상대전적 3% / 구장보정 4% / Elo 10% / 수비SFR 5%
// 합계 0.85.
//
// Shadow-only factor (M-F1 / M-F2 cycle 1013, 2026-05-28):
//   park_weather 0% — Open-Meteo 기상 영향 (저온 / 외야 바람 / 강수). 박제: factors/park-weather.ts.
//   umpire_sz    0% — 주심 strike zone bias (umpire_stats DB lookup). 박제: factors/umpire-sz.ts.
// production 가중치 0, shadow cohort (v2.1-B-shadow) 에서만 weight>0 로 활성.
export const DEFAULT_WEIGHTS = {
  sp_fip: 0.15,
  sp_xfip: 0.05,
  lineup_woba: 0.15,
  bullpen_fip: 0.10,
  recent_form: 0.10,
  war: 0.08,
  head_to_head: 0.03,
  park_factor: 0.04,
  elo: 0.10,
  sfr: 0.05,
  park_weather: 0,
  umpire_sz: 0,
} as const;

/**
 * Production-active factor keys — v1.8 까지 weight>0 인 10 factor.
 * shadow-only factor (park_weather, umpire_sz) 와 분리해서 invariant 테스트 / UI 활성 표시에 사용.
 */
export const ACTIVE_FACTOR_KEYS = [
  'sp_fip',
  'sp_xfip',
  'lineup_woba',
  'bullpen_fip',
  'recent_form',
  'war',
  'head_to_head',
  'park_factor',
  'elo',
  'sfr',
] as const;

/**
 * KBO 정량 모델 팩터 수 — 사이트 전반 metadata/OG/JSX 의 "10팩터 / 10 factors / 10-factor / 10개 팩터 / 10개 세이버메트릭스 지표" 하드코딩 sweep 용 단일 source.
 * silent drift family wave 83 (cycle 1287) — wave 76 (KBO_TEAM_COUNT) / wave 75-78 (MLB_FACTOR_COUNTS) 패턴의 KBO factor 차원 확장.
 * ACTIVE_FACTOR_KEYS 변경 시 자동 동기 (length).
 */
export const KBO_FACTOR_COUNT = ACTIVE_FACTOR_KEYS.length;

/**
 * KST 기준 날짜 → 표시할 KBO 시즌 연도. 3월(시범경기·개막)부터 그해, 1~2월은 직전 시즌
 * (비시즌엔 직전 시즌 기록이 "이번 시즌" 화면에 계속 보여야 함).
 */
export function kboSeasonYearAt(date: Date = new Date()): number {
  const kst = new Date(date.getTime() + 9 * 3600_000);
  const y = kst.getUTCFullYear();
  return kst.getUTCMonth() >= 2 ? y : y - 1;
}

/**
 * 현재 KBO 시즌 연도 — standings / dashboard / OG image / metadata 의 "2026 KBO" / "2026 season" / "2026 시즌" 하드코딩 sweep 용 단일 source.
 * silent drift family wave 86 (cycle 1294) — wave 76 (KBO_TEAM_COUNT) / wave 83 (KBO_FACTOR_COUNT) 패턴의 KBO 시즌 차원 확장.
 * cycle 4313: 수동 갱신 상수(2026 고정, 주석은 "11월 갱신" — 실제론 개막 전까지 2026 이 맞음) →
 * kboSeasonYearAt() 자동 판정. 개막 시 갱신 누락으로 "2026 시즌" 라벨이 2027 데이터에 붙는 위험 제거.
 */
export const KBO_SEASON_YEAR = kboSeasonYearAt();

/** DB games 데이터가 있는 첫 시즌 (2023 backfill). */
export const KBO_FIRST_SEASON_YEAR = 2023;

/**
 * 시즌 리뷰 페이지/사이트맵 대상 연도 [2023 .. KBO_SEASON_YEAR] (cycle 4318). 하드코딩
 * [2023, 2024, 2025, 2026] 이면 2027 개막 후 /seasons/2027 404 + 시즌 목록 카드 깨짐.
 */
export const KBO_SEASON_YEARS: readonly number[] = Array.from(
  { length: KBO_SEASON_YEAR - KBO_FIRST_SEASON_YEAR + 1 },
  (_, i) => KBO_FIRST_SEASON_YEAR + i,
);

/**
 * wave-548: KBO 시즌 예측 시작일 — 이번 시즌 강수렴 픽 성적 집계 기준일.
 * 사이트 첫 예측 시작 시점 (4월 초) 기준 단일 source.
 * KBO_SEASON_YEAR 파생 — 매 시즌 KBO_SEASON_YEAR 1 라인 갱신 시 자동 동기.
 */
// cycle 4317: 04-01 → 03-01. 정규시즌 개막이 3월 말(2025-03-22, 2026-03-28)이라 04-01 이면 개막 주가
// 시즌 집계에서 빠짐. 시범경기는 수집 단계에서 제외(KBO srId=0, Naver roundCode≠kbo_e)라 3월 경기 = 정규시즌.
export const KBO_SEASON_START_DATE = `${KBO_SEASON_YEAR}-03-01`;

/**
 * KBO 일일 예측 cron 갱신 시각 (KST) — guide / analysis (page + OG + Twitter) / about / predictions[date]
 * 6 surface 에 "매일 09:00 KST 갱신" / "Daily 09:00 KST" 하드코딩 sweep 용 단일 source.
 * silent drift family wave 87 (cycle 1295) — wave 86 (KBO_SEASON_YEAR) 패턴 cron 시각 차원 확장.
 * 실제 schedule = Cloudflare Worker moneyballscore-cron `'17 0-14 * * *'` UTC (KST 09:17~23:17).
 * predict mode = 첫 fire 시각 = UTC 00:17 = KST 09:17 ≈ 09:00 KST 표기.
 * cron 스케줄 변경 시 본 상수 + Cloudflare Worker 양쪽 동기.
 */
export const KBO_PREDICT_DAILY_TIME_KST = '09:00 KST';

/**
 * KST IANA timezone identifier — silent drift family wave 155 (cycle 1387).
 * 'Asia/Seoul' literal sweep 단일 source. Open-Meteo `&timezone=` URL parameter +
 * Intl.DateTimeFormat options.timeZone 양쪽 동일 IANA identifier 사용.
 *
 * 4 occurrence 분포 (cycle 1387 측정):
 *   - apps/moneyball/src/app/accuracy/page.tsx 1건 (toLocaleString timeZone)
 *   - apps/moneyball/src/lib/weather.ts 1건 (forecast URL &timezone=)
 *   - packages/kbo-data/src/scrapers/weather.ts 2건 (archive + forecast URL &timezone=)
 *
 * MLB 전용 timezone (America/New_York 등) 도입 시 본 상수 분리 + 도메인별 swap.
 */
export const KST_TIMEZONE = 'Asia/Seoul';

/**
 * KBO 경기 시작 시간 기본값 — game_time null/empty fallback.
 * silent drift family wave-503 (cycle 1870) — 9 surface 하드코딩 sweep 단일 source.
 * 해당 위치: analysis/game/[id]/page.tsx / feed/route.ts / page.tsx(3건) /
 *   predictions/[date]/page.tsx / PredictionCard.tsx / PlaceholderCard.tsx / json-ld.ts.
 * KBO 평균 경기 시작 18:30 KST (주중 기준). 변경 시 모든 fallback 자동 동기.
 */
export const KBO_DEFAULT_GAME_TIME = '18:30';

/**
 * v2.1-B 가중치 — plan #8 backtest 결과 (partial Wayback 회귀, sfr 0 / h2h 2%).
 * /v2-preview 사전 evidence + shadow cohort 베이스 가중치. cycle 1013 packages/shared 로
 * 이관 (이전 apps/moneyball/src/lib/predictions/v2Predictor.ts → 본 위치).
 * 합계 0.85 (DEFAULT_WEIGHTS 와 동일).
 */
export const V2_1_B_WEIGHTS = {
  sp_fip: 0.16,
  sp_xfip: 0.05,
  lineup_woba: 0.17,
  bullpen_fip: 0.11,
  recent_form: 0.12,
  war: 0.09,
  head_to_head: 0.02,
  park_factor: 0.04,
  elo: 0.09,
  sfr: 0.00,
} as const;

/**
 * Shadow cohort 가중치 — v2.1-B 베이스 + 신규 shadow factor (park_weather / umpire_sz) 활성.
 * scoring_rule='v2.1-B-shadow' row 의 quant 재계산에 사용.
 * cycle 1447 (2026-07-06) — v2.1-B rejected (Brier 0.4635, n=52 소표본), v1.8 유지 확정.
 * 본 shadow 가중치는 historic evidence marker (v2.1-B 후보 backtest 결과 박제) — production 적용 X.
 * 합계 0.90 (자체 FACTOR_TOTAL 로 정규화 — predictor.ts 와 동일 산출 공식).
 */
export const SHADOW_WEIGHTS = {
  ...V2_1_B_WEIGHTS,
  park_weather: 0.03,
  umpire_sz: 0.02,
} as const;

/**
 * v2.0 후보 가중치 — plan #14 C1a (cycle 1019, 2026-05-28).
 * cycle 231 박제 정보가치 측정 기반 (elo Δ=+0.30 / bullpen_fip Δ=+0.26 / recent_form Δ=+0.20).
 * v1.8 base + 3 factor bump (elo 0.10→0.13 / bullpen_fip 0.10→0.14 / recent_form 0.10→0.13).
 * shadow cohort scoring_rule='v2.0-shadow' row 의 quant 재계산.
 * SHADOW_WEIGHTS (v2.1-B-shadow factor 11/12) 와 별개 const 분리 (Eng Critical #1 반영).
 * 합계 0.95 (자체 FACTOR_TOTAL 로 정규화).
 */
export const SHADOW_V20_WEIGHTS = {
  sp_fip: 0.15,
  sp_xfip: 0.05,
  lineup_woba: 0.15,
  bullpen_fip: 0.14,
  recent_form: 0.13,
  war: 0.08,
  head_to_head: 0.03,
  park_factor: 0.04,
  elo: 0.13,
  sfr: 0.05,
} as const;

export type WeightKey = keyof typeof DEFAULT_WEIGHTS;

// 홈팀 어드밴티지 — 데이터 측정 기반.
// 2026-04-21 측정 (2023+2024+2025+2026 N=2180): 51.93% ±2.10pp → advantage 1.93pp.
// 시즌별: 2023 (52.77%) / 2024 (51.44%) / 2025 (51.54%) — 2년 평균 51.49% + 2023 outlier.
// 현재 0.015 (51.5%) 와 gap 0.43pp, 통계적 유의미 수준 아님 → 유지.
export const HOME_ADVANTAGE = 0.015;

/**
 * HOME_ADVANTAGE 사용자 가시 % 표시 단일 source — silent drift family wave 91 박제.
 * 사이트 전반 (methodology / about / glossary / mlb factors) "+1.5%" / "+1.5%p" 하드코딩
 * 6 occurrence 를 본 derive value 로 swap. HOME_ADVANTAGE 변경 시 사용자 가시 layer
 * silent drift 차단.
 */
export const HOME_ADVANTAGE_PCT = HOME_ADVANTAGE * 100;

/**
 * HOME_ADVANTAGE 실측 데이터 박제 (silent drift family wave 105 — cycle 1319).
 *
 * 2026-04-21 측정 (2023+2024+2025+2026 N=2180): 홈 승률 51.93% ±2.10pp.
 * 사용자 가시 layer (methodology / about / glossary) "51.93%" / "2,180경기" / "N=2180"
 * / "±2.1%p" hardcoded 사용자 가시 string 4 occurrence 단일 source.
 *
 * HOME_ADVANTAGE (0.015) 와 derive 관계 = 보수적 박제 (실측 1.93pp 중 통계 noise 흡수
 * → 1.5pp). 새 데이터 측정 시 본 3 constant 갱신 + 사용자 가시 layer 자동 동기.
 *
 * 4 occurrence 분포 (cycle 1319 측정):
 *   - methodology page.tsx 1건 ("N=2180 경기 ... 홈 승률 51.93% 기반")
 *   - about page.tsx 1건 ("2,180경기 실제 홈 승률 51.93% ±2.1%p 기준")
 *   - glossary data.ts 1건 ("실측 (2023~2026 N=2180) 51.93% — 가산 1.93%p")
 *   - 본 index.ts 코멘트 2건 (line 273 / line 384) = 단일 source 박제 위치 자체
 */
export const HOME_WIN_RATE_PCT = 51.93;
export const HOME_WIN_RATE_SAMPLE_N = 2180;
export const HOME_WIN_RATE_CI_PP = 2.10;

/**
 * 최근 폼 (recent form) factor 의 슬라이스 윈도우 — KBO/MLB 공통 10경기.
 * silent drift family wave 92 (cycle 1303) — wave 91 (HOME_ADVANTAGE_PCT) 패턴 정합.
 *
 * 사용자 가시 layer ("최근 10경기" / "Last 10 Games") + 코드 slice(0, 10) 양쪽
 * 단일 source. 변경 시 자동 동기 (factor 정의 / UI / OG / glossary / picks dots).
 *
 * 18 occurrence 분포 (cycle 1303 측정):
 *   - 한국어 사용자 가시 15건 (standings / about / glossary / methodology / mlb factors /
 *     teams/[code]/recent / matchup factor compare / factor explanations / factor labels)
 *   - 영어 사용자 가시 1건 (en/mlb/factors)
 *   - 코드 slice 2건 (buildPicksStats recent10 / buildPitcherProfile recent)
 */
export const RECENT_FORM_GAMES = 10;

/**
 * 팀 프로필 페이지 — 예정 경기 최대 표시 수 (silent drift family wave 295).
 * /teams/[code] 의 "예정 경기 · 예측" 섹션에서 status='scheduled' 게임을 최대 7개 표시.
 * RECENT_FORM_GAMES (10) 보다 짧게 — 예정 경기는 pipeline 생성 범위 (1~3일) 한정.
 */
export const TEAM_UPCOMING_LIMIT = 7;

/**
 * 매치업 페이지 예정 경기 표시 수 — /matchup/[teamA]/[teamB] upcoming section.
 * 변경 시 본 상수 1곳만 갱신.
 */
export const MATCHUP_UPCOMING_LIMIT = 3;

/**
 * 매치업 페이지 최근 폼 표시 경기 수 — /matchup/[teamA]/[teamB] recent form section.
 * RECENT_FORM_GAMES(10, 예측 모델용) 와 별개 — display compact 5경기.
 * buildTeamRecentForm default + matchup page callsite 단일 source.
 * silent drift family wave-362 (cycle 1700).
 */
export const MATCHUP_RECENT_FORM_GAMES = 5;

/**
 * 홈팀 승리 확률 clamp 범위 — predictor / v2Predictor / judge-agent / shadow-cohort /
 * backtest / FactorWaterfallChart / mlb-base 모두 동일 [0.15, 0.85] 단일 source.
 * silent drift family wave 93 (cycle 1304) — wave 91 (HOME_ADVANTAGE_PCT) / wave 92
 * (RECENT_FORM_GAMES) 패턴 정합.
 *
 * 의도: 극단 회피 (모델 over-confidence 차단). 야구 본질적 불확실성 (15~85%) 안 유지.
 *
 * 17+ occurrence 분포 (cycle 1304 측정):
 *   - 사용자 가시 2건 (methodology / about — "0.15 ~ 0.85 범위로 제한")
 *   - UI clamp 3건 (FactorWaterfallChart waterfall + XAxis domain)
 *   - production engine 5건 (predictor / v2Predictor / mlb-base / shadow-cohort / judge-agent parseResponse)
 *   - backtest 4건 (backtest-manual-weights-run / backtest-bootstrap-ci-run / backtest/models DEFAULT_RESTRICTED clampLo/clampHi)
 *   - judge agent prompt 2건 (system prompt + 규칙 — 사용자 가시 prompt layer)
 */
export const WINNER_PROB_CLAMP_MIN = 0.15;
export const WINNER_PROB_CLAMP_MAX = 0.85;

/** homeWinProb → [WINNER_PROB_CLAMP_MIN, WINNER_PROB_CLAMP_MAX] clamp helper. */
export function clampWinnerProb(p: number): number {
  return Math.max(WINNER_PROB_CLAMP_MIN, Math.min(WINNER_PROB_CLAMP_MAX, p));
}

/**
 * 예측 sparse data 임계 — ACTIVE_FACTOR_KEYS 중 이 수 이상이 0.5 (neutral) 이면 데이터 희박.
 * scout issue #2348 (cycle 1399): 도메인 지식 검증 강화 — 입력 데이터 희박 예측 감지.
 * normalize() 특성상 homeVal==awayVal==default → 0.5 exact. 5건 이상 = 50%+ 결측.
 * wave 163 ISR magic number family 정합 — 단일 source (silent drift 차단).
 */
export const PREDICTION_SPARSE_THRESHOLD = 5;

/**
 * predict() 결과의 factors 안 neutral(0.5) 팩터 수 반환.
 * Sentry-free (pure) — detectFactorAnomalies 패턴 정합.
 * countNeutralFactors(result.factors) >= PREDICTION_SPARSE_THRESHOLD = 데이터 희박 경고.
 */
export function countNeutralFactors(factors: Record<string, number>): number {
  return Object.values(factors).filter((v) => v === 0.5).length;
}

/**
 * Elo 중립 baseline — 신규 팀 / 데이터 부족 / season 시작 시점 초기값.
 *
 * silent drift family wave 94 (cycle 1305) — wave 91 (HOME_ADVANTAGE_PCT) /
 * wave 92 (RECENT_FORM_GAMES) / wave 93 (WINNER_PROB_CLAMP) 패턴 정합.
 *
 * Elo 표준 chess 컨벤션 = 1500 baseline. KBO Fancy Stats / FanGraphs Elo / 본
 * 모델 fallback 모두 동일. 변경 시 backtest / postview / mlb-pipeline /
 * fancy-stats scraper / analysis fallback / glossary 사용자 가시 layer 모두
 * 동기 (silent drift 차단).
 *
 * 9 occurrence 분포 (cycle 1305 측정):
 *   - 사용자 가시 2건 (glossary "KBO 평균 1500" / context/metrics description "1500 기준")
 *   - production fallback 5건 (postview-daily home/away / mlb-pipeline home+away /
 *     fancy-stats baseline value / analysis page home/away)
 *   - 코멘트 2건 (HOME_ELO_BONUS 도출 주석 "1500 vs 1500" / fancy-stats baseline 코멘트)
 *
 * winPct 0.5 baseline 은 paired (Elo neutral 일 때 win prob = 0.5). 함께 사용 시
 * ELO_NEUTRAL_WIN_PCT 참조.
 */
export const ELO_NEUTRAL = 1500;

/** Elo neutral 시 expected win probability (Elo logistic 항등식 결과). */
export const ELO_NEUTRAL_WIN_PCT = 0.5;

/**
 * 결측 factor 의 neutral baseline — weighted sum 산출 시 미적용 factor 대체값.
 *
 * silent drift family wave 95 (cycle 1306) — wave 91 (HOME_ADVANTAGE_PCT) /
 * wave 92 (RECENT_FORM_GAMES) / wave 93 (WINNER_PROB_CLAMP) / wave 94 (ELO_NEUTRAL)
 * 패턴 정합.
 *
 * 의도: factor 값이 null/undefined 일 때 weightedSum += NEUTRAL_FACTOR * weight 로
 * 처리. 0.5 = factor 가 "neutral" (홈팀 우위 X, 원정팀 우위 X) 가정. 변경 시
 * v2Predictor / shadow-cohort 양쪽 동기 (silent drift 차단).
 *
 * 4 occurrence 분포 (cycle 1306 측정):
 *   - production v2Predictor 1건 (apps/moneyball/src/lib/predictions/v2Predictor.ts)
 *   - production shadow-cohort 2건 (packages/kbo-data/src/pipeline/shadow-cohort.ts)
 *   - 선언 vs 사용 = 2 선언 (재선언) + 3 weightedSum 사용
 */
export const NEUTRAL_FACTOR = 0.5;

/**
 * Elo 모델용 홈 어드밴티지 — Elo point 단위 (NOT probability delta).
 *
 * HOME_ADVANTAGE = probability delta (+1.5pp). Elo logistic 식 안에서는
 * Elo point 가 필요 — 단위 mismatch 시 dimensionally 잘못된 결과.
 *
 * 변환: P(home win) = 1 / (1 + 10^(-x/400)) = 0.515 → x ≈ 10.43 Elo point
 * (아래 자세한 도출과 동일 값 — 이전에 여기 적혀있던 11.85 는 계산 오기).
 * 즉 +1.5pp ≈ +10.43 Elo point at neutral (1500 vs 1500). 통상 KBO/MLB 패턴
 * 정합 = 24 Elo point (홈팀 +24 Elo ≈ +3.4pp prob shift = HOME_ELO_BONUS_WIN_PROB_PCT,
 * 측정 noise 감안 보수적 확장).
 *
 * 자세한 도출:
 *   solve 1 / (1 + 10^(-x/400)) = 0.515
 *   1 + 10^(-x/400) = 1/0.515 ≈ 1.9417
 *   10^(-x/400) = 0.9417
 *   -x/400 = log10(0.9417) ≈ -0.02609
 *   x ≈ 10.43 Elo point
 *
 * 보수적 박제 = 24 (실측 51.93% 정합, 측정 noise 흡수). plan #15 autoplan
 * 사후 Eng-H1 finding (cycle 1021) 후속 fix.
 *
 * 이전 패턴 (HOME_ADVANTAGE × 400 = 6 point) = dimensionally wrong.
 * 본 상수 도입 후 backtest-v2-helpers.ts computeEloProb 에서 직접 참조.
 */
export const HOME_ELO_BONUS = 24;

/**
 * Elo rating 표준 scale factor — Elo logistic 공식 `1 / (1 + 10^(diff / ELO_DIVIDER))`.
 *
 * silent drift family wave 312 (cycle 1643) — analysis/page.tsx:405 (wave-311 신규)
 * + page.tsx:291 + backtest-v2-helpers.ts + models.ts + logistic.ts + mlb-base.ts
 * 6 callsite sweep.
 *
 * 400 = chess 표준 Elo divider (1 ELO_DIVIDER diff → 10배 승률비). KBO/MLB/체스 공통.
 * 변경 X 예정 (물리 상수급) — 단일 source 박제로 grep 용이성 + typo 차단.
 *
 * 6 occurrence 분포 (cycle 1643 측정):
 *   - apps/moneyball/src/app/analysis/page.tsx 1건 (wave-311 Elo winProb)
 *   - apps/moneyball/src/app/page.tsx 1건 (home scheduled game Elo)
 *   - packages/kbo-data/src/backtest/backtest-v2-helpers.ts 1건 (computeEloProb)
 *   - packages/kbo-data/src/backtest/models.ts 1건 (sigmoidElo)
 *   - packages/kbo-data/src/backtest/logistic.ts 1건 (vectorize eloDiff)
 *   - packages/kbo-data/src/factors/mlb-base.ts 1건 (MLB Elo factor)
 */
export const ELO_DIVIDER = 400;

/**
 * Elo 표시용 중립 밴드 — delta 절댓값 이 이하이면 "중립" 색상 처리.
 *
 * silent drift family wave 318 (cycle 1649) — TeamStrengthGrid.tsx:18
 * `Math.abs(delta) <= 10` literal sweep.
 *
 * 10 = ELO_NEUTRAL(1500) ± 10 point 범위. 이 범위 내 팀은 Gray 표시 (강팀/약팀 X).
 * 변경 시 본 상수 1곳만 갱신.
 *
 * 1 occurrence 분포 (cycle 1649 측정):
 *   - apps/moneyball/src/components/analysis/TeamStrengthGrid.tsx 1건
 */
export const ELO_DISPLAY_NEUTRAL_BAND = 10;

/**
 * buildGameOverview "Elo 강세" 태그 임계 — wave-351 (cycle 1688).
 * wave-379: analysis/page.tsx Elo 직접 대결 배지. wave-390: computeCompositeDuel.ts composite 계산.
 * wave-444: analysis/page.tsx 팩터 수렴 픽 Elo 행 격차(Δ) 표시.
 *
 * 50 Elo point diff ≈ 57% vs 43% win probability (ELO_DIVIDER=400 기준).
 * KBO 시즌 팀 레이팅 범위 ~1400~1600 (200 point span) 내 의미 있는 tier 차이.
 * 변경 시 factor-explanations.ts + analysis/page.tsx wave-379/444/506/521 + computeCompositeDuel.ts callsite 동기.
 * wave-521: analysis/page.tsx 이번 주 남은 경기 카드 Elo 직접 대결 배지 callsite 추가 (cycle 1891).
 *
 * 3 파일 callsite (cycle 1891 갱신):
 *   - apps/moneyball/src/lib/analysis/factor-explanations.ts (wave-351)
 *   - apps/moneyball/src/lib/analysis/computeCompositeDuel.ts (wave-390)
 *   - apps/moneyball/src/app/analysis/page.tsx (wave-379/444/506/521)
 */
export const ELO_GAP_STRONG = 50;

/**
 * HOME_ELO_BONUS 를 승률 percentage 로 변환한 approximate 표시값.
 *
 * Elo 400-point conversion: 1 / (1 + 10^(-24/400)) - 0.5 ≈ 0.0345 = 3.45%.
 * 사용자 가시 factors 페이지 표시 = "약 +3.4%" (소수점 1자리 approximate).
 * HOME_ELO_BONUS 갱신 시 본 상수 동기 갱신 필요 (silent drift wave 272 guard).
 */
export const HOME_ELO_BONUS_WIN_PROB_PCT = 3.4;

/**
 * Game status literal — DB 실제 값 단일 source of truth.
 *
 * cycle 1019 plan #14 C1b 박제 시점 'completed' literal 박제 → cycle 1021
 * harness fire cohort_n=0 = silent drift. DB 실제 값 = 'final' / 'scheduled'
 * / 'postponed' / 'live' (autoplan Eng-C2 finding CRITICAL).
 *
 * 신규 status literal 도입 시 본 tuple 갱신 = ScoringRule pattern 정합 (silent
 * drift family 7번째 차단). consumer site 모두 본 const 참조 의무.
 */
export const ALL_GAME_STATUSES = ['scheduled', 'live', 'final', 'postponed'] as const;

export type GameStatus = (typeof ALL_GAME_STATUSES)[number];

/** Game 종료 + 결과 박제됨 (winner_team_id NOT NULL). predict cohort base. */
export const GAME_STATUS_FINAL: GameStatus = 'final';

/**
 * 예측 승자 적중 확률 (winnerProb = max(hwp, 1-hwp)) 기반 3단계 라벨.
 *
 * 단일 anchor 원칙: "누가 이길지"와 그 적중률을 사용자에게 노출. confidence
 * 축은 debate 심판 LLM 주관값이라 winnerProb 와 de-couple 돼 있어 폐기.
 *
 * 임계값 + 이모지 (Telegram + UI 공통 단일 출처, 고정) —
 *   confident (🔥 적중): winnerProb ≥ 0.65
 *   lean      (📈 유력): 0.55 ≤ winnerProb < 0.65
 *   tossup    (🤔 반반): winnerProb < 0.55
 */
export const WINNER_PROB_CONFIDENT = 0.65;
export const WINNER_PROB_LEAN = 0.55;

/**
 * 사용자 가시 % 표시 단일 source — silent drift family wave 108 (cycle 1324).
 *
 * tier threshold 의 사용자 가시 layer (reviews/misses 페이지 본문 + OG image tag +
 * accuracy bucket range 라벨) "55%" / "65%" / "55~65%" / "65%~" / "~55%" /
 * "≥ 65%" 5 occurrence 를 본 derive value 로 swap. WINNER_PROB_LEAN /
 * WINNER_PROB_CONFIDENT 변경 시 사용자 가시 layer 자동 동기.
 *
 * 5 occurrence 분포 (cycle 1324 측정):
 *   - reviews/misses/page.tsx 1건 ("55% 이상 확신")
 *   - reviews/misses/opengraph-image.tsx 1건 ("신뢰도 ≥ 65%" — filter logic 55%
 *     와 mismatch 였음. 본 swap 으로 logic 정합 복원)
 *   - buildAccuracyData.ts 3건 (bucket range 라벨 '~55%' / '55~65%' / '65%~')
 */
export const WINNER_PROB_LEAN_PCT = Math.round(WINNER_PROB_LEAN * 100);
export const WINNER_PROB_CONFIDENT_PCT = Math.round(WINNER_PROB_CONFIDENT * 100);

/**
 * WP 티어 중간 경계 — lean/confident 버킷 구분선.
 * buildConfidenceBuckets 의 "확신 보통" (LEAN~MID) / "확신 높음" (MID~CONFIDENT) 분할.
 *
 * silent drift family wave 308 (cycle 1639) — buildConfidenceBuckets.ts
 * `max: 0.6` / `min: 0.6` hardcoded swap.
 */
export const WINNER_PROB_MID = 0.6;

/**
 * Sunday confidence cap — 일요일 경기 confidence > WINNER_PROB_LEAN(0.55) 시
 * 본 값으로 하향 (judge-agent.ts). 사용자 가시 표기 (about / methodology / guide)
 * 와 logic 양쪽 단일 source.
 *
 * silent drift family wave 90 (cycle 1298) — wave 88 (CURRENT_SCORING_RULE) /
 * wave 87 (KBO_PREDICT_DAILY_TIME_KST) 패턴의 Sunday cap 차원 확장.
 *
 * cycle 309 도입 — n≈20 적중률 ~15%, W20 1/5=20% 실측 → medium tier 오염 차단.
 */
export const SUNDAY_CAP_CONFIDENCE = 0.45;

/**
 * 사용자 가시 % 표시 — SUNDAY_CAP_CONFIDENCE raw decimal(0.45)이 about/methodology/guide
 * 3 페이지에 %표시 없이 그대로 노출되던 silent drift 정정 (review-code heavy, cycle 2519).
 * accuracy 페이지는 이미 `Math.round(SUNDAY_CAP_CONFIDENCE * 100)}%` 로 정상 표시 중이었음
 * — 나머지 3 페이지도 동일 패턴으로 정합.
 */
export const SUNDAY_CAP_CONFIDENCE_PCT = Math.round(SUNDAY_CAP_CONFIDENCE * 100);

/**
 * 최고 자신감 픽 표시 최소 confidence 임계 — predictions/[date] 의 top pick 배너에
 * 표시할 예측의 최소 confidence. 0.1 미만(= 55% 미만 실질 win prob) 은 박빙으로
 * 취급 → top pick 후보에서 제외.
 *
 * silent drift family wave 505 (cycle 1872) — predictions/[date]/page.tsx
 * `> 0.1` 인라인 swap.
 */
export const TOP_PICK_CONF_MIN = 0.1;

/**
 * 적중률 기준선 — "동전 50%" coin-flip baseline. 차트 ReferenceLine
 * (RollingAccuracyChart / WeeklyTrendMini / WinnerProbBucketChart) + 색상 threshold
 * (ScoringRuleDayHeatmap >=50% yellow) 단일 source. 사용자 가시 본문은 "동전"
 * "50%" 표기 — 본 상수 변경 시 라벨도 sync.
 *
 * silent drift family wave 104 (cycle 1318) — 4 chart file 4 occurrence
 * hardcoded `0.5` 재선언 swap.
 */
export const ACCURACY_BASELINE = 0.5;

/**
 * Brier 점수 기준선 — coin-flip baseline (p=0.5 → Brier = 0.25). 사용자 가시
 * 본문 (guide / methodology / accuracy / glossary / debug model-comparison /
 * debug reliability) 의 "0.25 = 동전 던지기" / "0.25 = baseline" / "coin_flip
 * baseline = 0.25000" 단일 source. ACCURACY_BASELINE (0.5 적중률) 의 Brier
 * 차원 sibling — 두 baseline 함께 변경 X (Brier = (0.5 - 0/1)² = 0.25 = 0.5²).
 *
 * silent drift family wave 106 (cycle 1320) — 6 user-visible file 7 occurrence
 * hardcoded `0.25` Brier baseline swap.
 *
 * derive: BRIER_BASELINE === ACCURACY_BASELINE ** 2 (수학적 정합 — test 자동 검증).
 */
export const BRIER_BASELINE = 0.25;

/**
 * Brier 캘리브레이션 "잘 보정됨" 판정 gap 임계 — Math.abs(calibrationGap) < 임계 시
 * "잘 보정됨" 레이블 표시 (accuracy/page.tsx calibrationGap StatCard).
 * 0.03 = ±3pp 이내 = 예측 확률과 실제 적중률 차이가 작음.
 *
 * silent drift family wave 378 (cycle 1720) — accuracy/page.tsx
 * `Math.abs(gap) < 0.03` inline swap.
 */
export const BRIER_CALIBRATION_OK_GAP = 0.03;

/**
 * 적중률 기준선 % 표기 — ACCURACY_BASELINE (0.5) 의 % 파생. UI 색상 threshold
 * (DailyPredictionSummaryBar >= 50% neutral / gray 구간) 단일 source.
 * ACCURACY_BASELINE 변경 시 자동 동기.
 *
 * silent drift family wave 300 (cycle 1628) — DailyPredictionSummaryBar.tsx
 * `accuracyPct >= 50` hardcoded swap.
 */
export const ACCURACY_BASELINE_PCT = Math.round(ACCURACY_BASELINE * 100);

/**
 * 적중률 "좋음" 색상 임계 — accuracyPct >= ACCURACY_GOOD_PCT 시 green 배지.
 * DailyPredictionSummaryBar 요약 바 green/gray/red 3단계 색상 단일 source.
 *
 * silent drift family wave 300 (cycle 1628) — DailyPredictionSummaryBar.tsx
 * `accuracyPct >= 60` hardcoded swap.
 */
export const ACCURACY_GOOD_PCT = 60;

/**
 * 적중률 "좋음" 색상 임계 (소수) — accuracyRate >= ACCURACY_GOOD_RATE 시 green.
 * ACCURACY_GOOD_PCT 의 소수 파생 — 변경 시 자동 동기.
 *
 * silent drift family wave 308 (cycle 1639) — 9 callsites
 * `rate >= 0.6` / `accuracyRate >= 0.6` / `acc >= 0.6` hardcoded swap.
 */
export const ACCURACY_GOOD_RATE = ACCURACY_GOOD_PCT / 100;

/**
 * 적중률 "양호" 색상 임계 (정수 %) — accuracyPct >= ACCURACY_OK_PCT 시 brand 색.
 * ACCURACY_GOOD_PCT(60) 보다 낮은 표시용 임계 — DOW 요일별 막대차트 / 모델버전 히스토리
 * 3단계 색상 (brand / neutral / red) 단일 source.
 *
 * silent drift family wave 360 (cycle 1698) — accuracy/page.tsx + ModelVersionHistory.tsx
 * `pct >= 55` / `acc >= 0.55` hardcoded swap. 3 callsites → 단일 source.
 */
export const ACCURACY_OK_PCT = 55;

/**
 * 적중률 "경고" 색상 임계 (정수 %) — accuracyPct >= ACCURACY_WARN_PCT 시 neutral 색.
 * ACCURACY_OK_PCT 의 대칭 하한 — ACCURACY_WARN_PCT < acc < ACCURACY_OK_PCT = neutral.
 * ACCURACY_OK_PCT 변경 시 대칭 동기 필요.
 *
 * silent drift family wave 360 (cycle 1698) — accuracy/page.tsx + ModelVersionHistory.tsx
 * `pct >= 45` / `acc >= 0.45` hardcoded swap. 3 callsites → 단일 source.
 */
export const ACCURACY_WARN_PCT = 45;

/**
 * 적중률 "양호" 색상 임계 (소수) — ACCURACY_OK_PCT 파생. 변경 시 자동 동기.
 *
 * silent drift family wave 360 (cycle 1698) — accuracy/page.tsx
 * `acc >= 0.55` hardcoded swap.
 */
export const ACCURACY_OK_RATE = ACCURACY_OK_PCT / 100;

/**
 * 적중률 "경고" 색상 임계 (소수) — ACCURACY_WARN_PCT 파생. 변경 시 자동 동기.
 *
 * silent drift family wave 360 (cycle 1698) — accuracy/page.tsx
 * `acc >= 0.45` hardcoded swap.
 */
export const ACCURACY_WARN_RATE = ACCURACY_WARN_PCT / 100;

/**
 * 적중률 "중간" 색상 임계 (소수) — accuracyRate >= ACCURACY_MID_RATE 시 yellow,
 * 미만 시 red. ACCURACY_GOOD_RATE(0.6) 보다 낮은 3단계(brand/yellow/red) 색상용
 * 하한 — 팀 프로필(teams/[code], mlb/team/[code], en/mlb/team/[code]) + 주간/월간
 * 리뷰(reviews/weekly, reviews/monthly, mlb/reviews/weekly, mlb/reviews/monthly)
 * 7 callsite 단일 source.
 *
 * silent drift family wave 657 (cycle 2337) — `>= 0.5` hardcoded swap, 7 callsites.
 */
export const ACCURACY_MID_RATE = 0.5;

/**
 * 주간 리뷰 "강한 퍼포먼스" 적중률 임계 — accuracyRate >= ACCURACY_STRONG_RATE 시
 * "모델의 이번 주 퍼포먼스가 강했습니다" 텍스트 노출.
 *
 * silent drift family wave 376 (cycle 1718) — buildWeeklyReview.ts `0.7` 인라인 swap.
 */
export const ACCURACY_STRONG_RATE = 0.7;

/**
 * 주간 리뷰 "고전 구간" 적중률 임계 — accuracyRate <= ACCURACY_WEAK_RATE 시
 * "모델이 고전한 구간" 텍스트 노출.
 *
 * silent drift family wave 376 (cycle 1718) — buildWeeklyReview.ts `0.4` 인라인 swap.
 */
export const ACCURACY_WEAK_RATE = 0.4;

/**
 * 적중률 색상 "우수" 임계 (정수 %) — getAccuracyColor green 기준.
 * ACCURACY_GOOD_PCT(60)보다 높은 "우수" 단계 — tier 과거 적중률 인라인 색상 단일 source.
 *
 * silent drift family wave 498 (cycle 1865) — getAccuracyColor `65` 인라인 swap.
 */
export const ACCURACY_GREAT_PCT = 65;

/**
 * 팩터 상관계수 양방향 임계 — s.correlation >= FACTOR_CORR_POSITIVE_MIN 시 "positive"
 * 방향 레이블. factor insight 방향 분류 단일 source.
 *
 * silent drift family wave 376 (cycle 1718) — reviews/shared.ts `0.2` 인라인 swap.
 */
export const FACTOR_CORR_POSITIVE_MIN = 0.2;

/**
 * 팩터 상관계수 음방향 임계 — s.correlation <= FACTOR_CORR_NEGATIVE_MAX 시 "negative"
 * 방향 레이블. FACTOR_CORR_POSITIVE_MIN 과 사이 구간 = "weak".
 *
 * silent drift family wave 376 (cycle 1718) — reviews/shared.ts `-0.1` 인라인 swap.
 */
export const FACTOR_CORR_NEGATIVE_MAX = -0.1;

/**
 * 요약 바 표시 최소 예측 경기 수 — predicted < SUMMARY_BAR_MIN_GAMES 시
 * DailyPredictionSummaryBar 숨김. 단일 경기 날 빈 요약 노출 방지.
 *
 * silent drift family wave 300 (cycle 1628) — DailyPredictionSummaryBar.tsx
 * `predictedCount < 2` hardcoded swap.
 */
export const SUMMARY_BAR_MIN_GAMES = 2;

/**
 * 소표본 hedge 임계 — verifiedN < SMALL_SAMPLE_N 시 적중률을 흐림 색 / "참고용"
 * 라벨로 노출. 본 임계는 통계적 유의성 (≥5경기) 보다는 사용자 UX 의 "표본 부족"
 * 자연어 경계. 팀별 (teams/[code]) + 선수별 (players hub) 동일 임계 사용 —
 * 본 상수가 single source. 변경 시 그에 따라 UI hedge 라벨 ("N경기 이상부터
 * 신뢰 가능") 의 N 도 sync 필요.
 */
export const SMALL_SAMPLE_N = 5;

/**
 * 팀별 적중률 차트 표시 최소 검증 경기 수 — silent drift family wave 113
 * (cycle 1329) — dashboard/page.tsx `stats.total >= 3` filter + TeamPerformanceChart
 * UI hedge ("3경기 이상 검증" / "최소 3경기 예측") 단일 source. 본 상수가 single
 * source. 변경 시 차트 빈 상태 라벨 자동 sync.
 *
 * silent drift family wave 528 (cycle 2528) — accuracy/page.tsx winnerProbBuckets
 * 섹션 렌더 게이트 + cohortWeekHeatmap 섹션 렌더 게이트 (KBO `/accuracy` +
 * MLB `MlbAccuracyDashboard.tsx`) 3곳이 각각 하드코딩 `n >= 3` 사용 — 같은 파일 안
 * MIN_TEAM_PREDICTIONS 를 이미 다른 섹션(팀별 표)에 import 해 쓰면서도 미참조.
 */
export const MIN_TEAM_PREDICTIONS = 3;

/**
 * 검증 경기 수 hedge 임계 — 누적 집계 rate / trend / 월간 delta 등 표시 직전
 * 검증 표본이 본 임계 미만이면 UI 가림 (gated / 표시 안 함). 본 상수가 single
 * source. 적용 surface:
 *   - dashboard 확신 구간 차트 (buildConfidenceBuckets / ConfidenceBucketChart)
 *   - AccuracyHeaderCard 최근 recent 추세 표시 (recentVerified ≥ N)
 *   - buildMonthlyReview 전월 대비 delta 표시 (verifiedGames ≥ N)
 *
 * silent drift family wave 114 (cycle 1330) — 4 file 6 occurrence (코드 4 +
 * 사용자 가시 string 2) 하드코딩 `10` swap. SMALL_SAMPLE_N (5, 팀/선수 차원
 * 적중률 hedge) 와 별개 — 본 임계는 대시보드 차원 집계 표시 임계.
 */
export const MIN_VERIFIED_GAMES_HEDGE = 10;

/**
 * 통계 신뢰도 최소 표본 수 — 30 = 중심극한정리 실용 임계.
 *
 * 적용 surface:
 *   - AccuracyHeaderCard 누적 추세 표시 조건 (totalVerified ≥ N)
 *   - accuracy/page.tsx 구간별 CI 표시 조건 (bucket.n < N 시 CI 노출)
 *   - ModelVersionHistory 버전별 CI 표시 조건 (v.n < N 시 CI 노출)
 *
 * silent drift family wave 496 (cycle 1862) — 3 file 3 occurrence
 * 하드코딩 `30` swap. MIN_VERIFIED_GAMES_HEDGE (10, 최근 창 hedge) 와 별개
 * — 본 임계는 CLT 기반 전체 표본 신뢰도 임계.
 */
export const STATS_RELIABLE_MIN_N = 30;

/**
 * insights 페이지 ISR revalidate 주기 — silent drift family wave 115
 * (cycle 1332) — apps/moneyball/src/app/insights/page.tsx + insights/[date]/page.tsx
 * `export const revalidate = 86400` magic number + UI 사용자 가시 텍스트
 * "24시간 ISR" / "ISR 24시간" 2 surface 단일 source. 본 상수가 single source.
 * 변경 시 revalidate 값 + UI 텍스트 자동 sync.
 *
 * 적용 surface:
 *   - insights/page.tsx (hub): revalidate = INSIGHTS_ISR_SECONDS + "매일 자동 갱신됩니다 ({INSIGHTS_ISR_HOURS}시간 ISR)"
 *   - insights/[date]/page.tsx (detail): revalidate = INSIGHTS_ISR_SECONDS + "ISR {INSIGHTS_ISR_HOURS}시간으로 갱신됩니다"
 *
 * insights/series/[topic]/page.tsx 의 revalidate=3600 (1시간) 은 별개 — 시리즈 hub
 * 갱신 주기가 다름 (본 상수 적용 X).
 */
export const INSIGHTS_ISR_HOURS = 24;
export const INSIGHTS_ISR_SECONDS = INSIGHTS_ISR_HOURS * 60 * 60;

/**
 * insights/v2-preview 페이지 list limit — silent drift family wave 158 (cycle 1390).
 * 동일 magic number 30 prod 2 files (`const LIMIT = 30` 박제 literal).
 *
 * 적용 surface:
 *   - insights/page.tsx: 최근 insights 시계열 30건 fetch
 *   - v2-preview/page.tsx: v2 시뮬레이션 미리보기 최근 30건 fetch
 *
 * 변경 시 양쪽 자동 sync. 테스트 `insights-routes.test.ts` 의 regex check 도 본 상수
 * 기준 갱신.
 */
export const INSIGHTS_LIMIT = 30;

/**
 * 리더보드 등장 최소 픽 완료 건수 — silent drift family wave 116 (cycle 1333).
 * 동일 숫자 10 user-visible surface (5 TS files) + SQL DB view 8 occurrence (4 migrations).
 *
 * user-visible (10 surface):
 *   - leaderboard/page.tsx: PERIOD_NOTE 3건 + 본문 2건
 *   - guide/page.tsx: "5건 누적" / "픽 5건 이상 완료하면"
 *   - about/page.tsx: FAQ "5건 이상 완료하면"
 *   - LeaderboardClient.tsx: CTA "픽 5개 이상 완료하면"
 *   - LeaderboardTable.tsx: empty state "픽 5개 이상 완료 후"
 *   - MyPicksClient.tsx: CTA "픽 5개 이상 완료하면"
 *
 * SQL DB views (참고, SQL layer 는 TypeScript 상수 직접 참조 불가):
 *   - migrations 024/026/027/032 leaderboard views: HAVING COUNT(*) >= 5
 *   변경 시 SQL views 도 동기 필요 (새 migration CREATE OR REPLACE VIEW).
 */
export const MIN_LEADERBOARD_PICKS = 5;

/**
 * "🔥 N연속" 픽 스트릭 배지 최소 표시 기준 — silent drift family (cycle 2252).
 * 동일 개념(currentStreak/current_streak 기반 fire 배지)이 3곳에서 각각
 * 하드코딩돼 값이 어긋나 있었음: UserVsAIScorecard.tsx(홈, >=2) /
 * LeaderboardTable.tsx(내 순위 배너, >=2) / WeeklyPicksSummary.tsx(/picks
 * 주간 요약, >=3만 유일하게 어긋남 — 같은 유저가 홈에서는 배지를 보고
 * /picks 페이지에서는 못 보는 silent UX inconsistency). 다수(2곳)를 따라
 * 2로 통일.
 */
export const PICKS_STREAK_BADGE_MIN = 2;

/**
 * 선수 리더보드 표시 인원 — silent drift family wave 288 (cycle 1615).
 * 동일 숫자 10 이 players/page.tsx limit 2 surface + OG image 2 surface +
 * twitter image 2 surface + 메타 description 4 surface = 총 10 occurrence.
 *
 * user-visible (players/page.tsx):
 *   - metadata.description '선발 투수 Top 10 (평균 FIP) · 타자 Top 10 (시즌 WAR)'
 *   - openGraph.description '선발 투수 Top 10 (평균 FIP) · 타자 Top 10 (시즌 WAR)'
 *   - twitter.description '선발 투수 Top 10 · 타자 Top 10'
 *   - JSON-LD description '선발 투수 Top 10 (평균 FIP) · 타자 Top 10 (시즌 WAR)'
 * data fetch (players/page.tsx):
 *   - buildPitcherLeaderboard({ limit: 10 })
 *   - buildBatterLeaderboard({ limit: 10 })
 * OG/twitter image tag (opengraph-image.tsx, twitter-image.tsx):
 *   - "Top 10" tag label 각 1 surface
 *   - "... · Top 10" 설명 텍스트 각 1 surface
 */
export const LEADERBOARD_TOP_N = 10;

/**
 * User leaderboard display limit — silent drift family wave 289 (cycle 1616).
 * Hardcoded 50 occurrence 3건:
 *   - lib/leaderboard/server.ts: limit = 50 default
 *   - components/leaderboard/LeaderboardTable.tsx: entries.length >= 50
 *   - components/leaderboard/LeaderboardSortControl.tsx: { length: 50 } CSS order gen ×2
 */
export const USER_LEADERBOARD_DISPLAY_LIMIT = 50;

/**
 * Dashboard 팩터 오답 Top N — silent drift family wave 290 (cycle 1618).
 * Hardcoded 5 occurrence 3건:
 *   - app/dashboard/page.tsx: .limit(5) DB 쿼리
 *   - app/dashboard/page.tsx: "Top 5" UI 텍스트 ×2 (주석 + 본문)
 */
export const DASHBOARD_FACTOR_TOP_N = 5;

/**
 * Analysis 페이지 게임 카드 상위 팩터 표시 수 — silent drift family wave 296 (cycle 1624).
 * Hardcoded 2 occurrence 1건:
 *   - app/analysis/page.tsx: topFactors 배열 .slice(0, 2)
 */
export const ANALYSIS_TOP_FACTORS_LIMIT = 2;

/**
 * Rolling 적중률 윈도우 — silent drift family wave 117 (cycle 1334).
 * 동일 숫자 30(window) + 90(total) user-visible 4 surface + 함수 default 2 occurrence +
 * 주석 2 occurrence + 테스트 3 occurrence.
 *
 * user-visible (accuracy/page.tsx):
 *   - 탭 라벨 '30일 rolling 추세'
 *   - 차트 헤더 '30일 rolling 적중률 추세'
 *   - 차트 부제 '최근 90일, window=30일'
 *   - 차트 설명 '각 날짜의 직전 30일 평균 적중률'
 *
 * 함수 default (lib/accuracy/buildAccuracyData.ts):
 *   - buildRollingAccuracy(rows, windowDays = 30, totalDays = 90)
 *
 * 변경 시 4 surface + 함수 default + RollingAccuracyChart 주석 자동 동기.
 */
export const ROLLING_ACCURACY_WINDOW_DAYS = 30;
export const ROLLING_ACCURACY_TOTAL_DAYS = 90;

/**
 * Standings 페이지 ISR 갱신 주기 — silent drift family wave 118 (cycle 1335).
 * 동일 숫자 1(시간) user-visible 3 surface + revalidate code 1 occurrence.
 *
 * user-visible (standings/page.tsx, 3 surface):
 *   - metadata.description "매시간 자동 업데이트"
 *   - 헤더 부제 "KBO 공식 집계 기준 · 매시간 갱신"
 *   - 풋노트 "출처: KBO 공식 · 1시간마다 갱신"
 *
 * 코드 (1 occurrence):
 *   - export const revalidate = 3600
 *
 * 변경 시 revalidate 값 + UI 3 surface 자동 sync.
 */
export const STANDINGS_ISR_HOURS = 1;
export const STANDINGS_ISR_SECONDS = STANDINGS_ISR_HOURS * 60 * 60;

/**
 * Calendar 페이지 ISR 갱신 주기 — silent drift family wave 119 (cycle 1336).
 * 동일 숫자 1(시간) user-visible 1 surface + revalidate code 1 occurrence.
 *
 * user-visible (calendar/page.tsx, 1 surface):
 *   - 풋노트 "KST 기준 {monthLabel} (자동 갱신 1시간 주기)"
 *
 * 코드 (1 occurrence):
 *   - export const revalidate = 3600
 *
 * 변경 시 revalidate 값 + UI 풋노트 자동 sync.
 */
export const CALENDAR_ISR_HOURS = 1;
export const CALENDAR_ISR_SECONDS = CALENDAR_ISR_HOURS * 60 * 60;

/**
 * Standings OG/Twitter image 영문 갱신 라벨 — silent drift family wave 120 (cycle 1337).
 * 동일 숫자 1(시간) hardcoded English surface 4 occurrence (twitter-image + opengraph-image).
 *
 * user-visible (standings/twitter-image.tsx + standings/opengraph-image.tsx, 4 surface):
 *   - 칩 라벨 "Hourly refresh" (each file 1 = 2 total)
 *   - 풋터 "Updated hourly · {KBO_SEASON_YEAR} KBO" (each file 1 = 2 total)
 *
 * STANDINGS_ISR_HOURS 값 변경 시 영문 라벨 자동 sync. wave 118 family 의 English 차원 closure.
 */
export const STANDINGS_REFRESH_LABEL_EN =
  STANDINGS_ISR_HOURS === 1 ? 'Hourly refresh' : `${STANDINGS_ISR_HOURS}h refresh`;
export const STANDINGS_UPDATE_LABEL_EN =
  STANDINGS_ISR_HOURS === 1 ? 'Updated hourly' : `Updated every ${STANDINGS_ISR_HOURS}h`;

/**
 * v2 shadow monitor 페이지 ISR 갱신 주기 — silent drift family wave 121 (cycle 1338).
 * 동일 숫자 1(시간) code-only silent drift. page.tsx revalidate magic 3600 + test
 * 박제 "3600 = 1시간" 주석. 사용자 가시 시간 literal surface 0.
 *
 * 코드 (1 page + 1 test occurrence):
 *   - page.tsx: export const revalidate = 3600
 *   - __tests__/v2-shadow-monitor-page.test.ts: PAGE_SRC.toMatch(/revalidate = 3600/) + "3600 = 1시간" label
 *
 * 변경 시 revalidate 값 + test matcher 자동 sync.
 */
export const V2_SHADOW_MONITOR_ISR_HOURS = 1;
export const V2_SHADOW_MONITOR_ISR_SECONDS = V2_SHADOW_MONITOR_ISR_HOURS * 60 * 60;

/**
 * RSS feed route ISR + Cache-Control 갱신 주기 — silent drift family wave 122 (cycle 1339).
 * 동일 숫자 1(시간) code-only silent drift. feed/route.ts revalidate magic 3600 (1) +
 * Cache-Control max-age/s-maxage magic 3600 (2) + assertSelectOk 주석 "1시간 이내" (1) +
 * "revalidate=3600" 주석 literal (1). 총 3 code occurrence + 1 comment surface.
 * 사용자 가시 시간 literal surface 0 (RSS reader 표시되지 않음).
 *
 * 코드 (3 occurrence):
 *   - feed/route.ts: export const revalidate = 3600 (line 8)
 *   - feed/route.ts: Cache-Control max-age=3600, s-maxage=3600 (line 206)
 *
 * 변경 시 revalidate + Cache-Control 모두 자동 sync.
 */
export const FEED_ISR_HOURS = 1;
export const FEED_ISR_SECONDS = FEED_ISR_HOURS * 60 * 60;

/**
 * RSS feed 게임 조회 한도 — silent drift family wave 291 (cycle 1619).
 * feed/route.ts getRssGames Supabase 쿼리 .limit(50) 1 occurrence.
 * 피드 항목 수 변경 시 본 상수 1곳만 갱신.
 *
 * 코드 (1 occurrence):
 *   - app/feed/route.ts: .limit(FEED_GAME_LIMIT)
 */
export const FEED_GAME_LIMIT = 50;

/**
 * ads.txt route ISR + Cache-Control 갱신 주기 — silent drift family wave 123 (cycle 1341).
 * 동일 숫자 1(시간) code-only silent drift. ads.txt/route.ts revalidate magic 3600 (1) +
 * Cache-Control max-age=3600, s-maxage=3600 (2) = 총 3 code occurrence.
 * 사용자 가시 시간 literal surface 0 (ads.txt 는 AdSense 크롤러만 read).
 * wave 121 (v2-shadow-monitor) / wave 122 (feed/route.ts) 와 동일 code-only 패턴.
 *
 * 코드 (3 occurrence):
 *   - ads.txt/route.ts: export const revalidate = 3600
 *   - ads.txt/route.ts: Cache-Control max-age=3600, s-maxage=3600
 *
 * 변경 시 revalidate + Cache-Control 모두 자동 sync.
 */
export const ADS_TXT_ISR_HOURS = 1;
export const ADS_TXT_ISR_SECONDS = ADS_TXT_ISR_HOURS * 60 * 60;

/**
 * MLB 페이지 ISR 갱신 주기 — silent drift family wave 124 (cycle 1342).
 * 동일 magic 21600 (6h) code-only silent drift. en/mlb/* + mlb/* 14 page.tsx +
 * sitemap.ts 1 = 총 15 source occurrence (tests 3 file 별도).
 * MLB 경기·통계 갱신 빈도 낮아 6h ISR. wave 120~123 family (STANDINGS/CALENDAR/
 * V2_SHADOW_MONITOR/FEED/ADS_TXT) 와 동일 code-only 패턴.
 *
 * 코드 (14 occurrence — KO/EN MLB 페이지):
 *   - mlb/{standings,team,players,players/[id],factors,postseason,wild-card}/page.tsx
 *   - en/mlb/{standings,team,players,players/[id],factors,postseason,wild-card}/page.tsx
 *
 * sitemap.ts 의 21600 = 별도 semantic (전체 sitemap revalidate) — 본 registry 외.
 */
export const MLB_ISR_HOURS = 6;
export const MLB_ISR_SECONDS = MLB_ISR_HOURS * 60 * 60;

/**
 * MLB live/landing 페이지 ISR 갱신 주기 — silent drift family wave 132 (cycle 1352).
 * 동일 magic 1800 (30분) code-only silent drift. en/mlb + mlb mirror 8 page.tsx 8 occurrence.
 * MLB_ISR (6h, 정적 페이지: standings/players/factors/wild-card/postseason/team hub) 와 별도 —
 * 빠른 갱신 필요한 live/landing 페이지 (landing + team detail + games hub + game detail) 는 30분.
 * 사용자 가시 시간 literal surface 0. wave 121~131 family code-only 패턴 정합.
 *
 * 코드 (8 occurrence — KO/EN MLB live/landing 페이지):
 *   - mlb/page.tsx + en/mlb/page.tsx (landing)
 *   - mlb/team/[code]/page.tsx + en/mlb/team/[code]/page.tsx (team detail)
 *   - mlb/games/[date]/page.tsx + en/mlb/games/[date]/page.tsx (games by date)
 *   - mlb/games/[date]/[slug]/page.tsx + en/mlb/games/[date]/[slug]/page.tsx (game detail)
 */
export const MLB_LIVE_ISR_MINUTES = 30;
export const MLB_LIVE_ISR_SECONDS = MLB_LIVE_ISR_MINUTES * 60;

/**
 * KBO teams 페이지 ISR 갱신 주기 — silent drift family wave 125 (cycle 1344).
 * 동일 magic 1800 (30분) code-only silent drift. teams/[code]/page.tsx +
 * teams/[code]/recent/page.tsx 2 page 2 occurrence. 사용자 가시 시간 literal surface 0.
 * MLB_ISR (6h) / STANDINGS·FEED·ADS_TXT·CALENDAR·V2_SHADOW_MONITOR_ISR (1h) 와
 * 별개 30분 단위. wave 121~124 family code-only 패턴 정합.
 *
 * 코드 (2 occurrence):
 *   - teams/[code]/page.tsx: export const revalidate = 1800
 *   - teams/[code]/recent/page.tsx: export const revalidate = 1800
 *
 * 변경 시 revalidate 값 + 향후 사용자 가시 시간 라벨 자동 sync.
 */
export const TEAMS_ISR_MINUTES = 30;
export const TEAMS_ISR_SECONDS = TEAMS_ISR_MINUTES * 60;

/**
 * Players 리더보드 ISR 갱신 주기 — silent drift family wave 126 (cycle 1345).
 * 동일 magic 1800 (30분) code-only silent drift. players/page.tsx +
 * players/[id]/page.tsx 2 page 2 occurrence. 사용자 가시 시간 literal surface 0.
 * TEAMS_ISR (30분) 와 동일 단위지만 도메인 분리 (선수 리더보드 vs 팀 페이지).
 * wave 121~125 family code-only 패턴 정합.
 *
 * 코드 (2 occurrence):
 *   - players/page.tsx: export const revalidate = 1800
 *   - players/[id]/page.tsx: export const revalidate = 1800
 *
 * 변경 시 revalidate 값 + 향후 사용자 가시 시간 라벨 자동 sync.
 */
export const PLAYERS_ISR_MINUTES = 30;
export const PLAYERS_ISR_SECONDS = PLAYERS_ISR_MINUTES * 60;

/**
 * Lotto archive + methodology 페이지 ISR 갱신 주기 — silent drift family wave 127 (cycle 1346).
 * 동일 magic 86400 (24h) code-only silent drift. lotto/archive/page.tsx +
 * lotto/archive/[date]/page.tsx + lotto/methodology/page.tsx 3 page 3 occurrence.
 * 사용자 가시 시간 literal surface 0. lotto 도메인 일별 정적 페이지 공유 갱신 주기.
 * archive (과거 50조합 로그) + methodology (산출 방식 문서) semantic 다르지만
 * 동일 24h refresh 주기 = 단일 registry. wave 121~126 family code-only 패턴 정합.
 *
 * 코드 (3 occurrence):
 *   - lotto/archive/page.tsx: export const revalidate = 86400
 *   - lotto/archive/[date]/page.tsx: export const revalidate = 86400
 *   - lotto/methodology/page.tsx: export const revalidate = 86400
 *
 * 변경 시 revalidate 값 + 향후 사용자 가시 시간 라벨 자동 sync.
 */
export const LOTTO_ARCHIVE_ISR_HOURS = 24;
export const LOTTO_ARCHIVE_ISR_SECONDS = LOTTO_ARCHIVE_ISR_HOURS * 60 * 60;

/**
 * Accuracy 대시보드 페이지 ISR 갱신 주기 — silent drift family wave 128 (cycle 1347).
 * 동일 magic 3600 (1h) code-only silent drift. accuracy/page.tsx +
 * accuracy/shadow/page.tsx 2 page 2 occurrence. 사용자 가시 시간 literal surface 0.
 * STANDINGS·FEED·ADS_TXT_ISR (1h) 와 동일 단위지만 도메인 분리 (대시보드 적중률 vs 표준).
 * accuracy = production cohort 적중률 / shadow = v2 후보 비교. 동일 1h refresh.
 * wave 121~127 family code-only 패턴 정합.
 *
 * 코드 (2 occurrence):
 *   - accuracy/page.tsx: export const revalidate = 3600
 *   - accuracy/shadow/page.tsx: export const revalidate = 3600
 *
 * 변경 시 revalidate 값 + 향후 사용자 가시 시간 라벨 자동 sync.
 */
export const ACCURACY_ISR_HOURS = 1;
export const ACCURACY_ISR_SECONDS = ACCURACY_ISR_HOURS * 60 * 60;

/**
 * Seasons 페이지 ISR 갱신 주기 — silent drift family wave 129 (cycle 1348).
 * 동일 magic 600 (10분) code-only silent drift. seasons/page.tsx +
 * seasons/[year]/page.tsx 2 page 2 occurrence. 사용자 가시 시간 literal surface 0.
 * 진행 시즌 매일 경기 추가 반영. seasons/[year] 는 path 별 동적 revalidate 불가
 * 라 진행 시즌 기준 10분 통일 (종료 시즌 페이지는 데이터 변동 없어 오버헤드 미미).
 * wave 121~128 family code-only 패턴 정합.
 *
 * 코드 (2 occurrence):
 *   - seasons/page.tsx: export const revalidate = 600
 *   - seasons/[year]/page.tsx: export const revalidate = 600
 *
 * 변경 시 revalidate 값 자동 sync.
 */
export const SEASONS_ISR_MINUTES = 60;
export const SEASONS_ISR_SECONDS = SEASONS_ISR_MINUTES * 60;

/**
 * Predictions 페이지 ISR 갱신 주기 — silent drift family wave 130 (cycle 1349).
 * 동일 magic 300 (5분) code-only silent drift. predictions/page.tsx +
 * predictions/[date]/page.tsx 2 page 2 occurrence. 사용자 가시 시간 literal surface 0.
 * 경기 시작 직후 status (예정→진행→종료) 빠른 반영 위해 5분 통일. wave 121~129
 * family code-only 패턴 정합.
 *
 * 코드 (2 occurrence):
 *   - predictions/page.tsx: export const revalidate = 300
 *   - predictions/[date]/page.tsx: export const revalidate = 300
 *
 * 변경 시 revalidate 값 자동 sync.
 */
export const PREDICTIONS_ISR_MINUTES = 30;
export const PREDICTIONS_ISR_SECONDS = PREDICTIONS_ISR_MINUTES * 60;

/**
 * Dashboard / v2-preview 페이지 ISR 갱신 주기 — silent drift family wave 131 (cycle 1350).
 * 동일 magic 86400 (24h) code-only silent drift. dashboard/page.tsx +
 * v2-preview/page.tsx 2 page 2 occurrence. 사용자 가시 시간 literal surface 0.
 * dashboard = 매일 KST 23:00 verify cron 직후 `/api/revalidate` 자동 트리거 +
 * 24h 안전망. v2-preview = backtest 결과 기반 내부 미리보기, 일 1회 갱신 충분.
 * INSIGHTS·LOTTO_ARCHIVE_ISR (24h) 와 동일 단위지만 도메인 분리 (모델 성능 대시 vs 콘텐츠/추첨).
 * wave 121~130 family code-only 패턴 정합.
 *
 * 코드 (2 occurrence):
 *   - dashboard/page.tsx: export const revalidate = 86400
 *   - v2-preview/page.tsx: export const revalidate = 86400
 *
 * 변경 시 revalidate 값 자동 sync.
 */
export const DASHBOARD_ISR_HOURS = 24;
export const DASHBOARD_ISR_SECONDS = DASHBOARD_ISR_HOURS * 60 * 60;

/**
 * Reviews 도메인 페이지 ISR 갱신 주기 — silent drift family wave 133 (cycle 1355).
 * reviews 도메인 4 page 3 tier code-only silent drift. 사용자 가시 시간 literal surface 0.
 * - REVIEWS_INDEX (10분): reviews/page.tsx — 전체 hub listing, 새 verified prediction
 *   유입 시 빠른 반영 필요 (PREDICTIONS_ISR 5분 의 2배 safe margin)
 * - REVIEWS_WEEKLY (30분): reviews/weekly/[week] + reviews/misses — 주간 cycle
 *   aligned 컨텐츠 (week range + 빗나간 highlight), TEAMS/PLAYERS/MLB_LIVE_ISR 와
 *   동일 30분 단위. misses = "주간 회고: 크게 빗나간 예측" 으로 weekly-aligned semantic
 * - REVIEWS_MONTHLY (1h): reviews/monthly/[month] — 월간 cycle aligned, ACCURACY/
 *   FEED/STANDINGS_ISR (1h) 와 동일 hourly 단위
 * wave 121~132 family code-only 패턴 정합.
 *
 * 코드 (4 occurrence, 3 tier):
 *   - reviews/page.tsx: revalidate magic 600 → REVIEWS_INDEX_ISR_SECONDS
 *   - reviews/misses/page.tsx: revalidate magic 1800 → REVIEWS_WEEKLY_ISR_SECONDS
 *   - reviews/weekly/[week]/page.tsx: revalidate magic 1800 → REVIEWS_WEEKLY_ISR_SECONDS
 *   - reviews/monthly/[month]/page.tsx: revalidate magic 3600 → REVIEWS_MONTHLY_ISR_SECONDS
 *
 * 변경 시 revalidate 값 자동 sync.
 */
export const REVIEWS_INDEX_ISR_MINUTES = 60;
export const REVIEWS_INDEX_ISR_SECONDS = REVIEWS_INDEX_ISR_MINUTES * 60;
export const REVIEWS_WEEKLY_ISR_MINUTES = 30;
export const REVIEWS_WEEKLY_ISR_SECONDS = REVIEWS_WEEKLY_ISR_MINUTES * 60;
export const REVIEWS_MONTHLY_ISR_HOURS = 1;
export const REVIEWS_MONTHLY_ISR_SECONDS = REVIEWS_MONTHLY_ISR_HOURS * 60 * 60;

/**
 * Reviews 페이지 verified prediction 조회 한도 — silent drift family wave 291 (cycle 1619).
 * reviews/page.tsx getVerifiedPredictions Supabase 쿼리 .limit(100) 1 occurrence.
 * 조회 한도 변경 시 본 상수 1곳만 갱신.
 *
 * 코드 (1 occurrence):
 *   - app/reviews/page.tsx: .limit(REVIEWS_RECENT_LIMIT)
 */
export const REVIEWS_RECENT_LIMIT = 100;

/**
 * Reviews 허브 내비게이션 최근 주/월 표시 수 — silent drift family wave 591 (cycle 1969).
 * reviews/page.tsx 허브 내비게이션 바 표시 수:
 *   - app/reviews/page.tsx: getRecentWeeks(4) → REVIEWS_HUB_RECENT_WEEKS
 *   - app/reviews/page.tsx: getRecentMonths(3) → REVIEWS_HUB_RECENT_MONTHS
 * 변경 시 허브 내비게이션 주/월 링크 수 자동 sync.
 * (weekly/monthly 리뷰 상세 페이지 자체 nav 는 별도 목적 — WEEKLY_REVIEW_NAV_LOOKBACK_WEEKS /
 * MONTHLY_REVIEW_NAV_LOOKBACK_MONTHS 참조. 본 상수와 우연히 값이 같아도 재사용 금지.)
 */
export const REVIEWS_HUB_RECENT_WEEKS = 4;
export const REVIEWS_HUB_RECENT_MONTHS = 3;

/**
 * 주간 리뷰 상세 페이지 관련 주 내비게이션 조회 폭 — silent drift family wave 595 (cycle 1973).
 * app/reviews/weekly/[week]/page.tsx 가 "현재 주 제외 최근 3주" 링크를 보여주려면
 * 최소 4주(현재+3)를 조회해야 함. REVIEWS_HUB_RECENT_WEEKS(4)와 값이 우연히 같아 그대로
 * 재사용되어 왔으나(wave-591), 둘은 다른 목적 — 허브 nav 표시 수를 바꾸면 이 상세 페이지
 * nav 가 최소 요구치(4) 아래로 떨어져 3주 미만 표시되는 silent 하위 발생 가능. wave-593
 * (MONTHLY_REVIEW_NAV_LOOKBACK_MONTHS) 와 동일 family — 값이 우연히 REVIEWS_HUB_RECENT_MONTHS(3)와
 * 달랐던 monthly 는 이미 분리됐으나, 값이 우연히 같았던(4=4) weekly 는 미분리 상태로 남아있었음.
 *
 * 코드 (1 occurrence):
 *   - app/reviews/weekly/[week]/page.tsx: getRecentWeeks(WEEKLY_REVIEW_NAV_LOOKBACK_WEEKS).slice(-3)
 */
export const WEEKLY_REVIEW_NAV_LOOKBACK_WEEKS = 4;

/**
 * 월간 리뷰 상세 페이지 관련 월 내비게이션 조회 폭 — silent drift family wave 593 (cycle 1971).
 * app/reviews/monthly/[month]/page.tsx 가 "현재 월 제외 최근 4개월" 링크를 보여주려면
 * 최소 5개월(현재+4)을 조회해야 함. REVIEWS_HUB_RECENT_MONTHS(3)는 이 용도에 부족해
 * 재사용 불가 — 별도 상수로 분리 (두 상수를 같은 값으로 착각해 동기화하는 실수 방지).
 *
 * 코드 (1 occurrence):
 *   - app/reviews/monthly/[month]/page.tsx: getRecentMonths(MONTHLY_REVIEW_NAV_LOOKBACK_MONTHS).slice(-4)
 */
export const MONTHLY_REVIEW_NAV_LOOKBACK_MONTHS = 6;

/**
 * 크게 빗나간 예측 (misses) 표시 한도 — silent drift family wave 296 (cycle 1624).
 * Hardcoded 10 occurrence 3건:
 *   - app/reviews/misses/page.tsx: buildMissReport({ limit: 10 })
 *   - app/reviews/misses/page.tsx: JSON-LD headline "Top 10"
 *   - app/reviews/misses/page.tsx: ShareButtons title "Top 10"
 * 한도 변경 시 headline/share title 자동 동기 (template literal 참조).
 */
export const MISS_REPORT_LIMIT = 10;

/**
 * Analysis 도메인 페이지 ISR 갱신 주기 — silent drift family wave 134 (cycle 1356).
 * analysis 도메인 2 page 2 tier code-only silent drift. 사용자 가시 시간 literal surface 0.
 * - ANALYSIS_INDEX (1h): analysis/page.tsx — 오늘 전체 예측 hub + 빅매치 + 이번 주
 *   listing. ACCURACY/FEED/STANDINGS_ISR (1h) 와 동일 hourly 단위. 매일 KBO_PREDICT_DAILY_TIME_KST
 *   갱신 후 hour 단위 refresh
 * - ANALYSIS_GAME (10분): analysis/game/[id]/page.tsx — 단일 경기 detail (agent
 *   debate + factor waterfall + postview). predictions verified 직후 빠른 surface
 *   필요 (PREDICTIONS_ISR 5분 의 2배 safe margin, REVIEWS_INDEX_ISR 와 동일)
 * wave 121~133 family code-only 패턴 정합.
 *
 * 코드 (2 occurrence, 2 tier):
 *   - analysis/page.tsx: revalidate magic 3600 → ANALYSIS_INDEX_ISR_SECONDS
 *   - analysis/game/[id]/page.tsx: revalidate magic 600 → ANALYSIS_GAME_ISR_SECONDS
 *
 * 변경 시 revalidate 값 자동 sync.
 */
export const ANALYSIS_INDEX_ISR_HOURS = 1;
export const ANALYSIS_INDEX_ISR_SECONDS = ANALYSIS_INDEX_ISR_HOURS * 60 * 60;
export const ANALYSIS_GAME_ISR_MINUTES = 10;
export const ANALYSIS_GAME_ISR_SECONDS = ANALYSIS_GAME_ISR_MINUTES * 60;

/**
 * Matchup / Insights series / Lotto root / Home / Sitemap 페이지 ISR 갱신 주기 —
 * silent drift family wave 135 (cycle 1357). 5 occurrence 5 tier (3 surface 1h +
 * 1 surface 10min + 1 surface 6h) code-only silent drift bundle. 사용자 가시 시간
 * literal surface 0. wave 121~134 family 정합.
 * - MATCHUP (1h): matchup/[teamA]/[teamB]/page.tsx — 팀 vs 팀 매치업 프로필.
 *   ACCURACY/FEED/STANDINGS/ANALYSIS_INDEX 동일 hourly 단위
 * - INSIGHTS_SERIES (1h): insights/series/[topic]/page.tsx — 시리즈 topic
 *   hub. force-static + dynamicParams=false. hour 단위 refresh
 * - LOTTO_ROOT (1h): lotto/page.tsx — 최신 lotto picks landing. force-static.
 *   archive 24h 보다 짧은 hourly (root = 최신 회차 picks 변경 빈도 ↑)
 * - HOME (10min): page.tsx — root home hub. PREDICTIONS_ISR 5분 보다 2x safe
 *   margin (predictions live update 후 home aggregation refresh)
 * - SITEMAP (6h): sitemap.ts — Google Search Console crawl 대응 6h ISR.
 *   anon Supabase client (cookie-free) 로 static prerender 강제. MLB_ISR 와
 *   동일 6h 단위
 * wave 121~134 family code-only 패턴 정합.
 *
 * 코드 (5 occurrence, 5 tier):
 *   - matchup/[teamA]/[teamB]/page.tsx: revalidate magic 3600 → MATCHUP_ISR_SECONDS
 *   - insights/series/[topic]/page.tsx: revalidate magic 3600 → INSIGHTS_SERIES_ISR_SECONDS
 *   - lotto/page.tsx: revalidate magic 3600 → LOTTO_ISR_SECONDS
 *   - page.tsx (root home): revalidate magic 600 → HOME_ISR_SECONDS
 *   - sitemap.ts: revalidate magic 21600 → SITEMAP_ISR_SECONDS
 *
 * 변경 시 revalidate 값 자동 sync.
 */
export const MATCHUP_ISR_HOURS = 1;
export const MATCHUP_ISR_SECONDS = MATCHUP_ISR_HOURS * 60 * 60;
export const INSIGHTS_SERIES_ISR_HOURS = 1;
export const INSIGHTS_SERIES_ISR_SECONDS = INSIGHTS_SERIES_ISR_HOURS * 60 * 60;
export const LOTTO_ISR_HOURS = 1;
export const LOTTO_ISR_SECONDS = LOTTO_ISR_HOURS * 60 * 60;

/**
 * Lotto pick count — primary pickMd 생성 세트 수.
 * 2026-06-29 사용자 결정: 50 → 500 (10x 확장).
 * 2026-07-31 사용자 결정: 500 → 1000 (2x 확장, 통계 학습 surface 확대).
 * 추천 상위 카운트 = LOTTO_TOP_PICK_COUNT (10세트).
 */
export const LOTTO_PICK_COUNT = 1000;
export const LOTTO_TOP_PICK_COUNT = 10;

/**
 * Lotto 회피 규칙 갯수 — 사용자 가시 metadata / OG / methodology / archive
 * 하드코딩 "256" 리터럴 단일 source (silent drift family wave 262 / cycle 1569).
 * 실제 규칙 배열 = `scripts/lotto.ts` RULES.length (Node CLI runtime).
 * 데이터 반영 = `apps/moneyball/data/lotto-data.json` `rules_total` 필드.
 * lotto chain saturation 후 신규 rule 추가 시 3곳 동시 bump 의무:
 *   1. scripts/lotto.ts RULES 배열
 *   2. data/lotto-data.json rules_total (script 재실행으로 자동 갱신)
 *   3. LOTTO_RULE_COUNT (본 상수)
 */
export const LOTTO_RULE_COUNT = 256;
export const HOME_ISR_MINUTES = 30;
export const HOME_ISR_SECONDS = HOME_ISR_MINUTES * 60;
export const SITEMAP_ISR_HOURS = 6;
export const SITEMAP_ISR_SECONDS = SITEMAP_ISR_HOURS * 60 * 60;

/**
 * Leaderboard / Search 페이지 ISR — silent drift family wave 136 (cycle 1358).
 * 2 occurrence 2 tier code-only silent drift bundle. wave 121~135 family 정합.
 * - LEADERBOARD (30s): leaderboard/page.tsx — 픽 리더보드. 사용자 픽 결과 반영
 *   짧은 ISR. 30초 = sub-minute tier (PREDICTIONS 5min 보다 더 빠른 refresh)
 * - SEARCH (0s): search/page.tsx — 동적 search (query params). revalidate=0
 *   = no caching. registry 상수로 의미 박제 (dynamic 의도 명시)
 *
 * 코드 (2 occurrence, 2 tier):
 *   - leaderboard/page.tsx: revalidate magic 30 → LEADERBOARD_ISR_SECONDS
 *   - search/page.tsx: revalidate magic 0 → SEARCH_ISR_SECONDS
 *
 * 변경 시 revalidate 값 자동 sync.
 */
export const LEADERBOARD_ISR_SECONDS = 30;
export const SEARCH_ISR_SECONDS = 0;

/**
 * 외부 API fetch 단의 revalidate (upstream HTTP cache TTL) — silent drift family
 * wave 137 (cycle 1359). page-level ISR 과 별도 카테고리. `next: { revalidate: N }`
 * fetch option 의 inline magic 통합.
 *
 * 3 occurrence, 3 file, 3 tier:
 *   - weather.ts: Open-Meteo 날씨 fetch revalidate magic 1800 (30분)
 *       → WEATHER_FETCH_REVALIDATE_SECONDS
 *   - api/kbo-scores/route.ts: Naver KBO 실시간 스코어 fetch revalidate magic 30
 *       → KBO_SCORES_FETCH_REVALIDATE_SECONDS (sub-minute tier — live game)
 *   - kbo-data/scrapers/kbo-official.ts: KBO 공식 스크래퍼 fetch revalidate magic 3600
 *       → KBO_OFFICIAL_FETCH_REVALIDATE_SECONDS (1시간 tier)
 *
 * 변경 시 fetch revalidate 자동 sync. wave 121~136 family 의 page-level ISR
 * 통합과 같은 silent drift pattern (literal value vs constant name 의미 박제).
 */
export const WEATHER_FETCH_REVALIDATE_SECONDS = 1800;
export const KBO_SCORES_FETCH_REVALIDATE_SECONDS = 30;
export const KBO_OFFICIAL_FETCH_REVALIDATE_SECONDS = 3600;

/**
 * Clipboard copy 성공 후 "복사됨" 라벨 reset 까지 시간 — silent drift family wave 138
 * (cycle 1360). 사용자 UX clipboard 복사 confirmation timing.
 *
 * 2 occurrence (2 component, 동일 UX intent — 복사 직후 ~2초 표시 후 자연 reset):
 *   - components/picks/SharePicksButton.tsx: setTimeout(() => setCopied(false), 2000)
 *   - components/share/ShareButtons.tsx: setTimeout(() => setCopied(false), 2000)
 *
 * 변경 시 두 share component 의 copy feedback timing 자동 sync.
 * wave 121~137 family (page-level ISR / fetch revalidate) 와 별도 카테고리
 * (client-side UX timing) — 같은 silent drift pattern (literal value vs constant name).
 */
export const COPY_FEEDBACK_RESET_MS = 2000;

/**
 * Supabase REST API .range() 페이지네이션 batch size — silent drift family wave 139
 * (cycle 1361). Supabase 기본 1000 row cap 회피 시 사용하는 batch 크기.
 *
 * 6 occurrence (5 file, 동일 intent — supabase REST API pagination chunk):
 *   - packages/kbo-data/src/pipeline/backfill-records.ts: loadDecidedGames (games)
 *   - packages/kbo-data/src/backtest/loader.ts: loadDecidedGames (games)
 *   - packages/kbo-data/src/backtest/loader.ts: loadGameRecords (game_records)
 *   - apps/moneyball/src/app/debug/model-comparison/page.tsx: loadRows (predictions)
 *   - apps/moneyball/src/app/debug/factor-correlation/page.tsx: 시즌 games 로드
 *   - apps/moneyball/src/lib/seasons/buildSeasonSummary.ts: 시즌 games 로드
 *
 * 변경 시 6 pagination loop 자동 sync. wave 121~138 family (page-level ISR /
 * fetch revalidate / clipboard UX timing) 와 별도 카테고리 (DB pagination batch
 * size) — 같은 silent drift pattern (literal value vs constant name 의미 박제).
 */
export const SUPABASE_PAGE_SIZE = 1000;

/**
 * KBO 공식/날씨 archive API 백필 시 polite delay (ms) — silent drift family wave 142
 * (cycle 1365). 외부 API 과속 회피용 throttle. 3 backfill pipeline 모두 동일 250ms.
 *
 * 3 occurrence (3 file, 동일 intent — backfill loop 안 외부 API 호출 간 polite gap):
 *   - packages/kbo-data/src/pipeline/backfill-sp.ts: 선발투수 백필 (KBO 공식)
 *   - packages/kbo-data/src/pipeline/backfill-season.ts: 시즌 일정 백필 (KBO 공식)
 *   - packages/kbo-data/src/pipeline/backfill-weather.ts: 구장 날씨 백필 (OpenMeteo archive)
 *
 * 변경 시 3 backfill loop 자동 sync. wave 121~141 family (page-level ISR /
 * fetch revalidate / clipboard UX timing / Supabase pagination / brand gradient hex)
 * 와 별도 카테고리 (외부 API throttle delay) — 같은 silent drift pattern
 * (literal value vs constant name 의미 박제).
 */
export const BACKFILL_POLITE_DELAY_MS = 250;

/**
 * Scraper rate-limit polite delay (ms) — silent drift family wave 147 (cycle 1376).
 * 외부 source HTTP 호출 간 throttle. 6 scraper 모두 동일 intent (rate-limit politeness)
 * 였으나 3 다른 const 이름 (DELAY_MS / RATE_LIMIT_DELAY_MS / RATE_LIMIT_MS) +
 * 1 다른 값 (fangraphs KBO 3000ms) silent drift.
 *
 * 6 occurrence (6 file, 동일 카테고리 — 외부 source 호출 throttle):
 *   - packages/kbo-data/src/scrapers/kbo-official.ts: 2000ms (KBO 공식 schedule/result)
 *   - packages/kbo-data/src/scrapers/fancy-stats.ts: 2000ms (KBO Fancy Stats)
 *   - packages/kbo-data/src/scrapers/statsapi-mlb.ts: 2000ms (MLB StatsAPI, retry backoff base)
 *   - packages/kbo-data/src/scrapers/baseball-savant.ts: 2000ms (Baseball Savant)
 *   - packages/kbo-data/src/scrapers/fangraphs-mlb.ts: 2000ms (FanGraphs MLB)
 *   - packages/kbo-data/src/scrapers/fangraphs.ts: 3000ms (FanGraphs KBO, 1.5x 예의)
 *
 * 변경 시 6 scraper sync. wave 142 (BACKFILL_POLITE_DELAY_MS 250ms) 와 별도 카테고리
 * (백필 loop 안 delay vs 단발 호출 rate-limit) — 같은 silent drift pattern
 * (literal value vs constant name 의미 박제).
 */
export const SCRAPER_RATE_LIMIT_DEFAULT_MS = 2000;
export const SCRAPER_RATE_LIMIT_FANGRAPHS_KBO_MS = 3000;

/**
 * LLM backend retry exponential backoff schedule (ms) — silent drift family wave 148
 * (cycle 1377). 일반 5xx / 429 / 네트워크 에러 재시도 시 attempt index 별 backoff.
 *
 * 2 occurrence (2 LLM backend module, 동일 intent — 일반 retry exponential backoff):
 *   - packages/kbo-data/src/agents/llm.ts: Claude (Anthropic) backend
 *   - packages/kbo-data/src/agents/llm-deepseek.ts: DeepSeek backend
 *
 * Array length + 1 (=4) 이 각 backend 의 MAX_ATTEMPTS 도출 — derived `.length + 1`
 * 패턴 (cycle 2653 fix: 기존 `.length`(=3) 는 마지막 backoff 2000ms 가 실제 sleep 에
 * 한 번도 쓰이지 못하고 3번째 시도에서 즉시 실패 — cycle 2634 에서 529 경로에 먼저
 * 발견·수정된 동일 off-by-one 패턴이 일반 경로에도 있었음).
 * 529 Overloaded 특수 backoff (OVERLOADED_BACKOFF_MS) 는 llm.ts 안 local 유지
 * (Anthropic 전용 capacity 한계). wave 147 (SCRAPER_RATE_LIMIT_*) 와 별도 카테고리
 * (LLM API retry vs 일반 scraper rate-limit) — 같은 silent drift pattern
 * (literal array vs constant name 의미 박제).
 */
export const LLM_RETRY_BACKOFF_MS = [500, 1000, 2000] as const;

/**
 * LLM 호출 temperature — silent drift family wave 150 (cycle 1379).
 * llm-deepseek.ts + llm-ollama.ts 2 backend 동일 조건식 중복:
 *   `options.model === 'sonnet' ? 0.3 : 0.5`
 *
 * 2 occurrence (2 alternative LLM backend, 동일 intent — 역할별 temperature):
 *   - packages/kbo-data/src/agents/llm-deepseek.ts: DeepSeek backend
 *   - packages/kbo-data/src/agents/llm-ollama.ts: Ollama backend
 *
 * 주 Anthropic 백엔드 (llm.ts) 는 temperature 파라미터 미사용 (API default).
 * JUDGE('sonnet' 역할) = 낮은 temperature (일관성 — 심판·factor-attribution).
 * TEAM('haiku' 역할) = 높은 temperature (창의성 — team-agent·calibration·postview).
 * wave 148 (LLM_RETRY_BACKOFF_MS 2 backend) 와 동일 카테고리 (LLM 파라미터 drift)
 * — 같은 silent drift pattern (conditional literal vs constant name 의미 박제).
 */
export const LLM_TEMPERATURE_JUDGE = 0.3;
export const LLM_TEMPERATURE_TEAM = 0.5;

/**
 * LLM 에이전트 별 maxTokens 예산 — silent drift family wave 151 (cycle 1380).
 * 4 agent file 에 산재한 5 magic literal → agent 별 const 이름 박제.
 *
 * 5 occurrence:
 *   - agents/judge-agent.ts: 1500 (sonnet, 심판 판정 + factor-attribution 회고)
 *   - agents/postview.ts (team): 600 (haiku, 팀 패배/승리 회고 단문)
 *   - agents/postview.ts (judge): 1200 (sonnet, factor-level attribution 회고)
 *   - agents/team-agent.ts: 800 (haiku, 팀 분석 예측 reasoning)
 *   - agents/calibration-agent.ts: 500 (haiku, 편향 보정 힌트 단문)
 *
 * 상위 카테고리: wave 148 (LLM_RETRY_BACKOFF_MS) + wave 150 (LLM_TEMPERATURE_*).
 * 동일 silent drift pattern (LLM 파라미터 literal → const name 의미 박제).
 */
export const LLM_MAX_TOKENS_JUDGE = 1500;
export const LLM_MAX_TOKENS_POSTVIEW_TEAM = 600;
export const LLM_MAX_TOKENS_POSTVIEW_JUDGE = 1200;
export const LLM_MAX_TOKENS_TEAM = 800;
export const LLM_MAX_TOKENS_CALIBRATION = 500;

/**
 * Lotto scraper fetch timeout schedule (ms) — silent drift family wave 149 (cycle 1378).
 * scripts/lotto.ts 안 4 fetch site 의 AbortSignal.timeout 매직 리터럴 박제 분산.
 * 동일 파일 안 sibling function 간 silent drift (한쪽 tune 시 다른쪽 stale 위험).
 *
 * 4 occurrence (scripts/lotto.ts, source 별 intent 다름):
 *   - fetchFromCSV (line 57): GitHub raw CSV 대용량 다운로드 → 15s
 *   - fetchRoundFromAPI (line 80): dhlottery 단일 회차 JSON API → 8s
 *   - fetchFromLottolyzer (line 98): lottolyzer 페이지 HTML 스크랩 → 15s
 *   - getLatestRound (line 127): lottolyzer 최신 회차 단행 HTML → 10s
 *
 * 4 source 모두 intent 다름 (CSV / API / scrape / latest) 이지만 timeout 값 일부
 * 중복 (15s 2회). 명시적 const 박제로 향후 source 별 timeout tune 시 silent drift 차단.
 * wave 148 (LLM_RETRY_BACKOFF_MS) 와 별도 카테고리 (LLM retry schedule vs HTTP fetch timeout)
 * — 같은 silent drift pattern (literal value vs constant name 의미 박제).
 */
export const LOTTO_FETCH_TIMEOUT_CSV_MS = 15_000;
export const LOTTO_FETCH_TIMEOUT_DHLOTTERY_MS = 8_000;
export const LOTTO_FETCH_TIMEOUT_LOTTOLYZER_MS = 15_000;
export const LOTTO_FETCH_TIMEOUT_LOTTOLYZER_LATEST_MS = 10_000;

/**
 * Naver Sports API 경기 스케줄/기록 엔드포인트 base URL — silent drift family wave 152.
 *
 * 3 scraper 동일 URL 3개 로컬 이름 duplication (cycle 1381):
 *   - naver-record.ts   RECORD_BASE (line 18)
 *   - naver-schedule.ts NAVER_API   (line 26)
 *   - umpire.ts         RECORD_BASE (line 22)
 *
 * API 엔드포인트 변경 시 3 파일 각개 수정 필요 → 단일 source 박제.
 * wave 149 (LOTTO_FETCH_TIMEOUT_*) 와 별도 카테고리 (HTTP timeout vs URL endpoint).
 */
export const NAVER_SPORTS_API_BASE = 'https://api-gw.sports.naver.com/schedule/games';

/**
 * User-Agent 문자열 registry — silent drift family wave 154 (cycle 1386).
 *
 * 5 file UA 드리프트:
 *   - apps/moneyball/src/app/api/kbo-scores/route.ts  (Mozilla truncated)
 *   - packages/kbo-data/src/scrapers/naver-record.ts  (Mozilla truncated)
 *   - packages/kbo-data/src/scrapers/umpire.ts        (Mozilla full Chrome/120 — local NAVER_USER_AGENT)
 *   - packages/kbo-data/src/backtest/elo-history.ts   (MoneyBall/1.0 KBO Backtest)
 *   - packages/kbo-data/src/backtest/wayback-team-stats.ts (MoneyBall/1.0 KBO Backtest)
 *
 * Naver 모바일 API 봇 차단 회피용 = NAVER_BROWSER_USER_AGENT 통합 (3 file).
 * Wayback / Fancy Stats 백테스트 = MONEYBALL_BACKTEST_USER_AGENT 통합 (2 file).
 * KBO_USER_AGENT (kbo-data/types.ts) 는 도메인 분리 (자체 식별) 로 별개 유지.
 * wave 152 (NAVER_SPORTS_API_BASE) 와 같은 Naver 카테고리지만 다른 차원
 * (URL endpoint vs HTTP header). UA 통일 시 향후 차단 회피 차원 일괄 대응 가능.
 */
export const NAVER_BROWSER_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
export const MONEYBALL_BACKTEST_USER_AGENT = 'MoneyBall/1.0 (KBO Backtest)';

export type WinnerConfidenceTier = 'confident' | 'lean' | 'tossup';

/** homeWinProb → 예측 승자 적중 확률. null-safe. */
export function winnerProbOf(homeWinProb: number | null | undefined): number {
  if (homeWinProb == null) return 0.5;
  return Math.max(homeWinProb, 1 - homeWinProb);
}

/**
 * DB confidence (0~1) → winner probability (0.5~1).
 * confidence=0 → 50% (중립), confidence=1 → 100% (확실).
 * homeWinProb 부재 시 fallback. 7 callsites — wave-310 single source.
 */
export function confToWinProb(confidence: number): number {
  return 0.5 + confidence / 2;
}

/** homeWinProb → 3단계 tier. null 은 tossup 으로 간주. */
export function classifyWinnerProb(
  homeWinProb: number | null | undefined,
): WinnerConfidenceTier {
  const wp = winnerProbOf(homeWinProb);
  if (wp >= WINNER_PROB_CONFIDENT) return 'confident';
  if (wp >= WINNER_PROB_LEAN) return 'lean';
  return 'tossup';
}

/** tier → 한글 라벨 (사용자 노출, Telegram + UI 공통). */
export const WINNER_TIER_LABEL: Record<WinnerConfidenceTier, string> = {
  confident: '적중',
  lean: '유력',
  tossup: '반반',
};

/**
 * tier → 이모지 (고정, tier 당 1개).
 *   적중 🔥 / 유력 📈 / 반반 🤔
 *
 * 과거 pool 랜덤이었으나 같은 경기 재발송 시 이모지가 달라지는
 * 혼동이 있어 2026-04-24 고정화. 배열 형태는 pickTierEmoji API 호환성 유지.
 */
export const WINNER_TIER_EMOJI_POOL: Record<WinnerConfidenceTier, readonly string[]> = {
  confident: ['🔥'],
  lean: ['📈'],
  tossup: ['🤔'],
};

/** tier → 이모지 1개. 고정 pool 이라 결정론적. */
export function pickTierEmoji(tier: WinnerConfidenceTier): string {
  const pool = WINNER_TIER_EMOJI_POOL[tier];
  return pool[0] ?? '';
}

/**
 * 신뢰도 % → Tailwind 색상 클래스.
 * WINNER_PROB_CONFIDENT_PCT / WINNER_PROB_LEAN_PCT 임계 단일 source.
 *
 * silent drift family wave 492 (cycle 1858) — getConfidenceColor + getConfidenceTierLabel
 * magic `65` / `55` hardcoded swap → 상수 참조.
 */
export function getConfidenceColor(pct: number): string {
  if (pct >= WINNER_PROB_CONFIDENT_PCT) return 'text-green-600';
  if (pct >= WINNER_PROB_LEAN_PCT) return 'text-yellow-600';
  return 'text-gray-600';
}

/**
 * 신뢰도 % → 사용자 가시 티어 라벨 (wave-491, cycle 1856).
 *   강한 예측 (≥ WINNER_PROB_CONFIDENT_PCT) / 보통 (LEAN~CONFIDENT) / 박빙 (< LEAN)
 * WINNER_PROB_CONFIDENT_PCT / WINNER_PROB_LEAN_PCT 와 동일 임계 사용.
 *
 * silent drift family wave 492 (cycle 1858) — magic `65` / `55` → 상수 참조.
 */
export function getConfidenceTierLabel(pct: number): string {
  if (pct >= WINNER_PROB_CONFIDENT_PCT) return '강한 예측';
  if (pct >= WINNER_PROB_LEAN_PCT) return '보통';
  return '박빙';
}

/**
 * 적중률 % → Tailwind 텍스트 색상 클래스 (green / yellow / red 3단계).
 * ACCURACY_GREAT_PCT(65) 이상 = green / ACCURACY_OK_PCT(55) 이상 = yellow / 이하 = red.
 *
 * silent drift family wave 498 (cycle 1865) — `65` / `55` 인라인 → ACCURACY_GREAT_PCT / ACCURACY_OK_PCT 상수 참조.
 */
export function getAccuracyColor(pct: number): string {
  if (pct >= ACCURACY_GREAT_PCT) return 'text-green-600';
  if (pct >= ACCURACY_OK_PCT) return 'text-yellow-600';
  return 'text-red-600';
}

// 시간 단위 상수 단일 source — silent drift family wave 145 (KST/DAY/WEEK) + wave 146 (HOUR) 통합.
// KST_OFFSET_MS = UTC → KST 변환 오프셋 (9시간 ms).
// HOUR_MS / DAY_MS / WEEK_MS = 시/일/주 단위 ms 산술 helper.
// 사용 예: new Date(now + KST_OFFSET_MS) / Date.now() - 30 * DAY_MS / elapsed / HOUR_MS
export const HOUR_MS = 60 * 60 * 1000;
export const KST_OFFSET_MS = 9 * HOUR_MS;
export const DAY_MS = 24 * HOUR_MS;
export const WEEK_MS = 7 * DAY_MS;

// KST 기준 YYYY-MM-DD 문자열 생성
export function toKSTDateString(date: Date = new Date()): string {
  const kst = new Date(date.getTime() + KST_OFFSET_MS);
  const year = kst.getUTCFullYear();
  const month = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const day = String(kst.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// KST 기준 daysAgo 만큼 과거 일자 YYYY-MM-DD 문자열 (silent drift family wave 143 — not-found 페이지 3 file 중복 통합)
export function kstDateOffset(daysAgo: number): string {
  const now = new Date();
  now.setUTCDate(now.getUTCDate() - daysAgo);
  return toKSTDateString(now);
}

// KST 기준 한국어 날짜 표시 (예: 2026년 04월 14일)
export function toKSTDisplayString(date: Date = new Date()): string {
  const kst = new Date(date.getTime() + KST_OFFSET_MS);
  const year = kst.getUTCFullYear();
  const month = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const day = String(kst.getUTCDate()).padStart(2, '0');
  return `${year}년 ${month}월 ${day}일`;
}

// KST 기준 이번 주 월요일~일요일 ISO date string range (cycle 457 통합 — picks/leaderboard silent drift family).
// buildPicksStats.getKSTWeekRange + leaderboard/server.fetchAiBaseline weekly KST monday calc 단일 source.
export function getKSTWeekRange(now: Date = new Date()): { start: string; end: string } {
  const kstMs = now.getTime() + KST_OFFSET_MS;
  const monMs = kstMs - ((new Date(kstMs).getUTCDay() + 6) % 7) * DAY_MS;
  const sunMs = monMs + 6 * DAY_MS;
  return {
    start: new Date(monMs).toISOString().slice(0, 10),
    end: new Date(sunMs).toISOString().slice(0, 10),
  };
}

// KST 기준 이번 주 월요일 00:00 의 UTC ISO timestamp. Supabase `.gte(verified_at, ...)` SQL 필터용.
export function getKSTMondayUtcIso(now: Date = new Date()): string {
  const kst = new Date(now.getTime() + KST_OFFSET_MS);
  const dow = kst.getUTCDay();
  const mondayOffset = dow === 0 ? 6 : dow - 1;
  const monday = new Date(kst);
  monday.setUTCDate(monday.getUTCDate() - mondayOffset);
  monday.setUTCHours(0, 0, 0, 0);
  return new Date(monday.getTime() - KST_OFFSET_MS).toISOString();
}

// KST 기준 이번 달 1일 00:00 의 UTC ISO timestamp. Supabase `.gte(verified_at, ...)` SQL 필터용.
// cycle 1021 c10: leaderboard monthly 모드 신규. monthly view (migration 032) 와 동일 경계.
export function getKSTMonthStartUtcIso(now: Date = new Date()): string {
  const kst = new Date(now.getTime() + KST_OFFSET_MS);
  const monthStart = new Date(kst);
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  return new Date(monthStart.getTime() - KST_OFFSET_MS).toISOString();
}

/**
 * M-D Factor anomaly detection (cycle 1013).
 *
 * 단일 factor 시계열 안 z-score>FACTOR_ANOMALY_Z_THRESHOLD outlier 추출.
 * shadow factor (park_weather / umpire_sz) 도입 후 분포 collapse / 결측 spike 사전 감지.
 *
 * Sentry-free (pure) — packages/shared 안 박제 이유:
 *   apps/moneyball vitest 가 @moneyball/kbo-data 안 sentry dynamic import 해결 못함.
 *   본 helper 는 detectFactorAnomalies (compute) + Sentry alert (kbo-data) 분리.
 */
export const FACTOR_ANOMALY_Z_THRESHOLD = 3;
export const FACTOR_ANOMALY_MIN_SAMPLE = 5;

/**
 * Health check KBO API fetch timeout (wave 154, cycle 1386).
 * AbortSignal.timeout() 에 전달. KBO official URL 응답 대기 최대 시간.
 */
export const HEALTH_KBO_TIMEOUT_MS = 5_000;

/**
 * Telegram Bot API 단일 메시지 최대 길이 (wave 154, cycle 1386).
 * sendMessage text 파라미터 한도 = 4096 chars (공식 API 제한).
 */
export const TELEGRAM_MAX_MESSAGE_LENGTH = 4_096;

/**
 * 검색 입력 debounce 지연 (wave 154, cycle 1386).
 * SearchClient 의 keyup → Fuse.js search 트리거 지연.
 */
export const SEARCH_DEBOUNCE_MS = 200;

/**
 * 검색 플레이어 결과 한도 — silent drift family wave 292 (cycle 1620).
 * 동일 숫자 15 hardcoded 1 surface:
 *   - app/search/page.tsx: searchPlayers() .limit(15)
 *
 * 플레이어 검색 결과 최대 수 변경 시 본 상수 1곳만 갱신.
 */
export const SEARCH_PLAYER_RESULT_LIMIT = 15;

/**
 * 검색 날짜 결과 표시 한도 — silent drift family wave 292 (cycle 1620).
 * 동일 숫자 15 hardcoded 1 surface:
 *   - app/search/page.tsx: dateHits.slice(0, 15) UI 표시
 *
 * 날짜 검색 결과 최대 표시 수 변경 시 본 상수 1곳만 갱신.
 */
export const SEARCH_DATE_DISPLAY_LIMIT = 15;

/**
 * 검색 날짜 인덱스 distinct 한도 — silent drift family wave 292 (cycle 1620).
 * 동일 숫자 30 hardcoded 1 surface:
 *   - app/search/page.tsx: seen.size > 30 (buildSearchIndex 내 최근 날짜)
 *
 * 인덱스 날짜 수 변경 시 본 상수 1곳만 갱신.
 */
export const SEARCH_DATE_INDEX_LIMIT = 30;

/**
 * 홈 주간 일정 쿼리 한도 — silent drift family wave 293 (cycle 1621).
 * 동일 숫자 60 hardcoded 2 surface:
 *   - app/page.tsx: getWeekAheadSchedule() games .limit(60)
 *   - app/page.tsx: getWeekAheadSchedule() predictions ELO .limit(60)
 *
 * 주간 일정 조회 한도 변경 시 본 상수 1곳만 갱신.
 */
export const HOME_WEEK_SCHEDULE_LIMIT = 60;

/**
 * 홈 오늘 예측 쿼리 한도 — silent drift family wave 293 (cycle 1621).
 * 동일 숫자 10 hardcoded 1 surface:
 *   - app/page.tsx: getWeekAheadSchedule() todayPred .limit(10)
 *
 * KBO 하루 최대 경기 수(5) × 2 버퍼. 변경 시 본 상수 1곳만 갱신.
 */
export const HOME_TODAY_PRED_LIMIT = 10;

/**
 * 홈 다음 예정 경기 쿼리 한도 — silent drift family wave 293 (cycle 1621).
 * 동일 숫자 30 hardcoded 1 surface:
 *   - app/page.tsx: getNextScheduledGames() .limit(30)
 *
 * 다음 예정 경기 조회 한도 변경 시 본 상수 1곳만 갱신.
 */
export const HOME_NEXT_GAMES_LIMIT = 30;

/**
 * 검색 날짜 쿼리 한도 — silent drift family wave 293 (cycle 1621).
 * 동일 숫자 60 hardcoded 1 surface:
 *   - app/search/page.tsx: searchDates() .limit(60)
 *
 * 날짜 검색 쿼리 한도 변경 시 본 상수 1곳만 갱신.
 */
export const SEARCH_DATE_QUERY_LIMIT = 60;

/**
 * 검색 인덱스 플레이어 fetch 한도 — silent drift family wave 293 (cycle 1621).
 * 동일 숫자 200 hardcoded 1 surface:
 *   - app/search/page.tsx: buildSearchIndex() players .limit(200)
 *
 * 플레이어 인덱스 fetch 한도 변경 시 본 상수 1곳만 갱신.
 */
export const SEARCH_INDEX_PLAYER_FETCH_LIMIT = 200;

/**
 * 검색 인덱스 날짜 fetch 한도 — silent drift family wave 293 (cycle 1621).
 * 동일 숫자 200 hardcoded 1 surface:
 *   - app/search/page.tsx: buildSearchIndex() dates .limit(200)
 *
 * 날짜 인덱스 raw fetch 한도(SEARCH_DATE_INDEX_LIMIT × 버퍼). 변경 시 본 상수 1곳만 갱신.
 */
export const SEARCH_INDEX_DATE_FETCH_LIMIT = 200;

/**
 * 예측 날짜 이력 쿼리 한도 — silent drift family wave 293 (cycle 1621).
 * 동일 숫자 200 hardcoded 1 surface:
 *   - app/predictions/page.tsx: getPredictionDates() .limit(200)
 *
 * KBO 시즌 약 130경기일 기준 버퍼. 변경 시 본 상수 1곳만 갱신.
 */
export const PREDICTIONS_HISTORY_LIMIT = 200;

/**
 * 분석 페이지 이번 주 남은 경기 쿼리 한도 — silent drift family wave 311 (cycle 1642).
 * 동일 숫자 30 hardcoded 1 surface:
 *   - app/analysis/analysis-data.ts: getThisWeekRemainingGames() games .limit(30) (cycle 2998 정정 — page.tsx 는 호출만, 실제 정의+limit() 는 analysis-data.ts)
 *
 * KBO 하루 최대 5경기 × 6일 = 30. 변경 시 본 상수 1곳만 갱신.
 */
export const ANALYSIS_UPCOMING_LIMIT = 30;

/**
 * MLB 분석 hub 이번 주 남은 경기 쿼리 한도 — plan #28 Phase 2 (cycle 2316).
 * ANALYSIS_UPCOMING_LIMIT(30, KBO 전용)을 MLB 에 그대로 재사용하면 하루 최대
 * 15경기(30팀/2) × 6일 = 90 로 언더카운트 가능 — MLB 전용 상수 분리.
 */
export const MLB_ANALYSIS_UPCOMING_LIMIT = 90;

/**
 * 팀 전력 스냅샷 쿼리 한도 — silent drift family wave 318 (cycle 1649).
 * 동일 숫자 200 hardcoded 1 surface:
 *   - lib/teams/buildTeamStrengthSnapshot.ts: predictions .limit(200)
 *
 * 예측 최근 200건 = KBO 10팀 × 약 20경기 버퍼 (팀별 최신 Elo/recentForm 추출 충분).
 * 변경 시 본 상수 1곳만 갱신.
 */
export const TEAM_STRENGTH_SNAPSHOT_LIMIT = 200;

/**
 * 팀 전력 스냅샷 Elo 변화 윈도우 (경기 수).
 *
 * 현재 Elo 와 ELO_DELTA_WINDOW 경기 전 Elo 의 차이 = 팀 전력 추세 (↑↓).
 * TEAM_STRENGTH_SNAPSHOT_LIMIT(200) 대비 충분히 작아야 함 (200 / 10팀 = 20경기 여유).
 *
 * 1 occurrence 분포 (cycle 1650 측정):
 *   - apps/moneyball/src/lib/teams/buildTeamStrengthSnapshot.ts 1건
 *   - apps/moneyball/src/app/__tests__/silent-drift-wave-319.test.ts 1건 (guard)
 */
export const TEAM_STRENGTH_ELO_DELTA_WINDOW = 5;

export interface FactorAnomaly {
  factorKey: string;
  value: number;
  mean: number;
  stdDev: number;
  zScore: number;
}

export function detectFactorAnomalies(
  factorKey: string,
  values: number[],
): FactorAnomaly[] {
  if (values.length < FACTOR_ANOMALY_MIN_SAMPLE) return [];
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  const stdDev = Math.sqrt(variance);
  if (stdDev === 0) return [];
  const out: FactorAnomaly[] = [];
  for (const value of values) {
    const zScore = Math.abs((value - mean) / stdDev);
    if (zScore > FACTOR_ANOMALY_Z_THRESHOLD) {
      out.push({ factorKey, value, mean, stdDev, zScore });
    }
  }
  return out;
}

// catch (e) { ... e instanceof Error ? e.message : String(e) } 패턴 단일 source.
// cycle 468 review-code heavy — silent drift family streak 15 cycle 째.
// 14 file 41 곳 (daily.ts 22 / live.ts 4 / 기타) 통합.
export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Fuse.js 클라이언트 검색 결과 상한 — silent drift family wave 302 (cycle 1630).
 * 동일 숫자 60 hardcoded 1 surface:
 *   - components/search/SearchClient.tsx: fuse.search(q, { limit: 60 })
 *
 * 검색어 입력 시 Fuse.js 가 반환할 최대 히트 수. 변경 시 본 상수 1곳만 갱신.
 */
export const SEARCH_FUSE_LIMIT = 60;

/**
 * 인사이트 시리즈 페이지 쿼리 한도 — silent drift family wave 302 (cycle 1630).
 * 동일 숫자 60 hardcoded 1 surface:
 *   - lib/insights/series.ts: getSeriesByTopic(topic, limit = 60)
 *
 * 시리즈 페이지에 표시할 예측 건수 상한. 변경 시 본 상수 1곳만 갱신.
 */
export const INSIGHTS_SERIES_LIMIT = 60;

/**
 * PredictionCard 주요 근거 표시 수 — silent drift family wave 302 (cycle 1630).
 * 동일 숫자 2 hardcoded 1 surface:
 *   - components/predictions/PredictionCard.tsx: topFavoringFactors(factors, isHome, 2)
 *
 * 예측 카드 하단 "주요 근거" 섹션에 표시할 상위 팩터 수. 변경 시 본 상수 1곳만 갱신.
 */
export const PREDICTION_CARD_TOP_FACTORS = 2;

/**
 * PredictionCardLive 상위 팩터 표시 수 — silent drift family wave 302 (cycle 1630).
 * 동일 숫자 1 hardcoded 1 surface:
 *   - components/predictions/PredictionCardLive.tsx: topFavoringFactors(..., isHomePredicted, 1)
 *
 * 라이브 예측 카드 AI 힌트에 표시할 상위 팩터 수 (라이브 특성상 1개 압축). 변경 시 본 상수 1곳만 갱신.
 */
export const PREDICTION_CARD_LIVE_TOP_FACTORS = 1;

/**
 * 과거 유사 대전 기본 조회 수 — silent drift family wave 302 (cycle 1630).
 * 동일 숫자 3 hardcoded 2 surface:
 *   - components/predictions/HistoricalAnalogMatchup.tsx: limit = 3 (default param)
 *   - components/predictions/HistoricalAnalogMatchup.tsx: doc comment "limit 3"
 *
 * 예측 상세 페이지 유사 대전 기록 표시 수. 변경 시 본 상수 1곳만 갱신.
 */
export const ANALOG_MATCHUP_LIMIT = 3;

/**
 * 라이벌 기억 기본 조회 수 — silent drift family wave 302 (cycle 1630).
 * 동일 숫자 3 hardcoded 2 surface:
 *   - components/predictions/RivalryMemorySurface.tsx: fetchMatchupMemories limit = 3
 *   - components/predictions/RivalryMemorySurface.tsx: RivalryMemorySurface limit = 3
 *
 * 예측 카드 라이벌 메모리 섹션에 표시할 agent_memories 건수. 변경 시 본 상수 1곳만 갱신.
 */
export const RIVALRY_MEMORY_LIMIT = 3;

/**
 * Picks 결과 조회 게임 ID 상한 — silent drift family wave 302 (cycle 1630).
 * 동일 숫자 200 hardcoded 1 surface:
 *   - app/api/picks/results/route.ts: ids.slice(0, 200)
 *
 * 단일 요청에 조회할 최대 게임 ID 수. 변경 시 본 상수 1곳만 갱신.
 */
export const PICKS_RESULTS_IDS_LIMIT = 200;

/**
 * Picks 폴 조회 게임 ID 상한 — silent drift family wave 302 (cycle 1630).
 * 동일 숫자 50 hardcoded 1 surface:
 *   - app/api/picks/poll/route.ts: ids.slice(0, 50)
 *
 * 단일 투표 결과 조회 요청의 최대 게임 ID 수. 변경 시 본 상수 1곳만 갱신.
 */
export const PICKS_POLL_IDS_LIMIT = 50;

/**
 * 파이프라인 staleness 기본 임계 (시간) — silent drift family wave 303 (cycle 1632).
 * app/api/health/pipelines/route.ts 의 PIPELINE_MODES 10개 모드가 사용 (announce /
 * predict_final / verify + MLB 일일 cadence 6종: mlb_statsapi_scrape /
 * mlb_fancy_scrape / mlb_savant_scrape / mlb_shadow_train / mlb_elo_update /
 * mlb_predict_final — predict 모드는 별도 PIPELINE_PREDICT_STALE_HOURS 사용, 본 상수
 * 미적용). 원래 KBO 3 surface 로 박제됐으나 cycle 2000년대 MLB 파이프라인 추가로 6개
 * 모드 더 사용 — 모두 24h 주기 cron 이라 동일 임계 적용 (cycle 3307 주석 정정, cycle
 * 3418 모드 수 9→10 정정 — predict 모드 enumeration 누락 수정).
 *
 * Cron '17 0-14 * * *' (UTC) 기준 KBO 3모드 + MLB cron 기준 MLB 6모드 — 전부 하루 1회
 * 고정 cadence. 28h = 24h 주기 + 4h tolerance. 변경 시 본 상수 1곳만 갱신.
 */
export const PIPELINE_STALE_HOURS_DEFAULT = 28;

/**
 * predict 파이프라인 staleness 임계 (시간) — silent drift family wave 303 (cycle 1632).
 * 동일 숫자 15 hardcoded 1 surface:
 *   - app/api/health/pipelines/route.ts: { mode: 'predict', stale_hours: 15 }
 *
 * predict 모드는 매일 오전 실행 → 15h = 12h 주기 + 3h tolerance. 변경 시 본 상수 1곳만 갱신.
 */
export const PIPELINE_PREDICT_STALE_HOURS = 15;

/**
 * 닉네임 최소 글자 수 — silent drift family wave 303 (cycle 1632).
 * 동일 숫자 2 hardcoded 2 surface:
 *   - app/api/leaderboard/sync/route.ts: trimmed.length < 2
 *   - app/api/leaderboard/sync/route.ts: error 'nickname must be 2~12 chars'
 *
 * 리더보드 닉네임 입력 최소 길이. 변경 시 본 상수 + UI 오류 메시지 동기 갱신.
 */
export const NICKNAME_MIN_CHARS = 2;

/**
 * 닉네임 최대 글자 수 — silent drift family wave 303 (cycle 1632).
 * 동일 숫자 12 hardcoded 2 surface:
 *   - app/api/leaderboard/sync/route.ts: trimmed.length > 12
 *   - app/api/leaderboard/sync/route.ts: error 'nickname must be 2~12 chars'
 *
 * 리더보드 닉네임 입력 최대 길이. 변경 시 본 상수 + UI 오류 메시지 동기 갱신.
 */
export const NICKNAME_MAX_CHARS = 12;

/**
 * device_id 최대 길이 — silent drift family wave 303 (cycle 1632) fix 완료.
 * app/api/picks/submit/route.ts 가 본 상수를 import 해 사용 (하드코딩 없음).
 *
 * 투표 제출 요청의 device_id 최대 문자 수 (UUID 36자 + 여유). 변경 시 본 상수 1곳만 갱신.
 */
export const DEVICE_ID_MAX_LENGTH = 64;

/**
 * external_game_id 최대 길이 — silent drift family wave (cycle 3418) fix 완료.
 * 동일 숫자 20 hardcoded 2 surface:
 *   - app/api/picks/mlb-submit/route.ts: external_game_id.length > 20
 *   - app/api/picks/mlb-poll/route.ts: s.length <= 20
 *
 * mlb_schedule.external_game_id VARCHAR(20) (migration 038) 스키마 제약 반영.
 * 변경 시 본 상수 1곳 + migration 038 VARCHAR 폭 동기 갱신.
 */
export const EXTERNAL_GAME_ID_MAX_LENGTH = 20;

/**
 * 커뮤니티 픽 최소 투표 수 — silent drift family wave 305 (cycle 1634) fix 완료.
 * lib/picks/buildCommunityAccuracy.ts, components/picks/PickButton.tsx 모두 본 상수를
 * import 해 사용 (하드코딩/로컬 사본 없음).
 *
 * 투표 집계 시 노출 기준: 총 투표수 < 3 이면 분포 비공개. 변경 시 본 상수 1곳만 갱신.
 */
export const MIN_POLL_TOTAL = 3;

/**
 * AI vs 커뮤니티 픽 괴리 최소 임계 (pp) — silent drift family wave-500 (cycle 1867) fix 완료.
 * app/page.tsx (getDivergenceGame), components/picks/PickButton.tsx (showDivergence) 모두
 * 본 상수를 import 해 사용 (하드코딩 없음).
 *
 * AI 홈팀 확률 vs 커뮤니티 픽 비율 차이가 이 값 이상이면 괴리 표시. 변경 시 본 상수 1곳만 갱신.
 */
export const COMMUNITY_DIVERGE_MIN = 20;

/**
 * 캘리브레이션 bucket 폭 — silent drift family wave 305 (cycle 1634) fix 완료.
 * lib/accuracy/buildAccuracyData.ts(bucketize) 가 유일한 소비처 — app/debug/reliability/page.tsx
 * 는 로컬 사본 없이 bucketize()를 그대로 import 해 재사용.
 *
 * confidence 0.5~1.0 구간을 10개 5% 폭 bucket 으로 분할. 캘리브레이션 플롯 공통 스키마.
 * 변경 시 두 callsite 자동 동기.
 */
export const CALIBRATION_BUCKET_WIDTH = 0.05;

/**
 * 캘리브레이션 bucket 시작 confidence 값 — CALIBRATION_BUCKET_WIDTH 참조.
 * 현재 모델 confidence 대부분 0.5~0.7 구간이므로 0.5 에서 시작.
 */
export const CALIBRATION_BUCKET_START = 0.5;

/**
 * 캘리브레이션 bucket 개수 — CALIBRATION_BUCKET_WIDTH / CALIBRATION_BUCKET_START 참조.
 * 0.5~1.0 (0.5 range) / 0.05 (width) = 10 칸.
 */
export const CALIBRATION_BUCKET_COUNT = 10;

/**
 * 캘리브레이션 차트 SVG 축 최솟값 — silent drift family wave 306 (cycle 1637).
 * 동일 숫자 0.4 hardcoded 2 surface:
 *   - app/accuracy/page.tsx: AXIS_MIN (SVG px/py 계산)
 *   - app/debug/reliability/page.tsx: AXIS_MIN (SVG x/y 계산)
 *
 * confidence 축 0.4 시작 — 현재 데이터 0.52~0.63 구간이지만 시각 여유 공간.
 * 변경 시 두 callsite 자동 동기.
 */
export const CALIBRATION_AXIS_MIN = 0.4;

/**
 * 캘리브레이션 차트 SVG 축 최댓값 — CALIBRATION_AXIS_MIN 참조.
 * confidence 축 1.0 상한.
 */
export const CALIBRATION_AXIS_MAX = 1.0;

/**
 * CREDIT_EXHAUSTED 간소화 모드 감지 임계값 — silent drift family wave 307 (cycle 1638).
 * 동일 숫자 0.32 hardcoded 3 inline 구현 surface (cycle 4242 review-code heavy 정정 —
 * cycle 2534 fix 가 analysis 로직을 analysis-data.ts 로 옮기고 predictions/[date]/page.tsx 를
 * import 공유로 전환하면서 stale 해진 경로 수정, surface 수 3개는 그대로 정확했음):
 *   - app/analysis/analysis-data.ts: detectSimplifiedMode() recentConfs avg ≤ 0.32
 *     (predictions/[date]/page.tsx 가 이 함수를 import 해 재사용 — 별도 callsite 아님)
 *   - app/predictions/page.tsx: recentConfs avg ≤ 0.32 → simplifiedMode (자체 inline)
 *   - app/about/page.tsx: detectSimplifiedMode() recentConfs avg ≤ 0.32 (자체 inline)
 *
 * CREDIT_EXHAUSTED 시 모든 예측 confidence = 0.3 고정 → 평균도 ≈0.3.
 * 0.32 임계값 = 0.3 고정 케이스 포착 + 정상 예측(0.52~0.63) 오감지 방지.
 * 변경 시 3 callsite 자동 동기.
 */
export const CE_DETECT_THRESHOLD = 0.32;

/**
 * CREDIT_EXHAUSTED 감지를 위한 최소 표본 수 — CE_DETECT_THRESHOLD 참조.
 * 동일 숫자 3 hardcoded 3 inline 구현 surface (cycle 4242 정정, CE_DETECT_THRESHOLD 와 동일 경로):
 *   - app/analysis/analysis-data.ts: detectSimplifiedMode() recentConfs.length >= 3
 *   - app/predictions/page.tsx: recentConfs.length >= 3
 *   - app/about/page.tsx: detectSimplifiedMode() recentConfs.length >= 3
 *
 * 단일 예측 이상치 오판 방지용 최소 표본 (경기 수). 변경 시 3 callsite 자동 동기.
 */
export const CE_MIN_SAMPLES = 3;

/**
 * CREDIT_EXHAUSTED 발생 시 judge-agent/debate parse 실패 fallback confidence — CE_DETECT_THRESHOLD 참조.
 * hardcoded 0.3 callsite: 없음 (judge-agent.ts + debate.ts 모두 본 상수 사용 — silent drift wave-374, cycle 1715).
 *
 * CE_DETECT_THRESHOLD(0.32) 설계 기반 = 이 값(0.3)이 고정 출력될 때 평균도 ≈0.3.
 * 변경 시 CE_DETECT_THRESHOLD 도 동기 필요.
 */
export const LLM_FALLBACK_CONFIDENCE = 0.3;

/**
 * agent parse 성공 시 confidence 기본값 — silent drift family wave-372 (cycle 1713).
 * LLM 이 confidence 미반환 시 judge-agent/team-agent 사용. LLM_FALLBACK_CONFIDENCE(0.3, parse 실패) 와 구별.
 * 동일 숫자 0.5 hardcoded 4 callsite:
 *   - packages/kbo-data/src/agents/judge-agent.ts: parseResponse homeWinProb fallback, confidence fallback
 *   - packages/kbo-data/src/agents/team-agent.ts: parseTeamVerdict confidence fallback, catch fallback
 */
export const AGENT_PARSE_CONFIDENCE_DEFAULT = 0.5;

/**
 * retro.ts 팀 메모리 생성 시 confidence 기본값 — silent drift family wave-372 (cycle 1713).
 * buildTeamMemoryEntry: 오답 예측 factor 패턴 학습 메모리의 신뢰도. LLM 추론 아닌 통계 기반 = 0.6.
 * 동일 숫자 0.6 hardcoded 1 callsite:
 *   - packages/kbo-data/src/agents/retro.ts: buildTeamMemoryEntry confidence: 0.6
 */
export const RETRO_MEMORY_CONFIDENCE = 0.6;

/**
 * retro.ts 보정 버킷 low→mid 경계 — silent drift family wave-364 (cycle 1704).
 * 동일 숫자 0.60 hardcoded 3 surface:
 *   - packages/kbo-data/src/agents/retro.ts: buckets.low.maxConf = 0.60
 *   - packages/kbo-data/src/agents/retro.ts: buckets.mid.minConf = 0.60
 *   - packages/kbo-data/src/agents/retro.ts: winProb < 0.60 버킷 분류
 *
 * 승리확률 0.60 미만 = 낮은 확신(low bucket). 변경 시 3 callsite 자동 동기.
 */
export const CONF_WIN_PROB_BUCKET_MID = 0.60;

/**
 * retro.ts 보정 버킷 mid→high 경계 — CONF_WIN_PROB_BUCKET_MID 참조.
 * 동일 숫자 0.75 hardcoded 3 surface:
 *   - packages/kbo-data/src/agents/retro.ts: buckets.mid.maxConf = 0.75
 *   - packages/kbo-data/src/agents/retro.ts: buckets.high.minConf = 0.75
 *   - packages/kbo-data/src/agents/retro.ts: winProb < 0.75 버킷 분류
 *
 * 승리확률 0.60~0.75 = 중간 확신(mid bucket). 변경 시 3 callsite 자동 동기.
 */
export const CONF_WIN_PROB_BUCKET_HIGH = 0.75;

/**
 * 접전 경기 판정 기준 점수 차 — silent drift family wave 315 (cycle 1646).
 * 동일 숫자 1 hardcoded 2 surface:
 *   - app/matchup/[teamA]/[teamB]/page.tsx: Math.abs(homeScore - awayScore) <= 1 (closeCount 계산)
 *   - app/matchup/[teamA]/[teamB]/page.tsx: margin <= 1 (isClose row 판정)
 *
 * 1점 차 이내 = 접전 경기. 변경 시 2 callsite 자동 동기.
 */
export const CLOSE_GAME_MARGIN = 1;

/**
 * 팀 전력 현황 최근 폼 "강세" 임계 — wave-317 (cycle 1648).
 * TeamStrengthGrid 컴포넌트에서 recent_form ≥ 본 값 = 강세(brand color) 표시.
 * RECENT_FORM_GAMES(10) 기준 최근 10경기 승률. ACCURACY_GOOD_RATE(0.6, AI 적중률
 * 임계) 와 수치 동일하나 의미 다름 — 팀 승률 vs AI 예측 적중률 별개 개념.
 * 변경 시 TeamStrengthGrid + buildTeamStrengthSnapshot callsite 자동 동기.
 */
export const TEAM_STRENGTH_FORM_STRONG = 0.6;

/**
 * 팀 전력 현황 최근 폼 "약세" 임계 — wave-317 (cycle 1648).
 * TeamStrengthGrid 컴포넌트에서 recent_form ≤ 본 값 = 약세(muted) 표시.
 * TEAM_STRENGTH_FORM_STRONG (0.6) 의 하한 sibling.
 * 변경 시 TeamStrengthGrid + buildTeamStrengthSnapshot callsite 자동 동기.
 */
export const TEAM_STRENGTH_FORM_WEAK = 0.4;

/**
 * 내 픽 추세 계산 반기 윈도우 — wave-320 (cycle 1652).
 * buildPicksStats 추세 로직: 최근 RECENT_FORM_GAMES 경기를 PICKS_TREND_HALF 씩 양분.
 * (최근 5경기 승률) vs (이전 5경기 승률) 비교로 up/down/flat 분류.
 * RECENT_FORM_GAMES(10) / 2 = 5. 변경 시 buildPicksStats callsite 자동 동기.
 */
export const PICKS_TREND_HALF = 5;

/**
 * 내 픽 추세 up/down 판정 임계 — wave-320 (cycle 1652).
 * (최근 5경기 승률) - (이전 5경기 승률) > PICKS_TREND_THRESHOLD → up.
 * 반대 방향 > 임계 → down. 10% 차이 미만 = flat.
 * 변경 시 buildPicksStats callsite 자동 동기.
 */
export const PICKS_TREND_THRESHOLD = 0.1;

/**
 * 팩터 기여도 percentage-points 환산 스케일 — wave-320 (cycle 1652).
 * contributionPp 공식: (factorValue - 0.5) * weight * FACTOR_CONTRIBUTION_SCALE.
 * factorValue ∈ [0, 1], 편차 범위 [-0.5, +0.5] × 2 × 100 = [-100, +100] pp.
 * 200 = 2 * 100 (반기 → 전체 확률 범위 환산 × 퍼센트 단위 변환).
 * 변경 시 factor-explanations.ts callsite 자동 동기.
 */
export const FACTOR_CONTRIBUTION_SCALE = 200;

/**
 * KBO 순위 배지 상위권 임계 — wave-325 (cycle 1657).
 * analysis/page.tsx 경기 카드에서 순위 ≤ 본 값 = 상위권(brand color) 표시.
 * KBO 10개 팀 기준 1~3위 = 상위 30%. 변경 시 analysis/page.tsx callsite 자동 동기.
 */
export const STANDINGS_TOP_TIER = 3;

/**
 * KBO 순위 배지 하위권 임계 — wave-325 (cycle 1657).
 * analysis/page.tsx 경기 카드에서 순위 ≥ 본 값 = 하위권(orange color) 표시.
 * KBO 10개 팀 기준 8~10위 = 하위 30%. 변경 시 analysis/page.tsx callsite 자동 동기.
 */
export const STANDINGS_BOTTOM_TIER = 8;

/**
 * 홈/원정 성적 배지 최소 경기 수 — wave-329 (cycle 1663).
 * homeWins + homeLosses < 본 값이면 배지 숨김 (시즌 초 소표본 노이즈 차단).
 * KBO 10팀 × 144경기 = 팀당 홈 72경기. 7경기 = 약 10% 진행 시점부터 표시.
 */
export const VENUE_RECORD_MIN_GAMES = 7;

/**
 * 홈/원정 성적 배지 강세 승률 임계 — wave-330 (cycle 1664).
 * winRate >= 본 값 시 brand color (강세) 표시.
 * 60% = 10경기 기준 6승4패, KBO 상위권 구장 성적 기준.
 * 변경 시 analysis/page.tsx callsite (homeWinRate / awayWinRate) 자동 동기.
 */
export const VENUE_WIN_RATE_HIGH = 0.6;

/**
 * 홈/원정 성적 배지 약세 승률 임계 — wave-330 (cycle 1664).
 * winRate <= 본 값 시 orange color (약세) 표시.
 * 40% = 10경기 기준 4승6패, KBO 하위권 구장 성적 기준.
 * VENUE_WIN_RATE_HIGH 의 보수. 변경 시 양쪽 동시 조정.
 */
export const VENUE_WIN_RATE_LOW = 0.4;

/**
 * 최근 10경기 배지 최소 경기 수 — wave-332 (cycle 1666).
 * ar.wins + ar.losses < 본 값이면 배지 숨김 (시즌 초반 소표본 노이즈 차단).
 * 최근 10경기 트래킹 단위와 동일 — 10경기 미만이면 "최근 10경기" 의미 없음.
 */
export const RECENT10_MIN_GAMES = 10;

/**
 * 최근 10경기 배지 hot 임계 — wave-331 (cycle 1665).
 * recent10 wins >= 본 값 시 brand color (핫) 표시.
 * 7승3패 = 70% win rate = KBO 상위권 최근 폼.
 */
export const RECENT10_HOT_WINS = 7;

/**
 * 최근 10경기 배지 cold 임계 — wave-331 (cycle 1665).
 * recent10 wins <= 본 값 시 orange color (콜드) 표시.
 * 3승7패 = 30% win rate = KBO 하위권 최근 폼.
 * RECENT10_HOT_WINS 의 보수. 변경 시 양쪽 동시 조정.
 */
export const RECENT10_COLD_WINS = 3;

/**
 * KBO 순위표 recent10 문자열 ("7승3패") → {wins, losses} 파싱 — single source.
 * apps/moneyball analysis/page.tsx + standings/page.tsx 양쪽에 동일 정규식이 독립 중복돼있던 것 통합
 * (cycle 2032 review-code heavy). 승/패 둘 다 매칭 안 되면 null (malformed source, 표시측이 fallback 처리).
 */
export function parseRecent10Record(text: string): { wins: number; losses: number } | null {
  const wm = text.match(/(\d+)승/);
  const lm = text.match(/(\d+)패/);
  if (!wm || !lm) return null;
  return { wins: parseInt(wm[1], 10), losses: parseInt(lm[1], 10) };
}

export interface AvgMarginResult {
  avgMargin: number;
  sampleSize: number;
}

/**
 * final 경기의 |scoreA - scoreB| 점수차 평균 — single source.
 * buildMatchupProfile.computeMatchupAvgMargin + buildTeamProfile.computeTeamAvgMargin
 * 양쪽에 동일 로직(final 필터 → abs diff → round*10/10)이 독립 중복돼있던 것 통합
 * (cycle 2034 review-code heavy). minGames 미만 표본은 null.
 */
export function computeAvgMarginFromFinalGames<T>(
  games: T[],
  isFinal: (g: T) => boolean,
  scoreA: (g: T) => number | null,
  scoreB: (g: T) => number | null,
  minGames = 2,
): AvgMarginResult | null {
  const margins = games
    .filter((g) => isFinal(g) && scoreA(g) != null && scoreB(g) != null)
    .map((g) => Math.abs((scoreA(g) as number) - (scoreB(g) as number)));

  if (margins.length < minGames) return null;

  const avg = margins.reduce((sum, m) => sum + m, 0) / margins.length;
  return { avgMargin: Math.round(avg * 10) / 10, sampleSize: margins.length };
}

export interface MarginCountResult {
  count: number;
  sampleSize: number;
}

/**
 * final 경기 중 |scoreA - scoreB| 점수차가 predicate 조건을 만족하는 횟수 — single source.
 * buildMatchupProfile.{computeMatchupBlowoutCount,computeMatchupCloseGameCount} +
 * buildTeamProfile.{computeTeamBlowoutCount,computeTeamCloseGameCount} 4곳에
 * 동일 로직(final 필터 → abs diff → predicate count)이 독립 중복돼있던 것 통합
 * (cycle 2036 review-code heavy). minGames 미만 표본은 null.
 */
export function computeMarginCountFromFinalGames<T>(
  games: T[],
  isFinal: (g: T) => boolean,
  scoreA: (g: T) => number | null,
  scoreB: (g: T) => number | null,
  predicate: (margin: number) => boolean,
  minGames: number,
): MarginCountResult | null {
  const finals = games.filter(
    (g) => isFinal(g) && scoreA(g) != null && scoreB(g) != null,
  );
  if (finals.length < minGames) return null;

  const count = finals.filter((g) =>
    predicate(Math.abs((scoreA(g) as number) - (scoreB(g) as number))),
  ).length;

  return { count, sampleSize: finals.length };
}

export interface MatchupStreakResult<C> {
  teamCode: C;
  length: number;
}

/**
 * 두 팀 맞대결 한정 최근 연승/연패 — single source.
 * buildMatchupProfile.computeMatchupStreak + buildMlbMatchupProfile.computeMlbMatchupStreak
 * 양쪽에 동일 로직(final 필터 → 가장 최근 완료 경기 승자 기준 연속 길이)이 독립
 * 중복돼있던 것 통합 (cycle 2055 review-code heavy). games 는 이미 game_date 내림차순
 * 정렬 후 전달 — status==='final' 필터로 예정 경기를 먼저 걸러낸 뒤 순서 그대로 사용.
 */
export function computeMatchupStreakFromGames<
  C,
  T extends { status: string | null; actualWinnerCode: C | null },
>(games: T[], minLength: number): MatchupStreakResult<C> | null {
  const finals = games.filter((g) => g.status === "final");
  if (finals.length === 0) return null;

  const streakCode = finals[0].actualWinnerCode;
  if (!streakCode) return null;

  let length = 0;
  for (const g of finals) {
    if (g.actualWinnerCode !== streakCode) break;
    length += 1;
  }

  if (length < minLength) return null;
  return { teamCode: streakCode, length };
}

export interface MatchupRecentRecordResult {
  aWins: number;
  bWins: number;
  sampleSize: number;
}

/**
 * 두 팀 맞대결 한정 최근 N경기 상대전적 — single source.
 * buildMatchupProfile.computeMatchupRecentRecord + buildMlbMatchupProfile.computeMlbMatchupRecentRecord
 * 양쪽에 동일 로직이 독립 중복돼있던 것 통합 (cycle 2055 review-code heavy). games 는
 * 이미 game_date 내림차순 정렬 후 전달 — final 필터 후 앞에서부터 window 개수만 사용.
 */
export function computeMatchupRecentRecordFromGames<
  C,
  T extends { status: string | null; actualWinnerCode: C | null },
>(
  games: T[],
  teamACode: C,
  teamBCode: C,
  window: number,
  minGames: number,
): MatchupRecentRecordResult | null {
  const finals = games.filter((g) => g.status === "final");
  const recent = finals.slice(0, window);
  if (recent.length < minGames) return null;

  let aWins = 0;
  let bWins = 0;
  for (const g of recent) {
    if (g.actualWinnerCode === teamACode) aWins += 1;
    else if (g.actualWinnerCode === teamBCode) bWins += 1;
  }
  return { aWins, bWins, sampleSize: recent.length };
}

export interface MatchupHomeAwaySplitResult<C> {
  teamCode: C;
  homeWins: number;
  homeGames: number;
  awayWins: number;
  awayGames: number;
}

function matchupVenueSplit<
  C,
  T extends {
    status: string | null;
    homeCode: C;
    awayCode: C;
    actualWinnerCode: C | null;
  },
>(
  games: T[],
  code: C,
): { homeWins: number; homeGames: number; awayWins: number; awayGames: number } {
  let homeWins = 0;
  let homeGames = 0;
  let awayWins = 0;
  let awayGames = 0;
  for (const g of games) {
    if (g.status !== "final") continue;
    if (g.homeCode === code) {
      homeGames += 1;
      if (g.actualWinnerCode === code) homeWins += 1;
    } else if (g.awayCode === code) {
      awayGames += 1;
      if (g.actualWinnerCode === code) awayWins += 1;
    }
  }
  return { homeWins, homeGames, awayWins, awayGames };
}

/**
 * 두 팀 맞대결 중 한 팀이 홈/원정에 따라 뚜렷하게 다른 성적을 보이는지 판정 — single source.
 * buildMatchupProfile.computeMatchupHomeAwayEdge + buildMlbMatchupProfile.computeMlbMatchupHomeAwayEdge
 * 양쪽에 동일 로직(venueSplit 포함)이 독립 중복돼있던 것 통합 (cycle 2055 review-code
 * heavy). 두 팀 모두 조건 충족 시 격차가 더 큰 쪽 1팀만 반환 (문장 노이즈 방지).
 */
export function computeMatchupHomeAwayEdgeFromGames<
  C,
  T extends {
    status: string | null;
    homeCode: C;
    awayCode: C;
    actualWinnerCode: C | null;
  },
>(
  games: T[],
  teamACode: C,
  teamBCode: C,
  minGamesPerVenue: number,
  minGapPct: number,
): MatchupHomeAwaySplitResult<C> | null {
  const candidates: Array<
    { code: C; gapPct: number } & ReturnType<typeof matchupVenueSplit<C, T>>
  > = [];
  for (const code of [teamACode, teamBCode]) {
    const split = matchupVenueSplit(games, code);
    if (
      split.homeGames < minGamesPerVenue ||
      split.awayGames < minGamesPerVenue
    ) {
      continue;
    }
    const homeRate = (split.homeWins / split.homeGames) * 100;
    const awayRate = (split.awayWins / split.awayGames) * 100;
    candidates.push({ code, gapPct: Math.abs(homeRate - awayRate), ...split });
  }

  if (candidates.length === 0) return null;

  const best = candidates.reduce((a, b) => (b.gapPct > a.gapPct ? b : a));
  if (best.gapPct < minGapPct) return null;

  return {
    teamCode: best.code,
    homeWins: best.homeWins,
    homeGames: best.homeGames,
    awayWins: best.awayWins,
    awayGames: best.awayGames,
  };
}

/**
 * 두 팀 맞대결 요약 문장(한국어) — single source.
 * buildMatchupProfile.buildSummary + buildMlbMatchupProfile.buildSummary 양쪽에
 * 동일 로직(콜드게임 wording 1건만 차이)이 독립 중복돼있던 것 통합 (cycle 2071
 * review-code heavy). blowoutSuffix 만 리그별로 다름 (KBO "콜드게임이었습니다" / MLB
 * "대량득점차 경기였습니다" — 명사 batchim 에 따라 이었/였 conjugation 이 달라 label+접미사
 * 전체를 caller 가 넘김, josa() 로 자동 처리 불가한 case).
 */
export function buildMatchupSummaryText<C>(profile: {
  teamA: { code: C; shortName: string };
  teamB: { code: C; shortName: string };
  finalGames: number;
  sideStats: { a: { wins: number }; b: { wins: number } };
  predictionAccuracy: { verified: number; rate: number | null; correct: number };
  streak: MatchupStreakResult<C> | null;
  avgMargin: { avgMargin: number } | null;
  recentRecord: MatchupRecentRecordResult | null;
  blowout: { count: number } | null;
  closeGame: { count: number } | null;
  homeAwayEdge: MatchupHomeAwaySplitResult<C> | null;
  blowoutSuffix: string;
  blowoutThreshold: number;
  closeGameThreshold: number;
}): string {
  const {
    teamA,
    teamB,
    finalGames,
    sideStats,
    predictionAccuracy,
    streak,
    avgMargin,
    recentRecord,
    blowout,
    closeGame,
    homeAwayEdge,
    blowoutSuffix,
    blowoutThreshold,
    closeGameThreshold,
  } = profile;

  if (finalGames === 0) {
    return `${teamA.shortName} vs ${teamB.shortName} 상대전적 — 아직 올 시즌 완료된 경기가 없습니다. 경기가 치러지면 여기에 결과와 AI 예측 성과가 기록됩니다.`;
  }

  const aWin = sideStats.a.wins;
  const bWin = sideStats.b.wins;
  const draw = finalGames - aWin - bWin;

  let text = `${teamA.shortName}${josa(teamA.shortName, "과", "와")} ${teamB.shortName}의 올 시즌 상대전적은 ${aWin}승 ${bWin}패`;
  if (draw > 0) text += ` ${draw}무`;
  text += `입니다.`;

  if (aWin !== bWin) {
    const leader = aWin > bWin ? teamA : teamB;
    const leaderWin = Math.max(aWin, bWin);
    const loserWin = Math.min(aWin, bWin);
    const score = `${leaderWin}-${loserWin}`;
    text += ` ${leader.shortName}${josa(leader.shortName, "이", "가")} ${score}${ro(score)} 앞섭니다.`;
  } else {
    text += ` 호각입니다.`;
  }

  if (predictionAccuracy.verified >= 3 && predictionAccuracy.rate !== null) {
    const pct = Math.round(
      (predictionAccuracy.correct / predictionAccuracy.verified) * 100,
    );
    text += ` 이 매치업에서 AI 예측은 ${predictionAccuracy.correct}/${predictionAccuracy.verified}경기 적중 (${pct}%).`;
  }

  if (streak) {
    const streakTeam = streak.teamCode === teamA.code ? teamA : teamB;
    text += ` 최근 맞대결에서 ${streakTeam.shortName}${josa(streakTeam.shortName, "이", "가")} ${streak.length}연승 중입니다.`;
  }

  if (avgMargin) {
    text += ` 이 맞대결의 평균 득점차는 ${avgMargin.avgMargin}점입니다.`;
  }

  if (recentRecord && finalGames > recentRecord.sampleSize) {
    const { aWins, bWins, sampleSize } = recentRecord;
    text += ` 최근 ${sampleSize}경기 맞대결에서는 ${teamA.shortName} ${aWins}승, ${teamB.shortName} ${bWins}승입니다.`;
  }

  if (blowout && blowout.count > 0) {
    text += ` 이 중 ${blowout.count}경기는 ${blowoutThreshold}점차 이상 ${blowoutSuffix}`;
  }

  if (closeGame && closeGame.count > 0) {
    text += ` ${closeGame.count}경기는 ${closeGameThreshold}점차 박빙 승부였습니다.`;
  }

  if (homeAwayEdge) {
    const edgeTeam = homeAwayEdge.teamCode === teamA.code ? teamA : teamB;
    text +=
      ` ${edgeTeam.shortName}${josa(edgeTeam.shortName, "은", "는")} 이 맞대결에서 홈 ${homeAwayEdge.homeWins}승/${homeAwayEdge.homeGames}경기, ` +
      `원정 ${homeAwayEdge.awayWins}승/${homeAwayEdge.awayGames}경기로 홈/원정 성적 차이가 뚜렷합니다.`;
  }

  return text;
}

export interface SeasonHeadToHeadYear<C> {
  year: string;
  aWins: number;
  bWins: number;
  played: number;
}

/**
 * 시즌(연도)별 두 팀 맞대결 승패 요약 — single source.
 * buildSeasonHeadToHead(KBO) + buildMlbSeasonHeadToHead(MLB) 양쪽에 동일 로직이
 * 독립 중복돼있던 것 통합 (cycle 2064 review-code heavy). 최신 연도 먼저 정렬.
 */
export function computeSeasonHeadToHeadFromGames<
  C,
  T extends { status: string | null; actualWinnerCode: C | null; gameDate: string },
>(games: T[], codeA: C, codeB: C): SeasonHeadToHeadYear<C>[] {
  const byYear = new Map<string, SeasonHeadToHeadYear<C>>();
  for (const g of games) {
    if (g.status !== "final" || !g.actualWinnerCode) continue;
    const year = g.gameDate.slice(0, 4);
    const bucket = byYear.get(year) ?? { year, aWins: 0, bWins: 0, played: 0 };
    bucket.played += 1;
    if (g.actualWinnerCode === codeA) bucket.aWins += 1;
    else if (g.actualWinnerCode === codeB) bucket.bWins += 1;
    byYear.set(year, bucket);
  }
  return [...byYear.values()].sort((a, b) => b.year.localeCompare(a.year));
}

export interface FactorPerspective {
  spFip: number | null;
  spXfip: number | null;
  lineupWoba: number | null;
  bullpenFip: number | null;
  recentForm: number | null;
  elo: number | null;
  sfr: number | null;
  warTotal: number | null;
}

export interface FactorAveragesResult extends FactorPerspective {
  sampleN: number;
}

/**
 * 임의 숫자 필드 목록의 팀 관점 평균 — single source.
 * KBO computeFactorAveragesFromPerspectives(8필드) + MLB buildMlbTeamFactorAverages
 * (7필드, xwOBA/Barrel% 등 필드셋 자체가 달라 리그별 sum/count 누적 로직이 독립
 * 중복돼있던 것 통합 (cycle 2064 review-code heavy). 리그마다 필드셋이 달라
 * FactorPerspective 처럼 고정 shape 대신 field 목록을 인자로 받는 generic 형태.
 */
export function computeNumericAveragesFromPerspectives<K extends string>(
  perspectives: ReadonlyArray<Record<K, number | null>>,
  fields: readonly K[],
): Record<K, number | null> & { sampleN: number } {
  const sums = {} as Record<K, number>;
  const counts = {} as Record<K, number>;
  for (const f of fields) {
    sums[f] = 0;
    counts[f] = 0;
  }
  for (const p of perspectives) {
    for (const f of fields) {
      const v = p[f];
      if (v != null) {
        sums[f] += v;
        counts[f] += 1;
      }
    }
  }
  const averages = {} as Record<K, number | null>;
  for (const f of fields) {
    averages[f] = counts[f] > 0 ? sums[f] / counts[f] : null;
  }
  return { ...averages, sampleN: perspectives.length };
}

const KBO_FACTOR_FIELDS = [
  "spFip",
  "spXfip",
  "lineupWoba",
  "bullpenFip",
  "recentForm",
  "elo",
  "sfr",
  "warTotal",
] as const satisfies readonly (keyof FactorPerspective)[];

/**
 * 8팩터(FIP/xFIP/wOBA/불펜FIP/최근폼/Elo/SFR/WAR) 팀 관점 평균 — single source.
 * buildTeamFactorAverages + buildTeamProfile 양쪽에 동일 로직(8개 sum/count 누적 +
 * safeAvg)이 독립 중복돼있던 것 통합 (cycle 2040 review-code heavy). 호출부가
 * 각자 쿼리 결과를 팀 관점(isHome 판정 완료) perspective 배열로 매핑해서 전달.
 * 실제 sum/count 누적은 computeNumericAveragesFromPerspectives (cycle 2064) 로 위임.
 *
 * cycle 2429 fix (WAR/SFR=0 데이터 갭 family 4th occurrence): sfr/warTotal 은 Fancy
 * Stats silent-fallback stub (`fetchEloRatings` `sfr || FANCY_STATS_DEFAULTS.sfr`=0)
 * 이 DB 에 literal 0 으로 저장돼 실제 0 과 구분 불가 — predictor.ts(wave-533/535)와
 * computeCompositeDuel.ts 가 이미 갖고 있는 gap guard(SFR `!== 0`, WAR `> 0`)를
 * 여기선 미적용 상태였음. `v != null` 만 검사하는 computeNumericAveragesFromPerspectives
 * 는 이 0을 유효 데이터로 평균에 포함시켜 팀 프로필 페이지의 "평균 SFR/WAR" 표시값이
 * 갭 경기 수만큼 0쪽으로 끌려 내려감. 평균 계산 전 gap 값을 null 로 정규화해 제외.
 */
export function computeFactorAveragesFromPerspectives(
  perspectives: FactorPerspective[],
): FactorAveragesResult {
  const gapNormalized = perspectives.map((p) => ({
    ...p,
    sfr: p.sfr === 0 ? null : p.sfr,
    warTotal: p.warTotal != null && p.warTotal > 0 ? p.warTotal : null,
  }));
  return computeNumericAveragesFromPerspectives(
    gapNormalized,
    KBO_FACTOR_FIELDS,
  ) as FactorAveragesResult;
}

/**
 * wave-333: 상대전적 배지 — 최소 과거 대결 수 (미만 시 배지 숨김).
 * wave-515: analysis/page.tsx 오늘 AI 예측 카드 H2H 직접 대결 배지 callsite 추가 (cycle 1883).
 * wave-519: analysis/page.tsx 이번 주 남은 경기 카드 H2H 직접 대결 배지 callsite 추가 (cycle 1889).
 */
export const H2H_MIN_GAMES = 3;

/**
 * 상대전적 우세 기준 — wave-333 (홈팀 배지), wave-414 (팩터 수렴 픽 홈/원정 양팀).
 * 승률 60% 이상 → brand color (우세). 홈·원정 어느 팀에도 동일 임계 적용.
 * wave-448: H2H_DOMINANT_RATE − H2H_WEAK_RATE(= 0.20) 를 상대전적 비율 격차(Δ) 임계로 사용.
 * 변경 시 analysis/page.tsx wave-448 격차(Δ) + computeCompositeDuel.ts callsite 동시 조정.
 * wave-514: computeCompositeDuel.ts H2H factor callsite 추가 (cycle 1881).
 * wave-516: analysis/page.tsx 오늘 AI 예측 카드 직접 대결 배지 callsite 추가 (cycle 1883).
 * wave-519: analysis/page.tsx 이번 주 남은 경기 카드 H2H 직접 대결 배지 callsite 추가 (cycle 1889).
 */
export const H2H_DOMINANT_RATE = 0.6;

/**
 * H2H_DOMINANT_RATE 의 보수. 변경 시 양쪽 동시 조정.
 * 상대전적 열세 기준 — 승률 40% 이하 → orange color (홈/원정 양팀).
 * wave-448: H2H_DOMINANT_RATE − H2H_WEAK_RATE(= 0.20) 를 상대전적 비율 격차(Δ) 임계로 사용.
 * 변경 시 analysis/page.tsx wave-448 격차(Δ) + computeCompositeDuel.ts callsite 동시 조정.
 * wave-514: computeCompositeDuel.ts H2H factor callsite 추가 (cycle 1881).
 * wave-516: analysis/page.tsx 오늘 AI 예측 카드 직접 대결 배지 callsite 추가 (cycle 1883).
 * wave-519: analysis/page.tsx 이번 주 남은 경기 카드 H2H 직접 대결 배지 callsite 추가 (cycle 1889).
 */
export const H2H_WEAK_RATE = 0.4;

/**
 * 선발투수 FIP 배지 강세 임계 — wave-337 (cycle 1672).
 * sp_fip < 본 값 시 brand color (강세) 표시.
 * 3.50 = KBO 에이스 수준 (리그 평균 ~4.0 기준 상위 15%).
 * wave-413 에서 xFIP 배지 임계로도 재사용 (FIP/xFIP 동일 단위, cycle 1761).
 * 변경 시 analysis/page.tsx (FIP + xFIP 양쪽) + factor-explanations.ts callsite 자동 동기.
 */
export const SP_FIP_STRONG = 3.5;

/**
 * 선발투수 FIP 배지 약세 임계 — wave-337 (cycle 1672).
 * sp_fip > 본 값 시 orange color (약세) 표시.
 * 4.50 = KBO 평균 이상 (리그 평균 ~4.0 기준 하위 35%).
 * wave-413 에서 xFIP 배지 임계로도 재사용 (FIP/xFIP 동일 단위, cycle 1761).
 * SP_FIP_STRONG 의 보수. 변경 시 양쪽 동시 조정 (FIP + xFIP 양쪽 반영).
 */
export const SP_FIP_WEAK = 4.5;

/**
 * 타선 wOBA 배지 강세 임계 — wave-338 (cycle 1673).
 * lineup_woba >= 본 값 시 brand color (강세) 표시.
 * 0.34 = KBO 상위 타선 수준 (리그 평균 wOBA ~0.31 기준 상위 20%).
 * "타격전 예상" 태그 임계는 LINEUP_AVG_WOBA_HITTER (wave-347) 참조.
 * 변경 시 analysis/page.tsx callsite 동기.
 */
export const LINEUP_WOBA_STRONG_TAG = 0.34;

/**
 * 타선 wOBA 배지 약세 임계 — wave-339 (cycle 1674).
 * lineup_woba <= 본 값 시 orange color (약세) 표시.
 * buildGameOverview "저득점 예상" 태그 임계 — wave-340 (cycle 1675).
 * 0.30 = KBO 하위 타선 수준 (리그 평균 wOBA ~0.31 기준 하위 20%).
 * LINEUP_WOBA_STRONG_TAG 의 보수. 변경 시 analysis/page.tsx + factor-explanations.ts callsite 동시 조정.
 */
export const LINEUP_WOBA_WEAK_TAG = 0.30;

/**
 * 불펜 FIP 배지 강세 임계 — wave-341 (cycle 1676).
 * bullpen_fip < 본 값 시 brand color (강세) 표시.
 * 4.00 = KBO 강한 불펜 수준 (리그 평균 불펜 FIP ~4.50 기준 상위 25%).
 * 변경 시 analysis/page.tsx + factor-explanations.ts callsite 자동 동기.
 */
export const BULLPEN_FIP_STRONG = 4.0;

/**
 * 불펜 FIP 배지 약세 임계 — wave-341 (cycle 1676).
 * bullpen_fip > 본 값 시 orange color (약세) 표시.
 * 5.00 = KBO 약한 불펜 수준 (리그 평균 불펜 FIP ~4.50 기준 하위 25%).
 * BULLPEN_FIP_STRONG 의 보수. 변경 시 양쪽 동시 조정.
 */
export const BULLPEN_FIP_WEAK = 5.0;

/**
 * 불펜 FIP 우세 태그 최소 차이 임계 — wave-342 (cycle 1677).
 * |awayBullpenFip - homeBullpenFip| ≥ 본 값 시 불펜 우세 팀 태그 표시.
 * 1.0 = FIP 1점 차 = KBO 강/약 불펜 경계 차이 수준.
 * BULLPEN_FIP_STRONG/WEAK 과 연동 — 변경 시 factor-explanations.ts buildGameOverview callsite + analysis/page.tsx wave-359/442/504/521 + computeCompositeDuel.ts callsite 동기.
 * wave-509: computeCompositeDuel.ts callsite 추가 (cycle 1876).
 * wave-521: analysis/page.tsx 이번 주 남은 경기 카드 불펜FIP 직접 대결 배지 callsite 추가 (cycle 1891).
 */
export const BULLPEN_FIP_DIFF_MIN = 1.0;

/**
 * 수비 SFR 배지 강세 임계 — wave-343 (cycle 1678).
 * sfr ≥ 본 값 시 brand color (강세) 표시.
 * 10.0 = KBO 상위권 수비 수준 (리그 평균 SFR ~0 기준 상위 25%).
 * 변경 시 analysis/page.tsx callsite 자동 동기.
 */
export const SFR_STRONG = 10.0;

/**
 * 수비 SFR 배지 약세 임계 — wave-343 (cycle 1678).
 * sfr ≤ 본 값 시 orange color (약세) 표시.
 * -10.0 = KBO 하위권 수비 수준 (리그 평균 SFR ~0 기준 하위 25%).
 * SFR_STRONG 의 보수. 변경 시 양쪽 동시 조정.
 */
export const SFR_WEAK = -10.0;

/**
 * 수비 SFR 직접 대결 배지 최소 격차 — wave-357 (cycle 1695).
 * |homeSfr - awaySfr| >= 본 값 시 "수비 {팀} 강세" 배지 표시.
 * 5.0 = SFR_STRONG(10.0) 의 절반 — 한 팀이 뚜렷한 수비 우위 최소 기준.
 * 변경 시 analysis/page.tsx wave-357/446/510/521 + computeCompositeDuel.ts callsite 동시 조정.
 * wave-509: computeCompositeDuel.ts callsite 추가 (cycle 1876).
 * wave-510: analysis/page.tsx AI 예측 카드 직접 대결 배지 (cycle 1877).
 * wave-521: analysis/page.tsx 이번 주 남은 경기 카드 수비SFR 직접 대결 배지 callsite 추가 (cycle 1891).
 */
export const SFR_DUEL_MIN = 5.0;

/**
 * 팀 WAR 배지 강세 임계 — wave-345 (cycle 1682).
 * war_total ≥ 본 값 시 brand color (강세) 표시.
 * 20.0 = KBO 상위권 팀 시즌 누적 WAR (리그 평균 ~14 기준 상위 25%).
 * 변경 시 analysis/page.tsx + factor-explanations.ts callsite 자동 동기.
 */
export const WAR_STRONG = 20.0;

/**
 * 팀 WAR 배지 약세 임계 — wave-345 (cycle 1682).
 * war_total ≤ 본 값 시 orange color (약세) 표시.
 * 8.0 = KBO 하위권 팀 시즌 누적 WAR (리그 평균 ~14 기준 하위 25%).
 * WAR_STRONG 의 보수. 변경 시 양쪽 동시 조정.
 */
export const WAR_WEAK = 8.0;

/**
 * WAR 직접 대결 배지 최소 차이 — wave-367 (cycle 1707).
 * wave-390: computeCompositeDuel.ts composite 계산. wave-444: analysis/page.tsx 격차(Δ) 표시.
 * wave-508: analysis/page.tsx AI 예측 카드 직접 대결 배지 (cycle 1875).
 * |homeWar - awayWar| ≥ 본 값 시 "WAR [팀] 강세" 배지 표시.
 * 5.0 = KBO 팀 WAR 범위(8~25) 기준 의미있는 격차 (~33% gap at midrange 14).
 * 변경 시 analysis/page.tsx wave-367/444/508/521 + computeCompositeDuel.ts callsite 동시 조정.
 * wave-521: analysis/page.tsx 이번 주 남은 경기 카드 WAR 직접 대결 배지 callsite 추가 (cycle 1891).
 */
export const WAR_DUEL_MIN = 5.0;

/**
 * 경기 유형 배지 임계값 — wave-347 (cycle 1684).
 * 양 팀 선발투수 FIP 평균이 본 값 미만 = "투수전 예상" 태그 표시.
 * SP_FIP_STRONG(3.5)~SP_FIP_WEAK(4.5) 중간 지점.
 * 변경 시 analysis/page.tsx gameTypeTag 계산 callsite 동시 조정.
 */
export const SP_AVG_FIP_DUEL = 4.0;

/**
 * SP_AVG_FIP_DUEL 의 sibling.
 * 양 팀 타선 wOBA 평균이 본 값 초과 = "타격전 예상" 태그 표시.
 * LINEUP_WOBA_WEAK_TAG(0.30)~LINEUP_WOBA_STRONG_TAG(0.34) 중간 지점.
 * 변경 시 analysis/page.tsx gameTypeTag 계산 callsite 동시 조정.
 */
export const LINEUP_AVG_WOBA_HITTER = 0.32;

/**
 * 예측 승률 "우세 뚜렷" 태그 상한 임계 — wave-350 (cycle 1687).
 * buildGameOverview: homeWinProb ≥ 본 값 = "우세 뚜렷" 태그 표시.
 * 60% 이상 = 홈팀이 명확한 우위. TEAM_STRENGTH_FORM_STRONG(0.6) / H2H_DOMINANT_RATE(0.6) 와
 * 수치 동일하나 의미 다름 — 팀 폼/상대전적 승률 vs AI 예측 확률 별개 개념.
 * 변경 시 factor-explanations.ts buildGameOverview callsite 자동 동기.
 */
export const WIN_PROB_DOMINANT_HI = 0.6;

/**
 * 예측 승률 "우세 뚜렷" 태그 하한 임계 — wave-350 (cycle 1687).
 * buildGameOverview: homeWinProb ≤ 본 값 = "우세 뚜렷" 태그 표시 (원정팀 우세).
 * 40% 이하 = 원정팀이 명확한 우위. WIN_PROB_DOMINANT_HI 의 보수.
 * 변경 시 factor-explanations.ts buildGameOverview callsite 자동 동기.
 */
export const WIN_PROB_DOMINANT_LO = 0.4;

/**
 * 선발 xFIP-FIP 갭 배지 — wave-353 (cycle 1691).
 * xFIP - FIP > 본 값 시 FIP 회귀 위험 신호 (↑ 표시).
 * FIP 보다 xFIP 가 높다 = 홈런 허용률 정상화 시 성적 악화 가능.
 * 0.5 = KBO 투수 성적 유의미 갭 수준 (FIP ≈ xFIP 오차 범위 ~±0.3 초과).
 * wave-440: 팩터 수렴 픽 xFIP 행 회귀/반등 방향 표시 callsite 추가 (cycle 1809).
 * 변경 시 analysis/page.tsx wave-353/440 callsite 자동 동기.
 */
export const SP_XFIP_GAP_REGRESS = 0.5;

/**
 * 선발 xFIP-FIP 갭 배지 — wave-353 (cycle 1691).
 * FIP - xFIP > 본 값 시 FIP 반등 가능 신호 (↓ 표시).
 * FIP 보다 xFIP 가 낮다 = 홈런 허용 재수 없어 FIP 불리, 개선 가능.
 * wave-440: 팩터 수렴 픽 xFIP 행 회귀/반등 방향 표시 callsite 추가 (cycle 1809).
 * SP_XFIP_GAP_REGRESS 의 보수. 변경 시 양쪽 동시 조정.
 */
export const SP_XFIP_GAP_BOUNCE = 0.5;

/**
 * 팀별 예측 편향 갭 — wave-354 (cycle 1692).
 * |예측 승률 - 실제 승률| > 본 값 시 "과잉예측"/"과소예측" 레이블 표시.
 * 20pp = KBO 시즌 단위 팀별 편향의 유의미한 과잉/과소 수준.
 * 변경 시 TeamBiasTable.tsx biasLabel callsite 자동 동기.
 */
export const TEAM_BIAS_OVERFIT = 0.20;

/**
 * 팀별 예측 편향 강조 임계 — wave-354 (cycle 1692).
 * |예측 승률 - 실제 승률| > 본 값 시 적색/청색 강조 표시.
 * 15pp = 경계 수준 (TEAM_BIAS_OVERFIT=20pp 미만, 주의 필요 구간).
 * 변경 시 TeamBiasTable.tsx gapColor callsite 자동 동기.
 */
export const TEAM_BIAS_HIGHLIGHT = 0.15;

/**
 * 팀별 예측 편향 중립 구간 — wave-354 (cycle 1692).
 * |예측 승률 - 실제 승률| ≤ 본 값 시 브랜드 색(정상) 표시.
 * 5pp = 오차 범위 내 (중립).
 * 변경 시 TeamBiasTable.tsx gapColor callsite 자동 동기.
 */
export const TEAM_BIAS_NEUTRAL = 0.05;

/**
 * 팀별 적중률 이상치 갭 — wave-354 (cycle 1692).
 * 전체 적중률 - 팀 적중률 > 본 값 시 "이상치" 레이블 표시.
 * 15pp = 팀 차원 성능 이상치 유의 수준.
 * 변경 시 accuracy/page.tsx isOutlier callsite 자동 동기.
 */
export const ACC_OUTLIER_GAP = 0.15;

/**
 * 통계 기반 최우선 경기 선택 최소 엣지 — wave-354 (cycle 1692).
 * |homeWinProb - 0.5| ≥ 본 값인 경기만 TopStatPick 후보로 집계.
 * WINNER_PROB_LEAN(0.55) - 0.5 = 0.05 유도값. WINNER_PROB_LEAN 변경 시 함께 조정.
 * 변경 시 page.tsx selectTopStatPick callsite 자동 동기.
 */
export const TOP_STAT_PICK_EDGE_MIN = 0.05;

/**
 * 타선 wOBA 직접 대결 배지 최소 차이 임계 — wave-355 (cycle 1693).
 * |homeLineupWoba - awayLineupWoba| ≥ 본 값 시 "타선 홈/원정 강세" 태그 표시.
 * 0.020 = 20 wOBA 포인트 = KBO 리그 내 타선 유의미한 차이 수준
 * (LINEUP_WOBA_WEAK_TAG~LINEUP_WOBA_STRONG_TAG 범위 0.040 의 절반).
 * 변경 시 analysis/page.tsx wave-355/442/501/517 + computeCompositeDuel.ts callsite 동시 조정.
 * wave-509: computeCompositeDuel.ts callsite 추가 (cycle 1876).
 * wave-517: analysis/page.tsx 이번 주 남은 경기 카드 callsite 추가 (cycle 1885).
 */
export const LINEUP_WOBA_DUEL_MIN = 0.020;

/**
 * 선발투수 FIP 직접 대결 배지 최소 차이 임계 — wave-363 (cycle 1702).
 * |awaySPFip - homeSPFip| ≥ 본 값 시 "선발 {팀} 강세" 배지 표시.
 * FIP 낮을수록 유리. 0.5 = SP_FIP_STRONG(3.5)~SP_FIP_WEAK(4.5) 범위(1.0)의 절반.
 * 선발 투수 1인 기준 FIP 0.5 차 = KBO 리그 에이스-평균 경계 수준.
 * 변경 시 analysis/page.tsx wave-363/446/499/517 + computeCompositeDuel.ts callsite 동시 조정.
 * wave-509: computeCompositeDuel.ts callsite 추가 (cycle 1876).
 * wave-517: analysis/page.tsx 이번 주 남은 경기 카드 callsite 추가 (cycle 1885).
 */
export const SP_FIP_DUEL_MIN = 0.5;

/**
 * 선발투수 xFIP 직접 대결 배지 최소 차이 임계 — wave-371 (cycle 1711).
 * |awaySPXfip - homeSPXfip| ≥ 본 값 시 "xFIP {팀} 강세" 배지 표시.
 * xFIP 낮을수록 유리 (FIP 동일 방향). SP_FIP_DUEL_MIN 과 동일 0.5.
 * 변경 시 analysis/page.tsx wave-371/513/521 + computeCompositeDuel.ts callsite 동시 조정.
 * wave-509: computeCompositeDuel.ts callsite 추가 (cycle 1876).
 * wave-513: analysis/page.tsx 오늘 AI 예측 카드 직접 대결 배지 callsite 추가 (cycle 1880).
 * wave-521: analysis/page.tsx 이번 주 남은 경기 카드 xFIP 직접 대결 배지 callsite 추가 (cycle 1891).
 */
export const SP_XFIP_DUEL_MIN = 0.5;

/**
 * 구장 행 PF 편차(Δ) 표시 최소 임계 — wave-450 (cycle 1810).
 * |parkPf - 100| ≥ 본 값 시 "Δ+X" / "Δ-X" 수치 명시.
 * parkPf 100 = 중립 기준. 3 = 타자/투수 친화 최소 의미 차이.
 * 적용 팀 예: SS(Δ+8) / WO(Δ-8) / SK(Δ+5) / LG(Δ-5) / LT(Δ+3).
 * 비적용 팀: HT(0) / NC(0) / HH(Δ+1) / KT(Δ-2).
 * 변경 시 analysis/page.tsx wave-450 callsite 자동 동기.
 */
export const PARK_FACTOR_DELTA_MIN = 3;

/**
 * 종합 우세 배지 팩터 임계 — wave-365 (cycle 1705), wave-368 WAR 추가 (cycle 1708), wave-379 Elo 추가 (cycle 1722), wave-381 최근폼 추가 (cycle 1723), wave-383 상대전적 추가 (cycle 1725), wave-386 선발xFIP 추가 (cycle 1729), wave-388 구장보정 추가 (cycle 1732).
 * wOBA/SFR/불펜FIP/선발FIP/WAR/Elo/최근폼/상대전적/선발xFIP/구장보정 10개 직접 대결 결과 집계 시
 * 한 팀이 본 값 이상 팩터에서 우세 → "N팩터 우세" 배지 표시.
 * 3/10 이상 = 명확한 다수 우세 기준.
 */
export const COMPOSITE_DUEL_THRESHOLD = 3;

/**
 * 종합 우세 배지 최소 유효 팩터 수 — wave-365 (cycle 1705), wave-368 WAR 추가 (cycle 1708), wave-379 Elo 추가 (cycle 1722), wave-381 최근폼 추가 (cycle 1723), wave-383 상대전적 추가 (cycle 1725), wave-386 선발xFIP 추가 (cycle 1729), wave-388 구장보정 추가 (cycle 1732).
 * null pair 포함 시 집계 신뢰도 보장을 위해
 * 유효(non-null) 팩터 쌍이 본 값 미만이면 배지 표시 안 함.
 * WAR/Elo/최근폼/상대전적/선발xFIP/구장보정 6개 optional(항상 가용 X) — 4/10 이상 유효 시 집계.
 * · wave-424 rolling 성적 getRecentConvergencePickRecord (cycle 1778): 동일 조건 재사용.
 * · wave-475 예정 경기 팩터 N:M 표시 (cycle 1837): getThisWeekRemainingGames computeCompositeDuel gate — validCount ≥ 본 값 시 UpcomingScheduledGame.factorFavoredCount/factorAgainstCount/convergenceNetScore 박제.
 * · wave-478 game/[id] 비수렴 경기 팩터 N:M 균형 배지 (cycle 1840): analysis/game/[id]/page.tsx — !isConvergencePick 경기에서 validCount ≥ 본 값 시 N:M 균형 배지 표시 (wave-473 LIST 대칭).
 * · wave-480 game/[id] 비수렴 N:M 배지 팩터 레이블 표시 (cycle 1843): analysis/game/[id]/page.tsx — COMPOSITE_DUEL_FACTOR_LABEL_LIMIT 수 만큼 favoredSlugs → FACTOR_LABELS_SHORT 인라인 표시 (wave-430 LIST 수렴 패턴 대칭).
 * · wave-482 analysis/page.tsx 비수렴 LIST 배지 (cycle 1845): analysis/page.tsx — duel.validCount ≥ 본 값 시 factorFavoredCount/factorAgainstCount/convergenceNetScore 박제 (wave-478 game/[id] LIST 대칭).
 * · wave-484 analysis/page.tsx 이번 주 남은 경기 비수렴 레이블 (cycle 1847): analysis/page.tsx — duel.validCount ≥ 본 값 시 factorFavoredSlugs 박제 — 비수렴 단축 레이블 gate (wave-480 game/[id] 레이블 대칭).
 */
export const COMPOSITE_DUEL_MIN_VALID = 4;

/**
 * 비수렴 경기 팩터 N:M 배지 — 우세 팩터 단축 레이블 최대 표시 수 — wave-480 (cycle 1843).
 * analysis/game/[id]/page.tsx wave-478 badge: favoredSlugs.slice(0, 본 값) → FACTOR_LABELS_SHORT 매핑 인라인 표시.
 * 3 이하 유지 권장 — 4+ 시 배지 줄바꿈 발생.
 * · wave-482 analysis/page.tsx 비수렴 LIST 배지 팩터 레이블 표시 (cycle 1845): analysis/page.tsx — !isPickGame: (pickFavoredHome ? compositeDuelHomeSlugs : compositeDuelAwaySlugs).slice(0, 본 값) → FACTOR_LABELS_SHORT 매핑 인라인 표시 (wave-480 DETAIL 대칭).
 * · wave-484 analysis/page.tsx 이번 주 남은 경기 비수렴 LIST 배지 팩터 레이블 표시 (cycle 1847): UpcomingScheduledGame.factorFavoredSlugs 박제 — !isPickGame: factorFavoredSlugs.slice(0, 본 값) → FACTOR_LABELS_SHORT 매핑 인라인 표시 (wave-480/482 3-way 대칭 완성).
 */
export const COMPOSITE_DUEL_FACTOR_LABEL_LIMIT = 3;

/**
 * 팩터 수렴 픽 최소 팩터 우세 수 — wave-390 (cycle 1734), wave-392 top-3 복수 표시 (cycle 1736).
 * |homeWins - awayWins| ≥ 본 값 시 "팩터 수렴 픽" 섹션 표시. FACTOR_PICK_TOP_GAMES 경기까지 표시.
 * · wave-415 오늘 AI 예측 카드 인라인 배지 isPickGame 조건 (cycle 1766): |compositeDuelScore| ≥ 본 값 시 배지 표시.
 * · wave-416 팩터-모델 합치 isPickModelAgree 조건 (cycle 1769): isPickGame 통해 간접 의존.
 * · wave-424 rolling 성적 getRecentConvergencePickRecord (cycle 1778): |duel.netScore| ≥ 본 값 시 rolling 집계 포함.
 * · wave-473 팩터 N:M 균형 표시 확장 (cycle 1835): factorFavoredCount != null(homeWins/awayWins non-null, favored-first 포맷) — isPickGame colored·bold, 비수렴 gray. wave-415 isPickGame 조건 → factorFavoredCount != null 확장. 변경 시 analysis/page.tsx wave-415·473 factorHasData callsite 동시 조정.
 * 10팩터 중 7개 이상 한쪽 팀 우세 = 70% 팩터 정렬.
 */
export const FACTOR_PICK_MIN_FACTORS = 7;

/**
 * 팩터 수렴 픽 최대 표시 경기 수 — wave-392 (cycle 1736), wave-406 상수 추출 (cycle 1752).
 * analysis/page.tsx factorPickGames .slice(0, FACTOR_PICK_TOP_GAMES).
 * 수렴도 내림차순 정렬 후 상위 N경기만 표시.
 */
export const FACTOR_PICK_TOP_GAMES = 3;

/**
 * 팩터 수렴 픽 강세 임계 — wave-408 (cycle 1755). · wave-415 배지 색상 (cycle 1766). · wave-463 game/[id] "강수렴" 레이블 칩 (cycle 1823). · wave-465 analysis/page.tsx "강수렴" 레이블 칩 (cycle 1825). · wave-467 analysis/page.tsx sectionHasComplete=false 조건 (cycle 1828). · wave-475 예정 경기 팩터 N:M 색상 brand 티어 (cycle 1837): |convergenceNetScore| ≥ 본 값 시 text-brand-500 (isComplete=false 전제). · wave-523 analysis/page.tsx topUpcomingPickGameId 이번 주 수렴 TOP픽 배지 (cycle 1892): |convergenceNetScore| ≥ 본 값 = 이번 주 남은 경기 ★ TOP픽 배지 후보. · wave-525 analysis/page.tsx strongUpcomingPickGameIds Set 이번 주 강수렴 픽 복수 배지 (cycle 1894): |convergenceNetScore| ≥ 본 값 = ⚡ 픽 배지 후보 (TOP픽 제외, strongUpcomingPickCount 카운트 배지 포함).
 * |compositeDuelScore| ≥ 본 값 시 수렴 강도 색상 brand(파랑) + '강수렴' 레이블 칩 (isComplete=false 전제) 표시.
 * wave-463: isStrong = !isComplete && convStrength ≥ 8 → "강수렴" 텍스트 레이블 칩 표시 (game/[id]). wave-465: 동일 기준 analysis/page.tsx 적용. wave-467: sectionHasComplete = factorPickGames.some ≥ FACTOR_PICK_COMPLETE 조건 false 분기 (brand 유지).
 * 10팩터 중 8개 이상 한쪽 팀 우세 = 80% 팩터 정렬.
 * FACTOR_PICK_MIN_FACTORS(7)=임계, FACTOR_PICK_STRONG(8)=강수렴, FACTOR_PICK_COMPLETE(10)=완전수렴.
 */
export const FACTOR_PICK_STRONG = 8;

/**
 * 팩터 수렴 픽 완전 수렴 임계 — wave-408 (cycle 1755). · wave-415 배지 색상 (cycle 1766). · wave-452 game/[id] amber 배지 (cycle 1812). · wave-454 chip amber 색상 (cycle 1814). · wave-456 !isComplete opponent chip 조건 (cycle 1816). · wave-459 analysis/page.tsx isComplete chip 색상 (cycle 1819). · wave-461 game/[id]/page.tsx 합치 칩(✓ 합치) amber 3-tier 색상 (cycle 1822). · wave-463 game/[id]/page.tsx '완전수렴' 레이블 칩 (cycle 1823). · wave-465 analysis/page.tsx '완전수렴' 레이블 칩 (cycle 1825). · wave-467 analysis/page.tsx sectionHasComplete — 섹션 border/bg amber upgrade (cycle 1828). · wave-475 예정 경기 팩터 N:M 색상 amber 티어 (cycle 1837): |convergenceNetScore| ≥ 본 값 시 text-[var(--color-accent)] 골드 색상.
 * |compositeDuelScore| ≥ 본 값 시: analysis/page.tsx = accent(골드) 색상·amber 칩·'완전수렴' 레이블 칩 (wave-459/wave-465) + 섹션 container amber border/bg + 제목/성적 텍스트 amber (wave-467), game/[id]/page.tsx = amber 배경 배지 + amber 칩 + 합치 칩 amber + '완전수렴' 레이블 칩 (wave-461/wave-463). false 시 상대 팀 우세 팩터 칩 표시 (wave-456).
 * 10팩터 전부 한쪽 팀 우세 = 100% 팩터 정렬.
 */
export const FACTOR_PICK_COMPLETE = 10;

/**
 * MLB composite duel 최소 유효 팩터 수 — plan #24 Phase 3c (cycle 2070).
 * MLB 는 elo/recent_form/head_to_head/sfr 4팩터가 미구현(전량 null)이라 KBO 10팩터 중
 * 6팩터(lineup_woba/bullpen_fip/sp_fip/sp_xfip/war/park_factor)만 유효 가능 —
 * COMPOSITE_DUEL_MIN_VALID(4/10)와 동일 비율(40%)로 스케일.
 */
export const MLB_COMPOSITE_DUEL_MIN_VALID = 3;

/**
 * MLB 팩터 수렴 픽 강수렴 임계 — 유효 최대 6팩터 기준 5/6(83%) ≈ KBO FACTOR_PICK_STRONG(8/10=80%).
 */
export const MLB_FACTOR_PICK_STRONG = 5;

/**
 * MLB 팩터 수렴 픽 완전수렴 임계 — 유효 최대 6팩터 전부 한쪽 우세.
 */
export const MLB_FACTOR_PICK_COMPLETE = 6;

/**
 * 팩터 수렴 픽 가중 우위 총합 기준 — wave-420 (cycle 1773), wave-421 파생값 전환 (cycle 1774).
 * ACTIVE_FACTOR_KEYS DEFAULT_WEIGHTS 합 파생 — DEFAULT_WEIGHTS 변경 시 자동 동기 (park_weather/umpire_sz 제외).
 * favoredSlugs.reduce(sum, DEFAULT_WEIGHTS[slug]) / FACTOR_PICK_WEIGHT_TOTAL * 100 = 가중 우위 %.
 */
export const FACTOR_PICK_WEIGHT_TOTAL = ACTIVE_FACTOR_KEYS.reduce<number>(
  (acc, key) => acc + DEFAULT_WEIGHTS[key],
  0
);

/**
 * 팩터 수렴 픽 rolling 성적 최근 경기 수 — wave-425 (cycle 1778).
 * getRecentConvergencePickRecord 기본 window 크기.
 * 주별 경계 없이 최근 N건 완료 수렴 픽 집계 → 올스타 브레이크 등 주별 경계 0건 방어.
 * RECENT_FORM_GAMES(10, 예측 모델용) 와 별개 — display 전용 rolling window.
 * · wave-461 convergenceRecord.ts lib 분리 — analysis/page.tsx + game/[id]/page.tsx 양쪽 사용 (cycle 1822).
 */
export const CONVERGENCE_RECORD_RECENT_LIMIT = 10;

/**
 * 팩터 수렴 픽 rolling 성적 lookback 기간 (일) — wave-425 (cycle 1778).
 * getRecentConvergencePickRecord 에서 game_date >= today - N days 쿼리 범위.
 * 45일 = 시즌 중 약 6주 — 충분한 경기 수(최소 20경기) 확보하면서 stale 데이터 방어.
 * · wave-461 convergenceRecord.ts lib 분리 — game/[id]/page.tsx 성적 라인 쿼리 확장 (cycle 1822).
 */
export const CONVERGENCE_RECORD_LOOKBACK_DAYS = 45;

/**
 * 팩터 수렴 픽 날짜 범위 기준 전체 집계 sentinel — wave-589 (cycle 1966).
 * getRecentConvergencePickRecord(limit, ...) 에서 startDate 가 제공되면 함수 내부가
 * effectiveLimit = Number.MAX_SAFE_INTEGER 로 자동 덮어씀 (convergenceRecord.ts getRecentConvergencePickRecord 내부, 파일 성장으로 line 번호 drift 방지 위해 함수명만 참조).
 * 주간/월간/시즌 리뷰 페이지에서 날짜 범위 내 모든 수렴 픽을 조회할 때 사용.
 */
export const CONVERGENCE_RECORD_ALL_LIMIT = Number.MAX_SAFE_INTEGER;

/**
 * 이번 주 남은 경기 팀별 수렴 우위 현황 최대 표시 팀 수 — wave-531 (cycle 1900).
 * analysis/page.tsx thisWeekRemainingGames 에서 |convergenceNetScore| ≥ FACTOR_PICK_MIN_FACTORS 인 경기의 우세 팀 집계.
 * 수렴 픽 우위 경기 수 내림차순 정렬 후 상위 N팀만 표시.
 * 변경 시 analysis/page.tsx wave-531 upcomingConvergenceTeams 슬라이스 callsite 동시 조정.
 */
export const UPCOMING_CONVERGENCE_TEAM_LIMIT = 5;

/**
 * wave-557: 강수렴 픽 팀별 시즌 성적 최소 경기 수 임계.
 * 팀이 강수렴 픽으로 지목된 경기가 본 값 미만이면 표시 생략 (소표본 노이즈 차단).
 * 변경 시 convergenceRecord.ts getConvergencePickTeamStats + analysis/page.tsx wave-557 callsite 동시 조정.
 */
export const CONVERGENCE_TEAM_STATS_MIN_PICKS = 3;

/**
 * wave-559: 강수렴 픽 홈/어웨이 분리 성적 최소 경기 수 임계.
 * 홈 지목 또는 어웨이 지목 경기가 본 값 미만이면 표시 생략 (소표본 노이즈 차단).
 * 변경 시 convergenceRecord.ts getConvergencePickHomeAwaySplit + analysis/page.tsx wave-559 callsite 동시 조정.
 */
export const CONVERGENCE_HOME_AWAY_MIN_PICKS = 5;

/**
 * wave-599: 강수렴 픽 요일별 분리 성적 최소 경기 수 임계.
 * 특정 요일 지목 경기가 본 값 미만이면 표시 생략 (소표본 노이즈 차단, CONVERGENCE_TEAM_STATS_MIN_PICKS 동일 기준 — 7개 요일 버킷도 팀 버킷과 유사한 표본 분산).
 * 변경 시 convergenceRecord.ts getConvergencePickDayOfWeekSplit + reviews/page.tsx wave-599 callsite 동시 조정.
 */
export const CONVERGENCE_DAY_OF_WEEK_MIN_PICKS = 3;

/**
 * 한글 요일 라벨 (0=일 ~ 6=토, JS Date.getDay()/getUTCDay() 인덱스와 동일 순서).
 * review-code(heavy) cycle 1980: page.tsx / debug/factor-correlation / buildAccuracyData.ts / components/reviews/ConvergenceDayOfWeekBadges.tsx
 * 4곳에 동일 배열이 독립 중복 정의되어 있던 걸 통합 (각 파일의 요일 인덱스 산출 방식 — UTC 정오 앵커 / +09:00 오프셋 / KST_OFFSET_MS / 로컬 Date 조립 — 은 파일별 타임존 처리 사정이 달라 그대로 유지, 라벨 배열만 단일화).
 */
export const WEEKDAY_LABELS_KO = ['일', '월', '화', '수', '목', '금', '토'] as const;

/**
 * 영문 요일 라벨 (0=Sun ~ 6=Sat, WEEKDAY_LABELS_KO 와 동일 순서 — JS Date.getDay() 인덱스 대응).
 * en/mlb/reviews 요일별 수렴 픽 배지 (wave-659, cycle 2339) — WEEKDAY_LABELS_EN_MON_FIRST 는
 * 월요일 시작이라 순서가 달라 이 인덱스 순서엔 재사용 불가, 신규 배열 필요.
 */
export const WEEKDAY_LABELS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/**
 * 한글 요일 라벨 (월요일 시작 — 캘린더 그리드 / 히트맵 열 순서용, WEEKDAY_LABELS_KO 와 별개 순서).
 * review-code(heavy) cycle 1987: calendar/page.tsx / ScoringRuleDayHeatmap.tsx 2곳 독립 중복 정의 통합 —
 * cycle 1980 WEEKDAY_LABELS_KO 통합과 동일 family, 순서만 다름(월요일 시작).
 */
export const WEEKDAY_LABELS_KO_MON_FIRST = ['월', '화', '수', '목', '금', '토', '일'] as const;

/**
 * 영문 요일 라벨 (월요일 시작 — WEEKDAY_LABELS_KO_MON_FIRST EN 대응, /en/mlb/calendar 캘린더 그리드용).
 */
export const WEEKDAY_LABELS_EN_MON_FIRST = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

/**
 * JS Date.getDay() 인덱스(0=일~6=토)를 월요일 시작 순서로 재배열하기 위한 인덱스 배열.
 * review-code(heavy) cycle 1989: buildAccuracyData.ts (DOW_ORDER) / ScoringRuleDayHeatmap.tsx (DAY_ORDER)
 * 2곳에 동일 숫자 배열이 독립 중복 정의되어 있던 걸 통합 — WEEKDAY_LABELS_KO_MON_FIRST 와 짝을 이루는
 * 인덱스 버전 (cycle 1980/1987 라벨 문자열 family 와 동일 패턴, 표현만 숫자).
 */
export const WEEKDAY_ORDER_MON_FIRST = [1, 2, 3, 4, 5, 6, 0] as const;

/**
 * wave-566: 수렴 픽 streak 최소 길이 임계 — 2경기 이상 연속 시만 streak 표시.
 * computeConvergenceStreak / computeConvergenceBestStreak 양쪽 공통 기준.
 * 1경기 단발 = streak 의미 없음 → null 반환. 2연승/2연패부터 배지 표시.
 * 변경 시 convergenceRecord.ts computeConvergenceStreak + computeConvergenceBestStreak callsite 동시 조정.
 */
export const CONVERGENCE_STREAK_MIN_LENGTH = 2;

/**
 * review-code(heavy) cycle 2043: buildTeamProfile.ts (TEAM_STREAK_MIN_LENGTH) /
 * buildMatchupProfile.ts (MATCHUP_STREAK_MIN_LENGTH) 양쪽에 "1승/1패만으론 스트릭 아님"
 * 이라는 동일 기준(=2)이 주석으로만 서로 참조하며 독립 정의되어 있던 걸 통합.
 * 두 함수 자체(computeTeamStreak / computeMatchupStreak)는 리턴 타입이 달라
 * (win/loss 결과 vs 상대 teamCode) 로직 통합은 부적절 — 임계값만 단일 source.
 */
export const WIN_LOSS_STREAK_MIN_LENGTH = 2;

/**
 * wave-560: 강수렴 픽 홈/어웨이·팀별 성적 배지 "낮음" 색상 임계 (%).
 * convergence pick 승률 ≤ 본 값 시 red 배지 (랜덤 이하 — 반대 팀이 유력한 신호).
 * 상한 임계 = ACCURACY_GOOD_PCT(60). 이 값 미만 ~ ACCURACY_GOOD_PCT 미만 = neutral(gray).
 * 변경 시 analysis/page.tsx wave-557/559 팀별·홈어웨이 배지 callsite 동시 조정.
 */
export const CONVERGENCE_BADGE_LOW_PCT = 40;

/**
 * 최근폼 직접 대결 배지 최소 차이 임계 — wave-373 (cycle 1714).
 * |homeRecentForm - awayRecentForm| ≥ 본 값 시 "폼 {팀} 강세" 배지 표시.
 * 최근폼 = 최근 RECENT_FORM_GAMES(10) 경기 승률. 10pp 차 = 2경기 차 수준.
 * 변경 시 analysis/page.tsx wave-373/511/521 + computeCompositeDuel.ts (wave-381) + analysis/page.tsx wave-448 격차(Δ) callsite 동시 조정.
 * wave-509: computeCompositeDuel.ts 파일명 명시 (cycle 1876).
 * wave-511: analysis/page.tsx AI 예측 카드 직접 대결 배지 (cycle 1877).
 * wave-521: analysis/page.tsx 이번 주 남은 경기 카드 최근폼 직접 대결 배지 callsite 추가 (cycle 1891).
 */
export const RECENT_FORM_DUEL_MIN = 0.10;

/**
 * wave-452: 게임 상세 페이지 팩터 수렴 픽 배지 가중 우위 강조 임계값 (%). · wave-454 chip brand 색상 (cycle 1814). · wave-459 analysis/page.tsx isWeightStrong chip 색상 (cycle 1819).
 * favoredWeightPct >= 본 값 시 brand 색상 배지·칩 강조 (가중치 기반 강수렴 시각화).
 * 단, FACTOR_PICK_COMPLETE(10팩터) 조건 우선 → amber 배지·칩. brand 는 isComplete=false 일 때만 적용.
 * FACTOR_PICK_STRONG(8팩터)·FACTOR_PICK_COMPLETE(10팩터) 와 별개 — 팩터 수 아닌 가중 비율 기준.
 * 변경 시 analysis/game/[id]/page.tsx wave-452 배지 callsite + wave-454 chip callsite + analysis/page.tsx wave-459 chip callsite 동시 조정.
 */
export const CONVERGENCE_BADGE_WEIGHT_STRONG_PCT = 70;

/**
 * wave-469: 분석 목록 메인 게임 카드 topFactors 배지 brand 임계 — impact ≥ 0.18 (factor value ≥ 0.68 or ≤ 0.32).
 * impact = |factor value - NEUTRAL_FACTOR| (0 ~ 0.5 범위).
 * TOPFACTOR_STRONG_IMPACT(0.18) ≤ impact < TOPFACTOR_COMPLETE_IMPACT(0.30) → brand 색상.
 * impact ≥ TOPFACTOR_COMPLETE_IMPACT(0.30) → amber 색상.
 * 변경 시 analysis/page.tsx topFactors 렌더 callsite (wave-469) 동시 조정.
 */
export const TOPFACTOR_STRONG_IMPACT = 0.18;
/** wave-469: topFactors 배지 amber 임계 — impact ≥ 0.30 (factor value ≥ 0.80 or ≤ 0.20). */
export const TOPFACTOR_COMPLETE_IMPACT = 0.30;
/** wave-471: topFactors 배지 수치 노출 임계 — impact ≥ 0.05 (impactPp=Math.round(impact*100) ≥ 5) 시 '+{impactPp}' 표시. 변경 시 analysis/page.tsx wave-471 impact 수치 callsite 동시 조정. */
export const TOPFACTOR_IMPACT_MIN_DISPLAY = 0.05;

/**
 * review-code(heavy) cycle 2046: buildMatchupProfile.ts (MATCHUP_RECENT_RECORD_WINDOW) /
 * buildTeamProfile.ts (TEAM_RECENT_RECORD_WINDOW) 양쪽에 "최근 5경기 폼 스냅샷"
 * 이라는 동일 기준(=5)이 주석으로만 서로 참조하며 독립 정의되어 있던 걸 통합.
 * computeMatchupRecentRecord / computeTeamRecentRecord 자체는 리턴 타입이 달라
 * (aWins/bWins vs wins/losses) 로직 통합은 부적절 — window/최소표본 임계값만 단일 source.
 */
export const RECENT_RECORD_WINDOW = 5;
/** 최근 기록 최소 표본 — 1경기만으론 "최근 전적"이라 부르기 애매해 배제. RECENT_RECORD_WINDOW 와 동일 cycle 2046 통합. */
export const RECENT_RECORD_MIN_GAMES = 2;

/**
 * review-code(heavy) cycle 2048: buildMatchupProfile.ts / buildTeamProfile.ts 양쪽에
 * computeAvgMarginFromFinalGames·computeMarginCountFromFinalGames 호출 시 넘기는
 * minGames/margin 임계값이 (MATCHUP 접두어, TEAM 접두어만 다르고) 동일 값으로 독립 중복
 * 정의돼있던 것 통합. 헬퍼 함수 자체는 cycle 2034/2036 에 이미 단일 source화됐으나
 * 호출부 상수는 남아있던 잔여 gap.
 */
export const MARGIN_AVG_MIN_GAMES = 2;
/** 콜드게임(대량 득점차) 판정 기준 — |scoreA - scoreB| 10점 이상. MARGIN_AVG_MIN_GAMES 와 동일 cycle 2048 통합. */
export const MARGIN_BLOWOUT_THRESHOLD = 10;
/** 콜드게임 횟수 최소 표본 — 1~2경기 중 콜드게임 유무는 "성향"이라 부르기 애매해 배제. */
export const MARGIN_BLOWOUT_MIN_GAMES = 3;
/** 박빙 승부(한 점차) 판정 기준 — |scoreA - scoreB| == 1. */
export const MARGIN_CLOSE_GAME_THRESHOLD = 1;
/** 박빙 승부 횟수 최소 표본 — blowout 과 동일 기준. */
export const MARGIN_CLOSE_GAME_MIN_GAMES = 3;
/** 홈/원정 편중 판정 — 벤뉴(홈/원정)당 최소 표본. */
export const VENUE_SPLIT_MIN_GAMES_PER_VENUE = 2;
/** 홈/원정 승률 차이가 이 %p 이상이어야 "편중" 으로 언급 — 우연한 소표본 노이즈 배제. */
export const VENUE_SPLIT_MIN_GAP_PCT = 40;

/**
 * explore-idea(heavy) cycle 2049: 투수 프로필 페이지에 이 선수가 선발 등판한 경기의
 * 팀 실제 승/패 기록(팀 예측 적중률 accuracyRate 와는 별개 지표)이 없던 gap — appearances
 * 안 ourScore/opponentScore 는 이미 조회돼있었지만 W/L 집계가 없어 미사용이었음.
 * 1경기만으론 "이 투수 등판 시 성적"이라 부르기 애매해 배제 (RECENT_RECORD_MIN_GAMES 와 동일 기준).
 */
export const PITCHER_TEAM_RECORD_MIN_GAMES = 2;
