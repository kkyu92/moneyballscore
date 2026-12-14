import {
  shortTeamName,
  classifyWinnerProb,
  pickTierEmoji,
  SITE_URL,
  WINNER_TIER_LABEL,
  winnerProbOf,
  LLM_ACTIVE_VERSIONS,
  TELEGRAM_MAX_MESSAGE_LENGTH,
} from '@moneyball/shared';
import type { ModelVersion, TeamCode } from '@moneyball/shared';
import type { PipelineResult, ScrapedGame } from '../types';

const TELEGRAM_API = 'https://api.telegram.org/bot';

function getConfig() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  return { token, chatId };
}

// parse_mode=HTML: '<' '&' 미이스케이프 시 400, 4096자 초과도 400 — 호출부가 catch 로 삼켜 알림 silent drop.
const escapeHtml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 이스케이프 후 길이로 자르고, 잘린 엔티티('&am') 는 제거
function escapeAndCap(t: string, max: number) {
  const escaped = escapeHtml(t);
  return escaped.length > max ? `${escaped.slice(0, max).replace(/&[a-z]*$/, '')}…` : escaped;
}

async function sendMessage(text: string, parseMode: 'HTML' | 'MarkdownV2' = 'HTML') {
  const { token, chatId } = getConfig();
  if (!token || !chatId) {
    console.warn('[Telegram] BOT_TOKEN or CHAT_ID not configured, skipping');
    return;
  }

  const res = await fetch(`${TELEGRAM_API}${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: parseMode,
      disable_web_page_preview: true,
    }),
    // 2026-12-14: 응답 없는 요청이 파이프라인 전체를 붙잡지 않도록 제한
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const err = await res.text();
    console.error(`[Telegram] Send failed: ${res.status} ${err}`);
    // silent_drift_family wave_177 — 호출부(daily.ts) 가 notify* throw 를
    // 기준으로 *_sent flag 박제 + Sentry capture 를 게이팅. 여기서 !res.ok
    // 를 삼키면 (network exception 만 propagate) HTTP-level 실패(400/403 등)
    // 시에도 flag 가 "발송됨"으로 영구 박제되고 Sentry 알림도 없이 사용자만
    // 알림 미수신 — throw 로 기존 wave_177 게이트에 편입.
    throw new Error(`Telegram sendMessage failed: ${res.status} ${err}`);
  }
}

/**
 * 예측 생성 완료 알림
 */
export async function notifyPredictions(
  result: PipelineResult,
  predictions: Array<{
    homeTeam: TeamCode;
    awayTeam: TeamCode;
    predictedWinner: TeamCode;
    confidence: number;
    homeWinProb: number;
    // fallback 비율 표시용. null = 옛 row (분류 X).
    modelVersion?: ModelVersion | null;
  }>
) {
  const lines = [
    `<b>⚾ ${result.date} 승부예측</b>`,
    `경기 ${result.gamesFound}개 | 예측 ${result.predictionsGenerated}개 | 스킵 ${result.gamesSkipped}개`,
    '',
  ];

  for (const pred of predictions) {
    const home = shortTeamName(pred.homeTeam);
    const away = shortTeamName(pred.awayTeam);
    const winner = shortTeamName(pred.predictedWinner);
    // 예측 승자 적중 확률 = max(hwp, 1-hwp). 홈/원정 무관 "우리 예측이 맞을 확률".
    const pct = Math.round(winnerProbOf(pred.homeWinProb) * 100);
    const tier = classifyWinnerProb(pred.homeWinProb);
    const emoji = pickTierEmoji(tier);
    const label = WINNER_TIER_LABEL[tier];

    lines.push(`${emoji} <b>${label}</b> ${away} vs ${home} → <b>${winner}</b> ${pct}%`);
  }

  // AI 토론 정상 비율. mv 박제된 row 만 분모 (옛 row 제외).
  const labeled = predictions.filter((p) => p.modelVersion != null);
  if (labeled.length > 0) {
    const llmActive = labeled.filter(
      (p) => LLM_ACTIVE_VERSIONS.has(p.modelVersion as ModelVersion),
    ).length;
    lines.push('');
    if (llmActive < labeled.length) {
      lines.push(`🤖 AI 토론 ${llmActive}/${labeled.length} 정상 (나머지 정량 모델 fallback)`);
    } else {
      lines.push(`🤖 AI 토론 ${llmActive}/${labeled.length} 정상`);
    }
  }

  if (result.errors.length > 0) {
    lines.push('');
    lines.push(`⚠️ 에러 ${result.errors.length}건`);
  }

  lines.push('');
  lines.push(`🔗 <a href="${SITE_URL}/predictions/${result.date}">상세 보기</a>`);

  await sendMessage(lines.join('\n'));
}

/**
 * 결과 검증 완료 알림
 */
export async function notifyResults(
  date: string,
  results: Array<{
    homeTeam: TeamCode;
    awayTeam: TeamCode;
    predictedWinner: TeamCode;
    actualWinner: TeamCode;
    isCorrect: boolean;
    homeScore: number;
    awayScore: number;
    isCancelled?: boolean;
  }>
) {
  // 0-result 케이스 명시 메시지 — 비시즌/예측 0건/cron 누락 시에도 사용자 알림.
  // 직전 silent return 은 운영 silent drift 위험 (사용자가 verify 결과 누락
  // 인지 불가). 매 verify mode 1회 발송 보장.
  if (results.length === 0) {
    await sendMessage(
      `<b>📭 ${date} 결과</b>\n\n오늘 검증할 예측 결과가 없습니다.\n(편성 0경기 또는 예측 미생성)`,
    );
    return;
  }

  // 우천취소(isCancelled) 와 정상 종료 분리 — 직전 pct 계산이 취소 + 정상 합산
  // 분모로 사용 → 5/5 = 100% (전부 취소) 같은 오해 noise 발생. 정상 종료만
  // 분모/분자 + 취소 별도 헤더 카운트.
  const cancelled = results.filter((r) => r.isCancelled);
  const verified = results.filter((r) => !r.isCancelled);
  const correct = verified.filter((r) => r.isCorrect).length;
  const total = verified.length;

  let header: string;
  if (total === 0) {
    // 전부 우천취소 — pct 계산 무의미. 명시.
    header = `<b>🌧 ${date} 결과: 전 경기 취소 (${cancelled.length}건)</b>`;
  } else {
    const pct = Math.round((correct / total) * 100);
    const emoji = pct >= 70 ? '🎯' : pct >= 50 ? '✅' : '😅';
    const tail = cancelled.length > 0 ? ` · 취소 ${cancelled.length}건` : '';
    header = `<b>${emoji} ${date} 결과: ${correct}/${total} 적중 (${pct}%)${tail}</b>`;
  }

  const lines = [header, ''];

  for (const r of results) {
    const home = shortTeamName(r.homeTeam);
    const away = shortTeamName(r.awayTeam);
    const mark = r.isCorrect ? '✅' : '❌';
    if (r.isCancelled) {
      // 우천취소 row 는 mark 무관 단일 마크. 직전 isCorrect true 라 ✅ 노출됐던
      // 혼란 차단 — 적중도 실패도 아닌 별도 카테고리.
      lines.push(`🚫 ${away} vs ${home} (취소)`);
    } else if (r.isCorrect) {
      lines.push(`${mark} ${away} ${r.awayScore}:${r.homeScore} ${home}`);
    } else {
      // Telegram 가독성 — ❌ row 에 우리 예측 명시 (score 만으로 역추론 번거로움 차단).
      const predicted = shortTeamName(r.predictedWinner);
      lines.push(`${mark} ${away} ${r.awayScore}:${r.homeScore} ${home} (예측 ${predicted})`);
    }
  }

  lines.push('');
  lines.push(`🔗 <a href="${SITE_URL}/dashboard">대시보드</a>`);

  await sendMessage(lines.join('\n'));
}

/**
 * 에러 알림
 */
export async function notifyError(context: string, error: string) {
  const errorText = escapeAndCap(error, TELEGRAM_MAX_MESSAGE_LENGTH - 1_000);
  await sendMessage(
    `<b>🚨 MoneyBall 에러</b>\n\n<b>Context:</b> ${escapeHtml(context.slice(0, 200))}\n<b>Error:</b> <code>${errorText}</code>`
  );
}

/**
 * 하루 시작 09:00 KST 예고 알림.
 * 오늘 편성 + 예측 생성 예상 시각 안내.
 */
export async function notifyAnnounce(
  date: string,
  games: ScrapedGame[],
  estimatedTime: string,
) {
  if (games.length === 0) {
    await sendMessage(`<b>⚾ ${date} KBO</b>\n\n오늘 편성된 경기가 없습니다.`);
    return;
  }

  const active = games.filter((g) => g.status !== 'postponed');
  const cancelled = games.filter((g) => g.status === 'postponed');

  const lines = [
    `<b>⚾ ${date} KBO 오늘의 경기</b>`,
    '',
    `편성 ${games.length}경기${cancelled.length > 0 ? ` (취소 ${cancelled.length})` : ''}:`,
  ];

  for (const g of active) {
    const home = shortTeamName(g.homeTeam);
    const away = shortTeamName(g.awayTeam);
    lines.push(`• ${escapeHtml(g.gameTime)} ${away} vs ${home} (${escapeHtml(g.stadium)})`);
  }

  if (cancelled.length > 0) {
    lines.push('');
    for (const g of cancelled) {
      const home = shortTeamName(g.homeTeam);
      const away = shortTeamName(g.awayTeam);
      lines.push(`🚫 ${escapeHtml(g.gameTime)} ${away} vs ${home} — 경기 취소`);
    }
  }

  lines.push('');
  if (active.length > 0) {
    lines.push(`🔔 예측 알림: ${escapeHtml(estimatedTime)} 전체 ${active.length}경기 한번에 전송`);
    lines.push('<i>※ 선발투수 확정 시 순차 예측. 경기 시작까지 미확정이면 해당 경기는 "예측 기록 없음" 으로 표시.</i>');
    lines.push('');
  }
  lines.push(`🔗 <a href="${SITE_URL}/">자세히</a>`);

  await sendMessage(lines.join('\n'));
}

/**
 * 파이프라인 상태 요약 알림
 */
export async function notifyPipelineStatus(
  result: PipelineResult,
  durationMs: number
) {
  const status = result.errors.length > 0
    ? (result.predictionsGenerated > 0 ? '⚠️ 부분 성공' : '❌ 실패')
    : '✅ 성공';

  await sendMessage(
    `<b>Pipeline ${status}</b>\n` +
    `날짜: ${result.date}\n` +
    `경기: ${result.gamesFound} | 예측: ${result.predictionsGenerated} | 스킵: ${result.gamesSkipped}\n` +
    `소요: ${(durationMs / 1000).toFixed(1)}초` +
    (result.errors.length > 0 ? `\n에러: ${escapeAndCap(result.errors[0], 1_000)}` : '')
  );
}
