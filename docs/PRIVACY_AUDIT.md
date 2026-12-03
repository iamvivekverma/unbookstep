# Privacy and pre-launch audit

Audit date: 2026-11-13. This is an engineering checklist, not legal advice. `PASS` means the active source code satisfies the narrow implementation check. It does not validate production hosting, processor contracts, deployment configuration, business practices, or legal compliance.

## Scope and method

Reviewed the Next.js client, Express server, configuration templates, ignored environment-file names (with values redacted), email templates, dependencies, retained legacy sources, and all four commits in Git history. The active product has no analytics, advertising, session-replay, payment, file-upload, Supabase, Firebase, or storage integration. `client/legacy-next-api` and `client/legacy-next-server` are retained migration references and are not compiled as routes, but they still require remediation before any AI feature is restored.

## Checklist results

| # | Result | Evidence / rationale |
| --- | --- | --- |
| A1 | FAIL | Sign-up collects only name, email, and password: `server/src/validators/auth.validators.ts:6-10`; no date of birth or age is collected. |
| A2 | FAIL | There is no age gate or verified parental-consent workflow for India, US, EU, or UK requirements. |
| A3 | PASS | No active analytics, advertising, replay, or behavioural-monitoring scripts were found. This does **not** make the app suitable for children without A1/A2. |
| B4 | FAIL | A clearly labelled draft is linked from sign-up and the footer (`client/src/app/auth/sign-in/page.tsx:65`, `client/src/components/Footer.tsx:35-42`), but it has unresolved legal/business placeholders (`client/src/app/privacy/page.tsx`). |
| B5 | NOT APPLICABLE | There is no active non-essential processing purpose, analytics, marketing, or AI service for which browser consent is needed. Reassess before introducing any. |
| B6 | NOT APPLICABLE | No optional consent is collected. Do not add a consent control until there is an optional processing purpose to withdraw from. |
| B7 | NOT APPLICABLE | No sale/share, advertising, or cross-context behavioural-advertising integration was found. Reassess before introducing one. |
| C8 | PASS | Active service calls: Google OAuth (`accounts.google.com`, `oauth2.googleapis.com`, `www.googleapis.com`), Apple OAuth (`appleid.apple.com`), YouTube only after a user clicks load (`www.youtube-nocookie.com`), and user-initiated links to YouTube/GitHub/LinkedIn/X. Retained legacy AI would call `api.groq.com`, `openrouter.ai`, and Google Gemini. |
| C9 | PASS | Fonts are self-hosted in `client/public/fonts`; CSP permits only `font-src 'self' data:` in `client/src/middleware.ts:35`. No Google Fonts request was found. |
| C10 | PASS | Course videos render a local disclosure first and create the YouTube frame only after the viewer chooses to play. The choice ("Always play videos" or "Just this video") is asked once and remembered on the device in `localStorage` (`ub-consent:youtube`), so it is not repeated on every lesson. It can be reset on the Privacy page (`client/src/components/YouTubeEmbed.tsx`, `client/src/lib/video-consent.ts`). |
| D11 | NOT APPLICABLE | No non-essential cookie, analytics script, ad pixel, replay, or similar tracker exists. Essential authentication/CSRF cookies are disclosed in the privacy notice and do not need a marketing-cookie banner. |
| D12 | PASS | No session replay, heatmap, keystroke recorder, or equivalent dependency/script was found. |
| D13 | PASS | No active chat widget or form-capture tool sends typed browser text to a third party. The retained AI code is not active; restoring it requires consent/disclosure work. |
| E14 | NOT APPLICABLE | No marketing-email system or mailing list exists. The implemented messages are account verification, password reset, mentor decision, and deletion confirmation. If marketing is added, add opt-in, unsubscribe, postal address, and suppression handling first. |
| E15 | PASS | No marketing-email sending path was found; transactional mail is sent only by `server/src/services/email.service.ts`. |
| F16 | FAIL | No tracked hard-coded secret was detected in four Git revisions, and active client code only reads public URLs. However, ignored files `client/.env.local` and `client/.env.production` still contain server/AI credentials from the retired design. The public template was corrected, but move/revoke those values before deployment. |
| F17 | NOT APPLICABLE | The active backend uses MongoDB/Mongoose, not Supabase/Firebase. No upload or object-storage code was found. MongoDB Atlas network access, encryption, backups, and database roles must be checked in the provider console. |
| F18 | FAIL | Argon2id, validation, cookie security, CSRF, and login/register/reset rate limits are implemented (`server/src/services/auth.service.ts`, `server/src/routes/auth.routes.ts`, `server/src/app.ts`). Production HTTPS termination and a shared rate-limit store are not enforceable from this repository; the current limiter is in-memory. |
| F19 | PASS | Production errors use a generic envelope (`server/src/middlewares/errorHandler.ts`); Pino redacts authentication secrets (`server/src/config/logger.ts`). The active email path no longer logs recipients. |
| G20 | FAIL | Download and database deletion are implemented (`server/src/routes/auth.routes.ts`, `server/src/services/account.service.ts`), but backup purge timing and deletion requests to any future third-party processors are not configured. |
| G21 | FAIL | Only refresh/one-time token TTL indexes exist. There is no approved retention schedule for account, content, application, security-log, or backup data. |
| G22 | FAIL | An engineering incident runbook is provided in `docs/INCIDENT_RESPONSE.md`, but owners, contacts, regulator workflows, and legal review are unfinished. |
| H23 | NOT APPLICABLE | No subscription, checkout, price, renewal, or cancellation flow exists. |
| H24 | NOT APPLICABLE | No payment integration or card collection exists. |
| I25 | FAIL | Members can create posts, replies, reviews, and mentor applications, but the terms page is a draft and there is no report/takedown intake or designated copyright contact. |
| I26 | FAIL | No active Express AI endpoint is deployed. The retained legacy AI implementation sends prompts/history to Groq, OpenRouter, and Gemini without a user-facing disclosure, consent control, or verified provider-retention configuration. |

## Prioritised issues

| Issue | File / line | Risk | Required fix |
| --- | --- | --- | --- |
| Choose and implement a child-data policy | `server/src/validators/auth.validators.ts:6-10` | High | **Ask a lawyer.** Decide whether to prohibit under-18 accounts, implement verified parental consent, or restrict the launch to an eligible audience. Then approve a sign-up-flow change. |
| Finalise privacy notice, terms, and contact details | `client/src/app/privacy/page.tsx`, `client/src/app/terms/page.tsx` | High | **Ask a lawyer.** Fill the entity, addresses, DPO/contact, lawful bases, processor list, retention, rights, and complaint details; replace draft labels only after approval. |
| Move/revoke credentials in the client project directory | `client/.env.local`, `client/.env.production` (ignored) | High | Move server/OAuth/AI credentials to the server secret manager, rotate any exposed values, and delete the client copies. `client/.env.example` is now safe. |
| Enforce deployment TLS and shared rate limits | `server/src/app.ts:18-41`; `server/src/middlewares/rate-limit.ts` | High | Terminate TLS, redirect HTTP at the edge, set `TRUST_PROXY` correctly, and use a Redis-backed/edge-backed rate-limit store before horizontal scaling. |
| Backup and deletion operations | `server/src/services/account.service.ts` | High | **Ask a lawyer.** Set a backup retention/deletion schedule and configure deletion requests with every actual processor. |
| Retention schedule | all Mongo collections listed in `docs/DATA_LIFECYCLE.md` | Medium | **Ask a lawyer.** Approve periods, add scheduled deletion jobs, and document exceptions for security/legal holds. |
| UGC reporting/copyright process | `client/src/app/terms/page.tsx` | Medium | **Ask a lawyer.** Provide a reporting endpoint/workflow, designated notice contact, moderation/takedown rules, and response time targets. |
| AI restoration privacy guardrails | `client/legacy-next-server/lib/ai/{groq,openrouter,provider}.ts` | High | Do not restore these routes until provider DPA/retention settings, prompt minimisation, consent/disclosure, deletion queue, and AI labelling are implemented. |
| Deleted account post handling | `server/src/services/account.service.ts` | Medium | The implementation removes author/body and retains a neutral locked post so other users' replies are not deleted. Confirm that this policy is acceptable and document it in approved terms. |

## Safe fixes applied during this audit

- Self-hosted-font CSP is retained; the policy no longer allows remote Google/YouTube image hosts.
- The YouTube embed asks before loading, with a clear third-party notice. The answer is remembered on the device (asked once, resettable on the Privacy page).
- Deliberately did **not** add a consent banner: there are no non-essential cookies or trackers to gate. Add one only when an optional tracker or similar purpose is introduced.
- Added privacy/terms draft routes and links from sign-up/footer; they remain explicitly non-final.
- Added authenticated JSON data export and account deletion, including cleanup/anonymisation across current Mongo user-linked models and a deletion-confirmation email.
- Removed the last active NextAuth import and corrected public environment templates to contain public client configuration only.
- Standardised unauthenticated API responses and stopped the retained client email helper from printing recipient details.

## Items that cannot be fixed in code

- **Ask a lawyer:** child eligibility and parental consent, privacy notice/terms, retention periods, legitimate interest/consent analysis, regional rights workflow, data-transfer safeguards, breach-notification obligations, copyright/UGC policy, and data-sale/share representation.
- **Ask your hosting/database administrators:** TLS, CDN/WAF, MongoDB Atlas user roles, IP allow-list/private networking, encryption, backups, restore testing, and log retention.
- **Ask each provider:** DPA, processing locations, sub-processors, retention/training settings, and deletion mechanisms for SMTP, MongoDB hosting, Google, Apple, YouTube, and any future AI provider.
