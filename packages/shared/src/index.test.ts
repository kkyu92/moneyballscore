import { describe, it, expect } from 'vitest';
import {
  KBO_TEAMS,
  KBO_TEAM_COUNT,
  KBO_HEAD_TO_HEAD_PAIRS,
  KBO_GAMES_PER_TEAM,
  KBO_REGULAR_SEASON_GAMES,
  MLB_TEAM_COUNT,
  MLB_GAMES_PER_TEAM,
  MLB_REGULAR_SEASON_GAMES,
  KBO_FACTOR_COUNT,
  KBO_TEAM_SHORT_NAME,
  DEFAULT_WEIGHTS,
  ACTIVE_FACTOR_KEYS,
  HOME_ADVANTAGE,
  HOME_ADVANTAGE_PCT,
  HOME_ELO_BONUS,
  HOME_ELO_BONUS_WIN_PROB_PCT,
  HOME_WIN_RATE_PCT,
  HOME_WIN_RATE_SAMPLE_N,
  HOME_WIN_RATE_CI_PP,
  getConfidenceColor,
  getConfidenceTierLabel,
  getAccuracyColor,
  shortTeamName,
  toKSTDateString,
  kstDateOffset,
  toKSTDisplayString,
  getKSTWeekRange,
  getKSTMondayUtcIso,
  getKSTMonthStartUtcIso,
  winnerProbOf,
  confToWinProb,
  classifyWinnerProb,
  WINNER_PROB_CONFIDENT,
  WINNER_PROB_CONFIDENT_PCT,
  WINNER_PROB_LEAN,
  WINNER_PROB_LEAN_PCT,
  SUNDAY_CAP_CONFIDENCE,
  SUNDAY_CAP_CONFIDENCE_PCT,
  WINNER_PROB_CLAMP_MIN,
  WINNER_PROB_CLAMP_MAX,
  clampWinnerProb,
  SMALL_SAMPLE_N,
  WINNER_TIER_LABEL,
  WINNER_TIER_EMOJI_POOL,
  pickTierEmoji,
  ACCURACY_BASELINE,
  BRIER_BASELINE,
  MIN_LEADERBOARD_PICKS,
  LEADERBOARD_TOP_N,
  USER_LEADERBOARD_DISPLAY_LIMIT,
  SEARCH_PLAYER_RESULT_LIMIT,
  SEARCH_DATE_DISPLAY_LIMIT,
  SEARCH_DATE_INDEX_LIMIT,
  STANDINGS_ISR_HOURS,
  STANDINGS_ISR_SECONDS,
  STANDINGS_REFRESH_LABEL_EN,
  STANDINGS_UPDATE_LABEL_EN,
  FEED_ISR_HOURS,
  FEED_ISR_SECONDS,
  ADS_TXT_ISR_HOURS,
  ADS_TXT_ISR_SECONDS,
  MLB_ISR_HOURS,
  MLB_ISR_SECONDS,
  MLB_LIVE_ISR_MINUTES,
  MLB_LIVE_ISR_SECONDS,
  TEAMS_ISR_MINUTES,
  TEAMS_ISR_SECONDS,
  PLAYERS_ISR_MINUTES,
  PLAYERS_ISR_SECONDS,
  LOTTO_ARCHIVE_ISR_HOURS,
  LOTTO_ARCHIVE_ISR_SECONDS,
  ACCURACY_ISR_HOURS,
  ACCURACY_ISR_SECONDS,
  SEASONS_ISR_MINUTES,
  SEASONS_ISR_SECONDS,
  PREDICTIONS_ISR_MINUTES,
  PREDICTIONS_ISR_SECONDS,
  REVIEWS_INDEX_ISR_MINUTES,
  REVIEWS_INDEX_ISR_SECONDS,
  REVIEWS_WEEKLY_ISR_MINUTES,
  REVIEWS_WEEKLY_ISR_SECONDS,
  REVIEWS_MONTHLY_ISR_HOURS,
  REVIEWS_MONTHLY_ISR_SECONDS,
  ANALYSIS_INDEX_ISR_HOURS,
  ANALYSIS_INDEX_ISR_SECONDS,
  ANALYSIS_GAME_ISR_MINUTES,
  ANALYSIS_GAME_ISR_SECONDS,
  MATCHUP_ISR_HOURS,
  MATCHUP_ISR_SECONDS,
  INSIGHTS_SERIES_ISR_HOURS,
  INSIGHTS_SERIES_ISR_SECONDS,
  LOTTO_ISR_HOURS,
  LOTTO_ISR_SECONDS,
  HOME_ISR_MINUTES,
  HOME_ISR_SECONDS,
  SITEMAP_ISR_HOURS,
  SITEMAP_ISR_SECONDS,
  CALENDAR_ISR_HOURS,
  CALENDAR_ISR_SECONDS,
  INSIGHTS_ISR_HOURS,
  INSIGHTS_ISR_SECONDS,
  V2_SHADOW_MONITOR_ISR_HOURS,
  V2_SHADOW_MONITOR_ISR_SECONDS,
  DASHBOARD_ISR_HOURS,
  DASHBOARD_ISR_SECONDS,
  LEADERBOARD_ISR_SECONDS,
  SEARCH_ISR_SECONDS,
  WEATHER_FETCH_REVALIDATE_SECONDS,
  KBO_SCORES_FETCH_REVALIDATE_SECONDS,
  KBO_OFFICIAL_FETCH_REVALIDATE_SECONDS,
  COPY_FEEDBACK_RESET_MS,
  SUPABASE_PAGE_SIZE,
  SCRAPER_RATE_LIMIT_DEFAULT_MS,
  SCRAPER_RATE_LIMIT_FANGRAPHS_KBO_MS,
  LLM_RETRY_BACKOFF_MS,
  LLM_TEMPERATURE_JUDGE,
  LLM_TEMPERATURE_TEAM,
  LOTTO_FETCH_TIMEOUT_CSV_MS,
  LOTTO_FETCH_TIMEOUT_DHLOTTERY_MS,
  LOTTO_FETCH_TIMEOUT_LOTTOLYZER_MS,
  LOTTO_FETCH_TIMEOUT_LOTTOLYZER_LATEST_MS,
  LLM_MAX_TOKENS_JUDGE,
  LLM_MAX_TOKENS_POSTVIEW_TEAM,
  LLM_MAX_TOKENS_POSTVIEW_JUDGE,
  LLM_MAX_TOKENS_TEAM,
  LLM_MAX_TOKENS_CALIBRATION,
  ANALYSIS_UPCOMING_LIMIT,
  MLB_ANALYSIS_UPCOMING_LIMIT,
  FACTOR_PICK_MIN_FACTORS,
  FACTOR_PICK_TOP_GAMES,
  FACTOR_PICK_STRONG,
  FACTOR_PICK_COMPLETE,
  UPCOMING_CONVERGENCE_TEAM_LIMIT,
  REVIEWS_HUB_RECENT_WEEKS,
  REVIEWS_HUB_RECENT_MONTHS,
  WEEKLY_REVIEW_NAV_LOOKBACK_WEEKS,
  MONTHLY_REVIEW_NAV_LOOKBACK_MONTHS,
  parseRecent10Record,
  computeAvgMarginFromFinalGames,
  computeFactorAveragesFromPerspectives,
  type FactorPerspective,
} from './index';

describe('KBO_TEAMS', () => {
  it('should have exactly 10 teams', () => {
    expect(Object.keys(KBO_TEAMS)).toHaveLength(10);
  });

  it('KBO_TEAM_COUNT should match KBO_TEAMS length (silent drift wave 76 guard)', () => {
    expect(KBO_TEAM_COUNT).toBe(Object.keys(KBO_TEAMS).length);
    expect(KBO_TEAM_COUNT).toBe(10);
  });

  it('KBO_FACTOR_COUNT should match ACTIVE_FACTOR_KEYS length (silent drift wave 83 guard)', () => {
    expect(KBO_FACTOR_COUNT).toBe(ACTIVE_FACTOR_KEYS.length);
    expect(KBO_FACTOR_COUNT).toBe(10);
  });

  it('KBO_HEAD_TO_HEAD_PAIRS should derive from KBO_TEAM_COUNT (silent drift wave 107 guard)', () => {
    expect(KBO_HEAD_TO_HEAD_PAIRS).toBe((KBO_TEAM_COUNT * (KBO_TEAM_COUNT - 1)) / 2);
    expect(KBO_HEAD_TO_HEAD_PAIRS).toBe(45);
  });

  it('KBO_REGULAR_SEASON_GAMES should derive from KBO_TEAM_COUNT * KBO_GAMES_PER_TEAM / 2 (silent drift wave 266 guard)', () => {
    expect(KBO_GAMES_PER_TEAM).toBe(144);
    expect(KBO_REGULAR_SEASON_GAMES).toBe((KBO_TEAM_COUNT * KBO_GAMES_PER_TEAM) / 2);
    expect(KBO_REGULAR_SEASON_GAMES).toBe(720);
  });

  it('MLB_REGULAR_SEASON_GAMES should derive from MLB_TEAM_COUNT * MLB_GAMES_PER_TEAM / 2 (silent drift wave 266 guard)', () => {
    expect(MLB_GAMES_PER_TEAM).toBe(162);
    expect(MLB_REGULAR_SEASON_GAMES).toBe((MLB_TEAM_COUNT * MLB_GAMES_PER_TEAM) / 2);
    expect(MLB_REGULAR_SEASON_GAMES).toBe(2430);
  });

  it('HOME_ELO_BONUS_WIN_PROB_PCT tracks HOME_ELO_BONUS Elo→prob approximation (silent drift wave 272 guard)', () => {
    expect(HOME_ELO_BONUS).toBe(24);
    expect(HOME_ELO_BONUS_WIN_PROB_PCT).toBe(3.4);
    const winProb = 1 / (1 + Math.pow(10, -HOME_ELO_BONUS / 400));
    const derivedPct = (winProb - 0.5) * 100;
    expect(derivedPct).toBeGreaterThan(HOME_ELO_BONUS_WIN_PROB_PCT - 0.2);
    expect(derivedPct).toBeLessThan(HOME_ELO_BONUS_WIN_PROB_PCT + 0.2);
  });

  it('MIN_LEADERBOARD_PICKS matches DB view HAVING clause (silent drift wave 116 guard)', () => {
    expect(MIN_LEADERBOARD_PICKS).toBe(5);
  });

  it('LEADERBOARD_TOP_N exposes players leaderboard display count (silent drift wave 288 guard)', () => {
    expect(LEADERBOARD_TOP_N).toBe(10);
  });

  it('USER_LEADERBOARD_DISPLAY_LIMIT exposes user leaderboard display limit (silent drift wave 289 guard)', () => {
    expect(USER_LEADERBOARD_DISPLAY_LIMIT).toBe(50);
  });

  it('SEARCH_PLAYER_RESULT_LIMIT exposes player search result limit (silent drift wave 292 guard)', () => {
    expect(SEARCH_PLAYER_RESULT_LIMIT).toBe(15);
  });

  it('SEARCH_DATE_DISPLAY_LIMIT exposes date search display limit (silent drift wave 292 guard)', () => {
    expect(SEARCH_DATE_DISPLAY_LIMIT).toBe(15);
  });

  it('SEARCH_DATE_INDEX_LIMIT exposes date index distinct limit (silent drift wave 292 guard)', () => {
    expect(SEARCH_DATE_INDEX_LIMIT).toBe(30);
  });

  it('STANDINGS_ISR_SECONDS derives from STANDINGS_ISR_HOURS (silent drift wave 118 guard)', () => {
    expect(STANDINGS_ISR_HOURS).toBe(1);
    expect(STANDINGS_ISR_SECONDS).toBe(STANDINGS_ISR_HOURS * 60 * 60);
    expect(STANDINGS_ISR_SECONDS).toBe(3600);
  });

  it('STANDINGS_*_LABEL_EN derives from STANDINGS_ISR_HOURS (silent drift wave 120 guard)', () => {
    expect(STANDINGS_REFRESH_LABEL_EN).toBe('Hourly refresh');
    expect(STANDINGS_UPDATE_LABEL_EN).toBe('Updated hourly');
  });

  it('FEED_ISR_SECONDS derives from FEED_ISR_HOURS (silent drift wave 122 guard)', () => {
    expect(FEED_ISR_HOURS).toBe(1);
    expect(FEED_ISR_SECONDS).toBe(FEED_ISR_HOURS * 60 * 60);
    expect(FEED_ISR_SECONDS).toBe(3600);
  });

  it('ADS_TXT_ISR_SECONDS derives from ADS_TXT_ISR_HOURS (silent drift wave 123 guard)', () => {
    expect(ADS_TXT_ISR_HOURS).toBe(1);
    expect(ADS_TXT_ISR_SECONDS).toBe(ADS_TXT_ISR_HOURS * 60 * 60);
    expect(ADS_TXT_ISR_SECONDS).toBe(3600);
  });

  it('MLB_ISR_SECONDS derives from MLB_ISR_HOURS (silent drift wave 124 guard)', () => {
    expect(MLB_ISR_HOURS).toBe(6);
    expect(MLB_ISR_SECONDS).toBe(MLB_ISR_HOURS * 60 * 60);
    expect(MLB_ISR_SECONDS).toBe(21600);
  });

  it('TEAMS_ISR_SECONDS derives from TEAMS_ISR_MINUTES (silent drift wave 125 guard)', () => {
    expect(TEAMS_ISR_MINUTES).toBe(30);
    expect(TEAMS_ISR_SECONDS).toBe(TEAMS_ISR_MINUTES * 60);
    expect(TEAMS_ISR_SECONDS).toBe(1800);
  });

  it('PLAYERS_ISR_SECONDS derives from PLAYERS_ISR_MINUTES (silent drift wave 126 guard)', () => {
    expect(PLAYERS_ISR_MINUTES).toBe(30);
    expect(PLAYERS_ISR_SECONDS).toBe(PLAYERS_ISR_MINUTES * 60);
    expect(PLAYERS_ISR_SECONDS).toBe(1800);
  });

  it('LOTTO_ARCHIVE_ISR_SECONDS derives from LOTTO_ARCHIVE_ISR_HOURS (silent drift wave 127 guard)', () => {
    expect(LOTTO_ARCHIVE_ISR_HOURS).toBe(24);
    expect(LOTTO_ARCHIVE_ISR_SECONDS).toBe(LOTTO_ARCHIVE_ISR_HOURS * 60 * 60);
    expect(LOTTO_ARCHIVE_ISR_SECONDS).toBe(86400);
  });

  it('ACCURACY_ISR_SECONDS derives from ACCURACY_ISR_HOURS (silent drift wave 128 guard)', () => {
    expect(ACCURACY_ISR_HOURS).toBe(1);
    expect(ACCURACY_ISR_SECONDS).toBe(ACCURACY_ISR_HOURS * 60 * 60);
    expect(ACCURACY_ISR_SECONDS).toBe(3600);
  });

  it('SEASONS_ISR_SECONDS derives from SEASONS_ISR_MINUTES (silent drift wave 129 guard)', () => {
    expect(SEASONS_ISR_MINUTES).toBe(60);
    expect(SEASONS_ISR_SECONDS).toBe(SEASONS_ISR_MINUTES * 60);
    expect(SEASONS_ISR_SECONDS).toBe(3600);
  });

  it('PREDICTIONS_ISR_SECONDS derives from PREDICTIONS_ISR_MINUTES (silent drift wave 130 guard)', () => {
    expect(PREDICTIONS_ISR_MINUTES).toBe(30);
    expect(PREDICTIONS_ISR_SECONDS).toBe(PREDICTIONS_ISR_MINUTES * 60);
    expect(PREDICTIONS_ISR_SECONDS).toBe(1800);
  });

  it('MLB_LIVE_ISR_SECONDS derives from MLB_LIVE_ISR_MINUTES (silent drift wave 132 guard)', () => {
    expect(MLB_LIVE_ISR_MINUTES).toBe(30);
    expect(MLB_LIVE_ISR_SECONDS).toBe(MLB_LIVE_ISR_MINUTES * 60);
    expect(MLB_LIVE_ISR_SECONDS).toBe(1800);
  });

  it('REVIEWS_INDEX_ISR_SECONDS derives from REVIEWS_INDEX_ISR_MINUTES (silent drift wave 133 guard)', () => {
    expect(REVIEWS_INDEX_ISR_MINUTES).toBe(60);
    expect(REVIEWS_INDEX_ISR_SECONDS).toBe(REVIEWS_INDEX_ISR_MINUTES * 60);
    expect(REVIEWS_INDEX_ISR_SECONDS).toBe(3600);
  });

  it('REVIEWS_WEEKLY_ISR_SECONDS derives from REVIEWS_WEEKLY_ISR_MINUTES (silent drift wave 133 guard)', () => {
    expect(REVIEWS_WEEKLY_ISR_MINUTES).toBe(30);
    expect(REVIEWS_WEEKLY_ISR_SECONDS).toBe(REVIEWS_WEEKLY_ISR_MINUTES * 60);
    expect(REVIEWS_WEEKLY_ISR_SECONDS).toBe(1800);
  });

  it('REVIEWS_MONTHLY_ISR_SECONDS derives from REVIEWS_MONTHLY_ISR_HOURS (silent drift wave 133 guard)', () => {
    expect(REVIEWS_MONTHLY_ISR_HOURS).toBe(1);
    expect(REVIEWS_MONTHLY_ISR_SECONDS).toBe(REVIEWS_MONTHLY_ISR_HOURS * 60 * 60);
    expect(REVIEWS_MONTHLY_ISR_SECONDS).toBe(3600);
  });

  it('ANALYSIS_INDEX_ISR_SECONDS derives from ANALYSIS_INDEX_ISR_HOURS (silent drift wave 134 guard)', () => {
    expect(ANALYSIS_INDEX_ISR_HOURS).toBe(1);
    expect(ANALYSIS_INDEX_ISR_SECONDS).toBe(ANALYSIS_INDEX_ISR_HOURS * 60 * 60);
    expect(ANALYSIS_INDEX_ISR_SECONDS).toBe(3600);
  });

  it('ANALYSIS_GAME_ISR_SECONDS derives from ANALYSIS_GAME_ISR_MINUTES (silent drift wave 134 guard)', () => {
    expect(ANALYSIS_GAME_ISR_MINUTES).toBe(10);
    expect(ANALYSIS_GAME_ISR_SECONDS).toBe(ANALYSIS_GAME_ISR_MINUTES * 60);
    expect(ANALYSIS_GAME_ISR_SECONDS).toBe(600);
  });

  it('MATCHUP_ISR_SECONDS derives from MATCHUP_ISR_HOURS (silent drift wave 135 guard)', () => {
    expect(MATCHUP_ISR_HOURS).toBe(1);
    expect(MATCHUP_ISR_SECONDS).toBe(MATCHUP_ISR_HOURS * 60 * 60);
    expect(MATCHUP_ISR_SECONDS).toBe(3600);
  });

  it('INSIGHTS_SERIES_ISR_SECONDS derives from INSIGHTS_SERIES_ISR_HOURS (silent drift wave 135 guard)', () => {
    expect(INSIGHTS_SERIES_ISR_HOURS).toBe(1);
    expect(INSIGHTS_SERIES_ISR_SECONDS).toBe(INSIGHTS_SERIES_ISR_HOURS * 60 * 60);
    expect(INSIGHTS_SERIES_ISR_SECONDS).toBe(3600);
  });

  it('LOTTO_ISR_SECONDS derives from LOTTO_ISR_HOURS (silent drift wave 135 guard)', () => {
    expect(LOTTO_ISR_HOURS).toBe(1);
    expect(LOTTO_ISR_SECONDS).toBe(LOTTO_ISR_HOURS * 60 * 60);
    expect(LOTTO_ISR_SECONDS).toBe(3600);
  });

  it('HOME_ISR_SECONDS derives from HOME_ISR_MINUTES (silent drift wave 135 guard)', () => {
    expect(HOME_ISR_MINUTES).toBe(30);
    expect(HOME_ISR_SECONDS).toBe(HOME_ISR_MINUTES * 60);
    expect(HOME_ISR_SECONDS).toBe(1800);
  });

  it('SITEMAP_ISR_SECONDS derives from SITEMAP_ISR_HOURS (silent drift wave 135 guard)', () => {
    expect(SITEMAP_ISR_HOURS).toBe(6);
    expect(SITEMAP_ISR_SECONDS).toBe(SITEMAP_ISR_HOURS * 60 * 60);
    expect(SITEMAP_ISR_SECONDS).toBe(21600);
  });

  it('LEADERBOARD_ISR_SECONDS exposes leaderboard refresh tier (silent drift wave 136 guard)', () => {
    expect(LEADERBOARD_ISR_SECONDS).toBe(30);
  });

  it('SEARCH_ISR_SECONDS pins dynamic semantic (silent drift wave 136 guard)', () => {
    expect(SEARCH_ISR_SECONDS).toBe(0);
  });

  it('WEATHER_FETCH_REVALIDATE_SECONDS pins Open-Meteo upstream cache TTL (silent drift wave 137 guard)', () => {
    expect(WEATHER_FETCH_REVALIDATE_SECONDS).toBe(1800);
  });

  it('KBO_SCORES_FETCH_REVALIDATE_SECONDS pins Naver live score upstream cache TTL (silent drift wave 137 guard)', () => {
    expect(KBO_SCORES_FETCH_REVALIDATE_SECONDS).toBe(30);
  });

  it('KBO_OFFICIAL_FETCH_REVALIDATE_SECONDS pins KBO scraper upstream cache TTL (silent drift wave 137 guard)', () => {
    expect(KBO_OFFICIAL_FETCH_REVALIDATE_SECONDS).toBe(3600);
  });

  it('COPY_FEEDBACK_RESET_MS pins clipboard copy confirmation UX timing (silent drift wave 138 guard)', () => {
    expect(COPY_FEEDBACK_RESET_MS).toBe(2000);
  });

  it('SUPABASE_PAGE_SIZE pins Supabase REST API .range() pagination batch size (silent drift wave 139 guard)', () => {
    expect(SUPABASE_PAGE_SIZE).toBe(1000);
  });

  it('SCRAPER_RATE_LIMIT_DEFAULT_MS pins outbound scraper polite delay default (silent drift wave 147 guard)', () => {
    expect(SCRAPER_RATE_LIMIT_DEFAULT_MS).toBe(2000);
  });

  it('SCRAPER_RATE_LIMIT_FANGRAPHS_KBO_MS pins FanGraphs KBO scraper polite delay override (silent drift wave 147 guard)', () => {
    expect(SCRAPER_RATE_LIMIT_FANGRAPHS_KBO_MS).toBe(3000);
    expect(SCRAPER_RATE_LIMIT_FANGRAPHS_KBO_MS).toBeGreaterThan(SCRAPER_RATE_LIMIT_DEFAULT_MS);
  });

  it('LLM_RETRY_BACKOFF_MS pins LLM retry backoff schedule (silent drift wave 148 guard)', () => {
    expect(LLM_RETRY_BACKOFF_MS).toEqual([500, 1000, 2000]);
    expect(LLM_RETRY_BACKOFF_MS).toHaveLength(3);
  });

  it('LLM_TEMPERATURE_JUDGE pins judge agent temperature (silent drift wave 150 guard)', () => {
    expect(LLM_TEMPERATURE_JUDGE).toBe(0.3);
    expect(LLM_TEMPERATURE_JUDGE).toBeLessThan(LLM_TEMPERATURE_TEAM);
  });

  it('LLM_TEMPERATURE_TEAM pins team/calibration/postview agent temperature (silent drift wave 150 guard)', () => {
    expect(LLM_TEMPERATURE_TEAM).toBe(0.5);
  });

  it('LOTTO_FETCH_TIMEOUT_CSV_MS pins lotto CSV download timeout (silent drift wave 149 guard)', () => {
    expect(LOTTO_FETCH_TIMEOUT_CSV_MS).toBe(15_000);
  });

  it('LOTTO_FETCH_TIMEOUT_DHLOTTERY_MS pins dhlottery API timeout (silent drift wave 149 guard)', () => {
    expect(LOTTO_FETCH_TIMEOUT_DHLOTTERY_MS).toBe(8_000);
  });

  it('LOTTO_FETCH_TIMEOUT_LOTTOLYZER_MS pins lottolyzer scrape timeout (silent drift wave 149 guard)', () => {
    expect(LOTTO_FETCH_TIMEOUT_LOTTOLYZER_MS).toBe(15_000);
  });

  it('LOTTO_FETCH_TIMEOUT_LOTTOLYZER_LATEST_MS pins lottolyzer latest round timeout (silent drift wave 149 guard)', () => {
    expect(LOTTO_FETCH_TIMEOUT_LOTTOLYZER_LATEST_MS).toBe(10_000);
  });

  it('LLM_MAX_TOKENS_JUDGE pins judge-agent token budget (silent drift wave 151 guard)', () => {
    expect(LLM_MAX_TOKENS_JUDGE).toBe(1500);
  });

  it('LLM_MAX_TOKENS_POSTVIEW_TEAM pins postview team-agent token budget (silent drift wave 151 guard)', () => {
    expect(LLM_MAX_TOKENS_POSTVIEW_TEAM).toBe(600);
  });

  it('LLM_MAX_TOKENS_POSTVIEW_JUDGE pins postview judge-agent token budget (silent drift wave 151 guard)', () => {
    expect(LLM_MAX_TOKENS_POSTVIEW_JUDGE).toBe(1200);
    expect(LLM_MAX_TOKENS_POSTVIEW_JUDGE).toBeGreaterThan(LLM_MAX_TOKENS_POSTVIEW_TEAM);
  });

  it('LLM_MAX_TOKENS_TEAM pins team-agent token budget (silent drift wave 151 guard)', () => {
    expect(LLM_MAX_TOKENS_TEAM).toBe(800);
  });

  it('LLM_MAX_TOKENS_CALIBRATION pins calibration-agent token budget (silent drift wave 151 guard)', () => {
    expect(LLM_MAX_TOKENS_CALIBRATION).toBe(500);
    expect(LLM_MAX_TOKENS_CALIBRATION).toBeLessThan(LLM_MAX_TOKENS_TEAM);
  });

  it('should have required fields for each team', () => {
    for (const [code, team] of Object.entries(KBO_TEAMS)) {
      expect(team.name).toBeTruthy();
      expect(team.stadium).toBeTruthy();
      expect(team.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(team.parkPf).toBeGreaterThan(0);
      expect(team.parkPf).toBeLessThan(200);
      expect(team.parkNote).toBeTruthy();
    }
  });

  it('should include all KBO teams', () => {
    const codes = Object.keys(KBO_TEAMS);
    expect(codes).toContain('SK');
    expect(codes).toContain('HT');
    expect(codes).toContain('LG');
    expect(codes).toContain('OB');
    expect(codes).toContain('KT');
    expect(codes).toContain('SS');
    expect(codes).toContain('LT');
    expect(codes).toContain('HH');
    expect(codes).toContain('NC');
    expect(codes).toContain('WO');
  });
});

describe('DEFAULT_WEIGHTS', () => {
  it('should sum to 0.85 (production-active 10 factor — shadow factor weight=0 → 합계 무영향)', () => {
    const sum = Object.values(DEFAULT_WEIGHTS).reduce<number>(
      (a, b) => a + b,
      0,
    );
    expect(sum).toBeCloseTo(0.85, 2);
  });

  it('should have production-active 10 factor + shadow factor (park_weather + umpire_sz)', () => {
    // M-F1 / M-F2 cycle 1013 — park_weather + umpire_sz 도입 (production 0).
    expect(Object.keys(DEFAULT_WEIGHTS).length).toBe(12);
    expect(DEFAULT_WEIGHTS.park_weather).toBe(0);
    expect(DEFAULT_WEIGHTS.umpire_sz).toBe(0);
  });

  it('should have all values in [0, 1]', () => {
    for (const value of Object.values(DEFAULT_WEIGHTS)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    }
  });

  it('v1.8: ACTIVE_FACTOR_KEYS (production 10 factor) 가중치 > 0 + shadow factor (park_weather) = 0', () => {
    const activeKeys = new Set(ACTIVE_FACTOR_KEYS);
    for (const [key, value] of Object.entries(DEFAULT_WEIGHTS)) {
      if (activeKeys.has(key as typeof ACTIVE_FACTOR_KEYS[number])) {
        expect(value, `${key} active factor must be > 0`).toBeGreaterThan(0);
      } else {
        expect(value, `${key} shadow factor must be 0`).toBe(0);
      }
    }
  });
});

describe('HOME_ADVANTAGE', () => {
  it('should be 1.5% (data-measured from 2023+2024+2025+2026 N=2180)', () => {
    expect(HOME_ADVANTAGE).toBe(0.015);
  });
  it('HOME_ADVANTAGE_PCT derive = HOME_ADVANTAGE * 100', () => {
    expect(HOME_ADVANTAGE_PCT).toBe(1.5);
    expect(HOME_ADVANTAGE_PCT).toBeCloseTo(HOME_ADVANTAGE * 100, 10);
  });
});

describe('HOME_WIN_RATE (silent drift wave 105)', () => {
  it('HOME_WIN_RATE_PCT = 51.93 (2023~2026 N=2180 measured)', () => {
    expect(HOME_WIN_RATE_PCT).toBe(51.93);
  });
  it('HOME_WIN_RATE_SAMPLE_N = 2180', () => {
    expect(HOME_WIN_RATE_SAMPLE_N).toBe(2180);
  });
  it('HOME_WIN_RATE_CI_PP = 2.10', () => {
    expect(HOME_WIN_RATE_CI_PP).toBe(2.10);
  });
  it('HOME_ADVANTAGE 보수적 박제 vs raw 실측 (51.93 - 50 = 1.93pp, HOME_ADVANTAGE = 1.5pp ≈ noise 흡수)', () => {
    const rawAdvantagePp = HOME_WIN_RATE_PCT - 50;
    expect(rawAdvantagePp).toBeCloseTo(1.93, 10);
    expect(HOME_ADVANTAGE_PCT).toBeLessThan(rawAdvantagePp);
  });
});

describe('BRIER_BASELINE (silent drift wave 106)', () => {
  it('BRIER_BASELINE = 0.25 (coin-flip baseline)', () => {
    expect(BRIER_BASELINE).toBe(0.25);
  });
  it('BRIER_BASELINE === ACCURACY_BASELINE ** 2 (수학적 정합: Brier = (p-y)² @ p=0.5)', () => {
    expect(BRIER_BASELINE).toBeCloseTo(ACCURACY_BASELINE ** 2, 10);
  });
  it('toFixed(5) representation = "0.25000" (debug model-comparison footer 보장)', () => {
    expect(BRIER_BASELINE.toFixed(5)).toBe('0.25000');
  });
});

describe('getConfidenceColor', () => {
  it('should return green for >= 65', () => {
    expect(getConfidenceColor(65)).toBe('text-green-600');
    expect(getConfidenceColor(80)).toBe('text-green-600');
  });

  it('should return yellow for >= 55 and < 65', () => {
    expect(getConfidenceColor(55)).toBe('text-yellow-600');
    expect(getConfidenceColor(64)).toBe('text-yellow-600');
  });

  it('should return gray for < 55', () => {
    expect(getConfidenceColor(54)).toBe('text-gray-600');
    expect(getConfidenceColor(0)).toBe('text-gray-600');
  });
});

describe('getConfidenceTierLabel', () => {
  it('returns 강한 예측 for >= 65', () => {
    expect(getConfidenceTierLabel(65)).toBe('강한 예측');
    expect(getConfidenceTierLabel(80)).toBe('강한 예측');
  });

  it('returns 보통 for >= 55 and < 65', () => {
    expect(getConfidenceTierLabel(55)).toBe('보통');
    expect(getConfidenceTierLabel(64)).toBe('보통');
  });

  it('returns 박빙 for < 55', () => {
    expect(getConfidenceTierLabel(54)).toBe('박빙');
    expect(getConfidenceTierLabel(0)).toBe('박빙');
  });
});

describe('getAccuracyColor', () => {
  it('should return green for >= 65', () => {
    expect(getAccuracyColor(65)).toBe('text-green-600');
  });

  it('should return yellow for >= 55 and < 65', () => {
    expect(getAccuracyColor(55)).toBe('text-yellow-600');
  });

  it('should return red for < 55', () => {
    expect(getAccuracyColor(54)).toBe('text-red-600');
  });
});

describe('toKSTDateString', () => {
  it('should return YYYY-MM-DD format', () => {
    const result = toKSTDateString(new Date('2026-04-14T00:00:00Z'));
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('should handle KST timezone (UTC+9)', () => {
    // UTC 2026-04-13 20:00 = KST 2026-04-14 05:00
    const result = toKSTDateString(new Date('2026-04-13T20:00:00Z'));
    expect(result).toBe('2026-04-14');
  });

  it('should handle midnight boundary', () => {
    // UTC 2026-04-13 14:59 = KST 2026-04-13 23:59
    const result = toKSTDateString(new Date('2026-04-13T14:59:00Z'));
    expect(result).toBe('2026-04-13');

    // UTC 2026-04-13 15:00 = KST 2026-04-14 00:00
    const result2 = toKSTDateString(new Date('2026-04-13T15:00:00Z'));
    expect(result2).toBe('2026-04-14');
  });
});

describe('kstDateOffset (silent drift family wave 143)', () => {
  it('should return YYYY-MM-DD format', () => {
    const result = kstDateOffset(0);
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('daysAgo=0 should equal toKSTDateString today', () => {
    expect(kstDateOffset(0)).toBe(toKSTDateString());
  });

  it('daysAgo=1 should be one day prior to today', () => {
    const today = new Date();
    today.setUTCDate(today.getUTCDate() - 1);
    expect(kstDateOffset(1)).toBe(toKSTDateString(today));
  });

  it('daysAgo=-1 should be one day after today (negative offset = future)', () => {
    const today = new Date();
    today.setUTCDate(today.getUTCDate() + 1);
    expect(kstDateOffset(-1)).toBe(toKSTDateString(today));
  });
});

describe('toKSTDisplayString', () => {
  it('should return Korean date format', () => {
    const result = toKSTDisplayString(new Date('2026-04-14T00:00:00Z'));
    expect(result).toMatch(/^\d{4}년 \d{2}월 \d{2}일$/);
  });

  it('should handle KST timezone', () => {
    const result = toKSTDisplayString(new Date('2026-04-13T20:00:00Z'));
    expect(result).toBe('2026년 04월 14일');
  });
});

// cycle 457 — picks/leaderboard silent drift family. KST 월요일 boundary 단일 source.
describe('getKSTWeekRange', () => {
  it('수요일 입력 → 그 주 월~일 ISO date string', () => {
    // 2026-05-13 (수) UTC 06:00 = KST 15:00 — 그 주 월=2026-05-11, 일=2026-05-17
    const result = getKSTWeekRange(new Date('2026-05-13T06:00:00Z'));
    expect(result.start).toBe('2026-05-11');
    expect(result.end).toBe('2026-05-17');
  });

  it('월요일 입력 → 그 주 월요일 자체', () => {
    const result = getKSTWeekRange(new Date('2026-05-11T03:00:00Z'));
    expect(result.start).toBe('2026-05-11');
    expect(result.end).toBe('2026-05-17');
  });

  it('일요일 입력 → 그 주 월요일 (직전 월요일)', () => {
    // 2026-05-17 (일) UTC 12:00 = KST 21:00 — 그 주 월=2026-05-11
    const result = getKSTWeekRange(new Date('2026-05-17T12:00:00Z'));
    expect(result.start).toBe('2026-05-11');
    expect(result.end).toBe('2026-05-17');
  });

  it('KST 자정 직후 boundary — UTC 일요일 15:00 = KST 월요일 00:00', () => {
    const result = getKSTWeekRange(new Date('2026-05-10T15:00:00Z'));
    expect(result.start).toBe('2026-05-11');
    expect(result.end).toBe('2026-05-17');
  });
});

describe('getKSTMondayUtcIso', () => {
  it('수요일 KST 입력 → 그 주 월요일 00:00 KST 의 UTC ISO', () => {
    // 2026-05-13 (수) UTC 06:00 = KST 15:00 — 월요일 00:00 KST = 일요일 15:00 UTC
    const result = getKSTMondayUtcIso(new Date('2026-05-13T06:00:00Z'));
    expect(result).toBe('2026-05-10T15:00:00.000Z');
  });

  it('월요일 KST 직후 → 같은 월요일 00:00 KST', () => {
    // 2026-05-11 (월) UTC 03:00 = KST 12:00 — 그 주 월요일 00:00 KST
    const result = getKSTMondayUtcIso(new Date('2026-05-11T03:00:00Z'));
    expect(result).toBe('2026-05-10T15:00:00.000Z');
  });

  it('일요일 KST → 직전 월요일 00:00 KST', () => {
    // 2026-05-17 (일) UTC 12:00 = KST 21:00 — 그 주 월요일 = 2026-05-11
    const result = getKSTMondayUtcIso(new Date('2026-05-17T12:00:00Z'));
    expect(result).toBe('2026-05-10T15:00:00.000Z');
  });
});

describe('getKSTMonthStartUtcIso', () => {
  it('5월 중순 KST → 5월 1일 00:00 KST = 4월 30일 15:00 UTC', () => {
    // 2026-05-13 (수) UTC 06:00 = KST 15:00 — 그 달 1일 00:00 KST = 2026-04-30 15:00 UTC
    const result = getKSTMonthStartUtcIso(new Date('2026-05-13T06:00:00Z'));
    expect(result).toBe('2026-04-30T15:00:00.000Z');
  });

  it('5월 1일 직후 KST → 같은 5월 1일 00:00 KST', () => {
    // 2026-05-01 UTC 00:00 = KST 09:00 (이미 5월 1일 KST) → 그 달 1일 = 2026-05-01 00:00 KST = 2026-04-30 15:00 UTC
    const result = getKSTMonthStartUtcIso(new Date('2026-05-01T00:00:00Z'));
    expect(result).toBe('2026-04-30T15:00:00.000Z');
  });

  it('UTC 가 4월 30일 23:00 이지만 KST 가 5월 1일 08:00 → 5월 1일 00:00 KST 반환', () => {
    // 2026-04-30 UTC 23:00 = KST 2026-05-01 08:00 → KST 월초 = 2026-05-01 00:00 KST
    const result = getKSTMonthStartUtcIso(new Date('2026-04-30T23:00:00Z'));
    expect(result).toBe('2026-04-30T15:00:00.000Z');
  });
});

describe('winnerProbOf', () => {
  it('return max(hwp, 1-hwp) — 홈 승률 0.70 → 0.70', () => {
    expect(winnerProbOf(0.7)).toBeCloseTo(0.7, 5);
  });

  it('원정 승률 우위 케이스 (홈 0.30) → 0.70 으로 대칭', () => {
    expect(winnerProbOf(0.3)).toBeCloseTo(0.7, 5);
  });

  it('동률 홈 0.5 → 0.5', () => {
    expect(winnerProbOf(0.5)).toBeCloseTo(0.5, 5);
  });

  it('null / undefined 는 0.5 로 폴백', () => {
    expect(winnerProbOf(null)).toBe(0.5);
    expect(winnerProbOf(undefined)).toBe(0.5);
  });
});

describe('ANALYSIS_UPCOMING_LIMIT — wave-311 single source (cycle 1642)', () => {
  it('ANALYSIS_UPCOMING_LIMIT = 30 (KBO 하루 5경기 × 6일)', () => {
    expect(ANALYSIS_UPCOMING_LIMIT).toBe(30);
  });
});

describe('MLB_ANALYSIS_UPCOMING_LIMIT — plan #28 Phase 2 (cycle 2316)', () => {
  it('MLB_ANALYSIS_UPCOMING_LIMIT = 90 (MLB 하루 15경기 × 6일, ANALYSIS_UPCOMING_LIMIT 과 별개)', () => {
    expect(MLB_ANALYSIS_UPCOMING_LIMIT).toBe(90);
  });
});

describe('confToWinProb — wave-310 single source (cycle 1641)', () => {
  it('confidence=0 → 0.5 (중립)', () => {
    expect(confToWinProb(0)).toBe(0.5);
  });
  it('confidence=1 → 1.0 (최고)', () => {
    expect(confToWinProb(1)).toBe(1.0);
  });
  it('confidence=0.5 → 0.75', () => {
    expect(confToWinProb(0.5)).toBe(0.75);
  });
});

describe('classifyWinnerProb (3단계)', () => {
  it('WINNER_PROB_CONFIDENT = 0.65, WINNER_PROB_LEAN = 0.55 (Telegram B2 와 통일)', () => {
    expect(WINNER_PROB_CONFIDENT).toBe(0.65);
    expect(WINNER_PROB_LEAN).toBe(0.55);
  });

  it('WINNER_PROB_*_PCT = *100 derive (silent drift family wave 108 guard)', () => {
    expect(WINNER_PROB_LEAN_PCT).toBe(55);
    expect(WINNER_PROB_CONFIDENT_PCT).toBe(65);
    expect(WINNER_PROB_LEAN_PCT).toBe(Math.round(WINNER_PROB_LEAN * 100));
    expect(WINNER_PROB_CONFIDENT_PCT).toBe(Math.round(WINNER_PROB_CONFIDENT * 100));
  });

  it('SUNDAY_CAP_CONFIDENCE_PCT = 45 derive (silent drift wave — about/methodology/guide raw decimal → % 정합, cycle 2519)', () => {
    expect(SUNDAY_CAP_CONFIDENCE).toBe(0.45);
    expect(SUNDAY_CAP_CONFIDENCE_PCT).toBe(45);
    expect(SUNDAY_CAP_CONFIDENCE_PCT).toBe(Math.round(SUNDAY_CAP_CONFIDENCE * 100));
  });

  it('SMALL_SAMPLE_N = 5 (sweep 51 source-of-truth)', () => {
    expect(SMALL_SAMPLE_N).toBe(5);
  });

  it('WINNER_PROB_CLAMP_MIN/MAX = 0.15 / 0.85 (silent drift family wave 93 guard)', () => {
    expect(WINNER_PROB_CLAMP_MIN).toBe(0.15);
    expect(WINNER_PROB_CLAMP_MAX).toBe(0.85);
  });

  it('clampWinnerProb — 범위 안 / 미만 / 초과 / 경계', () => {
    expect(clampWinnerProb(0.5)).toBe(0.5);
    expect(clampWinnerProb(0.1)).toBe(WINNER_PROB_CLAMP_MIN);
    expect(clampWinnerProb(0.9)).toBe(WINNER_PROB_CLAMP_MAX);
    expect(clampWinnerProb(WINNER_PROB_CLAMP_MIN)).toBe(WINNER_PROB_CLAMP_MIN);
    expect(clampWinnerProb(WINNER_PROB_CLAMP_MAX)).toBe(WINNER_PROB_CLAMP_MAX);
  });

  it('winnerProb ≥ 0.65 → confident (🔥 강한 예측)', () => {
    expect(classifyWinnerProb(0.65)).toBe('confident');
    expect(classifyWinnerProb(0.80)).toBe('confident');
    // 홈 0.20 = 원정 0.80 → confident
    expect(classifyWinnerProb(0.20)).toBe('confident');
  });

  it('0.55 ≤ winnerProb < 0.65 → lean (📈 유력)', () => {
    expect(classifyWinnerProb(0.55)).toBe('lean');
    expect(classifyWinnerProb(0.60)).toBe('lean');
    expect(classifyWinnerProb(0.45)).toBe('lean'); // 원정 0.55
  });

  it('winnerProb < 0.55 → tossup (🤔 반반)', () => {
    expect(classifyWinnerProb(0.54)).toBe('tossup');
    expect(classifyWinnerProb(0.50)).toBe('tossup');
    expect(classifyWinnerProb(0.46)).toBe('tossup');
  });

  it('null/undefined 는 tossup 으로 분류 (null-safe)', () => {
    expect(classifyWinnerProb(null)).toBe('tossup');
    expect(classifyWinnerProb(undefined)).toBe('tossup');
  });

  it('tier 라벨 — Telegram + UI 공통 단일 출처 (적중/유력/반반)', () => {
    expect(WINNER_TIER_LABEL.confident).toBe('적중');
    expect(WINNER_TIER_LABEL.lean).toBe('유력');
    expect(WINNER_TIER_LABEL.tossup).toBe('반반');
  });

  it('tier 이모지 — 고정 (적중 🔥 / 유력 📈 / 반반 🤔)', () => {
    expect(WINNER_TIER_EMOJI_POOL.confident).toEqual(['🔥']);
    expect(WINNER_TIER_EMOJI_POOL.lean).toEqual(['📈']);
    expect(WINNER_TIER_EMOJI_POOL.tossup).toEqual(['🤔']);
  });

  it('pickTierEmoji — tier 별 고정 이모지 반환', () => {
    expect(pickTierEmoji('confident')).toBe('🔥');
    expect(pickTierEmoji('lean')).toBe('📈');
    expect(pickTierEmoji('tossup')).toBe('🤔');
  });
});

describe('KBO_TEAM_SHORT_NAME + shortTeamName', () => {
  it('10팀 모두 이미지 기준 단축명 정확히 매핑', () => {
    // 사용자 요구 (2026-04-20 홈 UI 표기 통일):
    // 한화/두산/SSG/KIA/NC (원정 row), LG/롯데/삼성/KT/키움 (홈 row)
    expect(KBO_TEAM_SHORT_NAME.HH).toBe('한화');
    expect(KBO_TEAM_SHORT_NAME.OB).toBe('두산');
    expect(KBO_TEAM_SHORT_NAME.SK).toBe('SSG');
    expect(KBO_TEAM_SHORT_NAME.HT).toBe('KIA');
    expect(KBO_TEAM_SHORT_NAME.NC).toBe('NC');
    expect(KBO_TEAM_SHORT_NAME.LG).toBe('LG');
    expect(KBO_TEAM_SHORT_NAME.LT).toBe('롯데');
    expect(KBO_TEAM_SHORT_NAME.SS).toBe('삼성');
    expect(KBO_TEAM_SHORT_NAME.KT).toBe('KT');
    expect(KBO_TEAM_SHORT_NAME.WO).toBe('키움');
  });

  it('CALENDAR_ISR_SECONDS derives from CALENDAR_ISR_HOURS (silent drift wave 163 guard)', () => {
    expect(CALENDAR_ISR_HOURS).toBe(1);
    expect(CALENDAR_ISR_SECONDS).toBe(CALENDAR_ISR_HOURS * 60 * 60);
    expect(CALENDAR_ISR_SECONDS).toBe(3600);
  });

  it('INSIGHTS_ISR_SECONDS derives from INSIGHTS_ISR_HOURS (silent drift wave 163 guard)', () => {
    expect(INSIGHTS_ISR_HOURS).toBe(24);
    expect(INSIGHTS_ISR_SECONDS).toBe(INSIGHTS_ISR_HOURS * 60 * 60);
    expect(INSIGHTS_ISR_SECONDS).toBe(86400);
  });

  it('V2_SHADOW_MONITOR_ISR_SECONDS derives from V2_SHADOW_MONITOR_ISR_HOURS (silent drift wave 163 guard)', () => {
    expect(V2_SHADOW_MONITOR_ISR_HOURS).toBe(1);
    expect(V2_SHADOW_MONITOR_ISR_SECONDS).toBe(V2_SHADOW_MONITOR_ISR_HOURS * 60 * 60);
    expect(V2_SHADOW_MONITOR_ISR_SECONDS).toBe(3600);
  });

  it('DASHBOARD_ISR_SECONDS derives from DASHBOARD_ISR_HOURS (silent drift wave 164 guard)', () => {
    expect(DASHBOARD_ISR_HOURS).toBe(24);
    expect(DASHBOARD_ISR_SECONDS).toBe(DASHBOARD_ISR_HOURS * 60 * 60);
    expect(DASHBOARD_ISR_SECONDS).toBe(86400);
  });

  it('MLB ISR constants (silent drift wave 165 sweep guard — mlb/ + en/mlb/ 22파일 comment 박제)', () => {
    expect(MLB_ISR_HOURS).toBe(6);
    expect(MLB_ISR_SECONDS).toBe(MLB_ISR_HOURS * 60 * 60);
    expect(MLB_ISR_SECONDS).toBe(21600);
    expect(MLB_LIVE_ISR_MINUTES).toBe(30);
    expect(MLB_LIVE_ISR_SECONDS).toBe(MLB_LIVE_ISR_MINUTES * 60);
    expect(MLB_LIVE_ISR_SECONDS).toBe(1800);
  });

  it('ISR literal sweep (silent drift wave 166 guard — 5 pages constant→literal)', () => {
    expect(INSIGHTS_SERIES_ISR_SECONDS).toBe(3600);
    expect(INSIGHTS_ISR_SECONDS).toBe(86400);
    expect(SITEMAP_ISR_SECONDS).toBe(21600);
    expect(LOTTO_ISR_SECONDS).toBe(3600);
    expect(HOME_ISR_SECONDS).toBe(1800);
  });

  it('shortTeamName helper — 유효 코드', () => {
    expect(shortTeamName('HT')).toBe('KIA');
    expect(shortTeamName('OB')).toBe('두산');
  });

  it('shortTeamName helper — null/undefined/unknown 은 crash 없이 fallback', () => {
    expect(shortTeamName(null)).toBe('');
    expect(shortTeamName(undefined)).toBe('');
    expect(shortTeamName('')).toBe('');
    expect(shortTeamName('UNKNOWN')).toBe('UNKNOWN');
  });

  it('FACTOR_PICK_TOP_GAMES — 팩터 수렴 픽 최대 경기 수 (silent drift wave 406 guard)', () => {
    expect(FACTOR_PICK_MIN_FACTORS).toBe(7);
    expect(FACTOR_PICK_TOP_GAMES).toBe(3);
  });

  it('FACTOR_PICK_STRONG/COMPLETE — 수렴 강도 임계 (silent drift wave 416 guard)', () => {
    expect(FACTOR_PICK_STRONG).toBe(8);
    expect(FACTOR_PICK_COMPLETE).toBe(10);
    expect(FACTOR_PICK_STRONG).toBeGreaterThan(FACTOR_PICK_MIN_FACTORS);
    expect(FACTOR_PICK_COMPLETE).toBeGreaterThan(FACTOR_PICK_STRONG);
  });

  it('UPCOMING_CONVERGENCE_TEAM_LIMIT — 이번 주 남은 경기 수렴 우위 팀 최대 표시 (silent drift wave 531 guard)', () => {
    expect(UPCOMING_CONVERGENCE_TEAM_LIMIT).toBe(5);
    expect(UPCOMING_CONVERGENCE_TEAM_LIMIT).toBeGreaterThan(0);
  });

  it('REVIEWS_HUB_RECENT_WEEKS/MONTHS — 리뷰 허브 내비게이션 주/월 표시 수 (silent drift wave 591 guard)', () => {
    expect(REVIEWS_HUB_RECENT_WEEKS).toBe(4);
    expect(REVIEWS_HUB_RECENT_MONTHS).toBe(3);
    expect(REVIEWS_HUB_RECENT_WEEKS).toBeGreaterThan(0);
    expect(REVIEWS_HUB_RECENT_MONTHS).toBeGreaterThan(0);
  });

  it('MONTHLY_REVIEW_NAV_LOOKBACK_MONTHS — 월간 리뷰 상세 내비게이션 조회 폭, 현재+4 표시에 필요한 최소 5보다 커야 함 (silent drift wave 593 guard)', () => {
    expect(MONTHLY_REVIEW_NAV_LOOKBACK_MONTHS).toBe(6);
    expect(MONTHLY_REVIEW_NAV_LOOKBACK_MONTHS).toBeGreaterThanOrEqual(5);
  });

  it('WEEKLY_REVIEW_NAV_LOOKBACK_WEEKS — 주간 리뷰 상세 내비게이션 조회 폭, 현재+3 표시에 필요한 최소 4 이상 + REVIEWS_HUB_RECENT_WEEKS 와 독립 (silent drift wave 595 guard)', () => {
    expect(WEEKLY_REVIEW_NAV_LOOKBACK_WEEKS).toBe(4);
    expect(WEEKLY_REVIEW_NAV_LOOKBACK_WEEKS).toBeGreaterThanOrEqual(4);
  });
});

describe('parseRecent10Record', () => {
  it('parses "N승M패" into {wins, losses}', () => {
    expect(parseRecent10Record('7승3패')).toEqual({ wins: 7, losses: 3 });
    expect(parseRecent10Record('0승10패')).toEqual({ wins: 0, losses: 10 });
  });

  it('returns null when either 승/패 count is missing (malformed source string)', () => {
    expect(parseRecent10Record('')).toBeNull();
    expect(parseRecent10Record('7승')).toBeNull();
    expect(parseRecent10Record('3패')).toBeNull();
  });
});

describe('computeAvgMarginFromFinalGames', () => {
  type G = { status: string; a: number | null; b: number | null };
  const isFinal = (g: G) => g.status === 'final';
  const scoreA = (g: G) => g.a;
  const scoreB = (g: G) => g.b;

  it('averages |a-b| across final games with both scores present', () => {
    const games: G[] = [
      { status: 'final', a: 5, b: 2 },
      { status: 'final', a: 3, b: 3 },
      { status: 'final', a: 1, b: 6 },
    ];
    expect(computeAvgMarginFromFinalGames(games, isFinal, scoreA, scoreB)).toEqual({
      avgMargin: 2.7,
      sampleSize: 3,
    });
  });

  it('excludes non-final and null-score games from both filter and count', () => {
    const games: G[] = [
      { status: 'final', a: 5, b: 2 },
      { status: 'scheduled', a: 1, b: 1 },
      { status: 'final', a: null, b: 4 },
      { status: 'final', a: 4, b: 1 },
    ];
    expect(computeAvgMarginFromFinalGames(games, isFinal, scoreA, scoreB)).toEqual({
      avgMargin: 3,
      sampleSize: 2,
    });
  });

  it('returns null under the minGames threshold (default 2)', () => {
    const games: G[] = [{ status: 'final', a: 5, b: 2 }];
    expect(computeAvgMarginFromFinalGames(games, isFinal, scoreA, scoreB)).toBeNull();
    expect(computeAvgMarginFromFinalGames([], isFinal, scoreA, scoreB)).toBeNull();
  });

  it('respects a custom minGames threshold', () => {
    const games: G[] = [
      { status: 'final', a: 5, b: 2 },
      { status: 'final', a: 3, b: 1 },
    ];
    expect(computeAvgMarginFromFinalGames(games, isFinal, scoreA, scoreB, 3)).toBeNull();
    expect(computeAvgMarginFromFinalGames(games, isFinal, scoreA, scoreB, 2)).not.toBeNull();
  });
});

describe('computeFactorAveragesFromPerspectives — WAR/SFR=0 data-gap guard (cycle 2429, family 4th occurrence)', () => {
  const base: FactorPerspective = {
    spFip: 3.5,
    spXfip: 3.6,
    lineupWoba: 0.32,
    bullpenFip: 4.0,
    recentForm: 0.5,
    elo: 1500,
    sfr: 2,
    warTotal: 5,
  };

  it('excludes sfr=0 from the average (Fancy Stats silent-fallback stub, not a real 0)', () => {
    const result = computeFactorAveragesFromPerspectives([
      base,
      { ...base, sfr: 0 },
    ]);
    expect(result.sfr).toBe(2);
    expect(result.warTotal).toBe(5);
  });

  it('excludes warTotal<=0 from the average (same Fancy Stats data-gap family)', () => {
    const result = computeFactorAveragesFromPerspectives([
      base,
      { ...base, warTotal: 0 },
    ]);
    expect(result.warTotal).toBe(5);
    expect(result.sfr).toBe(2);
  });

  it('still averages a legitimate negative sfr (only exact 0 is treated as a gap)', () => {
    const result = computeFactorAveragesFromPerspectives([
      { ...base, sfr: -1 },
      { ...base, sfr: 3 },
    ]);
    expect(result.sfr).toBe(1);
  });

  it('returns null when every sample is a data gap', () => {
    const result = computeFactorAveragesFromPerspectives([
      { ...base, sfr: 0, warTotal: 0 },
    ]);
    expect(result.sfr).toBeNull();
    expect(result.warTotal).toBeNull();
    expect(result.sampleN).toBe(1);
  });

  it('leaves other factors untouched by the gap guard', () => {
    const result = computeFactorAveragesFromPerspectives([
      { ...base, spFip: 0 },
    ]);
    expect(result.spFip).toBe(0);
  });
});
