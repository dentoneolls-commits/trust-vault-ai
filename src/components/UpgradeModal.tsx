import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Lock, Mail, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatCurrencyAmount, PLANS } from '../lib/currency';
import { isMissingTableError, supabase } from '../lib/supabase';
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
    googleProviderEnabled,
    trialStatus,
    hasPaidAccess,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    startFreeTrial,
  } = useAuth();

  const [selectedPlan, setSelectedPlan] = useState<PaidPlanId>(initialPlan);
  const [recentOrders, setRecentOrders] = useState<PayPalOrder[]>([]);

  // 24-Hour Free Trial inline Email/Password Auth state
  const [authMode, setAuthMode] = useState<'trial_signup' | 'login'>('trial_signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [trialBusy, setTrialBusy] = useState(false);
  const [trialError, setTrialError] = useState<string | null>(null);
  const [trialNotice, setTrialNotice] = useState<string | null>(null);
  const [trialStartedBanner, setTrialStartedBanner] = useState(false);

  useEffect(() => {
    setSelectedPlan(initialPlan);
  }, [initialPlan]);

  useEffect(() => {
    if (!isOpen || !user) {
      setRecentOrders([]);
      return;
    }

    let cancelled = false;
    async function loadOrders() {
      try {
        const { data, error } = await supabase
          .from('paypal_orders')
          .select('*')
          .eq('user_id', user!.id)
          .order('created_at', { ascending: false })
          .limit(5);

        if (cancelled) return;
        if (error) {
          if (!isMissingTableError(error)) {
            console.warn('PayPal orders query warning:', error.message);
          }
          setRecentOrders([]);
          return;
        }

        const mapped: PayPalOrder[] = (data || []).map((row: Record<string, unknown>) => ({
          id: String(row.id || row.order_id || ''),
          userId: String(row.user_id || user!.id),
          email: String(row.email || ''),
          orderId: String(row.order_id || row.id || ''),
          captureId: String(row.capture_id || ''),
          plan: (row.plan as PaidPlanId) || 'starter',
          amountUSD: Number(row.amount_usd || 0),
          currency: 'USD',
          status: 'COMPLETED',
          payerEmail: typeof row.payer_email === 'string' ? row.payer_email : undefined,
          createdAt: typeof row.created_at === 'string' ? row.created_at : null,
        }));
        setRecentOrders(mapped);
      } catch {
        if (!cancelled) setRecentOrders([]);
      }
    }

    void loadOrders();
    return () => {
      cancelled = true;
    };
  }, [isOpen, user]);

  if (!isOpen) return null;

  const planDef = PLANS[selectedPlan];
  const formattedLocal = formatCurrencyAmount(planDef.monthlyUSD, currency);

  const handleEmailTrialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrialError(null);
    setTrialNotice(null);
    setTrialStartedBanner(false);
    setTrialBusy(true);

    try {
      if (authMode === 'trial_signup') {
        const res = await signUpWithEmail(email, password);
        if (res.needsEmailConfirmation) {
          setTrialNotice(
            'Account created! Check your inbox to confirm your email, then log in below to enter SecurityFill with your 24-hour free trial.'
          );
        } else {
          setTrialStartedBanner(true);
        }
      } else {
        await signInWithEmail(email, password);
        setTrialStartedBanner(true);
      }
    } catch (err) {
      setTrialError(err instanceof Error ? err.message : 'Unable to complete authentication.');
    } finally {
      setTrialBusy(false);
    }
  };

  const handleActivateTrialForSignedInUser = async () => {
    setTrialError(null);
    setTrialNotice(null);
    setTrialStartedBanner(false);
    setTrialBusy(true);
    try {
      await startFreeTrial();
      setTrialStartedBanner(true);
    } catch (err) {
      setTrialError(err instanceof Error ? err.message : 'Unable to activate 24-hour free trial.');
    } finally {
      setTrialBusy(false);
    }
  };

  const handleGoogleContinue = async () => {
    setTrialError(null);
    setTrialNotice(null);
    setTrialBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setTrialError(err instanceof Error ? err.message : 'Google Sign-In failed.');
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
              Unlock SecurityFill Pro Features
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Start your 24-hour free trial or upgrade instantly with PayPal Checkout.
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
            <div className="p-4 rounded-lg bg-[#0B1120] border border-slate-800 space-y-4">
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
                  <span className="text-xs text-slate-400">1 per email &amp; device</span>
                )}
              </div>

              {!user ? (
                <div className="space-y-3">
                  {/* Toggle: Start 24-Hour Free Trial vs Log In */}
                  <div className="flex items-center gap-1 p-1 bg-[#111827] border border-slate-800 rounded-lg">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('trial_signup');
                        setTrialError(null);
                        setTrialNotice(null);
                      }}
                      className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        authMode === 'trial_signup'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Start 24-Hour Free Trial
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('login');
                        setTrialError(null);
                        setTrialNotice(null);
                      }}
                      className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                        authMode === 'login'
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Log In
                    </button>
                  </div>

                  <form onSubmit={handleEmailTrialSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <div className="sm:col-span-5 relative">
                      <Mail className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Work email"
                        className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#111827] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="sm:col-span-4 relative">
                      <Lock className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Password (6+ chars)"
                        className="w-full h-9 pl-8 pr-3 rounded-lg bg-[#111827] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={trialBusy}
                      className="sm:col-span-3 h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {trialBusy
                        ? 'Please wait...'
                        : authMode === 'trial_signup'
                          ? 'Start Trial'
                          : 'Log In'}
                    </button>
                  </form>

                  {googleProviderEnabled && (
                    <button
                      type="button"
                      onClick={() => void handleGoogleContinue()}
                      disabled={trialBusy}
                      className="w-full h-9 px-4 rounded-lg bg-white hover:bg-slate-100 text-slate-900 text-xs font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                        />
                      </svg>
                      Continue with Google
                    </button>
                  )}
                </div>
              ) : !trialStatus.hasClaimedTrial ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Signed in as <span className="font-mono text-white">{user.email}</span>. Activate 24 hours of full Gemini 2.5 Pro questionnaire auto-fill &amp; Excel export.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleActivateTrialForSignedInUser()}
                    disabled={trialBusy}
                    className="h-9 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {trialBusy ? 'Activating...' : 'Start 24-Hour Free Trial'}
                  </button>
                </div>
              ) : null}

              {trialError && (
                <p className="text-xs text-rose-400 leading-relaxed" role="alert">
                  {trialError}
                </p>
              )}

              {trialNotice && (
                <p className="text-xs text-blue-300 leading-relaxed">{trialNotice}</p>
              )}

              {trialStartedBanner && (
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2 text-xs text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>24-hour free trial active. All SecurityFill Pro compliance features are unlocked.</span>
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
                  <div className="text-xs font-medium text-slate-400">SecurityFill {p.name}</div>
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
                    PayPal Checkout &mdash; SecurityFill {planDef.name} Plan
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Instant feature unlock upon PayPal capture verification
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
              <div className="text-xs font-medium text-slate-400">Your SecurityFill PayPal Receipts</div>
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
