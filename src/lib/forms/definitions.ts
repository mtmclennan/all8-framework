import { z } from "zod";

import type { CustomField as CoreCustomField, FormDefinitions as CoreDefinitions } from "./core.ts";
import { FormTypes } from "./schema.ts";

export { StandardFields, resolveForm, checkAgainstDefinition, type ResolvedForm, type StandardField } from "./core.ts";
import { StandardFields } from "./core.ts";

/**
 * Configurable conversion forms. Name, email/phone and the message are always
 * present. Everything else is switched per form type in site.json
 * (`forms.definitions`), and up to 8 custom fields can be added. The same
 * definitions are enforced by the Worker, so a field marked required cannot be
 * skipped by bypassing the browser.
 */
export const FieldMode = z.enum(["hidden", "optional", "required"]);
export type FieldMode = z.infer<typeof FieldMode>;

export const CustomFieldSchema = z.object({
  key: z.string().regex(/^[a-z][a-zA-Z0-9]{1,30}$/, "camelCase key, e.g. machineWeight"),
  label: z.string().min(2).max(80),
  type: z.enum(["text", "select", "number"]),
  required: z.boolean().default(false),
  options: z.array(z.string().min(1).max(80)).max(20).optional(),
  maxLength: z.number().int().min(1).max(500).default(200),
  help: z.string().max(200).optional(),
});
export type CustomField = z.infer<typeof CustomFieldSchema>;

export const FormDefinitionSchema = z.object({
  submitLabel: z.string().min(2).max(60).optional(),
  messageLabel: z.string().min(2).max(100).optional(),
  messageHelp: z.string().max(200).optional(),
  fields: z.partialRecord(z.enum(StandardFields), FieldMode).default({}),
  custom: z.array(CustomFieldSchema).max(8).default([]),
}).superRefine((d, ctx) => {
  for (const [i, c] of d.custom.entries()) {
    if (c.type === "select" && !c.options?.length) ctx.addIssue({ code: "custom", path: ["custom", i, "options"], message: "Select fields need options" });
    if ((StandardFields as readonly string[]).includes(c.key)) ctx.addIssue({ code: "custom", path: ["custom", i, "key"], message: "Custom key collides with a standard field" });
  }
});
export type FormDefinition = z.infer<typeof FormDefinitionSchema>;
export const FormDefinitionsSchema = z.partialRecord(z.enum(FormTypes), FormDefinitionSchema).default({});
export type FormDefinitions = CoreDefinitions;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
export const _customMatches: Same<z.output<typeof CustomFieldSchema>, CoreCustomField> = true;

/** Customer acknowledgment email wording (approved by the business). */
export const AckTemplateSchema = z.object({
  subject: z.string().min(5).max(120),
  /** Plain text paragraphs. May contain {{name}} (escaped). Never includes anything else the visitor typed. */
  paragraphs: z.array(z.string().min(1).max(600)).min(1).max(6),
  signature: z.string().min(2).max(300),
  /** Max acknowledgments to the same address per 24h (abuse guard). */
  maxPerRecipientPerDay: z.number().int().min(1).max(5).default(1),
});
export type AckTemplate = z.infer<typeof AckTemplateSchema>;
