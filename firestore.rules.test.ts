/**
 * TrustVault AI — Firestore Security Rules Adversarial Specification Tests
 */

export const DIRTY_DOZEN_PAYLOADS = [
  {
    name: '1. Self-Admin Create',
    collection: 'users',
    operation: 'create',
    payload: {
      uid: 'attacker-1',
      email: 'attacker@example.com',
      plan: 'free',
      subscription_status: 'inactive',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Free-to-Enterprise Create',
    collection: 'users',
    operation: 'create',
    payload: {
      uid: 'attacker-1',
      email: 'attacker@example.com',
      plan: 'enterprise',
      subscription_status: 'active',
      isAdmin: false,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Non-Google Trial Start',
    collection: 'users',
    operation: 'update',
    payload: {
      provider: 'password',
      trialStartedAt: 'request.time',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Client-Forged Trial Timestamp',
    collection: 'users',
    operation: 'update',
    payload: {
      trialStartedAt: '2099-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Trial Start Without Email & Device Claim Docs',
    collection: 'users',
    operation: 'update',
    payload: {
      trialStartedAt: 'request.time',
      trialFingerprint: 'a'.repeat(64),
      trialEmailHash: 'b'.repeat(64),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Duplicate Normalized Gmail (+ alias) Trial Claim',
    collection: 'trial_email_claims',
    operation: 'create',
    payload: {
      claimId: 'existing-normalized-email-sha256',
      uid: 'attacker-2',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Duplicate Device Fingerprint Trial Claim',
    collection: 'trial_device_claims',
    operation: 'create',
    payload: {
      claimId: 'existing-device-fingerprint-sha256',
      uid: 'attacker-2',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Plan Upgrade Without PayPal Order',
    collection: 'users',
    operation: 'update',
    payload: { plan: 'growth', subscription_status: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Underpaid PayPal Order Amount',
    collection: 'paypal_orders',
    operation: 'create',
    payload: {
      userId: 'attacker-1',
      orderId: 'ORDER123456',
      captureId: 'CAP123456',
      plan: 'enterprise',
      amountUSD: 1,
      currency: 'USD',
      status: 'COMPLETED',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Cross-User Vault Read',
    collection: 'vault_docs',
    operation: 'get',
    payload: { targetUserId: 'victim-uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Shadow Field Injection on User',
    collection: 'users',
    operation: 'create',
    payload: {
      uid: 'attacker-1',
      email: 'attacker@example.com',
      plan: 'free',
      subscription_status: 'inactive',
      isAdmin: false,
      credits: 9999,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. PayPal Order Mutation',
    collection: 'paypal_orders',
    operation: 'update',
    payload: { plan: 'enterprise' },
    expected: 'PERMISSION_DENIED',
  },
];
