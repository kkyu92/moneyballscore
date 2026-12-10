import { describe, it, expect } from 'vitest';
import { fetchAllPages } from '../fetchAllPages';

const source = Array.from({ length: 2345 }, (_, i) => i);
const pager = (from: number, to: number) =>
  Promise.resolve({ data: source.slice(from, to + 1), error: null });

describe('fetchAllPages (cycle 4331)', () => {
  it('1000행 초과도 전부 읽음', async () => {
    expect(await fetchAllPages(pager, 't')).toEqual(source);
  });
  it('정확히 pageSize 배수 → 빈 페이지에서 종료', async () => {
    const src = Array.from({ length: 2000 }, (_, i) => i);
    const out = await fetchAllPages((f, t) => Promise.resolve({ data: src.slice(f, t + 1), error: null }), 't');
    expect(out).toHaveLength(2000);
  });
  it('에러 → throw', async () => {
    await expect(
      fetchAllPages(() => Promise.resolve({ data: null, error: { message: 'boom' } }), 'ctx'),
    ).rejects.toThrow(/ctx page 0 select failed: boom/);
  });
});
