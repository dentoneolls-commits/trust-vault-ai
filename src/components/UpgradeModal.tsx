import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, ShieldCheck, X } from 'lucide-react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db } from '../lib/firebase';
import { formatCurrencyAmount, PLANS } from '../lib/currency';
import { formatTrialRemaining } from '../lib/trialProtection';
import { PayPalCheckoutButton } from './PayPalCheckoutButton';
import type { CurrencyCode, PaidPlanId, PayPalOrder } from '../types';

interface UpgradeModalProps {
  isOpen: boolean;
  initialPlan: PaidPlanId;
  currency: CurrencyCode;
  onClose: () => void;
}

export const UpgradeModal: React.FC<UpgradeModalProps> = ({
  isOpen,
  initialPlan,
  currency,
  onClose,
}) => {
  const {
    user,
    isGoogleUser,
    trialStatus,
    hasPaidAccess,
    signInWithGoogle,
    startFreeTrial,
  } = useAuth();

  const [selectedPlan, setSelectedPlan] = useState<PaidPlanId>(initialPlan);
  const [recentOrders, setRecentOrders] = useState<PayPalOrder[]>([]);
  const [trialBusy, setTrialBusy] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);
  const [trialStartedBanner, setTrialStartedBanner] = useState(false);

  useEffect(() => {
    setSelectedPlan(initialPlan);
  }, [initialPlan]);

  useEffect(() => {
    if (!isOpen || !user || !user.emailVerified) {
      setRecentOrders([]);
      return;
    }

    const q = query(
      collection(db, 'paypal_orders'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(5)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        setRecentOrders(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PayPalOrder, 'id'>),
          }))
        );
      },
      (err) => {
        console.error('PayPal orders listener error:', err);
      }
    );

    return () => unsub();
  }, [isOpen, user]);

  if (!isOpen) return null;

  const planDef = PLANS[selectedPlan];
  const formattedLocal = formatCurrencyAmount(planDef.monthlyUSD, currency);

  const handleStartTrial = async () => {
    setTrialError(null);
    setTrialStartedBanner(false);
    setTrialBusy(true);
    try {
      if (!user) {
        await signInWithGoogle();
        return;
      }
      await startFreeTrial();
      setTrialStartedBanner(true);
    } catch (err) {
      setTrialError(err instanceof Error ? err.message : 'Unable to start 24-hour free trial.');
    } finally {
      setTrialBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-modal-title"
    >
      <div className="w-full max-w-2xl rounded-xl bg-[#111827] border border-slate-800 overflow-hidden my-8">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4">
          <div>
            <h2 id="upgrade-modal-title" className="text-lg font-semibold text-white">
              Unlock TrustVault AI Pro Features
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Start a 24-hour Google-verified free trial or upgrade instantly with PayPal Checkout.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close upgrade modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* 24-Hour Free Trial Card */}
          {!hasPaidAccess && (
            <div className="p-4 rounded-lg bg-[#0B1120] border border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-blue-400 shrink-0" />
                  <span className="text-sm font-semibold text-white">24-Hour Free Trial</span>
                </div>

                {trialStatus.isTrialActive ? (
                  <span className="text-xs font-mono tabular-nums text-emerald-400 font-semibold">
                    Active &middot; {formatTrialRemaining(trialStatus.remainingMs)} remaining
                  </span>
                ) : trialStatus.isTrialExpired ? (
                  <span className="text-xs font-medium text-amber-400">
                    24-hour trial expired
                  </span>
                ) : (
                  <span className="text-xs text-slate-400">Google Sign-In required · 1 per device</span>
                )}
              </div>

              {!trialStatus.hasClaimedTrial && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {isGoogleUser
                      ? 'Your Google account is verified. Activate 24 hours of full Gemini 2.5 Pro questionnaire auto-fill & Excel export.'
                      : 'Sign in with Google to activate a 24-hour free trial (email aliases & repeat devices are blocked).'}
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleStartTrial()}
                    disabled={trialBusy}
                    className="h-9 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {trialBusy
                      ? 'Checking eligibility...'
                      : !user
                        ? 'Sign In with Google for 24h Trial'
                        : !isGoogleUser
                          ? 'Continue with Google for 24h Trial'
                          : 'Start 24-Hour Free Trial'}
                  </button>
                </div>
              )}

              {trialError && (
                <p className="text-xs text-rose-400 leading-relaxed" role="alert">
                  {trialError}
                </p>
              )}

              {trialStartedBanner && (
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2 text-xs text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>24-hour free trial activated. All Pro compliance features are unlocked.</span>
                </div>
              )}
            </div>
          )}

          {/* Plan Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(['starter', 'growth', 'enterprise'] as PaidPlanId[]).map((pid) => {
              const p = PLANS[pid];
              const isSelected = selectedPlan === pid;
              return (
                <button
                  key={pid}
                  type="button"
                  onClick={() => setSelectedPlan(pid)}
                  className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-600/15 border-blue-500 text-white'
                      : 'bg-[#0B1120] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-medium text-slate-400">{p.name}</div>
                  <div className="mt-1 text-lg font-bold font-mono tabular-nums text-white">
                    {formatCurrencyAmount(p.monthlyUSD, currency)}
                    <span className="text-xs font-sans font-normal text-slate-400">/mo</span>
                  </div>
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-blue-400">
                    Billed via PayPal: ${p.monthlyUSD.toLocaleString('en-US')}.00 USD
                  </div>
                </button>
              );
            })}
          </div>

          {/* Live PayPal Checkout Section */}
          <div className="p-4 rounded-lg bg-[#0B1120] border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-white">
                    PayPal Checkout &mdash; {planDef.name} Plan
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Instant feature unlock upon PayPal capture confirmation
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-base font-bold font-mono tabular-nums text-white">
                  ${planDef.monthlyUSD.toLocaleString('en-US')}.00 USD
                </div>
                {currency !== 'USD' && (
                  <div className="text-[11px] font-mono tabular-nums text-slate-400">
                    Approx. {formattedLocal}/mo
                  </div>
                )}
              </div>
            </div>

            <PayPalCheckoutButton
              selectedPlan={selectedPlan}
              onNavigateAway={onClose}
            />
          </div>

          {recentOrders.length > 0 && (
            <div className="pt-2 border-t border-slate-800 space-y-2">
              <div className="text-xs font-medium text-slate-400">Your PayPal Receipts</div>
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {recentOrders.map((order) => (
                  <div
                    key={order.id}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#0B1120] border border-slate-800/80 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold text-white">{order.orderId}</span>
                      <span className="text-slate-400 capitalize">{order.plan}</span>
                      <span className="font-mono tabular-nums text-slate-300">
                        ${order.amountUSD.toLocaleString('en-US')} USD
                      </span>
                    </div>
                    <span className="font-medium text-emerald-400">{order.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
