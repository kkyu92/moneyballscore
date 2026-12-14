import { createClient } from "@/lib/supabase/server";
import { selectAllPages } from "@/lib/supabase/fetchAllPages";
import {
  KBO_TEAMS,
  assertSelectOk,
  shortTeamName,
  type SelectResult,
  type TeamCode,
  RECENT_FORM_GAMES,
  PITCHER_TEAM_RECORD_MIN_GAMES,
  PRODUCTION_COHORT_RULES,
} from '@moneyball/shared';

export interface PitcherAppearance {
  gameId: number;
  gameDate: string;
  side: "home" | "away";
  opponentCode: TeamCode | null;
  opponentName: string | null;
  fip: number | null;
  xfip: number | null;
  predictedSideWin: boolean;
  isCorrect: boolean | null;
  status: string | null;
  ourScore: number | null;
  opponentScore: number | null;
}

interface PitcherProfile {
  playerId: number;
  nameKo: string;
  nameEn: string | null;
  teamCode: TeamCode | null;
  teamName: string | null;
  teamColor: string | null;
  position: string | null;
  throws: string | null;
  appearances: number;
  avgFip: number | null;
  avgXFip: number | null;
  verifiedN: number;
  accuracyRate: number | null;
  recent: PitcherAppearance[];
  teamRecord: PitcherTeamRecord | null;
}

interface PitcherTeamRecord {
  wins: number;
  losses: number;
  sampleSize: number;
}

/**
 * 이 투수가 선발 등판한 경기의 팀 실제 승/패 (final 기준). accuracyRate 는 AI 예측
 * 적중 여부이고, 본 지표는 예측과 무관한 실제 결과 — 별개 관심사. appearances 는
 * buildPitcherProfile 안에서 이미 ourScore/opponentScore 를 담고 있어 신규 DB 조회 없음.
 */
export function computePitcherTeamRecord(
  appearances: PitcherAppearance[],
): PitcherTeamRecord | null {
  let wins = 0;
  let losses = 0;

  for (const a of appearances) {
    if (a.status !== "final") continue;
    if (a.ourScore == null || a.opponentScore == null) continue;
    if (a.ourScore > a.opponentScore) wins += 1;
    else if (a.ourScore < a.opponentScore) losses += 1;
  }

  const sampleSize = wins + losses;
  if (sampleSize < PITCHER_TEAM_RECORD_MIN_GAMES) return null;
  return { wins, losses, sampleSize };
}

interface PlayerRow {
  id: number;
  name_ko: string;
  name_en: string | null;
  position: string | null;
  throws: string | null;
  team: { code: string | null } | null;
}

interface AppearanceRow {
  home_sp_fip: number | null;
  away_sp_fip: number | null;
  home_sp_xfip: number | null;
  away_sp_xfip: number | null;
  is_correct: boolean | null;
  predicted_winner: number | null;
  game: {
    id: number;
    game_date: string;
    status: string | null;
    home_score: number | null;
    away_score: number | null;
    home_sp_id: number | null;
    away_sp_id: number | null;
    home_team_id: number | null;
    away_team_id: number | null;
    home_team: { code: string | null } | null;
    away_team: { code: string | null } | null;
  } | null;
}

export async function buildPitcherProfile(
  playerId: number,
): Promise<PitcherProfile | null> {
  const supabase = await createClient();

  // player select error 시 fail-loud (기존엔 silent null → 페이지에서 "선수 없음" 위장.
  // RLS / connection 실패가 정상 404 와 구분 안 됨).
  const playerResult = (await supabase
    .from("players")
    .select(
      `
        id, name_ko, name_en, position, throws,
        team:teams!players_team_id_fkey(code)
      `,
    )
    .eq("id", playerId)
    .maybeSingle()) as unknown as SelectResult<PlayerRow>;

  const { data: player } = assertSelectOk(
    playerResult,
    `buildPitcherProfile player id=${playerId}`,
  );

  if (!player) return null;

  const p = player as PlayerRow;
  const teamCode = (p.team?.code as TeamCode | null) ?? null;
  const teamInfo = teamCode ? KBO_TEAMS[teamCode] : null;

  // assertSelectOk — predictions select error 시 fail-loud (기존엔 silent
  // 빈 등판 → "등판 기록 없음" 위장).
  // cycle 4356: 1000행 상한 초과 대비 페이지 조회.
  // 2026-12-14: 리그 전체 예측을 읽고 JS 에서 거르던 방식을 DB 필터로 변경 —
  // 투수 1명당 렌더에서 읽는 행 수를 전체(498) → 해당 투수 등판(수십)으로 축소.
  // games!inner + referencedTable or 로 선발투수 일치 행만 반환 (아래 JS 필터는 방어용 유지).
  const predsResult = (await selectAllPages((from, to) => supabase
    .from("predictions")
    .select(
      `
        home_sp_fip, away_sp_fip, home_sp_xfip, away_sp_xfip,
        is_correct, predicted_winner,
        game:games!predictions_game_id_fkey!inner(
          id, game_date, status, home_score, away_score,
          home_sp_id, away_sp_id, home_team_id, away_team_id,
          home_team:teams!games_home_team_id_fkey(code),
          away_team:teams!games_away_team_id_fkey(code)
        )
      `,
    )
    .eq("prediction_type", "pre_game")
    .in("scoring_rule", PRODUCTION_COHORT_RULES as readonly string[])
    .or(`home_sp_id.eq.${playerId},away_sp_id.eq.${playerId}`, {
      referencedTable: "game",
    })
    .order("id", { ascending: true })
    .range(from, to))) as unknown as SelectResult<AppearanceRow[]>;

  const { data: preds } = assertSelectOk(
    predsResult,
    `buildPitcherProfile predictions id=${playerId}`,
  );
  const rows = (preds ?? []) as AppearanceRow[];
  const appearances: PitcherAppearance[] = [];
  let fipSum = 0;
  let fipN = 0;
  let xfipSum = 0;
  let xfipN = 0;
  let verifiedN = 0;
  let correctN = 0;

  for (const r of rows) {
    const g = r.game;
    if (!g) continue;

    const isHome = g.home_sp_id === playerId;
    const isAway = g.away_sp_id === playerId;
    if (!isHome && !isAway) continue;

    const side: "home" | "away" = isHome ? "home" : "away";
    const fip = isHome ? r.home_sp_fip : r.away_sp_fip;
    const xfip = isHome ? r.home_sp_xfip : r.away_sp_xfip;

    if (fip != null) {
      fipSum += fip;
      fipN += 1;
    }
    if (xfip != null) {
      xfipSum += xfip;
      xfipN += 1;
    }

    const opponentCode = isHome
      ? (g.away_team?.code as TeamCode | null)
      : (g.home_team?.code as TeamCode | null);
    const opponentName = opponentCode
      ? (shortTeamName(opponentCode))
      : null;

    const ourTeamId = isHome ? g.home_team_id : g.away_team_id;
    const predictedSideWin =
      r.predicted_winner != null && r.predicted_winner === ourTeamId;

    if (r.is_correct != null) {
      verifiedN += 1;
      if (r.is_correct) correctN += 1;
    }

    appearances.push({
      gameId: g.id,
      gameDate: g.game_date,
      side,
      opponentCode,
      opponentName,
      fip,
      xfip,
      predictedSideWin,
      isCorrect: r.is_correct,
      status: g.status,
      ourScore: isHome ? g.home_score : g.away_score,
      opponentScore: isHome ? g.away_score : g.home_score,
    });
  }

  appearances.sort((a, b) => b.gameDate.localeCompare(a.gameDate));
  const recent = appearances.slice(0, RECENT_FORM_GAMES);
  const teamRecord = computePitcherTeamRecord(appearances);

  return {
    playerId: p.id,
    nameKo: p.name_ko,
    nameEn: p.name_en,
    teamCode,
    teamName: teamCode ? shortTeamName(teamCode) : null,
    teamColor: teamInfo?.color ?? null,
    position: p.position,
    throws: p.throws,
    appearances: appearances.length,
    avgFip: fipN > 0 ? fipSum / fipN : null,
    avgXFip: xfipN > 0 ? xfipSum / xfipN : null,
    verifiedN,
    accuracyRate: verifiedN > 0 ? correctN / verifiedN : null,
    recent,
    teamRecord,
  };
}
