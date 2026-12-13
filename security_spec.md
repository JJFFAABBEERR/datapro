# Security Specification — DataPro Analytics Coach

## 1. Data Invariants
1. **Strict User Ownership (PII & Match Isolation)**: Every user profile document at `/users/{userId}` and every subcollection document under `/users/{userId}/matches/{matchId}` and `/users/{userId}/matches/{matchId}/media/{mediaId}` may only be read, created, updated, or deleted by the authenticated user whose `request.auth.uid == userId` and whose email is verified (`request.auth.token.email_verified == true`).
2. **Master Gate Relational Integrity**: A match under `/users/{userId}/matches/{matchId}` cannot be created unless the parent `/users/{userId}` profile document already exists (`exists(...)`), and a media attachment under `/users/{userId}/matches/{matchId}/media/{mediaId}` cannot be created unless its parent match document exists (`exists(...)`).
3. **Immutable Identity & Temporal Integrity**: `uid`/`ownerId`, `id`, and `createdAt` cannot be modified after creation. Both `createdAt` (on create) and `updatedAt` (on create and update) must equal `request.time`.
4. **Volumetric & Structural Guards**: All string fields have strict `.size()` upper bounds, all document IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars), `titulares` has length `11`, `suplentes` has length `5`, event arrays are bounded (`golesEventos <= 50`, `cambiosEventos <= 30`), digital signatures are bounded (`<= 80000` chars each), and media thumbnails are bounded (`<= 250000` chars).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: `request.auth == null` reading `/users/u1/matches/m1` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoofing**: `request.auth != null` with `email_verified: false` writing `/users/u1` -> `PERMISSION_DENIED`.
3. **Cross-User PII Read**: Authenticated user `u2` reading `/users/u1` -> `PERMISSION_DENIED`.
4. **Cross-User Match Write**: Authenticated user `u2` writing `/users/u1/matches/m1` with `ownerId: "u2"` -> `PERMISSION_DENIED`.
5. **Identity Spoofing on Create**: User `u1` creating `/users/u1/matches/m1` with `ownerId: "u2"` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection**: User `u1` creating `/users/u1/matches/m1` with an extra key `isAdmin: true` -> `PERMISSION_DENIED`.
7. **Orphaned Match Write**: Creating `/users/u1/matches/m1` before `/users/u1` exists -> `PERMISSION_DENIED`.
8. **Path Variable ID Poisoning**: Creating `/users/u1/matches/bad$id..` or >128 char ID -> `PERMISSION_DENIED`.
9. **Resource Exhaustion (1MB String Bomb)**: Setting `observaciones` to a 500KB string -> `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: Updating `createdAt` or `ownerId` on an existing match -> `PERMISSION_DENIED`.
11. **Forged Client Timestamp**: Creating a match with `updatedAt` set to a past client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
12. **Unbounded Roster/Media Array Injection**: Creating a match with 500 `titulares` entries or a 900KB media `dataUrl` -> `PERMISSION_DENIED`.
