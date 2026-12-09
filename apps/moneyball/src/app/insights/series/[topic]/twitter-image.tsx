export { default } from "./opengraph-image";

export const runtime = "nodejs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// on-demand ISR: 첫 요청 때 생성 후 1시간 캐시. generateStaticParams 가 없으면
// [param] 세그먼트의 이미지 라우트는 매 요청 ImageResponse 렌더 (CPU 고비용, 402 원인).
export const revalidate = 3600;
export async function generateStaticParams() {
  return [];
}
export const alt = "MoneyBall Score — KBO AI Insights Series";
