import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import "@/styles/globals.css";

import { AnalyticsProvider } from "@/components/analytics/AnalyticsProvider";
import { consentPrepaintScript } from "@/lib/analytics/consent";
import { PrivacyChoices } from "@/components/analytics/PrivacyChoices";
import { PreviewBanner } from "@/components/layout/PreviewBanner";
import { JsonLd } from "@/components/seo/JsonLd";
import { graph, organization, website } from "@/lib/schema/graph";
import { consentNeeded, site, tagContainer } from "@/lib/site";
import { media } from "@/lib/site/media";

export function generateMetadata(): Metadata {
  const cfg = site();
  return {
    metadataBase: new URL(cfg.canonicalOrigin),
    applicationName: cfg.publicName,
    verification: { google: cfg.seo.searchVerification.google, other: cfg.seo.searchVerification.bing ? { "msvalidate.01": cfg.seo.searchVerification.bing } : undefined },
    formatDetection: { telephone: false },
    icons: media().icons.ico ? { icon: [{ url: media().icons.ico!, sizes: "any" }, { url: media().icons.png192!, type: "image/png", sizes: "192x192" }], apple: media().icons.apple } : undefined,
    manifest: media().icons.manifest,
  };
}

export function generateViewport(): Viewport {
  return { themeColor: site().brand.themeColor, width: "device-width", initialScale: 1 };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  const cfg = site();
  return (
    <html lang={cfg.locale} suppressHydrationWarning>
      {consentNeeded(cfg) && (
        <head>
          <script dangerouslySetInnerHTML={{ __html: consentPrepaintScript(cfg.privacy.consentMaxAgeDays) }} />
          {/* Without JavaScript no optional tags can run, so there is nothing to ask about. */}
          <noscript><style>{"[data-privacy-notice]{display:none}"}</style></noscript>
        </head>
      )}
      <body className="flex min-h-dvh flex-col antialiased" data-cards={cfg.layout.cards}>
        <a href="#main" className="sr-only z-50 bg-[var(--color-action)] px-4 py-3 font-bold text-white focus:not-sr-only focus:fixed focus:left-2 focus:top-2">
          Skip to main content
        </a>
        <PreviewBanner />
        {children}
        <JsonLd data={graph([organization(cfg), website(cfg)])} />
        <AnalyticsProvider
          policy={{ mode: cfg.privacy.model, maxAgeDays: cfg.privacy.consentMaxAgeDays, respectGpc: cfg.privacy.respectGpc }}
          googleMode={cfg.privacy.googleConsentMode}
          gtmId={tagContainer()}
          loadTags={Boolean(tagContainer())}
          attributionDays={cfg.analytics.attributionStorageDays}
        />
        {consentNeeded(cfg) && (
          <PrivacyChoices
            mode={cfg.privacy.model}
            categories={{ analytics: Boolean(cfg.analytics.gtmContainerId), ads: Object.keys(cfg.analytics.ads).length > 0, attribution: cfg.analytics.attributionStorageDays > 0 }}
            privacyHref="/privacy"
          />
        )}
      </body>
    </html>
  );
}
