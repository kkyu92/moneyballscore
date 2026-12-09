import { ImageResponse } from "next/og";
import { SITE_HOST } from "@moneyball/shared";
import { MLB_FACTOR_COUNTS } from "@moneyball/kbo-data";
import { MLB_GRADIENT_TEAM_SKY_135 } from "@/lib/design-tokens";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// on-demand ISR: 첫 요청 때 생성 후 1시간 캐시. generateStaticParams 가 없으면
// [param] 세그먼트의 이미지 라우트는 매 요청 ImageResponse 렌더 (CPU 고비용, 402 원인).
export const revalidate = 3600;
export async function generateStaticParams() {
  return [];
}
export const alt = "MLB Daily Predictions - MoneyBall Score";

interface Props {
  params: Promise<{ date: string }>;
}

export default async function Image({ params }: Props) {
  const { date } = await params;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          background:
            MLB_GRADIENT_TEAM_SKY_135,
          color: "white",
          padding: "72px 80px",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 16,
            fontSize: 32,
            opacity: 0.92,
            letterSpacing: "-0.5px",
            fontWeight: 600,
          }}
        >
          <span style={{ fontSize: 42,
          display: "flex",
        }}>⚾</span>
          <span>MoneyBall Score · MLB</span>
        </div>

        <div
          style={{
            marginTop: 56,
            fontSize: 96,
            fontWeight: 800,
            letterSpacing: "-3px",
            lineHeight: 1,
          display: "flex",
        }}
        >
          {date}
        </div>

        <div
          style={{
            marginTop: 16,
            fontSize: 36,
            opacity: 0.88,
            letterSpacing: "-0.5px",
            display: "flex",
          }}
        >
          MLB Game Predictions
        </div>

        <div
          style={{
            marginTop: 32,
            display: "flex",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          {[`${MLB_FACTOR_COUNTS.total} Factors`, `Statcast ${MLB_FACTOR_COUNTS.statcast}`, "Confidence", "Park Factor"].map((tag) => (
            <div
              key={tag}
              style={{
                padding: "10px 20px",
                background: "rgba(255,255,255,0.14)",
                borderRadius: 999,
                fontSize: 26,
                fontWeight: 600,
          display: "flex",
        }}
            >
              {tag}
            </div>
          ))}
        </div>

        <div
          style={{
            marginTop: "auto",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 24,
            opacity: 0.7,
          }}
        >
          <span>{SITE_HOST}/en/mlb/games/{date}</span>
          <span>EN · daily predictions</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
