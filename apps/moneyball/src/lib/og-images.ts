/**
 * 동적 경로 페이지의 공유(OG/트위터) 이미지 — public/og/*.png 정적 파일.
 *
 * 2026-12-14: 동적 세그먼트마다 opengraph-image/twitter-image 를 함수로 생성하던
 * 60개 라우트를 제거했다. 페이지 1개당 이미지 URL 2개(각 70~120KB)가 크롤링되며
 * Vercel Hobby Fast Origin Transfer 한도(10GB/30일)를 넘겨 계정이 차단됐기 때문.
 * 정적 파일은 함수 실행 없이 CDN 에서 바로 나간다.
 *
 * 페이지가 generateMetadata 에서 openGraph/twitter 를 설정하면 상위 세그먼트의
 * 파일 기반 이미지를 물려받지 못하므로(얕은 병합) 각 페이지에서 직접 지정한다.
 * 이미지 원본 = 각 섹션 opengraph-image (/, /mlb, /en/mlb, /lotto) 렌더 결과.
 */
const SIZE = { width: 1200, height: 630 } as const;

export const OG_IMAGE_KBO = { url: "/og/kbo.png", ...SIZE, alt: "MoneyBall Score" } as const;
export const OG_IMAGE_MLB = { url: "/og/mlb.png", ...SIZE, alt: "MoneyBall Score MLB" } as const;
export const OG_IMAGE_MLB_EN = { url: "/og/mlb-en.png", ...SIZE, alt: "MoneyBall Score MLB" } as const;
export const OG_IMAGE_LOTTO = { url: "/og/lotto.png", ...SIZE, alt: "MoneyBall Score 로또 통계" } as const;
