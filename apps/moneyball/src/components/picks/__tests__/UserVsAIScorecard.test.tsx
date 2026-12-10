import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

let mockPicks: Record<string, { pick: 'home' | 'away' }> = {};
vi.mock('@/hooks/use-user-picks', () => ({ useUserPicks: () => ({ picks: mockPicks }) }));
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }));

import { UserVsAIScorecard } from '../UserVsAIScorecard';

describe('UserVsAIScorecard (cycle 4329)', () => {
  it('픽 기록 없음 → 시즌 적중률 카드, /picks 권유·링크 없음', () => {
    mockPicks = {};
    const { container } = render(<UserVsAIScorecard aiTotal={448} aiCorrect={254} yesterdayGames={[]} />);
    expect(screen.getByText('이번 시즌 AI 적중률')).toBeTruthy();
    expect(screen.getByText('56.7%')).toBeTruthy();
    expect(container.querySelector('a[href="/picks"]')).toBeNull();
    expect(container.querySelector('a[href="/accuracy"]')).not.toBeNull();
    expect(screen.queryByText(/픽해보세요/)).toBeNull();
  });
  it('픽 기록 있음 → 대결 카드 유지', () => {
    mockPicks = { '1': { pick: 'home' } };
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    render(<UserVsAIScorecard aiTotal={448} aiCorrect={254} yesterdayGames={[]} />);
    expect(screen.getByText('AI와 대결')).toBeTruthy();
    expect(screen.getByText('어제 픽한 경기가 없습니다')).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
