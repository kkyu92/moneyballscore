import { createClient } from "@/lib/supabase/server";
import {
  KBO_SEASON_START_DATE,
  MLB_GAMES_PER_TEAM,
  assertSelectOk,
  normalizeMlbTeamCode,
  MLB_DIVISIONS,
  MLB_TEAMS,
  MLB_WILDCARD_COUNT,
  type MlbTeamCode,
  type MlbLeagueSide,
  type MlbDivisionSide,
} from "@moneyball/shared";
import { captureFallback } from "@/lib/observability/captureFallback";
import { selectAllPages } from "@/lib/supabase/fetchAllPages";

// mlb/standings 전용 — 자체 datasource(별도 스크래퍼) 통합 대신 이미 수집된 mlb_schedule
// (final 경기 home_score/away_score, MLB statsapi 원본) 로 W-L/GB 를 직접 계산.
// 페이지가 "라이브 record 는 별도 datasource 통합 시" 라고 적어둔 placeholder 를
// 해소 — 근거 데이터는 이미 스크래핑되어 있고 (cycle 2212 mlb_schedule.status 재고착
// fix 로 신선도 확보) 별도 연동 없이 계산만으로 충분.

interface MlbStandingsRow {
  teamCode: MlbTeamCode;
  wins: number;
  losses: number;
  winPct: number;
  /** division 1위와의 격차. 1위 행은 null */
  gamesBehind: number | null;
}

type MlbDivisionStandings = Record<
  MlbLeagueSide,
  Record<MlbDivisionSide, MlbStandingsRow[]>
>;

export interface MlbDivisionStandingsResult {
  standings: MlbDivisionStandings;
  degraded: boolean;
  /** 정규시즌 마지막 날 이후 final 경기(포스트시즌)가 있음 = 정규시즌 종료. 매직넘버 숨김 판단용. */
  regularSeasonOver: boolean;
}

/** 이 수 이상 final 경기가 열린 날 = 정규시즌 경기일 (포스트시즌은 하루 최대 4경기). */
const MLB_REGULAR_DAY_MIN_GAMES = 5;

interface MlbScheduleFinalRow {
  game_date: string;
  home_team_code: string;
  away_team_code: string;
  home_score: number | null;
  away_score: number | null;
}

export async function buildMlbDivisionStandings(): Promise<MlbDivisionStandingsResult> {
  const supabase = await createClient();
  let degraded = false;
  // cycle 4354: 단일 select → PostgREST 1000행 상한에 잘려 final 1350경기 중 1000경기만 집계
  // (팀당 ~68경기 표시). 시즌 범위 페이지 조회 + 날짜 오름차순.
  const result = await selectAllPages<MlbScheduleFinalRow>((from, to) =>
    supabase
      .from("mlb_schedule")
      .select("game_date, home_team_code, away_team_code, home_score, away_score")
      .eq("league", "mlb")
      .eq("status", "final")
      .gte("game_date", KBO_SEASON_START_DATE)
      .order("game_date", { ascending: true })
      .order("external_game_id", { ascending: true })
      .range(from, to));
  let data: MlbScheduleFinalRow[] | null;
  try {
    ({ data } = assertSelectOk(result, "buildMlbDivisionStandings mlb_schedule"));
  } catch (err) {
    degraded = true;
    data = captureFallback(err, [], { route: '/mlb/standings', source: 'buildMlbDivisionStandings mlb_schedule' });
  }
  const rows = (data ?? []) as MlbScheduleFinalRow[];

  // 포스트시즌 제외 — game_type 미저장. 하루 MLB_REGULAR_DAY_MIN_GAMES 경기 이상 열린 마지막 날을
  // 정규시즌 마지막 날로 보고 그 이후 경기 제외 (+ 아래 팀별 162경기 cap).
  const perDay = new Map<string, number>();
  for (const g of rows) perDay.set(g.game_date, (perDay.get(g.game_date) ?? 0) + 1);
  let lastRegularDate = "";
  for (const [d, n] of perDay) if (n >= MLB_REGULAR_DAY_MIN_GAMES && d > lastRegularDate) lastRegularDate = d;
  const regularSeasonOver = lastRegularDate !== "" && rows.some((g) => g.game_date > lastRegularDate);

  const record = new Map<MlbTeamCode, { wins: number; losses: number }>();
  for (const code of Object.keys(MLB_TEAMS) as MlbTeamCode[]) {
    record.set(code, { wins: 0, losses: 0 });
  }

  for (const g of rows) {
    if (g.home_score == null || g.away_score == null || g.home_score === g.away_score) continue;
    if (lastRegularDate && g.game_date > lastRegularDate) continue;
    const homeCode = normalizeMlbTeamCode(g.home_team_code);
    const awayCode = normalizeMlbTeamCode(g.away_team_code);
    if (!homeCode || !awayCode) continue;
    const homeRec = record.get(homeCode);
    const awayRec = record.get(awayCode);
    if (!homeRec || !awayRec) continue;
    // 포스트시즌 제외 — game_type 미저장이라 날짜순으로 팀별 정규시즌 경기 수(162)까지만 집계.
    if (homeRec.wins + homeRec.losses >= MLB_GAMES_PER_TEAM || awayRec.wins + awayRec.losses >= MLB_GAMES_PER_TEAM) continue;
    if (g.home_score > g.away_score) {
      homeRec.wins += 1;
      awayRec.losses += 1;
    } else {
      homeRec.losses += 1;
      awayRec.wins += 1;
    }
  }

  const standings = {} as MlbDivisionStandings;
  for (const league of Object.keys(MLB_DIVISIONS) as MlbLeagueSide[]) {
    standings[league] = {} as Record<MlbDivisionSide, MlbStandingsRow[]>;
    for (const division of Object.keys(MLB_DIVISIONS[league]) as MlbDivisionSide[]) {
      const codes = MLB_DIVISIONS[league][division];
      const withRecord = codes.map((code) => {
        const rec = record.get(code) ?? { wins: 0, losses: 0 };
        const total = rec.wins + rec.losses;
        return {
          teamCode: code,
          wins: rec.wins,
          losses: rec.losses,
          winPct: total > 0 ? rec.wins / total : 0,
        };
      });
      withRecord.sort((a, b) => b.winPct - a.winPct || b.wins - a.wins);
      const leader = withRecord[0];
      standings[league][division] = withRecord.map((r) => ({
        ...r,
        gamesBehind:
          !leader || r.teamCode === leader.teamCode
            ? null
            : (leader.wins - r.wins + (r.losses - leader.losses)) / 2,
      }));
    }
  }
  return { standings, degraded, regularSeasonOver };
}

interface MlbTeamDivisionRank {
  rank: number;
  total: number;
  gamesBehind: number | null;
}

/**
 * standings 결과에서 특정 팀의 division 내 순위 추출 — /mlb/team/[code] 페이지가
 * league/division 라벨만 보여주고 실제 순위는 표시하지 않던 gap 해소
 * (cycle 2213 explore-idea heavy next_recommended carry-over).
 */
export function findMlbTeamDivisionRank(
  standings: MlbDivisionStandings,
  league: MlbLeagueSide,
  division: MlbDivisionSide,
  teamCode: MlbTeamCode,
): MlbTeamDivisionRank | null {
  const rows = standings[league][division];
  const idx = rows.findIndex((r) => r.teamCode === teamCode);
  if (idx === -1) return null;
  return { rank: idx + 1, total: rows.length, gamesBehind: rows[idx].gamesBehind };
}

export interface MlbWildcardRow extends MlbStandingsRow {
  /**
   * 리그 컷오프(MLB_WILDCARD_COUNT 번째 팀) 기준 게임차. 컷오프 팀=0, 양수=컷오프
   * 미달(추격 중, 탈락권), 음수=컷오프 확보(여유). division gamesBehind 와 별개 지표.
   */
  wcGamesBehind: number | null;
}

/**
 * 리그별 Wild Card pool — division 1위 3팀을 제외한 나머지 팀을 승률 내림차순 정렬.
 * `/mlb/wild-card` 가 "ETA 2026-08" placeholder 로 방치돼있던 실제 라이브 데이터
 * 갭 해소 (cycle 2296 explore-idea carry-over — division 매직넘버 후속으로 명시된
 * 미구현 항목). computeMagicNumber 재사용: pool[MLB_WILDCARD_COUNT-1](컷오프) vs
 * pool[MLB_WILDCARD_COUNT](첫 탈락 팀) 이 KBO standings playoffMN 과 동일 패턴.
 */
export function buildMlbWildcardStandings(
  standings: MlbDivisionStandings,
): Record<MlbLeagueSide, MlbWildcardRow[]> {
  const result = {} as Record<MlbLeagueSide, MlbWildcardRow[]>;
  for (const league of Object.keys(MLB_DIVISIONS) as MlbLeagueSide[]) {
    const pool = (Object.keys(MLB_DIVISIONS[league]) as MlbDivisionSide[])
      .flatMap((division) => standings[league][division].slice(1))
      .sort((a, b) => b.winPct - a.winPct || b.wins - a.wins);
    const cutoff = pool[MLB_WILDCARD_COUNT - 1];
    result[league] = pool.map((r) => ({
      ...r,
      wcGamesBehind: !cutoff ? null : (cutoff.wins - r.wins + (r.losses - cutoff.losses)) / 2,
    }));
  }
  return result;
}
