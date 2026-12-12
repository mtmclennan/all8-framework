import type { Metadata } from "next";
import Link from "next/link";

import { primaryPhone, site } from "@/lib/site";

// Never indexed, never in the sitemap. Reached only after a confirmed submission.
export const metadata: Metadata = { title: "Thank you", robots: { index: false, follow: false } };

export default function ThankYouPage() {
  const cfg = site();
  const phone = primaryPhone();
  return (
    <div className="container-site section-y max-w-2xl">
      <h1 className="text-3xl font-bold">Thanks — your request was received</h1>
      <p className="mt-4 text-lg">{cfg.publicName} will review the details and get back to you. If it&apos;s urgent{phone ? <>, call <a className="font-semibold underline" href={`tel:${phone.e164}`}>{phone.display}</a></> : ", please call us"}.</p>
      <p className="mt-6"><Link className="underline" href="/">Back to the home page</Link></p>
    </div>
  );
}
