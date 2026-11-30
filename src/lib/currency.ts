import type { CurrencyCode, PaidPlanId } from '../types';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  label: string;
  rateFromUSD: number;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  USD: { code: 'USD', symbol: '$', label: 'USD ($)', rateFromUSD: 1 },
  KES: { code: 'KES', symbol: 'KES ', label: 'KES (KSh)', rateFromUSD: 129 },
  EUR: { code: 'EUR', symbol: '€', label: 'EUR (€)', rateFromUSD: 0.92 },
  GBP: { code: 'GBP', symbol: '£', label: 'GBP (£)', rateFromUSD: 0.79 },
  NGN: { code: 'NGN', symbol: '₦', label: 'NGN (₦)', rateFromUSD: 1580 },
  ZAR: { code: 'ZAR', symbol: 'R ', label: 'ZAR (R)', rateFromUSD: 18.1 },
  AED: { code: 'AED', symbol: 'AED ', label: 'AED', rateFromUSD: 3.67 },
};

export interface PlanDefinition {
  id: PaidPlanId;
  name: string;
  audience: string;
  monthlyUSD: number;
  questionnairesPerMonth: string;
  vaultCapacity: string;
  seats: string;
  turnaround: string;
  features: string[];
}

export const PLANS: Record<PaidPlanId, PlanDefinition> = {
  starter: {
    id: 'starter',
    name: 'Starter',
    audience: 'For early-stage security & GRC teams',
    monthlyUSD: 299,
    questionnairesPerMonth: '15 questionnaires / mo',
    vaultCapacity: '25 policy documents',
    seats: '3 team seats',
    turnaround: 'Standard Gemini 2.5 Pro queue',
    features: [
      'SheetJS .xlsx & .csv auto-parsing',
      'SOC 2, ISO 27001 & GDPR citation mapping',
      'Inline review table & Excel export',
      'Encrypted Firestore Knowledge Vault',
    ],
  },
  growth: {
    id: 'growth',
    name: 'Growth',
    audience: 'For scaling SaaS & vendor risk operations',
    monthlyUSD: 799,
    questionnairesPerMonth: '75 questionnaires / mo',
    vaultCapacity: '150 policy documents',
    seats: '15 team seats',
    turnaround: 'Priority Gemini 2.5 Pro worker',
    features: [
      'Everything in Starter',
      'Confidence threshold audit flags (<85%)',
      'Multi-framework policy cross-referencing',
      'Team approval workflow & audit trail',
    ],
  },
  enterprise: {
    id: 'enterprise',
    name: 'Enterprise',
    audience: 'For regulated financial & global enterprises',
    monthlyUSD: 1499,
    questionnairesPerMonth: 'Unlimited questionnaires',
    vaultCapacity: 'Unlimited policy documents',
    seats: 'Unlimited seats + SSO',
    turnaround: 'Dedicated high-throughput lane',
    features: [
      'Everything in Growth',
      'Custom HIPAA, PCI-DSS & CBK frameworks',
      'Dedicated compliance workspace isolation',
      '24/7 priority security engineering support',
    ],
  },
};

export function convertFromUSD(amountUSD: number, currency: CurrencyCode): number {
  const rate = CURRENCIES[currency].rateFromUSD;
  return Math.round(amountUSD * rate);
}

export function formatCurrencyAmount(amountUSD: number, currency: CurrencyCode): string {
  const cfg = CURRENCIES[currency];
  const converted = convertFromUSD(amountUSD, currency);
  return `${cfg.symbol}${converted.toLocaleString('en-US')}`;
}

export function calculateKESAmount(plan: PaidPlanId): number {
  return Math.round(PLANS[plan].monthlyUSD * CURRENCIES.KES.rateFromUSD);
}
