# Smart Kisan Firestore Security Specification

## 1. Data Invariants

1. **Owner-Only Profile & PII Isolation**: A `/users/{userId}` document containing email and farmer metadata can only be read, created, updated, or deleted by the verified authenticated user whose `request.auth.uid == userId`. Collection listing of `/users` is strictly denied.
2. **Owner-Only Farm Fields**: A `/fields/{fieldId}` document must have `ownerId == request.auth.uid` on creation and immutable `ownerId` and `createdAt` across all updates. List queries must explicitly bind `resource.data.ownerId == request.auth.uid`.
3. **Master Gate on Sensor Readings**: A `/fields/{fieldId}/readings/{readingId}` document cannot exist unless the parent `/fields/{fieldId}` exists and its `ownerId == request.auth.uid`. Every reading must also match `reading.fieldId == fieldId` and `reading.ownerId == request.auth.uid`.
4. **Owner-Only Pump Activity Logs**: Every `/activityLogs/{logId}` document must belong to `request.auth.uid`, reference an existing parent `/fields/{fieldId}` owned by the same user, and use server-enforced `request.time` timestamps.
5. **Verified Email & Strict Schema Enforcement**: All writes require `request.auth.token.email_verified == true`, exact allowed key sets (`hasAll`/`hasOnly` on create, `affectedKeys().hasOnly(...)` on update), bounded string sizes, and valid numeric domains.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)

1. **Unauthenticated Field Read**: `GET /fields/north-field` with `auth = null`.
2. **Unverified Email Write**: `CREATE /fields/field-1` with `auth = { uid: "u1", token: { email_verified: false } }`.
3. **Cross-User PII Read**: User `u2` calls `GET /users/u1` to read another farmer's email address.
4. **Shadow Ghost Field Injection on Create**: User `u1` creates `/fields/f1` with an extra undeclared field `{ isAdmin: true }`.
5. **Identity Spoofing on Field Create**: User `u1` creates `/fields/f1` with `ownerId: "u2"`.
6. **Immutable `ownerId` Hijack on Update**: User `u1` updates `/fields/f1` attempting to change `ownerId` to `"u2"`.
7. **Client Timestamp Forgery**: User `u1` creates `/fields/f1` with a backdated client timestamp instead of `request.time`.
8. **ID Poisoning / Resource Exhaustion**: User `u1` creates `/fields/<200-char-invalid-id!@#>` violating `isValidId()`.
9. **Orphaned Sensor Reading Injection**: User `u1` creates `/fields/nonexistent-field/readings/r1` without an existing owned parent field.
10. **Cross-Tenant Sensor Reading Injection**: User `u2` creates `/fields/u1-field/readings/r1` under `u1`'s field.
11. **Value Poisoning on Allowed Update Key**: User `u1` updates `/fields/f1` setting `soilMoisture: 9999` (out of `[0, 100]` range) or `name: "A".repeat(300)` (exceeds `maxLength: 80`).
12. **Blanket Collection Scraping**: User `u2` lists `/fields` or `/activityLogs` without filtering to `ownerId == "u2"`, attempting to read `u1`'s documents.
