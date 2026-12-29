# GRUHABUDDY Security Specification

## Data Invariants

1. **Identity & Role Integrity**: Customers can never self-assign or escalate to `ADMIN`. Only an already-verified administrator (bootstrapped email with `email_verified == true` or an entry in `/admins/{uid}`) can update `users/{uid}.role`, `users/{uid}.accountStatus`, or write to `/admins/{uid}`.
2. **PII Isolation**: `/users/{uid}` contains `email` and `phone`. Only the document owner (`request.auth.uid == uid`) or a verified admin can read it. Only verified admins can list `/users`.
3. **Request Ownership**: Every `/designRequests/{requestId}` document binds `customerId` immutably to the creator's UID on create. Customers can read/list only records where `customerId == request.auth.uid`.
4. **Terminal State Lock**: Once a design request reaches `completed` or `cancelled`, customers can no longer edit it. Only verified admins can override statuses or add `adminNotes`.
5. **Project Ownership**: Every `/projects/{projectId}` document binds `ownerId` immutably to `request.auth.uid`. Cross-customer read/list/write is denied.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` fields must equal `request.time` on write, and `createdAt` is immutable on update.
7. **Immutable Audit Logs**: `/activityLogs/{logId}` entries can be created only by verified signed-in actors for their own `actorUid`, read/listed only by verified admins, and never updated or deleted.
8. **Path & Payload Hardening**: Document IDs match `^[a-zA-Z0-9_\-]+$` (max 128 chars). Every string field has strict `.size()` bounds and strict `keys().hasAll(...) && keys().hasOnly(...)` schema checks on create, plus `affectedKeys().hasOnly(...)` on update.

## Dirty Dozen Attack Payloads

1. **Self-assigned ADMIN role on registration**: `POST /users/u1` with `{ role: "ADMIN", ... }` -> DENIED (`role == 'CUSTOMER'`).
2. **Role escalation via profile update**: `PATCH /users/u1` with `{ role: "ADMIN", updatedAt: serverTimestamp }` -> DENIED (`affectedKeys` allowlist excludes `role`).
3. **Shadow/ghost field injection**: `POST /users/u1` with `{ ..., isVerified: true }` -> DENIED (`keys().hasOnly(...)`).
4. **Admin email spoofing (unverified token)**: Request with `token.email == 'hemkumarmummina2008@gmail.com'` and `token.email_verified == false` -> DENIED (`isVerified()`).
5. **Cross-customer profile read**: `GET /users/victim` as `attacker` -> DENIED (`isOwner(uid) || isAdmin()`).
6. **Unscoped users list scraping**: `LIST /users` as `CUSTOMER` -> DENIED (`isAdmin()`).
7. **Cross-customer design request read**: `GET /designRequests/req_victim` as `attacker` -> DENIED (`customerId == request.auth.uid`).
8. **Unscoped design request list**: `LIST /designRequests` without `where('customerId', '==', uid)` as `CUSTOMER` -> DENIED (Query Enforcer).
9. **Customer setting approved status or adminNotes on create**: `POST /designRequests/req1` with `{ projectStatus: "approved", adminNotes: "free" }` -> DENIED (`projectStatus == 'pending' && adminNotes == ''`).
10. **Editing terminal design request**: `PATCH /designRequests/req_done` (status `completed`) as owner -> DENIED (terminal state lock).
11. **Forged actorUid in activityLogs**: `POST /activityLogs/log1` with `{ actorUid: "other_user" }` -> DENIED (`actorUid == request.auth.uid`).
12. **Poisoned document ID & oversized string**: `POST /designRequests/<150-char-invalid-id>` or `description` > 2000 chars -> DENIED (`isValidId()` & `.size()`).
