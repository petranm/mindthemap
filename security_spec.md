# Security Specification — DenkVeld Firestore

## 1. Data Invariants
1. A `UserAccount` document at `/users/{userId}` can only be read by its owner (`request.auth.uid == userId`) or a verified active `admin`, and can only be created by an `admin` (or bootstrap admin self-init).
2. Non-admin users cannot self-register `/users/{uid}` profiles or elevate their own `role`/`active` fields on update.
3. A `MindMapProjectMeta` document at `/projects/{projectId}` must always have `ownerId == request.auth.uid` on create and keep `ownerId` and `createdAt` immutable on update.
4. A `SharedProjectSnapshot` at `/projects/{projectId}/snapshots/{snapshotId}` cannot exist without its parent `/projects/{projectId}` document (`exists()` + `get()` Master Gate) and cannot exceed bounded list sizes (`nodes.size() <= 500`, `crossLinks.size() <= 500`).
5. `AuditLogEntry` records at `/auditLogs/{logId}` are append-only (`update` and `delete` always denied) and can only be read or listed by verified active admins.
6. Every standard write requires `request.auth != null && request.auth.token.email_verified == true` and server timestamps (`request.time`).

## 2. The "Dirty Dozen" Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: `{ role: 'admin' }` signed in with `email_verified: false`.
2. **Self-Assigned Admin Privilege Escalation**: New user writing `/users/{uid}` with `{ role: 'admin', active: true }`.
3. **Self-Role Elevation on Update**: Existing `editor` updating `/users/{uid}` with `{ role: 'admin' }`.
4. **Shadow Ghost Field on User Create**: `/users/{uid}` payload with extra `{ isSuperUser: true }`.
5. **PII Blanket Read**: Non-admin authenticated user attempting `get(/users/{otherUid})` or `list(/users)`.
6. **Project Identity Spoofing**: User A creating `/projects/{id}` with `{ ownerId: 'user_B' }`.
7. **Viewer Write Attempt**: User with `role == 'viewer'` creating or updating `/projects/{id}`.
8. **Immutable Field Tampering**: Owner updating `/projects/{id}` with changed `ownerId` or `createdAt`.
9. **Client Timestamp Forgery**: Creating `/projects/{id}` with a backdated `createdAt` instead of `request.time`.
10. **ID Poisoning**: Creating `/projects/{1500_char_junk_id}` failing `isValidId()`.
11. **Orphaned Snapshot**: Creating `/projects/nonexistent/snapshots/latest` without parent document.
12. **Audit Log Tampering / Unauthorized Read**: Non-admin listing `/auditLogs` or anyone updating/deleting an `/auditLogs/{id}` doc.
