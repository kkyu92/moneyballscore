import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  HOME_WEEK_SCHEDULE_LIMIT,
  HOME_TODAY_PRED_LIMIT,
  HOME_NEXT_GAMES_LIMIT,
  SEARCH_DATE_QUERY_LIMIT,
  SEARCH_INDEX_PLAYER_FETCH_LIMIT,
  SEARCH_INDEX_DATE_FETCH_LIMIT,
  PREDICTIONS_HISTORY_LIMIT,
} from '@moneyball/shared';

const ROOT = join(__dirname, '../../..');

describe('silent drift wave 293 — home/search/predictions hardcoded limits → constants', () => {
  // page.tsx
  it('page.tsx: no hardcoded ".limit(60)" literal', () => {
    const src = readFileSync(join(ROOT, 'src/app/page.tsx'), 'utf8');
    expect(src).not.toMatch(/\.limit\(60\)/);
  });

  it('page.tsx: no hardcoded ".limit(10)" literal in predictions query', () => {
    const src = readFileSync(join(ROOT, 'src/app/page.tsx'), 'utf8');
    expect(src).not.toMatch(/\.limit\(10\)/);
  });

  it('page.tsx: no hardcoded ".limit(30)" literal', () => {
    const src = readFileSync(join(ROOT, 'src/app/page.tsx'), 'utf8');
    expect(src).not.toMatch(/\.limit\(30\)/);
  });

  it('page.tsx: imports HOME_WEEK_SCHEDULE_LIMIT from @moneyball/shared', () => {
    const src = readFileSync(join(ROOT, 'src/app/page.tsx'), 'utf8');
    expect(src).toMatch(/HOME_WEEK_SCHEDULE_LIMIT/);
  });

  it('HOME_WEEK_SCHEDULE_LIMIT constant value check', () => {
    expect(HOME_WEEK_SCHEDULE_LIMIT).toBe(60);
  });

  it('HOME_TODAY_PRED_LIMIT constant value check', () => {
    expect(HOME_TODAY_PRED_LIMIT).toBe(10);
  });

  it('HOME_NEXT_GAMES_LIMIT constant value check', () => {
    expect(HOME_NEXT_GAMES_LIMIT).toBe(30);
  });

  // search/page.tsx
  it('search/page.tsx: no hardcoded ".limit(60)" literal', () => {
    const src = readFileSync(join(ROOT, 'src/app/search/page.tsx'), 'utf8');
    expect(src).not.toMatch(/\.limit\(60\)/);
  });

  it('search/page.tsx: no hardcoded ".limit(200)" literal', () => {
    const src = readFileSync(join(ROOT, 'src/app/search/page.tsx'), 'utf8');
    expect(src).not.toMatch(/\.limit\(200\)/);
  });

  it('search/page.tsx: imports SEARCH_DATE_QUERY_LIMIT from @moneyball/shared', () => {
    const src = readFileSync(join(ROOT, 'src/app/search/page.tsx'), 'utf8');
    expect(src).toMatch(/SEARCH_DATE_QUERY_LIMIT/);
  });

  it('SEARCH_DATE_QUERY_LIMIT constant value check', () => {
    expect(SEARCH_DATE_QUERY_LIMIT).toBe(60);
  });

  it('SEARCH_INDEX_PLAYER_FETCH_LIMIT constant value check', () => {
    expect(SEARCH_INDEX_PLAYER_FETCH_LIMIT).toBe(200);
  });

  it('SEARCH_INDEX_DATE_FETCH_LIMIT constant value check', () => {
    expect(SEARCH_INDEX_DATE_FETCH_LIMIT).toBe(200);
  });

  // predictions/page.tsx
  it('predictions/page.tsx: no hardcoded ".limit(200)" literal', () => {
    const src = readFileSync(join(ROOT, 'src/app/predictions/page.tsx'), 'utf8');
    expect(src).not.toMatch(/\.limit\(200\)/);
  });

  it('predictions/page.tsx: 시즌 시작일 이후 전체 조회 (cycle 4330 — 200행 제한 시 누적 적중률 불일치)', () => {
    const src = readFileSync(join(ROOT, 'src/app/predictions/page.tsx'), 'utf8');
    expect(src).toMatch(/\.gte\('game_date', KBO_SEASON_START_DATE\)/);
    expect(src).not.toMatch(/PREDICTIONS_HISTORY_LIMIT/);
  });

  it('predictions/page.tsx: 취소·무승부만 남은 날은 결과 대기 아님 (cycle 4339)', () => {
    const src = readFileSync(join(ROOT, 'src/app/predictions/page.tsx'), 'utf8');
    expect(src).toMatch(/d\.verified === 0 && d\.awaiting > 0/);
    expect(src).toMatch(/d\.awaiting > 0 \? 'pending' : 'closed'/);
  });

  it('PREDICTIONS_HISTORY_LIMIT constant value check', () => {
    expect(PREDICTIONS_HISTORY_LIMIT).toBe(200);
  });
});
