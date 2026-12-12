# Workflow: create an industry page

Only create one when the business genuinely serves that industry and can describe its specific needs.

1. File: `sites/<id>/content/industries/<slug>.json` (`IndustrySchema`).
2. `challenges`: real problems that industry has, which the business solves.
3. `services` and `projects`: link the relevant ones (and add the industry slug to those services' `industries`).
4. Enable `features.industries` once at least one industry is published.
