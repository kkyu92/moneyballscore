import type { LottoSet } from "@/lib/lotto/picks-loader";

/**
 * 나머지 조합 목록을 텍스트 한 덩어리로 렌더.
 *
 * 2026-12-14: 조합마다 공 6개(span)·통계 문구를 그리던 방식은 /lotto 1페이지 3.3MB,
 * 아카이브 회차당 ~3MB 응답을 만들었고, 크롤링이 겹치면서 Vercel Hobby 의
 * Fast Origin Transfer 한도(10GB)를 넘겨 계정이 차단됐다. 번호만 고정폭 텍스트로
 * 보여 주면 같은 정보를 수십 KB로 전달한다. 합·홀짝·연속 분포는 상단 통계표에 있다.
 */
export function formatSetLine(set: LottoSet): string {
  const idx = `#${set.idx}`.padStart(5, " ");
  const nums = set.numbers.map((n) => n.toString().padStart(2, "0")).join(" ");
  return `${idx}  ${nums}`;
}

export function CompactSetList({ sets }: { sets: LottoSet[] }) {
  return (
    <pre className="text-xs leading-6 font-mono tabular-nums whitespace-pre overflow-x-auto text-gray-700 dark:text-gray-300">
      {sets.map(formatSetLine).join("\n")}
    </pre>
  );
}
