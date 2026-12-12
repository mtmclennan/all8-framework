// Settles how Brevo treats `idempotencyKey` (docs/live-validation.md, step B3).
//
//   $env:BREVO_API_KEY / $env:BREVO_SENDER / $env:PROBE_TO are read from the shell; nothing secret is printed.
//   npm run brevo:probe
//
// Sends at most 6 tiny emails, all to PROBE_TO (one authorised test address):
//   A) key only in the HTTP header, sent twice
//   B) key only in the JSON body ("headers.idempotencyKey"), sent twice
//   C) both placements (what the framework sends), sent twice
// and prints status codes, Brevo error codes and whether message ids repeat.
// A second send that returns `duplicate_parameter` (or the same messageId)
// means that placement is honoured.
const key = process.env.BREVO_API_KEY;
const sender = process.env.BREVO_SENDER;
const to = process.env.PROBE_TO;
if (!key || !sender || !to) {
  console.error("Set BREVO_API_KEY, BREVO_SENDER (verified sender) and PROBE_TO (authorised test recipient) in this shell first.");
  process.exit(1);
}
if (!/@/.test(to) || to.split(",").length !== 1) {
  console.error("PROBE_TO must be exactly one authorised address.");
  process.exit(1);
}

type Mode = "header" | "body" | "both";
async function send(mode: Mode, id: string, n: number) {
  const body: Record<string, unknown> = {
    sender: { email: sender },
    to: [{ email: to }],
    subject: `ALL8 idempotency probe ${mode} #${n}`,
    textContent: `Probe ${mode} send ${n}. Key ${id.slice(0, 8)}…`,
  };
  if (mode !== "header") body.headers = { idempotencyKey: id };
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key!, "content-type": "application/json", accept: "application/json", ...(mode !== "body" ? { idempotencyKey: id } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json().catch(() => ({}))) as { messageId?: string; code?: string; message?: string };
  return { status: res.status, code: json.code ?? "", messageId: json.messageId ?? "" };
}

for (const mode of ["header", "body", "both"] as Mode[]) {
  const id = crypto.randomUUID();
  const first = await send(mode, id, 1);
  const second = await send(mode, id, 2);
  const deduped = second.code === "duplicate_parameter" || (Boolean(first.messageId) && first.messageId === second.messageId);
  console.log(`${mode.padEnd(6)} first: ${first.status} ${first.code || "accepted"} | second: ${second.status} ${second.code || "accepted"} | ${deduped ? "DEDUPLICATED — placement honoured" : "two sends — placement NOT honoured"}`);
}
console.log("\nRecord this table in VERIFICATION.md. Count the probe emails that actually arrived at PROBE_TO.");
export {};
