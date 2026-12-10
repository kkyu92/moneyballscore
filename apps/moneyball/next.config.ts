import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

// 보안 헤더: CDN 레벨 부여 (함수 실행 0). 과거 middleware(현 proxy.ts) 가 전 요청 matcher 로 주입 →
// 캐시 HIT 페이지까지 Node 함수 실행 = Fluid Active CPU 소모 (cycle 4303 이전).
// proxy.ts SECURITY_HEADERS 와 동일 값 유지 (security-headers guard test).
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

// Sentry wrapper:
// - DSN env가 없어도 wrapper 자체는 안전 (no-op으로 빌드 통과).
// - 실제 에러 전송은 sentry.{client,server,edge}.config.ts 의 dsn 체크에서 결정.
// - SENTRY_AUTH_TOKEN env가 있어야 sourcemap 업로드. 없으면 sourcemap 업로드만 skip.
// v11 마이그레이션 (cycle 2986): import path "@sentry/nextjs" → "@sentry/nextjs/config",
// disableLogger(top-level, deprecated v10.30+) → webpack.treeshake.removeDebugLogging.
export default withSentryConfig(nextConfig, {
  silent: true,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  widenClientFileUpload: true,
  webpack: {
    treeshake: {
      removeDebugLogging: true,
    },
  },
  // Vercel에서 SENTRY_AUTH_TOKEN env 없으면 sourcemap 업로드 skip
  authToken: process.env.SENTRY_AUTH_TOKEN,
});
