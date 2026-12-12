import type { LeadAdapter } from "../types";

/**
 * Preview/development stand-in. Records that delivery would happen, without
 * personal data and without contacting anyone. Refuses to exist in production
 * so a missing credential can never silently turn into "simulated" delivery.
 */
export function logAdapter(name: string, deploymentEnv: string): LeadAdapter {
  if (deploymentEnv === "production") throw new Error(`logAdapter("${name}") cannot be used in production`);
  return {
    name,
    async deliver(lead) {
      console.log(JSON.stringify({ event: "lead_delivery_simulated", destination: name, leadId: lead.id, formType: lead.formType }));
      return { ok: true, note: "simulated" };
    },
  };
}
