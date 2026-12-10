export type PlanId = 'free' | 'starter' | 'growth' | 'enterprise';
export type PaidPlanId = 'starter' | 'growth' | 'enterprise';
export type SubscriptionStatus = 'inactive' | 'active' | 'cancelled';
export type CurrencyCode = 'USD' | 'KES' | 'EUR' | 'GBP' | 'NGN' | 'ZAR' | 'AED';
export type PolicyFramework = 'SOC2' | 'ISO27001' | 'GDPR' | 'HIPAA' | 'Custom';
export type ComplianceStatus = 'Compliant' | 'Partial' | 'Gap';

export interface VaultDocument {
  id: string;
  userId?: string;
  title: string;
  framework: PolicyFramework;
  content: string;
  updatedAtLabel?: string;
}

export interface QuestionItem {
  question_id: string;
  original_question: string;
}

export interface ComplianceAnswer {
  question_id: string;
  original_question: string;
  compliance_status: ComplianceStatus;
  drafted_answer: string;
  exact_citation: string;
  confidence_score: number;
  approved: boolean;
}

export interface FirestoreTimestampLike {
  toMillis?: () => number;
  seconds?: number;
  nanoseconds?: number;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  plan: PlanId;
  subscription_status: SubscriptionStatus;
  isAdmin: boolean;
  trialStartedAt?: FirestoreTimestampLike | null;
  trialFingerprint?: string;
  trialEmailHash?: string;
  normalizedEmail?: string;
  lastPaymentOrderId?: string;
  createdAt?: FirestoreTimestampLike | null;
  updatedAt?: FirestoreTimestampLike | null;
}

export interface TrialStatus {
  hasClaimedTrial: boolean;
  isTrialActive: boolean;
  isTrialExpired: boolean;
  remainingMs: number;
  startedAtMs: number | null;
  expiresAtMs: number | null;
}

export interface PayPalOrder {
  id: string;
  userId: string;
  email: string;
  orderId: string;
  captureId: string;
  plan: PaidPlanId;
  amountUSD: number;
  currency: 'USD';
  status: 'COMPLETED';
  payerEmail?: string;
  createdAt?: FirestoreTimestampLike | null;
}
