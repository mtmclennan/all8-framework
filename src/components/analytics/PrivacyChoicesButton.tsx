"use client";

import { openPrivacyChoices } from "@/lib/analytics/consent";

export function PrivacyChoicesButton({ className = "" }: { className?: string }) {
  return (
    <button type="button" onClick={openPrivacyChoices} className={`cursor-pointer underline-offset-4 hover:underline ${className}`}>
      Privacy choices
    </button>
  );
}
