# ConceptLens Firestore Security Specification

## Data Invariants
1. **Default Deny**: Every unmatched path is denied (`match /{document=**} { allow read, write: if false; }`).
2. **Teacher Ownership & PII Isolation**: `users/{userId}` and `careerProfiles/{userId}` are strictly readable and writable only by `request.auth.uid == userId` with verified email.
3. **Private Diagnostic Metadata Isolation**: Students never have read or write access to `questionBanks/{questionId}` or `sessions/{sessionId}/questions/{questionId}`, preventing premature access to answer keys and misconception mappings.
4. **Master Gate Relational Sync**: Every subcollection under `sessions/{sessionId}` verifies parent session existence and `get(.../sessions/$(sessionId)).data.ownerId == request.auth.uid`.
5. **Terminal State Locking**: Once a `ClassroomSession` reaches `state == 'COMPLETED'`, no further updates are permitted (only deletion by owner).
6. **Temporal Integrity & Immutability**: `createdAt` / `updatedAt` timestamps must equal `request.time`, and `ownerId` / `createdAt` cannot be modified on update.
7. **Secure List Queries**: Every `allow list` checks `resource.data.ownerId == request.auth.uid` directly without `get()` lookups.
8. **Course Master Gate (`isCourseOwner`)**: All subcollections under `courses/{courseId}` (`enrolments`, `assessments`, `grades`, `rubrics`) enforce parent course existence and `ownerId == request.auth.uid`.
9. **Draft Grade & Private Exam Confidentiality**: Students can never read unpublished (`releaseStatus != 'published'`) assessments, private formal paper exam documents, or any peer's grade/enrolment record.
10. **Strict Student Authentication**: Student identity tokens require Student ID + salted `scrypt` hashed password verification (never ID-only) and are strictly rejected (`401`) on all professor `/api/academic/*` routes.
11. **Anonymized Reporting & AI Boundary**: AI report commentary endpoints transmit only anonymized aggregate cohort statistics (zero student names or IDs), and report exports default to anonymized aggregate-only output.

## Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-Teacher Session Read**: Teacher B attempts `get` on `/sessions/sess-A` owned by Teacher A.
2. **Cross-Teacher Session List Scraping**: Teacher B runs unfiltered `list` on `/sessions` without `where('ownerId', '==', uid)`.
3. **Identity Spoofing on Create**: Teacher B attempts `create` on `/sessions/sess-spoof` with `ownerId: 'teacher-A'`.
4. **Shadow Field Injection**: Teacher A attempts `create` on `/sessions/sess-1` adding undocumented key `isAdmin: true`.
5. **Terminal State Mutation**: Teacher A attempts `update` on a session where `state == 'COMPLETED'` to reopen `state: 'LOBBY'`.
6. **Immutable Owner Tampering**: Teacher A attempts `update` on `/sessions/sess-1` changing `ownerId` to `'teacher-B'`.
7. **Client Timestamp Forgery**: Teacher A sends a hardcoded backdated `createdAt` instead of `request.time`.
8. **ID Poisoning**: Attacker attempts `create` with a 300-character document ID containing special characters (`../admin`).
9. **Unverified Email Bypass**: User with `email_verified: false` attempts `create` on `/users/{uid}`.
10. **PII Leak**: User B attempts `get` on `/users/user-A` or `/careerProfiles/user-A`.
11. **Orphaned Subcollection Write**: Teacher A attempts `create` on `/sessions/nonexistent/questions/q1`.
12. **Role Self-Escalation**: User attempts `create` on `/users/{uid}` with `role: 'admin'` instead of `'teacher'`.
