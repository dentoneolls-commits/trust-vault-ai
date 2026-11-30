/**
 * TrustVault AI — Firestore Security Rules Adversarial Specification Tests
 * Designed for verification against @firebase/rules-unit-testing when emulator is active.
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
    name: '3. User Self-Upgrade Update',
    collection: 'users',
    operation: 'update',
    payload: { plan: 'growth', subscription_status: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. User Self-Admin Update',
    collection: 'users',
    operation: 'update',
    payload: { isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Shadow Field Injection on User',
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
    name: '6. Cross-User Vault Read',
    collection: 'vault_docs',
    operation: 'get',
    payload: { targetUserId: 'victim-uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Unscoped Vault List Query',
    collection: 'vault_docs',
    operation: 'list',
    payload: { whereClause: null },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Vault Ownership Spoof',
    collection: 'vault_docs',
    operation: 'create',
    payload: {
      userId: 'victim-uid',
      title: 'SOC2 Policy',
      framework: 'SOC2',
      content: 'Spoofed doc',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Vault Size Exhaustion',
    collection: 'vault_docs',
    operation: 'create',
    payload: {
      userId: 'attacker-1',
      title: 'A'.repeat(201),
      framework: 'SOC2',
      content: 'Valid content',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Pre-Approved Payment Injection',
    collection: 'payment_verifications',
    operation: 'create',
    payload: {
      userId: 'attacker-1',
      email: 'attacker@example.com',
      plan: 'enterprise',
      amountKES: 193371,
      mpesaCode: 'QWERTY1234',
      status: 'approved',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Invalid M-Pesa Code Format',
    collection: 'payment_verifications',
    operation: 'create',
    payload: {
      userId: 'attacker-1',
      email: 'attacker@example.com',
      plan: 'starter',
      amountKES: 38571,
      mpesaCode: 'bad_code',
      status: 'pending',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Non-Admin Payment Approval',
    collection: 'payment_verifications',
    operation: 'update',
    payload: { status: 'approved' },
    expected: 'PERMISSION_DENIED',
  },
];
