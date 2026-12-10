import { NextRequest } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import { errMsg, kboSeasonYearAt } from '@moneyball/shared';
import { snapshotPitcherStats } from '@moneyball/kbo-data';

/**
 * 주간 투수 스탯 snapshot — pitcher_stats 시점별 누적 테이블에 upsert.
 *
 * 배경: daily.ts 는 fetchPitcherStats 를 인메모리로만 사용. 시점별 팩터 복원
 * 불가능이 v2.0 튜닝 / factor-correlation 분석의 구조적 제약이었음. 이 엔드
 * 포인트가 주간 cron 으로 호출되어 매주 snapshot 누적 → 향후 "경기 ≤ 근접
 * snapshot" 으로 시점별 FIP/xFIP/WAR/K9 팩터 복원 가능.
 *
 * Cron: cloudflare-worker/src/worker.ts '37 * * * *' UTC 토요일 15시 분기 (KST 일요일 00시대)
 * — .github/workflows/pitcher-snapshot.yml 의 schedule 은 2026-04-30 본 worker 로 이관,
 * workflow_dispatch 만 보존.
 *
 * body: { season?: number } 선택. 기본 현재 연도.
 */
export async function POST(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  // .trim() — 대시보드 값에 트레일링 개행이 섞이면 비교가 영구 실패 (동일 클래스
  // 버그 cycle 3217: LLM_BACKEND_HAIKU / INDEXNOW_KEY). defensive 적용.
  const cronSecret = process.env.CRON_SECRET?.trim();

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const season =
    typeof body.season === 'number' && body.season >= 2020 && body.season <= 2100
      ? body.season
      : kboSeasonYearAt(); // 1~2월 = 직전 시즌 (cycle 4314)

  try {
    const result = await snapshotPitcherStats({ season });

    if (result.errors > 0) {
      Sentry.captureMessage('snapshot-pitchers partial failure', {
        level: 'warning',
        tags: { layer: 'api-route', route: 'snapshot-pitchers' },
        extra: { season, errors: result.errors },
      });
      return Response.json(result, { status: 207 });
    }

    return Response.json(result);
  } catch (e) {
    const message = errMsg(e);
    console.error('[snapshot-pitchers]', message);

    Sentry.captureException(e, {
      tags: { layer: 'api-route', route: 'snapshot-pitchers' },
      extra: { season, message },
    });

    return Response.json({ error: message }, { status: 500 });
  }
}
