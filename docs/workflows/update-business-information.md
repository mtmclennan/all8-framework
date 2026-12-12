# Workflow: update business information

All business facts are in `sites/<id>/site.json`. Each fact group has `value` and `verification`.

1. Change the `value`.
2. Update `verification`: `source` (e.g. "Email from Steve, 2027-01-15"), `checkedOn`, and `status: "confirmed"` only if the business supplied or confirmed it.
3. Phone numbers: `e164` (`+18005551234`) and `display`. One `primary`.
4. Addresses: `public: false` for any address customers don't visit — it will never be shown or put in structured data.
5. Keep NAP (name, address, phone) identical to the Google Business Profile and directory listings; if you change it here, add it to the off-site update list (`docs/seo/local-seo-offsite-checklist.md`).
6. Validate and preview.
