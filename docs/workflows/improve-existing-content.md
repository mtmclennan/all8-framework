# Workflow: improve existing content

1. Read the page as a buyer: can they tell in 10 seconds what it is, whether it fits, where it's available and how to get in touch?
2. Tighten: remove repetition and generic claims; replace adjectives with specifics the business has confirmed.
3. Add missing answers (cost factors, timing factors, what to include in a quote request) as questions for the business if you don't have them.
4. Keep the slug. If a slug must change, add a 301 in `redirects.json`.
5. Changing a claim resets its review: set `verification.status` back to `unverified` for new or changed claims.
