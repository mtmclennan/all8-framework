# Workflow: publish a project case study

1. Get from the business: what the customer needed, constraints, work performed, equipment, outcome, photos, and **whether the customer and location may be named**.
2. File: `sites/<id>/content/projects/<slug>.json` (`ProjectSchema`). Use `locationDisclosed` only with permission.
3. Outcomes are what happened, in the business's words. Never invent percentages, savings, durations or quotes.
4. A testimonial needs written permission: create it in `testimonials/` with `verification.status: "confirmed"` and a note saying who gave permission and when.
5. Link `services` (and `industry`) so the project appears on those pages; add the project slug to the service's `projects`.
6. Draft → review → the business confirms → set `published` and `confirmed`.
