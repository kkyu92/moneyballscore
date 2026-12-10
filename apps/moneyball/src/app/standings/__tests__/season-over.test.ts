import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const SRC = readFileSync(join(__dirname, '../page.tsx'), 'utf8');

describe('/standings 시즌 종료 처리 (cycle 4347)', () => {
  it('전 팀 KBO_GAMES_PER_TEAM 소화 시 seasonOver', () => {
    expect(SRC).toMatch(/standings\.every\(\(t\) => t\.games >= KBO_GAMES_PER_TEAM\)/);
  });
  it('seasonOver 면 매직넘버 미표시 + 최종 순위 안내', () => {
    expect(SRC).toMatch(/!seasonOver && standings\.length >= 2/);
    expect(SRC).toMatch(/포스트시즌 결과를 반영한 KBO 최종 순위/);
  });
});
