import * as Sentry from '@sentry/nextjs';
import { SCRAPER_RATE_LIMIT_DEFAULT_MS } from '@moneyball/shared';

interface MlbGame {
  gamePk: number;
  gameDateUtc: Date;
  homeTeam: string;
  awayTeam: string;
  status: 'scheduled' | 'final' | 'in_progress' | 'postponed';
  homeScore?: number;
  awayScore?: number;
}

const BASE_URL = 'https://statsapi.mlb.com/api/v1';
const MAX_RETRY = 3;

function statusMap(detailedState: string): MlbGame['status'] {
  // cycle 4335: 'Completed Early'(우천 등 조기 종료 — 정식 경기 성립) · 'Game Over' 도 종료.
  // 기존엔 scheduled 로 떨어져 결과 미반영 (2026-08-02 BAL-PHI 4개월 '결과 대기').
  if (
    detailedState === 'Final' ||
    detailedState === 'Game Over' ||
    detailedState.startsWith('Completed Early')
  ) {
    return 'final';
  }
  if (detailedState === 'In Progress') return 'in_progress';
  if (detailedState.includes('Postponed')) return 'postponed';
  // cycle 4334: 'Cancelled' 가 'scheduled' 로 떨어져 영구 '결과 대기' 로 남던 문제 — UI 는
  // postponed 를 취소로 집계하므로 같은 버킷으로.
  if (detailedState.includes('Cancelled')) return 'postponed';
  return 'scheduled';
}

async function fetchWithRetry(url: string, retry = 0): Promise<Response> {
  const res = await fetch(url);
  if (res.ok) return res;

  if (res.status === 401 || res.status === 403) {
    Sentry.captureMessage(`statsapi-mlb ${res.status} — ToS cool down`, {
      level: 'warning',
      tags: { scraper: 'statsapi-mlb', fn: 'fetchWithRetry', status: String(res.status) },
      extra: { url },
    });
    throw new Error('tos_cooldown');
  }

  if (res.status === 429 || res.status >= 500) {
    if (retry >= MAX_RETRY) {
      throw new Error(`rate limit retry exhausted: ${url}`);
    }
    const delay = SCRAPER_RATE_LIMIT_DEFAULT_MS * Math.pow(2, retry);
    await new Promise((r) => setTimeout(r, delay));
    return fetchWithRetry(url, retry + 1);
  }

  throw new Error(`statsapi error: ${res.status} ${url}`);
}

export const MLB_NON_COMPETITIVE_GAME_TYPES: ReadonlySet<string> = new Set(['S', 'E', 'A']);

export async function fetchMlbSchedule(dateKst: string): Promise<MlbGame[]> {
  const url = `${BASE_URL}/schedule?sportId=1&date=${dateKst}&hydrate=team`;

  try {
    const res = await fetchWithRetry(url);
    const json = await res.json();

    const games: MlbGame[] = [];
    for (const date of json.dates ?? []) {
      for (const g of date.games ?? []) {
        // cycle 4320: 스프링캠프(S)·시범(E)·올스타(A) 제외. sportId=1 은 2~3월 스프링캠프를 같이 반환
        // (2026-03-05 실측 14경기 전부 gameType=S) — mlb_schedule 에 들어가면 비시즌 gate 해제 +
        // predict_final 이 스프링 경기 예측 + elo_update 가 스프링 결과 반영. 정규(R)·포스트시즌 유지.
        if (MLB_NON_COMPETITIVE_GAME_TYPES.has(g.gameType)) continue;
        games.push({
          gamePk: g.gamePk,
          gameDateUtc: new Date(g.gameDate),
          homeTeam: g.teams.home.team.abbreviation,
          awayTeam: g.teams.away.team.abbreviation,
          status: statusMap(g.status.detailedState),
          homeScore: g.teams.home.score,
          awayScore: g.teams.away.score,
        });
      }
    }
    return games;
  } catch (err: any) {
    if (err.message === 'tos_cooldown') return [];
    Sentry.captureException(err, {
      tags: { scraper: 'statsapi-mlb', fn: 'fetchMlbSchedule' },
      extra: { dateKst, url },
    });
    throw err;
  }
}

interface ProbablePitcher {
  id: number;
  name: string;
}

type ProbablePitcherMap = Record<number, {
  home: ProbablePitcher | null;
  away: ProbablePitcher | null;
}>;

export async function fetchProbablePitchers(dateKst: string): Promise<ProbablePitcherMap> {
  const url = `${BASE_URL}/schedule?sportId=1&date=${dateKst}&hydrate=probablePitcher`;

  try {
    const res = await fetchWithRetry(url);
    const json = await res.json();

    const result: ProbablePitcherMap = {};
    for (const date of json.dates ?? []) {
      for (const g of date.games ?? []) {
        const home = g.teams.home.probablePitcher;
        const away = g.teams.away.probablePitcher;
        result[g.gamePk] = {
          home: home ? { id: home.id, name: home.fullName } : null,
          away: away ? { id: away.id, name: away.fullName } : null,
        };
      }
    }
    return result;
  } catch (err: any) {
    if (err.message === 'tos_cooldown') return {};
    Sentry.captureException(err, {
      tags: { scraper: 'statsapi-mlb', fn: 'fetchProbablePitchers' },
      extra: { dateKst, url },
    });
    throw err;
  }
}

