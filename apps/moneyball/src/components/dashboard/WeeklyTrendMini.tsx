"use client";

import type { KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart,
  Bar,
  XAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  ReferenceLine,
} from "recharts";
import {
  ACCURACY_BASELINE,
  getAccuracyColor,
  SMALL_SAMPLE_N,
  WINNER_PROB_CONFIDENT,
  WINNER_PROB_LEAN,
} from "@moneyball/shared";
import { chartCursorTint, neutral, semantic } from "@/lib/design-tokens";

export interface WeeklyTrendPoint {
  label: string;
  weekId: string;
  rate: number;
  verified: number;
  correct: number;
  isCurrent: boolean;
}

interface WeeklyTrendMiniProps {
  weeks: WeeklyTrendPoint[];
}

function barColor(rate: number, verified: number): string {
  if (verified < SMALL_SAMPLE_N) return neutral[200];
  if (rate >= WINNER_PROB_CONFIDENT) return semantic.success;
  if (rate >= WINNER_PROB_LEAN) return semantic.warning;
  return semantic.error;
}

export function weekAriaLabel(w: Pick<WeeklyTrendPoint, "label" | "rate" | "verified">): string {
  const result = w.verified === 0 ? "데이터 없음" : `${Math.round(w.rate * 100)}%`;
  return `${w.label} 주간 리뷰 보기 (${result})`;
}

function CustomTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: WeeklyTrendPoint }>;
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-white dark:bg-[var(--color-surface-card)] border border-gray-200 dark:border-[var(--color-border)] rounded-lg px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-gray-800 dark:text-gray-100">{d.weekId}</p>
      {d.verified === 0 ? (
        <p className="text-gray-400 dark:text-gray-500 mt-0.5">데이터 없음</p>
      ) : (
        <>
          <p className="text-gray-600 dark:text-gray-300 mt-0.5">
            {Math.round(d.rate * 100)}% ({d.correct}/{d.verified})
            {d.verified < SMALL_SAMPLE_N && (
              <span className="ml-1 text-gray-400 dark:text-gray-500">· 참고용({SMALL_SAMPLE_N}경기 미만)</span>
            )}
          </p>
          {d.isCurrent && (
            <p className="text-brand-500 mt-0.5">진행 중</p>
          )}
        </>
      )}
    </div>
  );
}

export function WeeklyTrendMini({ weeks }: WeeklyTrendMiniProps) {
  const router = useRouter();
  const current = [...weeks].reverse().find((w) => w.isCurrent);
  const currentPct =
    current && current.verified > 0 ? Math.round(current.rate * 100) : null;

  // cycle 4346: 비시즌(4주 모두 결과 0) — '--% 이번 주 집계 전' + 빈 막대 대신 안내
  if (weeks.length > 0 && weeks.every((w) => w.verified === 0)) {
    return (
      <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-6 flex flex-col gap-3">
        <h3 className="text-sm font-medium text-gray-500 dark:text-gray-400">최근 4주 성과</h3>
        <p className="text-sm text-gray-600 dark:text-gray-300">최근 4주간 치러진 경기가 없습니다.</p>
        <Link
          href="/seasons"
          className="text-xs text-brand-600 hover:text-brand-800 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 rounded-sm self-start"
        >
          지난 시즌 기록 보기 →
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[var(--color-surface-card)] rounded-xl border border-gray-200 dark:border-[var(--color-border)] p-6 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-gray-500 dark:text-gray-400">
          최근 4주 성과
        </h3>
        <Link
          href="/reviews/weekly"
          className="text-xs text-brand-600 hover:text-brand-800 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 rounded-sm"
        >
          전체 보기 →
        </Link>
      </div>
      {currentPct != null ? (
        <div className="flex items-end gap-1.5">
          <span
            className={`text-4xl font-bold ${
              (current?.verified ?? 0) < SMALL_SAMPLE_N
                ? "text-gray-400 dark:text-gray-500"
                : getAccuracyColor(currentPct)
            }`}
            title={
              (current?.verified ?? 0) < SMALL_SAMPLE_N
                ? `검증된 경기가 ${current?.verified ?? 0}경기뿐이라 참고용입니다 (${SMALL_SAMPLE_N}경기 이상부터 신뢰 가능)`
                : undefined
            }
          >
            {currentPct}%
          </span>
          <span className="text-xs text-gray-500 dark:text-gray-400 mb-1">
            이번 주
            {(current?.verified ?? 0) < SMALL_SAMPLE_N && (
              <span className="ml-1 text-gray-400 dark:text-gray-500">· 참고용</span>
            )}
          </span>
        </div>
      ) : (
        <div className="flex items-end gap-1.5">
          <span className="text-4xl font-bold text-gray-400 dark:text-gray-500">
            --%
          </span>
          <span className="text-xs text-gray-500 dark:text-gray-400 mb-1">
            이번 주 집계 전
          </span>
        </div>
      )}
      <ResponsiveContainer width="100%" height={56}>
        <BarChart
          data={weeks}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          barCategoryGap="20%"
        >
          <ReferenceLine y={ACCURACY_BASELINE} stroke={neutral[400]} strokeDasharray="3 2" strokeWidth={1} />
          <Bar
            dataKey="rate"
            radius={[3, 3, 0, 0]}
            maxBarSize={28}
            style={{ cursor: "pointer" }}
            onClick={(data) => {
              const weekId = (data as { payload?: { weekId?: string } })?.payload?.weekId;
              if (weekId) router.push(`/reviews/weekly/${weekId}`);
            }}
          >
            {weeks.map((w, i) => (
              <Cell
                key={i}
                fill={barColor(w.rate, w.verified)}
                opacity={w.isCurrent ? 1 : 0.7}
                strokeWidth={w.isCurrent ? 1.5 : 0}
                stroke={w.isCurrent ? barColor(w.rate, w.verified) : "none"}
                role="button"
                tabIndex={0}
                aria-label={weekAriaLabel(w)}
                onKeyDown={(e: KeyboardEvent) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    router.push(`/reviews/weekly/${w.weekId}`);
                  }
                }}
              />
            ))}
          </Bar>
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: "currentColor" }}
            className="text-gray-400 dark:text-gray-500"
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: chartCursorTint }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
