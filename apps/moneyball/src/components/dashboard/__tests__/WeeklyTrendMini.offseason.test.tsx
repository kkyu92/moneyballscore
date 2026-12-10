import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { WeeklyTrendMini } from '../WeeklyTrendMini';

const week = (i: number, verified: number) => ({
  label: `W${i}`, weekId: `2026-W${i}`, rate: verified ? 0.5 : 0, verified, correct: Math.floor(verified / 2), isCurrent: i === 4,
});

describe('WeeklyTrendMini 비시즌 (cycle 4346)', () => {
  it('4주 모두 결과 0 → 안내 문구 + /seasons 링크, --% 없음', () => {
    const { container } = render(<WeeklyTrendMini weeks={[1, 2, 3, 4].map((i) => week(i, 0))} />);
    expect(screen.getByText('최근 4주간 치러진 경기가 없습니다.')).toBeTruthy();
    expect(container.querySelector('a[href="/seasons"]')).not.toBeNull();
    expect(screen.queryByText(/--/)).toBeNull();
  });
  it('결과 있는 주가 있으면 기존 카드', () => {
    render(<WeeklyTrendMini weeks={[1, 2, 3, 4].map((i) => week(i, i === 4 ? 10 : 0))} />);
    expect(screen.queryByText('최근 4주간 치러진 경기가 없습니다.')).toBeNull();
  });
});
