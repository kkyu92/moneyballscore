import { assertSelectOk } from '@moneyball/shared';

/**
 * PostgREST max-rows(1000) 를 넘는 select 를 .range() 로 끝까지 읽는다.
 * page(from, to) 는 정렬이 고정된 쿼리에 .range(from, to) 를 붙여 반환해야 한다 (정렬 없으면 페이지 중복/누락).
 * cycle 4331: MLB mlb_schedule final 1312행 / predictions 1302행이 1000행에서 잘려
 * /mlb 적중률이 992경기로 표시되던 문제.
 */
export async function fetchAllPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  context: string,
  pageSize = 1000,
  maxPages = 20,
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < maxPages; i++) {
    const from = i * pageSize;
    const { data } = assertSelectOk(await page(from, from + pageSize - 1), `${context} page ${i}`);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < pageSize) return out;
  }
  return out;
}

/**
 * fetchAllPages 의 {data, error} 반환판 — 기존 `assertSelectOk(result, ctx)` / captureFallback 흐름을
 * 그대로 두고 쿼리 체인만 감쌀 때 사용. 첫 에러에서 멈추고 그 에러를 반환.
 */
export async function selectAllPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
  maxPages = 20,
): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const out: T[] = [];
  for (let i = 0; i < maxPages; i++) {
    const from = i * pageSize;
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) return { data: null, error };
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < pageSize) break;
  }
  return { data: out, error: null };
}
