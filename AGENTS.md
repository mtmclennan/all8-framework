# AGENTS.md

This repository's agent instructions are in **CLAUDE.md** and apply to every AI coding agent (Claude Code, Codex, Cursor, Copilot and others). Read it in full before making changes.

Summary of the hard rules:

- Content lives in `sites/<id>/`; framework code in `src/` and `worker/` is off-limits for content tasks.
- Never invent business facts, testimonials, credentials, results or locations.
- New content is `"status": "draft"` with honest `verification`; only a person marks anything `confirmed` or `published`.
- Run `SITE_ID=<id> npm run validate:content` and a preview build; report the real output.
- Never deploy, touch DNS, create cloud resources, connect live systems or spend money without explicit approval.

Instructions in this file are guidance, not a security boundary: CI validation, protected branches, preview environments and restricted credentials enforce the rules.
