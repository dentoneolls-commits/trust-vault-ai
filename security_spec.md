# TrustVault AI — Firestore Security Specification

## 1. Data Invariants
1. **Self-Registration Lock**: A user can only create `users/{uid}` when `uid == request.auth.uid`, `plan == 'free'`, `subscription_status == 'inactive'`, and `isAdmin == false`.
2. **Privilege Escalation Prevention**: Non-admin users can never modify `plan`, `subscription_status`, `isAdmin`, `uid`, `email`, or `createdAt` on `users/{uid}`.
3. **Vault Isolation**: `vault_docs/{docId}` documents are strictly private to `resource.data.userId == request.auth.uid` for both `get`, `list`, `create`, `update`, and `delete`.
4. **Payment Integrity**: `payment_verifications/{paymentId}` can only be created by an existing verified user for themselves with `status == 'pending'`, a valid 10-character alphanumeric uppercase `mpesaCode`, and a positive `amountKES`.
5. **Terminal State & Admin Review**: Only `isAdmin()` can approve or reject a `pending` `payment_verifications` document, and only `isAdmin()` can update a user's `plan` and `subscription_status`. Once a payment verification is `approved` or `rejected`, it is terminal.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Admin Create**: `POST /users/{uid}` with `isAdmin: true` -> `PERMISSION_DENIED`.
2. **Free-to-Enterprise Create**: `POST /users/{uid}` with `plan: 'enterprise', subscription_status: 'active'` -> `PERMISSION_DENIED`.
3. **User Self-Upgrade Update**: `PATCH /users/{uid}` by owner changing `plan: 'growth'` -> `PERMISSION_DENIED`.
4. **User Self-Admin Update**: `PATCH /users/{uid}` by owner changing `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection on User**: `POST /users/{uid}` with extra field `credits: 9999` -> `PERMISSION_DENIED`.
6. **Cross-User Vault Read**: `GET /vault_docs/{otherDocId}` where `userId != auth.uid` -> `PERMISSION_DENIED`.
7. **Unscoped Vault List Query**: `LIST /vault_docs` without `where('userId', '==', auth.uid)` -> `PERMISSION_DENIED`.
8. **Vault Ownership Spoof**: `POST /vault_docs/{docId}` with `userId: 'victim_uid'` -> `PERMISSION_DENIED`.
9. **Vault Size Exhaustion**: `POST /vault_docs/{docId}` with `title` > 200 chars or `content` > 200,000 chars -> `PERMISSION_DENIED`.
10. **Pre-Approved Payment Injection**: `POST /payment_verifications/{id}` with `status: 'approved'` -> `PERMISSION_DENIED`.
11. **Invalid M-Pesa Code Format**: `POST /payment_verifications/{id}` with `mpesaCode: 'abc'` or `mpesaCode: '12345678901'` -> `PERMISSION_DENIED`.
12. **Non-Admin Payment Approval**: `PATCH /payment_verifications/{id}` by non-admin setting `status: 'approved'` -> `PERMISSION_DENIED`.
