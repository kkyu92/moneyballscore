/**
 * Backfill — mlb_schedule 날짜 범위 일괄 수집 (2026-12-11).
 *
 * 배경: MLB 수집이 2026-06-15 부터 시작돼 mlb_schedule 에 시즌 앞부분(개막~06-14)이 없음 →
 *   /mlb/standings 등 W-L 집계가 팀당 ~90경기로 표시. mlb_statsapi_scrape(일정 upsert 만,
 *   비시즌 gate 대상 아님)를 날짜별로 실행. 시범경기(S/E/A)는 fetchMlbSchedule 에서 제외.
 *
 * 사용:
 *   cd apps/moneyball && set -a && source .env.local && set +a
 *   pnpm exec tsx ../../scripts/backfill-mlb-schedule-range.ts 2026-03-18 2026-06-14
 */

import { runMlbPipeline } from '@moneyball/kbo-data';

const RATE_LIMIT_MS = 2000;

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function main() {
  const [from, to] = process.argv.slice(2);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(to ?? '') || from > to) {
    console.error('사용: backfill-mlb-schedule-range.ts <YYYY-MM-DD from> <YYYY-MM-DD to>');
    process.exit(1);
  }
  let games = 0;
  let errors = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    try {
      const r = await runMlbPipeline('mlb_statsapi_scrape', d, 'backfill-range');
      games += r.games_found;
      if (r.errors.length > 0) {
        errors += r.errors.length;
        console.error(`  ${d}: errors=${r.errors.join('; ')}`);
      } else {
        console.log(`  ${d}: games_found=${r.games_found} rows_inserted=${r.rows_inserted}`);
      }
    } catch (e) {
      errors += 1;
      console.error(`  ${d}: threw`, e instanceof Error ? e.message : e);
    }
    await new Promise((r) => setTimeout(r, RATE_LIMIT_MS));
  }
  console.log(`완료 — ${from}~${to} games_found 합계 ${games} / errors ${errors}`);
  if (errors > 0) process.exit(1);
}

main();
