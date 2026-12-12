import { vi } from "vitest";

import { readConfig } from "../../src/lib/deploy/runtime";
import { sha256Hex } from "../../worker/src/crypto";
import type { PipelineDeps } from "../../worker/src/pipeline";
import { memoryStore } from "../../worker/src/store";
import type { Env, LeadAdapter } from "../../worker/src/types";

export const baseEnv = (over: Partial<Env> = {}): Env =>
  ({ SITE_ID: "test", DEPLOYMENT_ENV: "development", ALLOWED_ORIGINS: "localhost:8787", REQUIRED_DESTINATIONS: "email:internal", RETENTION_DAYS: "30", ...over }) as Env;

export const productionEnv = (over: Partial<Env> = {}): Env =>
  baseEnv({
    DEPLOYMENT_ENV: "production",
    TURNSTILE_SECRET: "t",
    HASH_SALT: "s",
    ALERT_WEBHOOK_URL: "https://alerts.example/hook",
    BREVO_API_KEY: "k",
    NOTIFY_EMAIL_FROM: "web@example.com",
    NOTIFY_EMAIL_TO: "owner@example.com",
    LEAD_RATE_LIMITER: { limit: async () => ({ success: true }) },
    ...over,
  });

export const body = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ submissionId: crypto.randomUUID(), formType: "contact", name: "Pat Example", email: "pat@example.com", message: "Please call me about a decommissioning job.", consent: { contact: true }, ...over });

export function setup(opts: { env?: Env; adapters?: LeadAdapter[]; over?: Partial<PipelineDeps> } = {}) {
  const store = memoryStore();
  const deferred: Promise<unknown>[] = [];
  const delivered: string[] = [];
  const ok: LeadAdapter = { name: "email:internal", deliver: async (l) => (delivered.push(l.id), { ok: true }) };
  const alert = vi.fn(async (message: string) => void message);
  let t = new Date("2026-12-12T12:00:00Z");
  const adapters = new Map((opts.adapters ?? [ok]).map((a) => [a.name, a]));
  const deps: PipelineDeps = {
    config: readConfig(opts.env ?? baseEnv()),
    store,
    adapters,
    now: () => t,
    sha256: sha256Hex,
    alert,
    defer: (task) => deferred.push(task()),
    ...opts.over,
  };
  return { deps, store, deferred, delivered, alert, advance: (min: number) => (t = new Date(t.getTime() + min * 60_000)), flush: () => Promise.all(deferred) };
}
