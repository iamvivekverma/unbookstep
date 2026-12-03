# SQLite/Next Route Migration Strategy

## Source inventory

The legacy client-side application stores data in SQLite and exposes it through Next.js route handlers. The migration covers these persisted entities:

| Legacy entity | MongoDB destination |
| --- | --- |
| `User`, `Account`, `Session` | `User`, `OAuthIdentity`, `RefreshToken` |
| `Course`, `Video` | `Course`, `Lesson` |
| `VideoProgress`, `SyllabusProgress` | `LearningProgress`, `SyllabusProgress` |
| `Post`, `Reply`, `Review` | `Post`, `Reply`, `Review` |
| `MentorApplication` | `MentorApplication` and optional `Mentor` |
| `AdminAuditLog` | `AdminAuditLog` |
| `AiConversation`, `AiMessage`, `AiDraft` | corresponding MongoDB collections |
| `StudentAiMessage`, `StudentAiFeedback`, `LessonQuiz`, `StudentQuizAttempt`, `StudentNote` | corresponding MongoDB collections |

Legacy UUIDs are copied to a unique `legacyId`. The importer creates ObjectId mapping tables in memory, imports parents before children, resolves all references through those maps, and uses upserts keyed by `legacyId` so reruns are safe. It verifies source/destination row counts and reports rejected records without deleting source data.

Existing NextAuth sessions cannot safely become Express refresh sessions. The migration preserves users and linked OAuth identities, but invalidates old sessions. Existing users sign in once through the new backend. Existing Google identity links are preserved; email/password users complete verification before password sign-in. No provider access or refresh token from the old system is imported.

## Cutover plan

1. Back up the SQLite database and export a read-only JSON snapshot.
2. Provision MongoDB and run the importer in dry-run mode. Validate counts, duplicate emails, dangling relationships, and public course URLs.
3. Run the importer for real with upserts; verify sampling of each user workflow and compare checksums/counts.
4. Deploy the Express API with the new client pointing to it. Do not remove the SQLite backup.
5. Monitor error rates, database index usage, refresh-token rotation, sign-in failures, and API latency.
6. After the agreed retention period, archive the old SQLite database and remove the legacy Next route handlers and database packages.

The migration script must be run intentionally with a source path and target connection string; it must never run automatically during deployment.
