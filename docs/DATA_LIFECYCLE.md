# Data lifecycle and account-rights inventory

This document maps every current Mongo collection that contains, links to, or can reveal user data. It must be updated with every new model.

| Collection/model | Data | Current lifecycle / deletion behaviour |
| --- | --- | --- |
| `User` | name, email, role, avatar URL, verification/status | Exported; deleted during account deletion. Password hashes are never exported. Accounts left in `pending_verification` (only possible from before email codes existed) are deleted automatically after 7 days. |
| `OAuthAccount` | provider and provider account identifier | Exported; deleted. |
| `RefreshToken` | hashed token, family, expiry, IP, user agent | Exported without raw token; TTL expiry and account deletion. |
| `OneTimeToken` | hashed token, purpose, expiry/consumption state (password-reset links) | Exported without hash; TTL expiry and account deletion. |
| `EmailOtp` | email, purpose, keyed hash of the 6-digit code, attempt/send counters, expiry | Not exported (no personal content beyond the address). Each record deletes itself about 70 minutes after its first code (TTL), is deleted when its code is used, and is removed during account deletion. Sign-up and mentor-application details are not stored until the code is entered. |
| `LearningProgress`, `SyllabusProgress`, `StudentNote` | learning state and note text | Exported and deleted. |
| `Post` | public title/body/tag/author relation | Exported. On deletion, author, title/body/tag are replaced with a neutral locked placeholder so other members' replies remain. |
| `Reply`, `Review` | public user-written content | Exported and deleted. |
| `MentorApplication` | name, email, channel, bio/social links, review data | Exported and deleted by matching email. Associated audit events are deleted. |
| `Mentor`, `Course`, `Lesson` | mentor profile and authored course content | Exported. For a mentor account, profile, associated courses, and lessons are deleted. |
| `AdminAuditLog` | administrator ID and activity summary | Exported for that administrator; deleted for the account and for the account's mentor-application entities. |

## Implemented user controls

- `GET /api/v1/auth/data-export` requires authentication and returns a no-store JSON data package.
- `DELETE /api/v1/auth/account` requires an active authenticated session, CSRF token, explicit `DELETE` confirmation, and the current password when a password hash exists.
- The last active administrator cannot self-delete; another administrator must be assigned first.
- Deletion confirmation is transactional. SMTP delivery failure does not reverse deletion.

## Remaining lifecycle work

1. **Ask a lawyer:** approve data categories and retention periods by jurisdiction.
2. Add scheduled retention jobs for expired/churned content, mentor applications, audit/security records, and obsolete backups.
3. Configure and exercise backup deletion/expiry with the MongoDB provider. A live backup cannot be retroactively removed by this code.
4. Maintain a processor register. If AI, analytics, CRM, support, or payment tools are enabled, add their export/deletion APIs or a documented manual queue before sending personal data to them.
5. Add integration tests against a disposable MongoDB replica set for export and deletion cascades; transactions require replica-set support in production.
