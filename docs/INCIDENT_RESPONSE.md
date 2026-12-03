# Security incident and personal-data breach runbook (draft)

This is an operational starting point, not legal advice. Replace every bracketed owner/contact and obtain counsel approval before launch.

## First hour

1. The on-call engineer opens an incident and pages [SECURITY OWNER] and [PRIVACY OWNER]. Preserve logs and timestamps; do not post personal data in chat.
2. Contain access: rotate compromised keys, revoke affected sessions by incrementing `User.tokenVersion`, suspend exposed credentials, restrict MongoDB/network access, and disable affected integrations.
3. Record what happened, affected systems, data categories, user count/regions, suspected recipient, and containment actions in [INCIDENT SYSTEM].
4. Engage [LEGAL COUNSEL] to determine whether the event is a personal-data breach and which notices are required.

## Investigation and communication

- [SECURITY OWNER] leads technical investigation and evidence preservation.
- [PRIVACY OWNER/DPO] maintains the data-subject and regulator notification decision log.
- [COMMUNICATIONS OWNER] prepares clear user communication; never conceal a confirmed material breach.
- For potential GDPR/UK GDPR events, assess supervisory-authority notification within 72 hours; counsel must confirm the applicable authority and content.
- For India, counsel must confirm current Digital Personal Data Protection Act/Rules obligations, including notice to the Data Protection Board and affected individuals where applicable.
- For US residents, counsel must determine state-by-state notice, consumer reporting agency, and attorney-general requirements.

## After containment

1. Notify affected people/regulators when required, using the approved templates and contacts.
2. Reset credentials/sessions, repair the cause, and monitor for recurrence.
3. Complete a post-incident report with timeline, scope, root cause, decisions, notices, remediation, and follow-up owner/dates.
4. Test this runbook at least annually and after material architecture or processor changes.
