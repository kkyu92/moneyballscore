/**
 * KBO 공식 "선수 기록실" → 선발/구원 투수 기본 기록 스크래퍼.
 *
 * 배경: Fancy Stats `/leaders/` 가 top 50 하드 리밋이라 시즌 초반 / 등판
 * 적은 투수를 커버 못함 (DB 25명 중 6명만 Fancy Stats 에 있음). KBO 공식
 * `/Record/Player/PitcherBasic/Basic1.aspx` 는 plain GET 으로 28명 이번
 * 시즌 데이터 (ERA, G, W, L, IP, HR, BB, HBP, SO 등) 를 반환하며, FIP 는
 * 표준 공식으로 직접 계산 가능.
 *
 * 셀 구조 (19개):
 *   [0] 순위  [1] 선수명  [2] 팀명(한글)  [3] ERA  [4] G  [5] W  [6] L
 *   [7] SV    [8] HLD     [9] WPCT         [10] IP  [11] H  [12] HR
 *   [13] BB   [14] HBP    [15] SO          [16] R   [17] ER  [18] WHIP
 *
 * Fancy Stats 와의 차이:
 *   - KBO: ERA·IP·HR·BB·HBP·SO (FIP 직접 계산). xFIP·WAR·K/9 없음.
 *   - Fancy Stats: FIP·xFIP·WAR·K/9 (직접 제공). 커버리지 top 50 한정.
 *
 * 운영: `fetchPitcherStats` 가 두 소스를 merge — Fancy Stats 우선, 없는
 * 투수만 KBO 공식에서 보강. 시즌 초반 커버리지 24% → ~100% 개선.
 */

import * as cheerio from 'cheerio';
import type { PitcherStats } from '../types';
import { KBO_BASE_URL as BASE_URL, KBO_USER_AGENT, assertResponseOk, resolveKoreanTeamCode } from '../types';
import { parseNumWithFallback } from './fancy-stats';
import { fetchWithRetry } from './fetch-with-retry';
// KBO 리그 평균 ERA - FIP 구성요소 조정. MLB 는 3.10 고정 관행, KBO 는
// 공식 수치 미공개라 3.10 으로 근사. 시즌 말 평가 보정 필요 시 변경.
const FIP_CONSTANT = 3.1;

/**
 * KBO "이닝 점수" 표기 → 소수.
 * "23"         → 23
 * "24 1/3"     → 24.333...
 * "23 2/3"     → 23.667...
 * 빈 문자열 / 파싱 실패 → 0.
 */
export function parseIP(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const match = trimmed.match(/^(\d+)(?:\s+(\d+)\/(\d+))?$/);
  if (!match) return Number.parseFloat(trimmed) || 0;
  const whole = Number.parseInt(match[1], 10);
  if (!match[2]) return whole;
  const num = Number.parseInt(match[2], 10);
  const denom = Number.parseInt(match[3], 10);
  if (!denom) return whole;
  return whole + num / denom;
}

/**
 * Fielding Independent Pitching 계산.
 * FIP = (13·HR + 3·(BB + HBP) − 2·SO) / IP + constant
 *
 * @returns FIP. IP ≤ 0 이면 null.
 */
export function calculateFIP(
  hr: number, bb: number, hbp: number, so: number, ip: number,
  constant: number = FIP_CONSTANT,
): number | null {
  if (!ip || ip <= 0) return null;
  return (13 * hr + 3 * (bb + hbp) - 2 * so) / ip + constant;
}

/**
 * Basic1.aspx HTML → PitcherStats[]. 순수 함수 — fixture 기반 테스트 용이.
 *
 * 방어적 파싱:
 *   - 셀 개수 19 미만 행은 스킵 (헤더·합계행).
 *   - 선수명 한글 포함 체크로 헤더 (순위·선수명·팀명 텍스트) 오염 방지.
 *   - 팀명 resolveKoreanTeamCode 미매칭 시 스킵 (한글 정확 매칭 + includes fallback).
 *   - IP 0 투수는 FIP 계산 불가 → 스킵.
 */
export function parsePitcherBasicFromHtml(html: string): PitcherStats[] {
  const $ = cheerio.load(html);
  const out: PitcherStats[] = [];
  let nanCount = 0;
  let totalRows = 0;

  $('table tr').each((_, row) => {
    const cells = $(row).find('td');
    if (cells.length < 19) return;

    const name = cells.eq(1).text().trim();
    if (!/[가-힣]/.test(name)) return;

    const teamRaw = cells.eq(2).text().trim();
    const teamCode = resolveKoreanTeamCode(teamRaw);
    if (!teamCode) return;

    const eraParsed = parseNumWithFallback(cells.eq(3).text());
    const ip = parseIP(cells.eq(10).text());
    const hrParsed = parseNumWithFallback(cells.eq(12).text());
    const bbParsed = parseNumWithFallback(cells.eq(13).text());
    const hbpParsed = parseNumWithFallback(cells.eq(14).text());
    const soParsed = parseNumWithFallback(cells.eq(15).text());
    const era = eraParsed.value;
    const hr = hrParsed.value;
    const bb = bbParsed.value;
    const hbp = hbpParsed.value;
    const so = soParsed.value;

    totalRows += 1;
    if (eraParsed.fellBack || hrParsed.fellBack || bbParsed.fellBack || hbpParsed.fellBack || soParsed.fellBack) {
      nanCount += 1;
    }

    const fip = calculateFIP(hr, bb, hbp, so, ip);
    if (fip == null) return;

    out.push({
      name,
      team: teamCode,
      fip,
      // xFIP 는 KBO 공식에 없음. FIP 로 대체 (보수적). 정확한 xFIP 는
      // Fancy Stats 로부터 merge 시점에 덮어써짐.
      xfip: fip,
      era,
      innings: ip,
      // WAR·K/9 는 Basic1 에 없음. 0 으로 두고 merge 시 Fancy Stats 값으로.
      war: 0,
      kPer9: ip > 0 ? (so * 9) / ip : 0,
    });
  });

  if (nanCount > 0) {
    console.warn('[parsePitcherBasicFromHtml] parseNum NaN fallback to 0 silent drift', {
      nanCount,
      totalRows,
      ratio: totalRows > 0 ? (nanCount / totalRows).toFixed(2) : '0.00',
    });
  }

  return out;
}

/**
 * KBO 공식 PitcherBasic/Basic1.aspx 조회 + 파싱.
 * 시즌 진행되며 2~3 페이지 넘어가면 ASP.NET postback 추가 필요. 현재는
 * 1 페이지 (top 28) 만 — 등판 임계 못 채운 신인은 여기도 빠짐.
 */
export async function fetchKboPitcherBasic(): Promise<PitcherStats[]> {
  const url = `${BASE_URL}/Record/Player/PitcherBasic/Basic1.aspx`;
  const res = await fetchWithRetry(url, {
    headers: { 'User-Agent': KBO_USER_AGENT },
  });
  assertResponseOk(res, 'KBO pitcher basic error');
  const html = await res.text();
  return parsePitcherBasicFromHtml(html);
}

// ─────────────────────────────────────────────
// 팀별 전체 투수 (2026-12-10) — Basic1 기본 화면은 규정이닝 충족 투수만 (~18명).
// 팀 선택 postback 시 규정이닝 무관 해당 팀 전 투수 (페이지당 30명) 반환.
// 2026-08~09 실제 예측의 sp_fip 중립(선발 매칭 실패) 154/446 = 35% 원인.
// ─────────────────────────────────────────────
const FORM_PREFIX = 'ctl00$ctl00$ctl00$cphContents$cphContents$cphContents$';
export const KBO_PITCHER_TEAM_CODES = ['SS', 'KT', 'HT', 'LG', 'OB', 'SK', 'LT', 'NC', 'HH', 'WO'] as const;
const MAX_PAGES_PER_TEAM = 3;
const TEAM_POSTBACK_DELAY_MS = 2000;

function decodeEntities(v: string): string {
  return v
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

/** ASP.NET WebForms 상태 — hidden input + select 의 selected 값. 순수 함수. */
export function extractFormState(html: string): Record<string, string> {
  const $ = cheerio.load(html);
  const state: Record<string, string> = {};
  $('input[type="hidden"]').each((_, el) => {
    const name = $(el).attr('name');
    if (name) state[name] = $(el).attr('value') ?? '';
  });
  $('select').each((_, el) => {
    const name = $(el).attr('name');
    if (name) state[name] = $(el).find('option[selected]').attr('value') ?? '';
  });
  for (const k of Object.keys(state)) state[k] = decodeEntities(state[k]);
  return state;
}

/** 페이저 최대 페이지 번호 (ucPager$btnNoN). 페이저 없으면 1. 순수 함수. */
export function maxPagerPage(html: string): number {
  const nums = [...html.matchAll(/ucPager\$btnNo(\d+)/g)].map((m) => Number(m[1]));
  return nums.length ? Math.max(...nums) : 1;
}

/** Set-Cookie → Cookie 헤더. postback 은 ASP.NET_SessionId 없으면 302 → 에러 페이지. */
export function cookieHeaderFrom(setCookies: string[]): string {
  return setCookies.map((c) => c.split(';')[0]).filter(Boolean).join('; ');
}

async function postBack(
  state: Record<string, string>,
  target: string,
  cookie: string,
  overrides: Record<string, string> = {},
): Promise<string> {
  const url = `${BASE_URL}/Record/Player/PitcherBasic/Basic1.aspx`;
  const body = new URLSearchParams({ ...state, ...overrides, __EVENTTARGET: target, __EVENTARGUMENT: '' });
  const res = await fetchWithRetry(url, {
    method: 'POST',
    headers: {
      'User-Agent': KBO_USER_AGENT,
      'Content-Type': 'application/x-www-form-urlencoded',
      Referer: url,
      Cookie: cookie,
    },
    body: body.toString(),
  });
  assertResponseOk(res, 'KBO pitcher team postback error');
  return res.text();
}

const sleepMs = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 10개 구단 전 투수 — 팀 선택 postback + 페이지 순회. 팀 단위 실패는 skip
 * (부분 결과 반환), 전체 0명이면 throw → 호출부가 Basic1 기본 화면으로 fallback.
 * 요청 ~20회 × 2초 간격 (rate limit 규칙) ≈ 45초. predict maxDuration 300초 안.
 */
export async function fetchKboPitchersAllTeams(
  teams: readonly string[] = KBO_PITCHER_TEAM_CODES,
  delayMs: number = TEAM_POSTBACK_DELAY_MS,
): Promise<PitcherStats[]> {
  const url = `${BASE_URL}/Record/Player/PitcherBasic/Basic1.aspx`;
  const res = await fetchWithRetry(url, { headers: { 'User-Agent': KBO_USER_AGENT } });
  assertResponseOk(res, 'KBO pitcher basic error');
  const cookie = cookieHeaderFrom(res.headers.getSetCookie?.() ?? []);
  if (!cookie) throw new Error('KBO pitcher page: session cookie 없음');
  const baseState = extractFormState(await res.text());
  const teamField = `${FORM_PREFIX}ddlTeam$ddlTeam`;

  const out = new Map<string, PitcherStats>();
  const failedTeams: string[] = [];
  for (const team of teams) {
    try {
      await sleepMs(delayMs);
      const page1 = await postBack(baseState, teamField, cookie, { [teamField]: team });
      for (const p of parsePitcherBasicFromHtml(page1)) out.set(`${p.name}@${p.team}`, p);
      const pages = Math.min(maxPagerPage(page1), MAX_PAGES_PER_TEAM);
      const teamState = extractFormState(page1);
      for (let n = 2; n <= pages; n++) {
        await sleepMs(delayMs);
        const html = await postBack(teamState, `${FORM_PREFIX}ucPager$btnNo${n}`, cookie);
        for (const p of parsePitcherBasicFromHtml(html)) out.set(`${p.name}@${p.team}`, p);
      }
    } catch (e) {
      failedTeams.push(`${team}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (failedTeams.length > 0) {
    console.warn('[fetchKboPitchersAllTeams] team postback failed', { failedTeams });
  }
  if (out.size === 0) throw new Error(`KBO team pitchers 0명 (failed: ${failedTeams.join('; ')})`);
  return [...out.values()];
}
