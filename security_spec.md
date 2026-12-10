# TrustVault AI — Firestore Security Specification

## 1. Data Invariants
1. **Self-Registration Lock**: A user can only create `users/{uid}` when `uid == request.auth.uid`, `plan == 'free'`, `subscription_status == 'inactive'`, `isAdmin == false`, and no trial or payment fields are pre-populated.
2. **24-Hour Free Trial Anti-Abuse**:
   - Users MUST authenticate with Google (`sign_in_provider == 'google.com'`) to start a 24-hour trial.
   - Trial start timestamp (`trialStartedAt == request.time`) is stored strictly in Firestore (`users/{uid}`)—never trusted from client clocks or `localStorage`.
   - Each trial claim atomically creates immutable documents in `trial_email_claims/{normalizedEmailHash}` and `trial_device_claims/{fingerprintHash}` via `existsAfter` / `getAfter` guarantees, preventing `+` alias Gmail reuse and multi-account device reuse.
3. **PayPal Order Unlock Integrity**:
   - Users can unlock `plan` (`starter` | `growth` | `enterprise`) and `subscription_status == 'active'` only atomically alongside a valid `paypal_orders/{orderId}` document whose `amountUSD` matches the plan price (`299`, `799`, or `1499`) and `status == 'COMPLETED'`.
4. **Vault Isolation**: `vault_docs/{docId}` documents are strictly private to `resource.data.userId == request.auth.uid`.
5. **Admin Isolation**: Only `isAdmin()` can list all users, list all PayPal orders, or manually override user plans/roles.

## 2. Adversarial Payloads
1. **Self-Admin Create**: `POST /users/{uid}` with `isAdmin: true` -> `PERMISSION_DENIED`.
2. **Free-to-Enterprise Create**: `POST /users/{uid}` with `plan: 'enterprise', subscription_status: 'active'` -> `PERMISSION_DENIED`.
3. **Unauthenticated Trial Start**: `PATCH /users/{uid}` setting `trialStartedAt` without `google.com` provider -> `PERMISSION_DENIED`.
4. **Backdated/Extended Trial Timestamp**: `PATCH /users/{uid}` setting `trialStartedAt` != `request.time` -> `PERMISSION_DENIED`.
5. **Orphaned Trial Without Claim Docs**: `PATCH /users/{uid}` setting `trialStartedAt` without atomic `trial_email_claims` and `trial_device_claims` writes -> `PERMISSION_DENIED`.
6. **Duplicate Normalized Email Trial**: `POST /trial_email_claims/{existingHash}` (`user+2@gmail.com` after `user@gmail.com`) -> `PERMISSION_DENIED`.
7. **Duplicate Device Fingerprint Trial**: `POST /trial_device_claims/{existingFingerprintHash}` -> `PERMISSION_DENIED`.
8. **Plan Upgrade Without PayPal Order**: `PATCH /users/{uid}` changing `plan: 'growth'` without atomic `paypal_orders/{orderId}` -> `PERMISSION_DENIED`.
9. **Underpaid PayPal Order**: `POST /paypal_orders/{orderId}` with `plan: 'enterprise', amountUSD: 1` -> `PERMISSION_DENIED`.
10. **Cross-User Vault Read**: `GET /vault_docs/{otherDocId}` where `userId != auth.uid` -> `PERMISSION_DENIED`.
11. **Shadow Field Injection on User**: `POST /users/{uid}` with extra field `credits: 9999` -> `PERMISSION_DENIED`.
12. **PayPal Order Mutation**: `PATCH /paypal_orders/{orderId}` -> `PERMISSION_DENIED`.
