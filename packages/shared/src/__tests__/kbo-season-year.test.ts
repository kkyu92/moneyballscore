import { describe, it, expect } from 'vitest';
import { kboSeasonYearAt } from '../index';

describe('kboSeasonYearAt (KST 3월 경계)', () => {
  it('비시즌 12월 → 그해', () => expect(kboSeasonYearAt(new Date('2026-12-10T00:00:00Z'))).toBe(2026));
  it('1~2월 → 직전 시즌', () => {
    expect(kboSeasonYearAt(new Date('2027-01-15T00:00:00Z'))).toBe(2026);
    expect(kboSeasonYearAt(new Date('2027-02-28T14:59:59Z'))).toBe(2026); // KST 02-28 23:59
  });
  it('KST 3월 1일 00시부터 새 시즌 (UTC 02-28 15:00)', () => {
    expect(kboSeasonYearAt(new Date('2027-02-28T15:00:00Z'))).toBe(2027);
    expect(kboSeasonYearAt(new Date('2027-03-28T00:00:00Z'))).toBe(2027);
  });
});
