/**
 * daily.ts 4-mode 통합 테스트
 *
 * 커버 범위:
 *  - announce / predict / predict_final / verify 모드 분기
 *  - finish() helper 가 모든 exit 경로에서 pipeline_runs 에 로그하는지 (Codex #7)
 *  - R2: handleDailySummaryNotification 조건부 발화 (daily_notifications flag)
 *  - R5: predictions INSERT 23505 catch — first-write-wins race
 *  - predict_final GAP 감지 → notifyError
 *  - predict mode 의 windowTargets 0 → Fancy Stats 스킵 early return
 *
 * 설계 주의:
 *  Supabase 클라이언트는 chainable proxy 로 mock. 각 테스트가 per-table 응답을
 *  명시적으로 구성하며, 나머지 테이블은 빈 응답으로 폴백. 외부 스크래퍼/알림/
 *  에이전트 모듈은 vi.mock 으로 차단해서 실제 네트워크 호출 없음.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScrapedGame } from '../types';

// ============================================
// 외부 의존성 mock
// ============================================

vi.mock('../scrapers/kbo-official', () => ({
  fetchGames: vi.fn(),
  fetchRecentForm: vi.fn().mockResolvedValue(0.5),
  fetchHeadToHead: vi.fn().mockResolvedValue({ wins: 0, losses: 0 }),
  DEFAULT_PARK_FACTORS: {} as Record<string, number>,
}));

vi.mock('../scrapers/naver-schedule', () => ({
  fetchNaverSchedule: vi.fn().mockResolvedValue([]),
}));

vi.mock('../scrapers/fancy-stats', () => ({
  fetchPitcherStats: vi.fn().mockResolvedValue([]),
  fetchTeamStats: vi.fn().mockResolvedValue([]),
  fetchEloRatings: vi.fn().mockResolvedValue([]),
  findPitcher: vi.fn().mockReturnValue(null),
  FANCY_STATS_DEFAULTS: { woba: 0.320, fip: 4.00, sfr: 0, elo: 1500, winPct: 0.5 },
}));

vi.mock('../scrapers/fangraphs', () => ({
  fetchBatterLeaders: vi.fn().mockResolvedValue([]),
}));

vi.mock('../engine/predictor', () => ({
  predict: vi.fn().mockReturnValue({
    predictedWinner: 'OB',
    homeWinProb: 0.55,
    confidence: 0.2,
    factors: {},
    reasoning: 'test',
  }),
}));

vi.mock('../agents/debate', () => ({
  runDebate: vi.fn().mockResolvedValue({
    homeArgument: null, awayArgument: null, calibration: null,
    verdict: { predictedWinner: 'OB', homeWinProb: 0.6, confidence: 0.25 },
    quantitativeProb: 0.55, totalTokens: 0,
  }),
}));

vi.mock('../agents/retro', () => ({
  updateCalibration: vi.fn().mockResolvedValue(undefined),
  generateAgentMemories: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../pipeline/postview-daily', () => ({
  runPostviewDaily: vi.fn().mockResolvedValue({ processed: 0 }),
}));

vi.mock('../notify/telegram', () => ({
  notifyAnnounce: vi.fn().mockResolvedValue(undefined),
  notifyPredictions: vi.fn().mockResolvedValue(undefined),
  notifyResults: vi.fn().mockResolvedValue(undefined),
  notifyError: vi.fn().mockResolvedValue(undefined),
  notifyPipelineStatus: vi.fn().mockResolvedValue(undefined),
}));

// captureSilentDriftAlert 만 spy — cycle 2775 review-code(heavy) 회귀 방지.
// captureSilentDriftAlert 자체는 NODE_ENV=test 시 내부에서 no-op 하므로 (Sentry/
// Telegram 미발화 확인 불가), 대신 daily.ts 가 verify 조기 return 경로에서 어떤
// verifiedCount 값을 넘기는지를 직접 spy 로 검증한다.
vi.mock('../pipeline/silent-drift-alert', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../pipeline/silent-drift-alert')>();
  return { ...actual, captureSilentDriftAlert: vi.fn().mockResolvedValue(undefined) };
});

// ============================================
// Supabase chainable mock
// ============================================

interface TableStub {
  /** select/chain 의 기본 응답 (array 쿼리) */
  selectData?: unknown[];
  /** .single() / .maybeSingle() 응답 */
  single?: { data: unknown; error: unknown | null };
  /** head: true + count 쿼리의 count 값 */
  count?: number;
  /** insert 결과 (chain.insert(x).select() 경로) */
  insert?: { data: unknown; error: unknown | null };
  /** upsert 결과 (chain.upsert(x).select() 경로) */
  upsert?: { data: unknown; error: unknown | null };
  /** update 응답 */
  update?: { data: unknown; error: unknown | null };
  /** delete 응답 (count 포함) */
  delete?: { data: unknown; error: unknown | null; count?: number };
}

type Tables = Record<string, TableStub>;

interface CallLog {
  table: string;
  operations: string[];
  args: unknown[][];
}

function createMockSupabase(tables: Tables) {
  const calls: CallLog[] = [];

  function makeChain(table: string) {
    const log: CallLog = { table, operations: [], args: [] };
    calls.push(log);

    let terminalOp: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';

    const stub = tables[table] ?? {};

    const defaultResponse = () => {
      switch (terminalOp) {
        case 'insert':
          return stub.insert ?? { data: null, error: null };
        case 'upsert':
          return stub.upsert ?? { data: null, error: null };
        case 'update':
          return stub.update ?? { data: null, error: null };
        case 'delete':
          return stub.delete ?? { data: null, error: null, count: 0 };
        default:
          return { data: stub.selectData ?? [], error: null, count: stub.count };
      }
    };

    const chain: Record<string, unknown> = {};

    const methods = [
      'select', 'insert', 'upsert', 'update', 'delete',
      'eq', 'in', 'or', 'lt', 'gt', 'lte', 'gte',
      'not', 'is', 'order', 'limit', 'range',
    ];

    for (const m of methods) {
      chain[m] = (...args: unknown[]) => {
        log.operations.push(m);
        log.args.push(args);
        if (m === 'insert' || m === 'upsert' || m === 'update' || m === 'delete') {
          terminalOp = m as typeof terminalOp;
        }
        return chain;
      };
    }

    chain.single = () => {
      log.operations.push('single');
      return Promise.resolve(stub.single ?? { data: null, error: null });
    };
    chain.maybeSingle = () => {
      log.operations.push('maybeSingle');
      return Promise.resolve(stub.single ?? { data: null, error: null });
    };

    // thenable (await chain → default response)
    chain.then = (
      resolve: (v: unknown) => unknown,
      reject?: (e: unknown) => unknown,
    ) => {
      try {
        return Promise.resolve(defaultResponse()).then(resolve, reject);
      } catch (e) {
        return reject ? Promise.resolve(reject(e)) : Promise.reject(e);
      }
    };

    return chain;
  }

  return {
    from: vi.fn((table: string) => makeChain(table)),
    _calls: calls,
  };
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(),
}));

// 실제 테스트에서 per-test mock 주입
import { createClient } from '@supabase/supabase-js';
import { fetchGames, fetchRecentForm, fetchHeadToHead } from '../scrapers/kbo-official';
import { fetchNaverSchedule } from '../scrapers/naver-schedule';
import {
  fetchPitcherStats, fetchTeamStats, fetchEloRatings,
} from '../scrapers/fancy-stats';
import {
  notifyAnnounce, notifyPredictions, notifyResults,
  notifyError, notifyPipelineStatus,
} from '../notify/telegram';
import { updateCalibration, generateAgentMemories } from '../agents/retro';
import { captureSilentDriftAlert } from '../pipeline/silent-drift-alert';

// dynamic import — mock 설정 이후 로드
async function loadPipeline() {
  return await import('../pipeline/daily');
}

// ============================================
// 공통 fixture 헬퍼
// ============================================

function makeGame(overrides: Partial<ScrapedGame> = {}): ScrapedGame {
  return {
    date: '2026-04-22',
    homeTeam: 'OB',
    awayTeam: 'HT',
    gameTime: '18:30',
    stadium: '잠실',
    homeSP: '최민석',
    awaySP: '양현종',
    status: 'scheduled',
    externalGameId: '20260422HTOB0',
    ...overrides,
  };
}

function baseTables(): Tables {
  return {
    leagues: { single: { data: { id: 1 }, error: null } },
    teams: {
      selectData: [
        { id: 1, code: 'OB' }, { id: 2, code: 'HT' },
        { id: 3, code: 'LG' }, { id: 4, code: 'SS' },
        { id: 5, code: 'LT' }, { id: 6, code: 'HH' },
        { id: 7, code: 'WO' }, { id: 8, code: 'KT' },
        { id: 9, code: 'SK' }, { id: 10, code: 'NC' },
      ],
    },
    games: {
      upsert: {
        data: [
          { id: 101, external_game_id: '20260422HTOB0' },
          { id: 102, external_game_id: '20260422SSLG0' },
        ],
        error: null,
      },
      // cycle 4324: 비시즌 gate(hasKboGamesNear) 통과용 — 팀 id 없는 행이라 최근폼/상대전적 계산엔 무영향
      selectData: [{ id: 101 }],
    },
    predictions: { selectData: [] },
    pipeline_runs: { insert: { data: null, error: null } },
    daily_notifications: { upsert: { data: null, error: null } },
    agent_memories: { delete: { data: null, error: null, count: 0 } },
    validator_logs: { delete: { data: null, error: null, count: 0 } },
  };
}

// ============================================
// 공통 env setup
// ============================================

const ENV_BACKUP: Record<string, string | undefined> = {};

function setupEnv() {
  for (const k of [
    'NEXT_PUBLIC_SUPABASE_URL',
    'SUPABASE_SERVICE_ROLE_KEY',
    'ANTHROPIC_API_KEY',
    'TELEGRAM_BOT_TOKEN',
    'TELEGRAM_CHAT_ID',
  ]) {
    ENV_BACKUP[k] = process.env[k];
  }
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.TELEGRAM_CHAT_ID;
}

function teardownEnv() {
  for (const [k, v] of Object.entries(ENV_BACKUP)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

// ============================================
// Tests
// ============================================

describe('runDailyPipeline — mode 분기 + finish() 보장', () => {
  beforeEach(() => {
    setupEnv();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    teardownEnv();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  describe('announce mode', () => {
    it('fetchGames 성공 → notifyAnnounce 호출 + pipeline_runs 로그', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([
        makeGame(),
        makeGame({ homeTeam: 'LG', awayTeam: 'SS', externalGameId: '20260422SSLG0' }),
      ]);

      const { runDailyPipeline } = await loadPipeline();
      const result = await runDailyPipeline('2026-04-22', 'announce', 'cron');

      expect(result.gamesFound).toBe(2);
      expect(result.predictionsGenerated).toBe(0);
      expect(vi.mocked(notifyAnnounce)).toHaveBeenCalledOnce();

      // finish() — pipeline_runs insert 호출 확인
      const runLog = mock._calls.find(
        (c) => c.table === 'pipeline_runs' && c.operations.includes('insert'),
      );
      expect(runLog).toBeDefined();

      // announce 는 Fancy Stats 건드리지 않음
      expect(vi.mocked(fetchPitcherStats)).not.toHaveBeenCalled();
    });

    it('announce 끝에 fetchNaverSchedule 로 14일치 prefetch + games upsert', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([makeGame()]);
      vi.mocked(fetchNaverSchedule).mockResolvedValue([
        {
          date: '2026-04-23', homeTeam: 'OB', awayTeam: 'HT',
          gameTime: '18:30', stadium: '잠실',
          status: 'scheduled', externalGameId: '20260423HTOB0',
        },
        {
          date: '2026-04-24', homeTeam: 'LG', awayTeam: 'SS',
          gameTime: '18:30', stadium: '잠실',
          status: 'scheduled', externalGameId: '20260424SSLG0',
        },
      ]);

      const { runDailyPipeline } = await loadPipeline();
      await runDailyPipeline('2026-04-22', 'announce', 'cron');

      // Naver API 10건 cap (cycle 3122 review-code heavy 실측) — 멀티데이 단일
      // 호출이 silent truncate 되므로 day-by-day 로 14회 호출.
      expect(vi.mocked(fetchNaverSchedule)).toHaveBeenCalledTimes(14);
      const firstCall = vi.mocked(fetchNaverSchedule).mock.calls[0];
      expect(firstCall[0]).toBe('2026-04-22');
      expect(firstCall[1]).toBe('2026-04-22'); // day-by-day: from===to
      // end = start + 13일 (days=14 inclusive)
      const lastCall = vi.mocked(fetchNaverSchedule).mock.calls[13];
      expect(lastCall[0]).toBe('2026-05-05');
      expect(lastCall[1]).toBe('2026-05-05');

      // games upsert (prefetch 경로) — announce 후 호출
      const upsertCall = mock._calls
        .filter((c) => c.table === 'games' && c.operations.includes('upsert'))
        .pop();
      expect(upsertCall).toBeDefined();
    });

    it('Naver prefetch 실패 → errors 기록하되 announce 전체는 finish() 통과', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([makeGame()]);
      vi.mocked(fetchNaverSchedule).mockRejectedValue(
        new Error('Naver 500'),
      );

      const { runDailyPipeline } = await loadPipeline();
      const result = await runDailyPipeline('2026-04-22', 'announce', 'cron');

      expect(result.errors.some((e) => e.includes('prefetchSchedule')))
        .toBe(true);
      expect(result.gamesFound).toBe(1); // announce 자체는 성공

      const runLog = mock._calls.find(
        (c) => c.table === 'pipeline_runs' && c.operations.includes('insert'),
      );
      expect(runLog).toBeDefined();
    });

    it('Naver prefetch 연속 2회 실패 → 14일 전부 시도하지 않고 중단 (2026-12-14 실행 시간 폭주 방지)', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([makeGame()]);
      vi.mocked(fetchNaverSchedule).mockRejectedValue(new Error('timeout'));

      const { runDailyPipeline } = await loadPipeline();
      const result = await runDailyPipeline('2026-04-22', 'announce', 'cron');

      expect(vi.mocked(fetchNaverSchedule)).toHaveBeenCalledTimes(2);
      expect(result.errors.some((e) => e.includes('연속 실패로 2/14일에서 중단'))).toBe(true);
    });

    it('깊은 비시즌(±14일 KBO 경기 0건) → KBO 공식 조회·예고 알림 skip, 14일 prefetch 는 유지 (2026-12-14)', async () => {
      const tables = baseTables();
      tables.games = { ...tables.games, selectData: [] };
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchNaverSchedule).mockResolvedValue([]);

      const { runDailyPipeline } = await loadPipeline();
      const result = await runDailyPipeline('2026-12-14', 'announce', 'cron');

      expect(vi.mocked(fetchGames)).not.toHaveBeenCalled();
      expect(vi.mocked(notifyAnnounce)).not.toHaveBeenCalled();
      expect(vi.mocked(fetchNaverSchedule)).toHaveBeenCalledTimes(14);
      expect(result.gamesFound).toBe(0);
      expect(result.errors).toEqual([]);
    });

    it('fetchGames 실패 → errors 채우고 finish() 로 pipeline_runs 로그', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockRejectedValue(new Error('KBO API 500'));

      const { runDailyPipeline } = await loadPipeline();
      const result = await runDailyPipeline('2026-04-22', 'announce', 'cron');

      expect(result.gamesFound).toBe(0);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain('fetchGames');
      expect(vi.mocked(notifyAnnounce)).not.toHaveBeenCalled();

      // finish() 보장 — 에러 경로에서도 pipeline_runs insert
      const runLog = mock._calls.find(
        (c) => c.table === 'pipeline_runs' && c.operations.includes('insert'),
      );
      expect(runLog).toBeDefined();
    });

    it('announce_sent=true 이면 fetchGames + notifyAnnounce 미호출 — cron 중복 fire 차단', async () => {
      const tables = baseTables();
      tables.daily_notifications = {
        single: { data: { announce_sent: true }, error: null },
      };
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      const { runDailyPipeline } = await loadPipeline();
      const result = await runDailyPipeline('2026-04-22', 'announce', 'cron');

      expect(vi.mocked(fetchGames)).not.toHaveBeenCalled();
      expect(vi.mocked(notifyAnnounce)).not.toHaveBeenCalled();
      expect(vi.mocked(fetchNaverSchedule)).not.toHaveBeenCalled();
      expect(result.gamesFound).toBe(0);

      const runLog = mock._calls.find(
        (c) => c.table === 'pipeline_runs' && c.operations.includes('insert'),
      );
      expect(runLog).toBeDefined();
    });
  });

  describe('predict mode', () => {
    it('windowTargets 0 (전 경기 이미 예측됨) → Fancy Stats 스킵 + early return', async () => {
      const tables = baseTables();
      // predictions 기존 row 로 채워서 existingSet 에 등록
      tables.predictions = {
        selectData: [{ game_id: 101 }, { game_id: 102 }],
      };

      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      // 3시간 윈도우 안에 드는 시각 (15:30 KST = 06:30 UTC)
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-04-22T06:30:00Z'));

      try {
        vi.mocked(fetchGames).mockResolvedValue([
          makeGame({ gameTime: '18:30' }),
          makeGame({
            homeTeam: 'LG', awayTeam: 'SS',
            externalGameId: '20260422SSLG0', gameTime: '18:30',
          }),
        ]);

        const { runDailyPipeline } = await loadPipeline();
        const result = await runDailyPipeline('2026-04-22', 'predict', 'cron');

        expect(result.gamesFound).toBe(2);
        expect(result.predictionsGenerated).toBe(0);
        expect(result.gamesSkipped).toBe(2);

        // Fancy Stats 호출되지 않음 (early return)
        expect(vi.mocked(fetchPitcherStats)).not.toHaveBeenCalled();
        expect(vi.mocked(fetchTeamStats)).not.toHaveBeenCalled();
        expect(vi.mocked(fetchEloRatings)).not.toHaveBeenCalled();

        // finish() 로그
        const runLog = mock._calls.find(
          (c) => c.table === 'pipeline_runs' && c.operations.includes('insert'),
        );
        expect(runLog).toBeDefined();
      } finally {
        vi.useRealTimers();
      }
    });

    it('games.length === 0 → 즉시 finish() (setup 후)', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([]);

      const { runDailyPipeline } = await loadPipeline();
      const result = await runDailyPipeline('2026-04-22', 'predict', 'cron');

      expect(result.gamesFound).toBe(0);
      expect(result.predictionsGenerated).toBe(0);

      // Fancy Stats 미호출
      expect(vi.mocked(fetchPitcherStats)).not.toHaveBeenCalled();

      // pipeline_runs 로그
      const runLog = mock._calls.find(
        (c) => c.table === 'pipeline_runs' && c.operations.includes('insert'),
      );
      expect(runLog).toBeDefined();
    });

    it('스킵 사유 (window_too_early / sp_unconfirmed) 수집 → result.skippedDetail', async () => {
      const tables = baseTables();
      // predictions 기존 row 두 개로 채워 windowTargets 0. early-return 경로에서도
      // skippedDetail 는 채워져 있어야 함 (수집 타이밍이 early-return 앞).
      tables.predictions = {
        selectData: [{ game_id: 101 }, { game_id: 102 }],
      };

      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-04-22T06:30:00Z'));

      try {
        vi.mocked(fetchGames).mockResolvedValue([
          makeGame({ gameTime: '18:30' }),
          makeGame({
            homeTeam: 'LG', awayTeam: 'SS',
            externalGameId: '20260422SSLG0', gameTime: '18:30',
          }),
        ]);

        const { runDailyPipeline } = await loadPipeline();
        const result = await runDailyPipeline('2026-04-22', 'predict', 'cron');

        expect(result.skippedDetail).toBeDefined();
        expect(result.skippedDetail!.length).toBe(2);
        // already_predicted — existingSet 매치
        expect(result.skippedDetail!.every((s) => s.reason === 'already_predicted'))
          .toBe(true);
        // 경기 식별자 포맷 확인
        expect(result.skippedDetail![0].game).toMatch(/^[A-Z]+v[A-Z]+@\d{2}:\d{2}$/);
      } finally {
        vi.useRealTimers();
      }
    });

    it('setup 단계 실패 (leagues not found) → finish() 로 에러 로그', async () => {
      const tables = baseTables();
      tables.leagues = { single: { data: null, error: null } };

      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([]);

      const { runDailyPipeline } = await loadPipeline();
      const result = await runDailyPipeline('2026-04-22', 'predict', 'cron');

      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain('setup');

      const runLog = mock._calls.find(
        (c) => c.table === 'pipeline_runs' && c.operations.includes('insert'),
      );
      expect(runLog).toBeDefined();
    });

    it('not_scheduled skip 시 rawStatus 동봉 → pipeline_runs.skipped_detail 로 원인 추적', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-04-22T08:30:00Z')); // KST 17:30

      try {
        vi.mocked(fetchGames).mockResolvedValue([
          makeGame({
            gameTime: '18:30', status: 'postponed',
            rawStatus: {
              state_sc: '1', inn_no: null,
              cancel_sc_id: '1', cancel_sc_nm: '우천취소',
              result_ck: 0,
            },
          }),
        ]);

        const { runDailyPipeline } = await loadPipeline();
        const result = await runDailyPipeline('2026-04-22', 'predict', 'cron');

        expect(result.skippedDetail).toBeDefined();
        const detail = result.skippedDetail![0];
        expect(detail.reason).toBe('not_scheduled');
        expect(detail.raw).toBeDefined();
        expect(detail.raw?.cancel_sc_id).toBe('1');
        expect(detail.raw?.cancel_sc_nm).toBe('우천취소');
      } finally {
        vi.useRealTimers();
      }
    });

    it('window_too_early skip 시 rawStatus 동봉 안 됨 (관측 불필요)', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-04-22T02:00:00Z')); // KST 11:00 — 7.5h 전

      try {
        vi.mocked(fetchGames).mockResolvedValue([
          makeGame({
            gameTime: '18:30',
            rawStatus: {
              state_sc: '1', inn_no: null,
              cancel_sc_id: '0', cancel_sc_nm: '정상경기',
            },
          }),
        ]);

        const { runDailyPipeline } = await loadPipeline();
        const result = await runDailyPipeline('2026-04-22', 'predict', 'cron');

        expect(result.skippedDetail).toBeDefined();
        const detail = result.skippedDetail![0];
        expect(detail.reason).toBe('window_too_early');
        expect(detail.raw).toBeUndefined();
      } finally {
        vi.useRealTimers();
      }
    });

    // cycle 884 D fix — predict mode 안 debate fail 시 quant fallback 박제 (continue 제거).
    // 직전 (cycle 779) 의도 = "다음 cron 재시도 잠금 회피" trade-off 와 5/5 보장 / 알림
    // 보장 가치 비교 후 후자 우선. 5/22 5/5 fail + 5/23 4/5 fail 며칠 누적 evidence.
    // quant 박제 = predictions++ + skippedDetail.reason='debate_fallback_quant' 양쪽 박제.
    it('debate agentsFailed=true → predict mode quant fallback 박제 (cycle 884 D fix)', async () => {
      process.env.ANTHROPIC_API_KEY = 'test-key';
      const tables = baseTables();
      // D fix fall through path = players insert (getOrCreatePlayerId) 호출 — mock 추가
      tables.players = {
        single: { data: { id: 999 }, error: null }, // existing player 박제 (find path)
      };
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-04-22T06:30:00Z')); // KST 15:30 — 18:30 경기 in-window

      try {
        vi.mocked(fetchGames).mockResolvedValue([
          makeGame({ gameTime: '18:30' }),
        ]);

        const { runDebate } = await import('../agents/debate');
        vi.mocked(runDebate).mockResolvedValueOnce({
          homeArgument: null, awayArgument: null, calibration: null,
          verdict: { predictedWinner: 'OB', homeWinProb: 0.55, confidence: 0.3 },
          quantitativeProb: 0.55, totalTokens: 0,
          agentsFailed: true,
          agentError: 'SERVER_ERROR 529: Overloaded',
        } as never);

        const { runDailyPipeline } = await loadPipeline();
        const result = await runDailyPipeline('2026-04-22', 'predict', 'cron');

        // cycle 884 D fix — quant fallback 박제 (1 prediction 생성)
        expect(result.predictionsGenerated).toBe(1);
        expect(result.skippedDetail).toBeDefined();
        const fb = result.skippedDetail!.find(
          (s) => s.reason === 'debate_fallback_quant',
        );
        expect(fb).toBeDefined();
        expect(fb!.error).toContain('529');

        // predictions insert 호출 있음 — quant fallback row 박제
        const predInsert = mock._calls.find(
          (c) => c.table === 'predictions' && c.operations.includes('insert'),
        );
        expect(predInsert).toBeDefined();
      } finally {
        vi.useRealTimers();
        delete process.env.ANTHROPIC_API_KEY;
      }
    });

    it('shadow row (v2.1-B / v2.0) reasoning 필드 — object stringify 버그 회귀 방지', async () => {
      const tables = baseTables();
      tables.players = {
        single: { data: { id: 999 }, error: null }, // existing player 박제 (find path)
      };
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-04-22T06:30:00Z'));

      try {
        vi.mocked(fetchGames).mockResolvedValue([
          makeGame({ gameTime: '18:30' }),
        ]);

        const { runDailyPipeline } = await loadPipeline();
        const result = await runDailyPipeline('2026-04-22', 'predict', 'cron');

        expect(result.predictionsGenerated).toBe(1);

        const { SHADOW_SCORING_RULE, SHADOW_V20_SCORING_RULE } = await import('@moneyball/shared');

        const predInserts = mock._calls.filter(
          (c) => c.table === 'predictions' && c.operations.includes('insert'),
        );
        const payloads = predInserts.map((c) => {
          const idx = c.operations.indexOf('insert');
          return c.args[idx][0] as Record<string, unknown>;
        });

        const v21bRow = payloads.find((p) => p.scoring_rule === SHADOW_SCORING_RULE);
        const v20Row = payloads.find((p) => p.scoring_rule === SHADOW_V20_SCORING_RULE);

        expect(v21bRow).toBeDefined();
        expect(v20Row).toBeDefined();
        // buildFinalReasoning() 은 object 반환 — template literal 이 .reasoning (string)
        // 대신 object 자체를 interpolate 하면 "[object Object]" 로 silent 저장됨.
        expect(v21bRow!.reasoning).toBe('[v2.1-B-shadow quant only] test');
        expect(v20Row!.reasoning).toBe('[v2.0-shadow quant only] test');
        expect(String(v21bRow!.reasoning)).not.toContain('[object Object]');
        expect(String(v20Row!.reasoning)).not.toContain('[object Object]');
      } finally {
        vi.useRealTimers();
      }
    });

    it('깊은 비시즌 (games ±14일 0건) → fetchGames 호출 없이 success 종료 (cycle 4324)', async () => {
      const tables = baseTables();
      tables.games = { ...tables.games, selectData: [] };
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);
      vi.mocked(fetchGames).mockClear();
      const { runDailyPipeline } = await loadPipeline();
      const result = await runDailyPipeline('2026-12-10', 'predict', 'cron');
      expect(fetchGames).not.toHaveBeenCalled();
      expect(result.gamesFound).toBe(0);
      expect(result.errors).toHaveLength(0);
    });

    // 2026-12-10 — KBO 공식 recentForm/h2h 스크래핑 fallback 제거 (파싱 실패 시 0 = 전패
    // 반환, neutral 보다 해로움). DB 0건이면 scraper 호출 없이 neutral 로 예측 진행.
    it('recentForm/h2h DB 0건 → scraper 호출 없이 neutral 로 예측 진행', async () => {
      const tables = baseTables();
      tables.players = {
        single: { data: { id: 999 }, error: null },
      };
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-04-22T06:30:00Z'));

      try {
        vi.mocked(fetchGames).mockResolvedValue([
          makeGame({ gameTime: '18:30' }),
        ]);
        vi.mocked(fetchRecentForm).mockClear();
        vi.mocked(fetchHeadToHead).mockClear();

        const { runDailyPipeline } = await loadPipeline();
        const result = await runDailyPipeline('2026-04-22', 'predict', 'cron');

        expect(result.predictionsGenerated).toBe(1);
        expect(fetchRecentForm).not.toHaveBeenCalled();
        expect(fetchHeadToHead).not.toHaveBeenCalled();
        expect(result.errors.some((e) => e.includes('fallback'))).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('predict_final mode (Codex #9 GAP 감지)', () => {
    it('predictions count < expected → notifyError("GAP")', async () => {
      const tables = baseTables();
      // 양쪽 다 existing 에 넣어 windowTargets 0 → 예측 루프 스킵 + GAP 체크만.
      // 하지만 count 질의 는 1 만 반환 → silent data loss 시뮬레이션.
      tables.predictions = {
        selectData: [{ game_id: 101 }, { game_id: 102 }],
        count: 1,
      };

      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-04-22T06:30:00Z'));

      try {
        vi.mocked(fetchGames).mockResolvedValue([
          makeGame({ gameTime: '18:30' }),
          makeGame({
            homeTeam: 'LG', awayTeam: 'SS',
            externalGameId: '20260422SSLG0', gameTime: '18:30',
          }),
        ]);

        const { runDailyPipeline } = await loadPipeline();
        const result = await runDailyPipeline('2026-04-22', 'predict_final', 'cron');

        expect(result.errors.some((e) => e.includes('[GAP]'))).toBe(true);
        expect(vi.mocked(notifyError)).toHaveBeenCalled();
        const call = vi.mocked(notifyError).mock.calls[0];
        expect(call[0]).toContain('GAP');
      } finally {
        vi.useRealTimers();
      }
    });

    it('gap === 0 → notifyError 미호출', async () => {
      const tables = baseTables();
      tables.predictions = {
        selectData: [{ game_id: 101 }, { game_id: 102 }],
        count: 2,
      };

      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-04-22T06:30:00Z'));

      try {
        vi.mocked(fetchGames).mockResolvedValue([
          makeGame({ gameTime: '18:30' }),
          makeGame({
            homeTeam: 'LG', awayTeam: 'SS',
            externalGameId: '20260422SSLG0', gameTime: '18:30',
          }),
        ]);

        const { runDailyPipeline } = await loadPipeline();
        const result = await runDailyPipeline('2026-04-22', 'predict_final', 'cron');

        expect(result.errors.filter((e) => e.includes('[GAP]'))).toHaveLength(0);
        expect(vi.mocked(notifyError)).not.toHaveBeenCalledWith(
          expect.stringContaining('GAP'),
          expect.anything(),
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it('live 상태 경기는 expected 제외 — predict_final 시점 cover 불가능 (cycle 936 사례 11 family 후속)', async () => {
      // 5/23 evidence: KST 18:58 시점 17:00 경기 state_sc=2 (LIVE) 가 expected 에
      // 잘못 포함 → "expected=4, total=1" GAP false positive. live 제외 후
      // expected=2 (scheduled 2건) + total=2 → gap=0 (정확).
      const tables = baseTables();
      tables.predictions = {
        selectData: [{ game_id: 101 }, { game_id: 102 }],
        count: 2,
      };

      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-04-22T06:30:00Z'));

      try {
        vi.mocked(fetchGames).mockResolvedValue([
          makeGame({ gameTime: '18:30' }),
          makeGame({
            homeTeam: 'LG', awayTeam: 'SS',
            externalGameId: '20260422SSLG0', gameTime: '18:30',
          }),
          // 17:00 경기 — predict_final cron 시점 이미 LIVE
          makeGame({
            homeTeam: 'SK', awayTeam: 'HT', gameTime: '17:00',
            externalGameId: '20260422HTSK0', status: 'live',
          }),
        ]);

        const { runDailyPipeline } = await loadPipeline();
        const result = await runDailyPipeline('2026-04-22', 'predict_final', 'cron');

        expect(result.errors.filter((e) => e.includes('[GAP]'))).toHaveLength(0);
        expect(vi.mocked(notifyError)).not.toHaveBeenCalledWith(
          expect.stringContaining('GAP'),
          expect.anything(),
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it('SP 미확정 경기 존재 → notifyError("SP_UNCONFIRMED") + errors 마커', async () => {
      const tables = baseTables();
      tables.predictions = {
        selectData: [{ game_id: 101 }, { game_id: 102 }],
        count: 2,
      };

      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-04-22T06:30:00Z'));

      try {
        // 1경기는 SP 확정, 1경기는 homeSP 없음 → 미확정.
        vi.mocked(fetchGames).mockResolvedValue([
          makeGame({ gameTime: '18:30' }),
          makeGame({
            homeTeam: 'LG', awayTeam: 'SS',
            externalGameId: '20260422SSLG0', gameTime: '18:30',
            homeSP: undefined,
          }),
        ]);

        const { runDailyPipeline } = await loadPipeline();
        const result = await runDailyPipeline(
          '2026-04-22', 'predict_final', 'cron',
        );

        expect(result.errors.some((e) => e.includes('[SP_UNCONFIRMED]')))
          .toBe(true);
        const spCall = vi.mocked(notifyError).mock.calls.find(
          (c) => typeof c[0] === 'string' && c[0].includes('SP_UNCONFIRMED'),
        );
        expect(spCall).toBeDefined();
        expect(spCall![1]).toMatch(/선발 미확정 1경기/);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('verify mode', () => {
    it('updateCalibration + generateAgentMemories + notifyResults 호출', async () => {
      const tables = baseTables();
      // games query 에 2경기 final, 1경기에 prediction 있음
      tables.games = {
        ...tables.games,
        selectData: [
          {
            id: 101, home_team_id: 1, away_team_id: 2,
            home_score: 5, away_score: 3, winner_team_id: 1,
          },
        ],
      };
      tables.predictions = {
        selectData: [
          { id: 501, game_id: 101, predicted_winner: 1, is_correct: null },
        ],
      };

      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([makeGame({ status: 'final' })]);

      const { runDailyPipeline } = await loadPipeline();
      await runDailyPipeline('2026-04-22', 'verify', 'cron');

      expect(vi.mocked(updateCalibration)).toHaveBeenCalledOnce();
      expect(vi.mocked(generateAgentMemories)).toHaveBeenCalledOnce();
      expect(vi.mocked(notifyResults)).toHaveBeenCalledOnce();

      const runLog = mock._calls.find(
        (c) => c.table === 'pipeline_runs' && c.operations.includes('insert'),
      );
      expect(runLog).toBeDefined();

      // cycle 2832 회귀 방지: pipeline_runs.predictions 는 verify mode 완료 시
      // 하드코딩 0 이 아니라 실제 검증 건수(verifiedCount)를 반영해야 한다.
      // 이전엔 항상 0 이라 /debug/silent-drift 대시보드가 모든 정상 verify run 을
      // silent drift 로 오판정했다 (games_found>0 && predictions===0 proxy).
      // (mock 은 status 필터를 구분 안 해 final+postponed 양쪽 조회가 같은 1행을
      // 반환 → verifiedCount=2. 핵심 단언은 "0 이 아니다" — 정확한 수치는 mock
      // stub 특성 반영.)
      const insertIdx = runLog!.operations.indexOf('insert');
      const insertPayload = runLog!.args[insertIdx][0] as { predictions: number };
      expect(insertPayload.predictions).toBe(2);
      expect(insertPayload.predictions).not.toBe(0);
    });

    it('verify 중 compound 루프 실패 → errors 채우지만 finish() 통과', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([makeGame()]);
      vi.mocked(updateCalibration).mockRejectedValueOnce(new Error('calib DB fail'));

      const { runDailyPipeline } = await loadPipeline();
      const result = await runDailyPipeline('2026-04-22', 'verify', 'cron');

      expect(result.errors.some((e) => e.includes('compound'))).toBe(true);

      const runLog = mock._calls.find(
        (c) => c.table === 'pipeline_runs' && c.operations.includes('insert'),
      );
      expect(runLog).toBeDefined();
    });

    it('results_sent=true 이면 verify 전체 skip — cron 중복 fire 차단', async () => {
      const tables = baseTables();
      tables.daily_notifications = {
        single: { data: { results_sent: true }, error: null },
      };
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([makeGame({ status: 'final' })]);

      const { runDailyPipeline } = await loadPipeline();
      await runDailyPipeline('2026-04-22', 'verify', 'cron');

      expect(vi.mocked(updateCalibration)).not.toHaveBeenCalled();
      expect(vi.mocked(generateAgentMemories)).not.toHaveBeenCalled();
      expect(vi.mocked(notifyResults)).not.toHaveBeenCalled();

      // cycle 2775 회귀 방지: dedup skip 은 "검증 안 함" 이지 "검증했더니 0건"
      // 이 아니다 — verifiedCount 는 undefined 여야 shouldAlertSilentDrift 가
      // false-positive silent-drift alert 를 안 쏜다 (0 이면 알림 오발화).
      expect(vi.mocked(captureSilentDriftAlert)).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'verify', verifiedCount: undefined }),
      );

      const runLog = mock._calls.find(
        (c) => c.table === 'pipeline_runs' && c.operations.includes('insert'),
      );
      expect(runLog).toBeDefined();
    });

    it('cycle 2775: isNotificationSent(results_sent) throw → verifiedCount undefined 로 finish (false-positive alert 방지)', async () => {
      const tables = baseTables();
      tables.daily_notifications = {
        single: { data: null, error: { message: 'boom', code: 'PGRST000' } },
      };
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([makeGame({ status: 'final' })]);

      const { runDailyPipeline } = await loadPipeline();
      const result = await runDailyPipeline('2026-04-22', 'verify', 'cron');

      expect(result.errors.some((e) => e.includes('isNotificationSent results_sent'))).toBe(true);
      expect(vi.mocked(notifyResults)).not.toHaveBeenCalled();
      expect(vi.mocked(captureSilentDriftAlert)).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'verify', verifiedCount: undefined }),
      );
    });

    it('사례 32: verifyResults=0 + 게임 status=scheduled(미종결) → results_sent flag 세우지 않음 (재시도 허용)', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      // KBO 상태가 아직 final/postponed 로 안 넘어온 케이스 (예: 폭염 취소
      // 결정 지연 반영) — games.selectData 빈 배열이라 getVerifyResults 도
      // 0건. status='scheduled' 는 fetchGames mock 이 결정.
      vi.mocked(fetchGames).mockResolvedValue([makeGame({ status: 'scheduled' })]);

      const { runDailyPipeline } = await loadPipeline();
      await runDailyPipeline('2026-04-22', 'verify', 'cron');

      expect(vi.mocked(notifyResults)).toHaveBeenCalledOnce();
      const flagWrite = mock._calls.find(
        (c) => c.table === 'daily_notifications'
          && (c.operations.includes('insert') || c.operations.includes('update')),
      );
      expect(flagWrite).toBeUndefined();
    });

    it('verifyResults=0 이지만 게임 전부 종결(final) → results_sent flag 정상 세움', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      // 종결된 게임인데 매칭 prediction 이 없어 verifyResults=0 인 케이스
      // (예: 예측 미생성) — 이땐 재시도 무의미하므로 flag 정상 lock.
      vi.mocked(fetchGames).mockResolvedValue([makeGame({ status: 'final' })]);

      const { runDailyPipeline } = await loadPipeline();
      await runDailyPipeline('2026-04-22', 'verify', 'cron');

      expect(vi.mocked(notifyResults)).toHaveBeenCalledOnce();
      const flagWrite = mock._calls.find(
        (c) => c.table === 'daily_notifications'
          && (c.operations.includes('insert') || c.operations.includes('update')),
      );
      expect(flagWrite).toBeDefined();
    });
  });

  describe('notifyPipelineStatus 조건부 발화', () => {
    it('announce mode → notifyPipelineStatus 미호출 (spam 방지)', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([makeGame()]);

      const { runDailyPipeline } = await loadPipeline();
      await runDailyPipeline('2026-04-22', 'announce', 'cron');

      expect(vi.mocked(notifyPipelineStatus)).not.toHaveBeenCalled();
    });

    it('predict mode + predictionsGenerated 0 → notifyPipelineStatus 미호출', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([]);

      const { runDailyPipeline } = await loadPipeline();
      await runDailyPipeline('2026-04-22', 'predict', 'cron');

      expect(vi.mocked(notifyPipelineStatus)).not.toHaveBeenCalled();
    });

    it('verify mode → 예측 0건이어도 notifyPipelineStatus 호출', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([makeGame()]);

      const { runDailyPipeline } = await loadPipeline();
      await runDailyPipeline('2026-04-22', 'verify', 'cron');

      expect(vi.mocked(notifyPipelineStatus)).toHaveBeenCalledOnce();
    });

    it('predict_final mode → 예측 0건이어도 notifyPipelineStatus 호출', async () => {
      const tables = baseTables();
      tables.predictions = { selectData: [{ game_id: 101 }], count: 1 };

      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-04-22T06:30:00Z'));
      try {
        vi.mocked(fetchGames).mockResolvedValue([makeGame({ gameTime: '18:30' })]);
        const { runDailyPipeline } = await loadPipeline();
        await runDailyPipeline('2026-04-22', 'predict_final', 'cron');

        expect(vi.mocked(notifyPipelineStatus)).toHaveBeenCalledOnce();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('handleDailySummaryNotification (R2)', () => {
    // handleDailySummaryNotification 은 predictionsGenerated > 0 경로에서 호출.
    // 이 테스트는 daily.ts 내부 함수라 간접 검증. predictionsGenerated=0 이면
    // 확실히 호출 안 됨을 확인 — 실제 호출 조건은 통합 관찰로 보완.
    it('predictionsGenerated === 0 → notifyPredictions 절대 미호출', async () => {
      const tables = baseTables();
      const mock = createMockSupabase(tables);
      vi.mocked(createClient).mockReturnValue(mock as never);

      vi.mocked(fetchGames).mockResolvedValue([]);

      const { runDailyPipeline } = await loadPipeline();
      await runDailyPipeline('2026-04-22', 'predict', 'cron');

      expect(vi.mocked(notifyPredictions)).not.toHaveBeenCalled();
    });
  });

  describe('Supabase env guard', () => {
    it('NEXT_PUBLIC_SUPABASE_URL 없으면 createAdminClient throw', async () => {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;

      const { runDailyPipeline } = await loadPipeline();
      await expect(runDailyPipeline('2026-04-22', 'announce', 'cron'))
        .rejects.toThrow(/SUPABASE_URL/);
    });
  });
});
