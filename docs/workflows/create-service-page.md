# Workflow: create a service page

Example request: *"Create a new service page for industrial equipment removal using the existing template. Include these photographs, explain the customer benefits, add relevant questions and answers, and prepare the page for review."*

1. **Collect facts.** List what the business has told you about this service (scope, equipment, areas, process). Anything you would have to guess becomes an open question, not copy.
2. **Pick the slug.** Lowercase, hyphenated, descriptive of what people search: `industrial-equipment-removal`. Check `sites/<id>/content/services/` for duplicates.
3. **Add photos** (see `add-images.md`): put files in `sites/<id>/public/images/services/<slug>/`, reference them as `/site/images/services/<slug>/<file>`, with real `width`, `height` and descriptive `alt`. `rightsCleared` stays `false` until the business confirms.
4. **Copy an existing service JSON** to `sites/<id>/content/services/<slug>.json`. The file name must equal the slug.
5. **Fill the fields** (schema: `src/lib/content/schemas.ts` → `ServiceSchema`):
   - `h1`, `intro`: the intro answers *what is it, who is it for, where is it available* in 1–3 sentences.
   - Sections render only when filled: `problems`, `capabilities`, `included`, `notIncluded`, `applications`, `process`, `costFactors`, `durationFactors`, `quoteChecklist`, `faqs`, `gallery`. Leave a section empty rather than padding it.
   - `qualifications` only with business-supplied evidence, each with its own `verification`.
   - `related`, `industries`, `locations`, `projects`, `testimonials`: slugs of existing entries.
   - `seo.title` (≤70 chars) and `seo.description` (≤170 chars): unique, specific, no keyword lists.
6. **Set** `"status": "draft"` and `verification` (`unverified` for drafted copy; list the open questions in `verification.note`).
7. **Add it to the quote form options** if customers should be able to choose it: `site.json → forms.services`.
8. **Link it** from at least one related service or industry so it is not orphaned.
9. **Validate**: `SITE_ID=<id> npm run validate:content`, then `SITE_ID=<id> DEPLOYMENT_ENV=preview npm run build`.
10. **Hand over for review** with: the preview path, the open questions, and which claims need confirmation.
