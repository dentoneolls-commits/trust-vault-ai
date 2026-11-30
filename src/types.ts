export type PlanId = 'free' | 'starter' | 'growth' | 'enterprise';
export type PaidPlanId = 'starter' | 'growth' | 'enterprise';
export type SubscriptionStatus = 'inactive' | 'active' | 'pending' | 'cancelled';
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

export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  plan: PlanId;
  subscription_status: SubscriptionStatus;
  isAdmin: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentVerification {
  id: string;
  userId: string;
  email: string;
  plan: PaidPlanId;
  amountKES: number;
  mpesaCode: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: { seconds: number; nanoseconds: number } | null;
  updatedAt?: { seconds: number; nanoseconds: number } | null;
}
