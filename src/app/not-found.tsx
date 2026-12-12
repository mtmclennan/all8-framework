import Link from "next/link";

import { CtaLink } from "@/components/conversion/CtaLink";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { site } from "@/lib/site";

export const metadata = { title: "Page not found", robots: { index: false, follow: true } };

export default function NotFound() {
  const cfg = site();
  return (
    <>
      <Header />
      <main id="main" tabIndex={-1} className="flex-1" data-all8-not-found="">
        <div className="container-site section-y max-w-2xl">
          <h1 className="text-3xl font-bold">We couldn&apos;t find that page</h1>
          <p className="mt-4 text-lg">It may have moved or no longer exists. These pages may help:</p>
          <ul className="mt-4 grid gap-2 text-lg">
            <li><Link className="underline" href="/">Home</Link></li>
            <li><Link className="underline" href="/contact">Contact</Link></li>
          </ul>
          <div className="mt-8"><CtaLink cta={cfg.conversion.primary} location="not_found" /></div>
        </div>
      </main>
      <Footer />
    </>
  );
}
