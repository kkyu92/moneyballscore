/**
 * 1회성/수동 — 지난 날짜 scheduled/live 고정 KBO 경기를 Naver 로 재확인해 final/postponed + 적중 갱신.
 * verify 자가 복구(reconcile-stale.ts, 최근 30일) 창 밖에 남은 경기용 (cycle 4338: 2026-07~08 4건).
 * Naver 가 막힌 환경에서는 .github/workflows/kbo-stale-reconcile.yml (workflow_dispatch) 로 실행.
 *
 *   set -a; . ./.env.local; set +a; pnpm exec tsx scripts/reconcile-stale-kbo.ts [targetDate] [lookbackDays]
 */
import { createClient } from '@supabase/supabase-js';
import type { TeamCode } from '@moneyball/shared';
import { reconcileStaleGames } from '../packages/kbo-data/src/pipeline/reconcile-stale';
import { updateAccuracy } from '../packages/kbo-data/src/pipeline/daily';

async function main() {
  const targetDate = process.argv[2] ?? new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const lookbackDays = Number(process.argv[3] ?? 200);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 필요');
  const db = createClient(url, key);

  const { data: league, error: le } = await db.from('leagues').select('id').eq('code', 'KBO').single();
  if (le || !league) throw new Error(`league: ${le?.message}`);
  const { data: teams, error: te } = await db.from('teams').select('id, code').eq('league_id', league.id);
  if (te || !teams) throw new Error(`teams: ${te?.message}`);
  const teamIdMap = Object.fromEntries(teams.map((t) => [t.code, t.id])) as Partial<Record<TeamCode, number>>;

  const errors: string[] = [];
  const n = await reconcileStaleGames(
    db, league.id, teamIdMap, targetDate, errors,
    (d) => updateAccuracy(db as never, league.id, d, errors),
    { lookbackDays, maxDates: 20 },
  );
  console.log(`updated=${n} errors=${JSON.stringify(errors)}`);
  if (errors.length > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
