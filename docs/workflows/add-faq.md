# Workflow: add an FAQ

- **Service-specific question** → add to that service's `faqs` array.
- **General question** used in several places → create `sites/<id>/content/faqs/<id>.json` (`FaqEntrySchema`), set `topics` to service slugs where it should also appear, `showOnFaqPage` to list it on `/faq`.
- Answer in the first sentence; add context after. Markdown allowed.
- Only answer what the business has confirmed. "It depends" answers should say *what* it depends on.
- FAQPage structured data is off by default (`seo.faqStructuredData`); don't turn it on to chase rich results.
