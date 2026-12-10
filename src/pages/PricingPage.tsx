import React, { useState } from 'react';
import { Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CURRENCIES, formatCurrencyAmount, PLANS } from '../lib/currency';
import { formatTrialRemaining } from '../lib/trialProtection';
import { PayPalCheckoutButton } from '../components/PayPalCheckoutButton';
import type { CurrencyCode, PaidPlanId } from '../types';

interface PricingPageProps {
  currency: CurrencyCode;
  onCurrencyChange: (code: CurrencyCode) => void;
  onSelectPlan: (plan: PaidPlanId) => void;
}

export const PricingPage: React.FC<PricingPageProps> = ({
  currency,
  onCurrencyChange,
}) => {
  const {
    user,
    isGoogleUser,
    trialStatus,
    hasPaidAccess,
    signInWithGoogle,
    startFreeTrial,
  } = useAuth();
  const [checkoutPlan, setCheckoutPlan] = useState<PaidPlanId>('growth');
  const [trialBusy, setTrialBusy] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);

  const planOrder: PaidPlanId[] = ['starter', 'growth', 'enterprise'];

  const handleTrialAction = async () => {
    setTrialError(null);
    setTrialBusy(true);
    try {
      if (!user) {
        await signInWithGoogle();
        return;
      }
      await startFreeTrial();
    } catch (err) {
      setTrialError(err instanceof Error ? err.message : 'Unable to start 24-hour free trial.');
    } finally {
      setTrialBusy(false);
    }
  };

  return (
    <main className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 space-y-10">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-slate-800/80">
        <div className="space-y-3 max-w-2xl">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Enterprise Compliance Licensing
          </h1>
          <p className="text-base text-slate-300 leading-relaxed">
            Start with a 24-hour Google-verified free trial or unlock instant paid access with PayPal Checkout using live global currency display.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs text-slate-400">Display Currency:</span>
          <select
            value={currency}
            onChange={(e) => onCurrencyChange(e.target.value as CurrencyCode)}
            aria-label="Pricing currency selector"
            className="h-9 px-3 rounded-lg bg-[#111827] border border-slate-700 text-xs font-mono text-white focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
          >
            {(Object.keys(CURRENCIES) as CurrencyCode[]).map((code) => (
              <option key={code} value={code}>
                {CURRENCIES[code].label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {/* 24-Hour Free Trial Banner */}
      {!hasPaidAccess && (
        <section className="rounded-xl bg-[#111827] border border-slate-800 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-blue-400">
              <Clock className="w-4 h-4" />
              <span className="text-xs font-semibold">24-Hour Free Trial (Google Sign-In Required)</span>
            </div>
            <h2 className="text-lg font-semibold text-white">
              {trialStatus.isTrialActive
                ? `24-Hour Free Trial Active — ${formatTrialRemaining(trialStatus.remainingMs)} remaining`
                : trialStatus.isTrialExpired
                  ? 'Your 24-hour free trial has ended'
                  : 'Evaluate TrustVault AI free for 24 hours'}
            </h2>
            <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
              Trial eligibility is anchored in Firestore with Google Sign-In, normalized email verification (blocking + aliases), and device fingerprint checks.
            </p>
            {trialError && (
              <p className="text-xs text-rose-400 pt-1" role="alert">
                {trialError}
              </p>
            )}
          </div>

          {!trialStatus.hasClaimedTrial && (
            <button
              type="button"
              onClick={() => void handleTrialAction()}
              disabled={trialBusy}
              className="h-10 px-5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {trialBusy
                ? 'Checking...'
                : !user
                  ? 'Sign In with Google to Start 24h Trial'
                  : !isGoogleUser
                    ? 'Switch to Google for 24h Trial'
                    : 'Start 24-Hour Free Trial'}
            </button>
          )}
        </section>
      )}

      {/* Tier Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {planOrder.map((pid) => {
          const plan = PLANS[pid];
          const isSelected = checkoutPlan === pid;
          const convertedPrice = formatCurrencyAmount(plan.monthlyUSD, currency);

          return (
            <div
              key={pid}
              className={`rounded-xl p-6 flex flex-col justify-between gap-6 border ${
                isSelected
                  ? 'bg-[#131F36] border-blue-500/80'
                  : 'bg-[#111827] border-slate-800'
              }`}
            >
              <div className="space-y-4">
                <div>
                  <h2 className="text-xl font-semibold text-white">{plan.name}</h2>
                  <p className="text-xs text-slate-400 mt-1">{plan.audience}</p>
                </div>

                <div className="pt-2 border-t border-slate-800/80">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-bold font-mono tabular-nums text-white">
                      {convertedPrice}
                    </span>
                    <span className="text-xs text-slate-400">/ month</span>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-blue-400 mt-1">
                    PayPal Checkout: ${plan.monthlyUSD.toLocaleString('en-US')}.00 USD
                  </div>
                </div>

                <div className="space-y-2 text-xs text-slate-300 pt-2">
                  <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                    <span className="text-slate-400">Questionnaire Volume</span>
                    <span className="font-medium text-white">{plan.questionnairesPerMonth}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                    <span className="text-slate-400">Vault Storage</span>
                    <span className="font-medium text-white">{plan.vaultCapacity}</span>
                  </div>
                  <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                    <span className="text-slate-400">Team Access</span>
                    <span className="font-medium text-white">{plan.seats}</span>
                  </div>
                </div>

                <ul className="space-y-2 text-xs text-slate-300 pt-1">
                  {plan.features.map((feat) => (
                    <li key={feat} className="leading-relaxed">
                      &ndash; {feat}
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => setCheckoutPlan(pid)}
                className={`w-full h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                }`}
              >
                {isSelected ? `Selected: ${plan.name} ($${plan.monthlyUSD})` : `Select ${plan.name}`}
              </button>
            </div>
          );
        })}
      </section>

      {/* Direct Live PayPal Checkout Panel */}
      <section className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-white">
              PayPal Checkout &mdash; {PLANS[checkoutPlan].name} Plan
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Complete payment with PayPal or debit/credit card to unlock paid features immediately.
            </p>
          </div>
          <div className="text-right font-mono tabular-nums">
            <div className="text-lg font-bold text-white">
              ${PLANS[checkoutPlan].monthlyUSD.toLocaleString('en-US')}.00 USD
            </div>
            {currency !== 'USD' && (
              <div className="text-xs text-slate-400">
                Approx. {formatCurrencyAmount(PLANS[checkoutPlan].monthlyUSD, currency)}/mo
              </div>
            )}
          </div>
        </div>

        <div className="max-w-md">
          <PayPalCheckoutButton selectedPlan={checkoutPlan} />
        </div>
      </section>

      {/* Concrete Comparison Matrix */}
      <section className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800">
          <h3 className="text-base font-semibold text-white">Plan Capacity &amp; Feature Matrix</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0B1120]/70 text-slate-400">
                <th className="py-3 px-6">Capability</th>
                <th className="py-3 px-6">Starter</th>
                <th className="py-3 px-6">Growth</th>
                <th className="py-3 px-6">Enterprise</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-slate-300">
              <tr>
                <td className="py-3.5 px-6 font-medium text-white">Monthly Price ({currency})</td>
                <td className="py-3.5 px-6 font-mono tabular-nums">{formatCurrencyAmount(299, currency)}</td>
                <td className="py-3.5 px-6 font-mono tabular-nums">{formatCurrencyAmount(799, currency)}</td>
                <td className="py-3.5 px-6 font-mono tabular-nums">{formatCurrencyAmount(1499, currency)}</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-white">PayPal Settlement (USD)</td>
                <td className="py-3.5 px-6 font-mono tabular-nums">$299.00 USD</td>
                <td className="py-3.5 px-6 font-mono tabular-nums">$799.00 USD</td>
                <td className="py-3.5 px-6 font-mono tabular-nums">$1,499.00 USD</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-white">AI Worker Model</td>
                <td className="py-3.5 px-6">Gemini 2.5 Pro</td>
                <td className="py-3.5 px-6">Gemini 2.5 Pro (Priority)</td>
                <td className="py-3.5 px-6">Gemini 2.5 Pro (Dedicated)</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-white">Max Questions / Batch</td>
                <td className="py-3.5 px-6 font-mono tabular-nums">60 rows</td>
                <td className="py-3.5 px-6 font-mono tabular-nums">250 rows</td>
                <td className="py-3.5 px-6 font-mono tabular-nums">Unlimited</td>
              </tr>
              <tr>
                <td className="py-3.5 px-6 font-medium text-white">Excel (.xlsx / .csv) Round-Trip</td>
                <td className="py-3.5 px-6">SheetJS Import &amp; Export</td>
                <td className="py-3.5 px-6">SheetJS Import &amp; Export</td>
                <td className="py-3.5 px-6">SheetJS + Audit Trail</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
};
