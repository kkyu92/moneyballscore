/**
 * Moneyball Score — Cloudflare Cron Worker
 *
 * 일곱 가지 역할 (event.cron 분기):
 *  1) "17 0-14 * * *" — daily-pipeline cron trigger.
 *     UTC hour → mode 결정 후 /api/pipeline 호출.
 *  2) "17 0-14 * * *" 동시 — SP 확정 시각 측정 (KBO 공식 + Naver 두 소스).
 *     매 trigger 마다 sp_confirmation_log 양쪽 row 삽입.
 *  3) "37 * * * *" — sitemap-warmup. /sitemap.xml + /robots.txt GET 으로 ISR warm.
 *  4) live-update — KST 18:00~00:50 매 10분 /api/live POST (cron expression
 *     은 wrangler.toml 참조; JSDoc 안에 그대로 쓰면 주석 종료로 파싱됨).
 *  5) "17 0-14 * * *" UTC 03:17 조건 — 타자 스탯 일 1회 동기화 (KST 12:17).
 *     /api/sync-batter-stats POST. 예측(KST 15:17) 3시간 전 선행.
 *     별도 cron slot 소비 없이 기존 cron 재사용.
 *  6) "37 * * * *" 중 UTC 토요일 15시 — pitcher-snapshot (KST 일요일 00:37).
 *     /api/snapshot-pitchers POST → pitcher_stats 주간 시점 snapshot.
 *     cron 슬롯 추가 없이 sitemap-warmup 분기 안에 조건 통합 (4/5 유지).
 *  7) "17 18-22,10 * * *" — MLB pipeline (Plan C Task 4 + plan #25 Phase 2). UTC hour
 *     → mode 결정 후 /api/mlb/pipeline 호출. UTC 18-20 (KST 03-05) scrape 3회 +
 *     UTC 21 (KST 06) shadow_train 1회 + UTC 22 (KST 07) elo_update 1회 +
 *     UTC 10 (KST 19) predict_final 1회 = 6회/일. 별도 cron slot 소비.
 *
 * 모든 작업 독립 — 한쪽 실패해도 나머지 정상.
 *
 * 폐기됨 (2026-04-30): agent-loop 자율 cron (self-develop.yml dispatch).
 * 사용자 결정으로 자연발화 라인 끊고 develop-cycle skill 로 이전 — 사용자 본인
 * conversation 안에서 직접 trigger.
 */

export interface Env {
  PIPELINE_URL: string;
  SITE_URL: string;
  CRON_SECRET: string;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_KEY: string;
  GH_DISPATCH_PAT: string;
  GH_REPO: string;
  MLB_PIPELINE_URL: string;
  SENTRY_DSN?: string;
}

async function captureToSentry(dsn: string, err: unknown, context: string): Promise<void> {
  try {
    const url = new URL(dsn);
    const publicKey = url.username;
    const projectId = url.pathname.replace('/', '');
    const endpoint = `${url.protocol}//${url.host}/api/${projectId}/store/`;
    const eventId = crypto.randomUUID().replace(/-/g, '');
    const message = err instanceof Error ? err.message : String(err);
    await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=moneyball-cf-worker/1.0, sentry_key=${publicKey}`,
      },
      body: JSON.stringify({
        event_id: eventId,
        timestamp: new Date().toISOString(),
        platform: 'javascript',
        level: 'error',
        logger: context,
        message,
        exception: err instanceof Error ? { values: [{ type: err.name, value: err.message }] } : undefined,
      }),
    });
  } catch {
    // never throw from error reporter
  }
}

type PipelineMode = 'announce' | 'predict' | 'predict_final' | 'verify';

function decideMode(scheduledTime: number): PipelineMode | null {
  const utcHour = new Date(scheduledTime).getUTCHours();
  if (utcHour === 0) return 'announce';
  if (utcHour >= 1 && utcHour <= 12) return 'predict';
  if (utcHour === 13) return 'predict_final';
  if (utcHour === 14) return 'verify';
  return null;
}

/**
 * 파이프라인 호출 실패를 pipeline_runs 에 status='error' 로 기록 (cycle 4340).
 * announce 00:17 UTC 가 12-09·12-10 실패 행조차 없이 누락 — 워커 측 실패(HTTP 오류·fetch 예외)가
 * Sentry(DSN 조회 불가 환경)에만 가서 원인 추적 불가. 기록 자체 실패는 무시.
 */
async function recordPipelineCallFailure(
  env: Pick<Env, 'SUPABASE_URL' | 'SUPABASE_SERVICE_KEY'>,
  mode: string,
  msg: string,
  fetchImpl: typeof fetch,
  league?: 'mlb',
): Promise<void> {
  try {
    const runDate = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
    await fetchImpl(`${env.SUPABASE_URL}/rest/v1/pipeline_runs`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        run_date: runDate,
        mode,
        status: 'error',
        errors: [msg.slice(0, 500)],
        triggered_by: 'worker',
        ...(league ? { league } : {}),
      }),
    });
  } catch (e) {
    console.error('[Worker] recordPipelineCallFailure failed:', e);
  }
}

export async function callPipeline(
  env: Pick<Env, 'PIPELINE_URL' | 'CRON_SECRET' | 'SENTRY_DSN' | 'SUPABASE_URL' | 'SUPABASE_SERVICE_KEY'>,
  mode: PipelineMode,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const started = Date.now();
  let msg: string;
  try {
    const resp = await fetchImpl(env.PIPELINE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.CRON_SECRET}`,
      },
      body: JSON.stringify({ mode, triggeredBy: 'cron' }),
    });
    if (resp.ok) {
      console.log(`[Worker] pipeline ${mode} ok (${Date.now() - started}ms)`);
      return;
    }
    const body = await resp.text().catch(() => '');
    msg = `worker: pipeline ${mode} HTTP ${resp.status} after ${Date.now() - started}ms: ${body.slice(0, 300)}`;
  } catch (e) {
    msg = `worker: pipeline ${mode} fetch error after ${Date.now() - started}ms: ${e instanceof Error ? e.message : String(e)}`;
  }
  console.error(`[Worker] ${msg}`);
  await recordPipelineCallFailure(env, mode, msg, fetchImpl);
  if (env.SENTRY_DSN) await captureToSentry(env.SENTRY_DSN, new Error(msg), 'callPipeline');
}

// ─────────────────────────────────────────────
// MLB pipeline (Plan C Task 4)
// ─────────────────────────────────────────────
type MlbPipelineMode =
  | 'mlb_statsapi_scrape'
  | 'mlb_fancy_scrape'
  | 'mlb_savant_scrape'
  | 'mlb_predict_final'
  | 'mlb_shadow_train'
  | 'mlb_walk_forward_measure'
  | 'mlb_elo_update';

/**
 * UTC hour → MlbPipelineMode 결정.
 * UTC 18 (KST 03) → statsapi_scrape
 * UTC 19 (KST 04) → fancy_scrape
 * UTC 20 (KST 05) → savant_scrape
 * UTC 21 (KST 06) → shadow_train
 * UTC 22 (KST 07) → elo_update (plan #25 Phase 2, cycle 2082 — mlb_team_elo 매일 자동 재생)
 * UTC 10 (KST 19) → predict_final (predict + notify 통합)
 */
function decideMlbMode(scheduledTime: number): MlbPipelineMode | null {
  const utcHour = new Date(scheduledTime).getUTCHours();
  if (utcHour === 18) return 'mlb_statsapi_scrape';
  if (utcHour === 19) return 'mlb_fancy_scrape';
  if (utcHour === 20) return 'mlb_savant_scrape';
  if (utcHour === 21) return 'mlb_shadow_train';
  if (utcHour === 22) return 'mlb_elo_update';
  if (utcHour === 10) return 'mlb_predict_final';
  return null;
}

export async function callMlbPipeline(
  env: Pick<Env, 'MLB_PIPELINE_URL' | 'CRON_SECRET' | 'SENTRY_DSN' | 'SUPABASE_URL' | 'SUPABASE_SERVICE_KEY'>,
  mode: MlbPipelineMode,
  date?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const body: Record<string, string> = { mode, triggeredBy: 'cron' };
  if (date) body.date = date;
  const label = `mlb-pipeline ${mode}${date ? ` date=${date}` : ''}`;
  const started = Date.now();
  let msg: string;
  try {
    const resp = await fetchImpl(env.MLB_PIPELINE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.CRON_SECRET}`,
      },
      body: JSON.stringify(body),
    });
    if (resp.ok) {
      console.log(`[Worker] ${label} ok (${Date.now() - started}ms)`);
      return;
    }
    const respBody = await resp.text().catch(() => '');
    msg = `worker: ${label} HTTP ${resp.status} after ${Date.now() - started}ms: ${respBody.slice(0, 300)}`;
  } catch (e) {
    msg = `worker: ${label} fetch error after ${Date.now() - started}ms: ${e instanceof Error ? e.message : String(e)}`;
  }
  console.error(`[Worker] ${msg}`);
  // cycle 4341: KBO callPipeline 과 동일 — 실패를 pipeline_runs error 행으로 (원인 추적)
  await recordPipelineCallFailure(env, mode, msg, fetchImpl, 'mlb');
  if (env.SENTRY_DSN) await captureToSentry(env.SENTRY_DSN, new Error(msg), 'callMlbPipeline');
}

/**
 * mlb_statsapi_scrape 는 매 cron fire 시 "오늘 KST" 단일 날짜만 스크랩 —
 * 스크랩 시점에 안 끝난 경기(대부분)는 status='scheduled' 로 영구 고정,
 * 재스크랩 경로가 없어 final 전환이 전혀 반영 안 됨 (사례 23).
 * 최근 3일(D, D-1, D-2) 을 매번 재스크랩해 이후 fire 에서 상태 전환을 catch-up.
 */
function recentKstDates(scheduledTime: number, days: number): string[] {
  const dates: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(scheduledTime + 9 * 3600_000 - i * 24 * 3600_000);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

async function callMlbStatsApiBackfill(env: Env, scheduledTime: number): Promise<void> {
  for (const date of recentKstDates(scheduledTime, 3)) {
    await callMlbPipeline(env, 'mlb_statsapi_scrape', date);
  }
}

interface SpLogRow {
  game_date: string;
  external_game_id: string;
  game_time: string | null;
  home_sp_name: string | null;
  away_sp_name: string | null;
  state_sc: string | null;
  inn_no: number | null;
  source: string;
}

async function insertSpRows(env: Env, rows: SpLogRow[], label: string): Promise<void> {
  if (rows.length === 0) return;
  try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/sp_confirmation_log`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_SERVICE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(rows),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(`[Worker] sp_log ${label} insert ${res.status} ${body.slice(0, 200)}`);
    } else {
      console.log(`[Worker] sp_log ${label} inserted ${rows.length} rows`);
    }
  } catch (e) {
    console.error(`[Worker] sp_log ${label} fetch error:`, e);
  }
}

async function logKboSp(env: Env, todayKST: string): Promise<void> {
  const yyyymmdd = todayKST.replace(/-/g, '');

  let rawText: string;
  try {
    const apiResp = await fetch(
      'https://www.koreabaseball.com/ws/Main.asmx/GetKboGameList',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ leId: '1', srId: '0', date: yyyymmdd }),
      },
    );
    if (!apiResp.ok) {
      console.error(`[Worker] KBO API ${apiResp.status}`);
      return;
    }
    rawText = await apiResp.text();
  } catch (e) {
    console.error('[Worker] KBO fetch error:', e);
    return;
  }

  // KBO API 가 가끔 trailing 문자 붙여 보냄 — kbo-official.ts 와 동일 처리
  const jsonEnd = rawText.indexOf('}<') !== -1 ? rawText.indexOf('}<') + 1 : rawText.length;
  let json: unknown;
  try {
    json = JSON.parse(rawText.slice(0, jsonEnd));
  } catch {
    console.error('[Worker] KBO JSON parse error');
    return;
  }

  const j = json as { d?: string; game?: unknown[] };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let rawGames: any[] = [];
  if (j.d) {
    try { rawGames = JSON.parse(j.d); } catch { return; }
  } else if (Array.isArray(j.game)) {
    rawGames = j.game;
  } else {
    return;
  }

  const rows: SpLogRow[] = rawGames.map((raw) => ({
    game_date: todayKST,
    external_game_id: String(raw.G_ID ?? ''),
    game_time: raw.G_TM ?? null,
    home_sp_name: typeof raw.B_PIT_P_NM === 'string' ? raw.B_PIT_P_NM.trim() || null : null,
    away_sp_name: typeof raw.T_PIT_P_NM === 'string' ? raw.T_PIT_P_NM.trim() || null : null,
    state_sc: raw.GAME_STATE_SC != null ? String(raw.GAME_STATE_SC) : null,
    inn_no: typeof raw.GAME_INN_NO === 'number' ? raw.GAME_INN_NO : null,
    source: 'kbo-official',
  })).filter((r) => r.external_game_id);

  await insertSpRows(env, rows, 'kbo');
}

interface NaverGame {
  gameId?: string;
  gameDate?: string;
  gameDateTime?: string;
  homeStarterName?: string | null;
  awayStarterName?: string | null;
  statusCode?: string;
}

/**
 * Naver gameId (17자리, e.g. "20260428WOLT02026") → 13자리로 정규화하여 KBO
 * 공식 G_ID 와 join 가능하게 함. naver-schedule.ts 의 normalizeGameId 와 동일.
 */
function normalizeNaverGameId(id: string): string {
  return id.length === 17 ? id.slice(0, 13) : id;
}

async function logNaverSp(env: Env, todayKST: string): Promise<void> {
  const url =
    'https://api-gw.sports.naver.com/schedule/games' +
    '?fields=all&upperCategoryId=kbaseball&categoryId=kbo' +
    `&fromDate=${todayKST}&toDate=${todayKST}`;

  let json: { result?: { games?: NaverGame[] }; success?: boolean };
  try {
    const resp = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!resp.ok) {
      console.error(`[Worker] Naver API ${resp.status}`);
      return;
    }
    json = await resp.json();
  } catch (e) {
    console.error('[Worker] Naver fetch error:', e);
    return;
  }

  if (!json.success) return;
  const games = json.result?.games ?? [];

  const rows: SpLogRow[] = games.map((g) => {
    // gameDateTime "2026-04-28T18:30:00" → "18:30"
    const m = g.gameDateTime?.match(/T(\d{2}):(\d{2})/);
    return {
      game_date: todayKST,
      external_game_id: normalizeNaverGameId(String(g.gameId ?? '')),
      game_time: m ? `${m[1]}:${m[2]}` : null,
      home_sp_name: g.homeStarterName?.trim() || null,
      away_sp_name: g.awayStarterName?.trim() || null,
      // Naver statusCode (BEFORE/STARTED/LIVE/RESULT) 를 KBO state_sc 와 동등 비교
      // 어렵게 만들지 않기 위해 raw 그대로 저장. 분석 시 source='naver' 분기로 처리.
      state_sc: g.statusCode ?? null,
      inn_no: null,
      source: 'naver',
    };
  }).filter((r) => r.external_game_id);

  await insertSpRows(env, rows, 'naver');
}

export async function logSpConfirmation(env: Env, fetchImpl: typeof fetch = fetch): Promise<void> {
  const todayKST = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  // cycle 4323: 오늘 KBO 경기 0건이면 skip — 비시즌에도 매일 15회 KBO /ws/(robots 전면 차단 경로,
  // docs/compliance) + Naver 호출하던 것 제거. games 조회 실패 = fail-open.
  if (!(await hasKboGamesOn(env, todayKST, fetchImpl))) {
    console.log(`[Worker] sp-log skip — no KBO games ${todayKST}`);
    return;
  }
  await Promise.all([logKboSp(env, todayKST), logNaverSp(env, todayKST)]);
}

/** health-alert.yml workflow_dispatch (GH_DISPATCH_PAT). 실패는 Sentry 로. */
export async function dispatchHealthAlert(
  env: Pick<Env, 'GH_DISPATCH_PAT' | 'GH_REPO' | 'SENTRY_DSN'>,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const fail = async (msg: string) => {
    console.error(`[Worker] ${msg}`);
    if (env.SENTRY_DSN) await captureToSentry(env.SENTRY_DSN, new Error(msg), 'dispatchHealthAlert');
    return false;
  };
  if (!env.GH_DISPATCH_PAT) return fail('health-alert dispatch skip — GH_DISPATCH_PAT 미설정');
  try {
    const resp = await fetchImpl(
      `https://api.github.com/repos/${env.GH_REPO}/actions/workflows/health-alert.yml/dispatches`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.GH_DISPATCH_PAT}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'moneyball-worker',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ref: 'main' }),
      },
    );
    if (resp.status !== 204) {
      const body = await resp.text().catch(() => '');
      return fail(`health-alert dispatch failed: ${resp.status} ${body.slice(0, 200)}`);
    }
    console.log('[Worker] health-alert dispatched');
    return true;
  } catch (e) {
    return fail(`health-alert dispatch error: ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function runSitemapWarmup(env: Env): Promise<void> {
  const headers = { 'User-Agent': 'moneyball-sitemap-warmup/1.0' };
  // GET (HEAD 는 CDN cache-miss 재검증 강제 못 함). 바디 버림.
  try {
    const resp = await fetch(`${env.SITE_URL}/sitemap.xml`, { headers });
    console.log(`[Worker] sitemap warmup status=${resp.status}`);
  } catch (e) {
    console.error('[Worker] sitemap warmup error:', e);
  }
  try {
    const resp = await fetch(`${env.SITE_URL}/robots.txt`, { headers });
    console.log(`[Worker] robots warmup status=${resp.status}`);
  } catch (e) {
    console.error('[Worker] robots warmup error:', e);
  }
}

/**
 * 오늘(KST) KBO(league_id=1) 경기가 games 테이블에 1건이라도 있는지.
 * live-update 는 경기 있는 날만 의미 — 비시즌/휴식일 Vercel /api/live 호출(하루 42회)을
 * Cloudflare 측 Supabase 조회 1회로 차단 (Vercel Fluid Active CPU 절감, cycle 4307).
 * games 는 daily-pipeline prefetch 가 미리 upsert 하므로 경기일엔 항상 존재.
 * 조회 실패 시 true (fail-open — live 갱신 누락보다 호출 1회 낭비가 낫다).
 */
export async function hasKboGamesOn(
  env: Pick<Env, 'SUPABASE_URL' | 'SUPABASE_SERVICE_KEY'>,
  dateKST: string,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const resp = await fetchImpl(
      `${env.SUPABASE_URL}/rest/v1/games?select=id&league_id=eq.1&game_date=eq.${dateKST}&limit=1`,
      {
        headers: {
          apikey: env.SUPABASE_SERVICE_KEY,
          Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
        },
      },
    );
    if (!resp.ok) return true;
    const rows = (await resp.json()) as unknown[];
    return Array.isArray(rows) ? rows.length > 0 : true;
  } catch {
    return true;
  }
}

async function runLiveUpdate(env: Env): Promise<void> {
  const todayKST = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  if (!(await hasKboGamesOn(env, todayKST))) {
    console.log(`[Worker] live-update skip: no KBO games on ${todayKST}`);
    return;
  }
  try {
    const resp = await fetch(`${env.SITE_URL}/api/live`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.CRON_SECRET}`,
      },
      body: '{}',
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      const msg = `live-update failed: ${resp.status} ${body.slice(0, 200)}`;
      console.error(`[Worker] ${msg}`);
      if (env.SENTRY_DSN) await captureToSentry(env.SENTRY_DSN, new Error(msg), 'runLiveUpdate');
      return;
    }
    const data = (await resp.json().catch(() => ({}))) as { liveGames?: number };
    console.log(`[Worker] live-update ok: liveGames=${data.liveGames ?? '?'}`);
  } catch (e) {
    console.error('[Worker] live-update error:', e);
    if (env.SENTRY_DSN) await captureToSentry(env.SENTRY_DSN, e, 'runLiveUpdate');
  }
}

async function runBatterSync(env: Env): Promise<void> {
  try {
    const resp = await fetch(`${env.SITE_URL}/api/sync-batter-stats`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.CRON_SECRET}`,
      },
      body: '{}',
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      console.error(`[Worker] batter-sync failed: ${resp.status} ${body.slice(0, 200)}`);
      return;
    }
    const data = (await resp.json().catch(() => ({}))) as { upsertedStats?: number };
    console.log(`[Worker] batter-sync ok: upserted=${data.upsertedStats ?? '?'}`);
  } catch (e) {
    console.error('[Worker] batter-sync error:', e);
  }
}

async function runPitcherSnapshot(env: Env): Promise<void> {
  try {
    const resp = await fetch(`${env.SITE_URL}/api/snapshot-pitchers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.CRON_SECRET}`,
      },
      body: '{}',
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      console.error(`[Worker] pitcher-snapshot failed: ${resp.status} ${body.slice(0, 200)}`);
      return;
    }
    const data = (await resp.json().catch(() => ({}))) as { upserted?: number };
    console.log(`[Worker] pitcher-snapshot ok: upserted=${data.upserted ?? '?'}`);
  } catch (e) {
    console.error('[Worker] pitcher-snapshot error:', e);
  }
}

export default {
  async scheduled(
    event: ScheduledEvent,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    const cronExpr = event.cron;

    if (cronExpr === '17 0-14 * * *') {
      // daily-pipeline + SP 측정
      const mode = decideMode(event.scheduledTime);
      if (mode) {
        ctx.waitUntil(callPipeline(env, mode));
      } else {
        console.log(`[Worker] no mode for utcHour=${new Date(event.scheduledTime).getUTCHours()}, skipping pipeline`);
      }
      ctx.waitUntil(logSpConfirmation(env));
      const utcHour = new Date(event.scheduledTime).getUTCHours();
      // UTC 03:17 (KST 12:17) — 타자 스탯 일 1회 동기화 (예측 3시간 전)
      if (utcHour === 3) {
        // cycle 4314: 비시즌엔 스탯 불변 — 오늘·어제 KBO 경기 0건이면 skip (동기화 + /players
        // revalidate 재렌더 CPU 절감). 마지막 경기 다음날까지는 실행돼 최종 스탯 반영.
        ctx.waitUntil((async () => {
          const now = Date.now() + 9 * 3600_000;
          const today = new Date(now).toISOString().slice(0, 10);
          const yesterday = new Date(now - 86400_000).toISOString().slice(0, 10);
          if ((await hasKboGamesOn(env, today)) || (await hasKboGamesOn(env, yesterday))) {
            await runBatterSync(env);
          } else {
            console.log(`[Worker] batter-sync skip — no KBO games ${yesterday}..${today}`);
          }
        })());
      }
    } else if (cronExpr === '37 * * * *') {
      ctx.waitUntil(runSitemapWarmup(env));
      // cycle 4326: GH Actions schedule 이 health-alert(매시 설정)를 실제론 하루 1~2회만 실행
      // (2026-12-08~10 실측) → 3시간마다 워커가 workflow_dispatch 로 확실히 실행.
      if (new Date(event.scheduledTime).getUTCHours() % 3 === 0) {
        ctx.waitUntil(dispatchHealthAlert(env));
      }
      // UTC 토요일 15:37 ≈ KST 일요일 00:37 — 주간 pitcher-snapshot (기존 GH cron 대체)
      const d = new Date(event.scheduledTime);
      if (d.getUTCDay() === 6 && d.getUTCHours() === 15) {
        ctx.waitUntil(runPitcherSnapshot(env));
      }
    } else if (cronExpr === '*/10 9-15 * * *') {
      ctx.waitUntil(runLiveUpdate(env));
    } else if (cronExpr === '17 18-22,10 * * *') {
      // MLB pipeline cron: UTC 18-21 (KST 03-06, 새벽 scrape) + UTC 22 (KST 07, elo update) + UTC 10 (KST 19, predict)
      const mlbMode = decideMlbMode(event.scheduledTime);
      if (mlbMode === 'mlb_statsapi_scrape') {
        ctx.waitUntil(callMlbStatsApiBackfill(env, event.scheduledTime));
      } else if (mlbMode) {
        ctx.waitUntil(callMlbPipeline(env, mlbMode));
      } else {
        console.log(`[Worker] MLB: no mode for utcHour=${new Date(event.scheduledTime).getUTCHours()}, skipping`);
      }
    } else {
      const msg = `[Worker] unknown cron: ${cronExpr} — wrangler.toml crons 배열과 worker.ts 분기 문자열 drift 가능성, 전체 pipeline silent skip 위험`;
      console.log(msg);
      if (env.SENTRY_DSN) ctx.waitUntil(captureToSentry(env.SENTRY_DSN, new Error(msg), 'scheduled'));
    }
  },

  // 헬스체크 / 수동 trigger 용 HTTP 엔드포인트
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return Response.json({ ok: true, ts: new Date().toISOString() });
    }
    if (url.pathname === '/sp-log' && request.method === 'POST') {
      // 수동 SP 로그 trigger (디버그)
      const auth = request.headers.get('authorization');
      if (auth !== `Bearer ${env.CRON_SECRET}`) {
        return new Response('unauthorized', { status: 401 });
      }
      await logSpConfirmation(env);
      return Response.json({ ok: true });
    }
    return new Response('moneyballscore-cron', { status: 200 });
  },
};
