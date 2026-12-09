import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { GoogleAnalytics } from "@next/third-parties/google";
import "./globals.css";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { ThemeProvider } from "@/components/layout/ThemeProvider";
import { CookieConsent } from "@/components/layout/CookieConsent";
import { LocaleSlot, HtmlLangSync } from "@/components/layout/LocaleSlot";
import { WebVitalsReporter } from "@/components/shared/WebVitalsReporter";
import { ServiceWorkerRegister } from "@/components/shared/ServiceWorkerRegister";
import { PWAInstallButton } from "@/components/shared/PWAInstallButton";
import { KofiWidget } from "@/components/shared/KofiWidget";
import { KBO_FACTOR_COUNT, SITE_URL, GA_MEASUREMENT_ID, ADSENSE_CLIENT_ID } from "@moneyball/shared";
import { brand } from "@/lib/design-tokens";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    template: "%s | MoneyBall Score",
    default: "MoneyBall Score - 세이버메트릭스 기반 승부예측",
  },
  description: `wOBA, FIP, WAR 등 세이버메트릭스 지표를 활용한 KBO 프로야구 승부예측. AI 에이전트 토론 + ${KBO_FACTOR_COUNT}팩터 정량 모델. 매일 업데이트.`,
  keywords: [
    "KBO",
    "승부예측",
    "세이버메트릭스",
    "wOBA",
    "FIP",
    "WAR",
    "프로야구",
    "야구분석",
    "AI 야구 예측",
    "KBO 승률",
  ],
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: "MoneyBall Score",
    title: "MoneyBall Score - 세이버메트릭스 기반 승부예측",
    description: `AI 에이전트 토론 + ${KBO_FACTOR_COUNT}팩터 정량 모델 기반 KBO 매일 승부예측. 실시간 스코어, 적중률 트래킹.`,
  },
  twitter: {
    card: "summary_large_image",
    title: "MoneyBall Score",
    description: "세이버메트릭스 기반 승부예측",
  },
  robots: { index: true, follow: true },
  verification: {
    google: "KHDQrWaTIhknJ7pTsiGuEHz-uJMal-8b9bCyw2QL89w",
    other: {
      "naver-site-verification": "d319e640e7d38d160b4055873079ec14d652c749",
      "google-adsense-account": ADSENSE_CLIENT_ID,
    },
  },
  alternates: {
    types: {
      "application/rss+xml": `${SITE_URL}/feed`,
    },
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: brand[500] },
    { media: "(prefers-color-scheme: dark)", color: brand[900] },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // headers() 호출 금지: root layout 이 request-time API 를 읽으면 전 라우트가
  // dynamic 으로 강제돼 ISR(revalidate) 무효 + 요청마다 서버 렌더 → Vercel
  // Fluid Active CPU 초과(402). ko/en 분기는 LocaleSlot(usePathname) 으로 처리.
  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('theme');var d=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme:dark)').matches);if(d)document.documentElement.classList.add('dark')}catch(e){}})()`,
          }}
        />
        <script
          async
          src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT_ID}`}
          crossOrigin="anonymous"
        />
      </head>
      <body className="min-h-full flex flex-col text-gray-900 dark:text-gray-100">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-brand-600 focus:text-white focus:rounded-lg focus:shadow-lg"
        >
          <LocaleSlot ko="본문 바로가기" en="Skip to main content" />
        </a>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebSite",
              name: "MoneyBall Score",
              url: SITE_URL,
              description: "세이버메트릭스 기반 프로야구 승부예측",
              inLanguage: "ko",
              publisher: {
                "@type": "Organization",
                name: "MoneyBall Score",
                url: SITE_URL,
              },
              potentialAction: {
                "@type": "SearchAction",
                target: {
                  "@type": "EntryPoint",
                  urlTemplate:
                    `${SITE_URL}/search?q={search_term_string}`,
                },
                "query-input": "required name=search_term_string",
              },
            }),
          }}
        />
        <ThemeProvider>
          <LocaleSlot ko={<Header isEn={false} />} en={<Header isEn />} />
          <main
            id="main"
            tabIndex={-1}
            className="flex-1 w-full max-w-6xl mx-auto px-4 py-8 focus:outline-none"
          >
            {children}
          </main>
          <LocaleSlot ko={<Footer isEn={false} />} en={<Footer isEn />} />
          <LocaleSlot
            ko={<CookieConsent isEn={false} />}
            en={<CookieConsent isEn />}
          />
        </ThemeProvider>
        <HtmlLangSync />
        <Analytics />
        <SpeedInsights />
        <GoogleAnalytics gaId={GA_MEASUREMENT_ID} />
        <WebVitalsReporter />
        <ServiceWorkerRegister />
        <PWAInstallButton />
        <KofiWidget />
      </body>
    </html>
  );
}
