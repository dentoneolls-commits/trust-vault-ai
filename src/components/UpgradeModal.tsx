import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CreditCard, Lock, Smartphone, X } from 'lucide-react';
import {
  addDoc,
  collection,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { calculateKESAmount, formatCurrencyAmount, PLANS } from '../lib/currency';
import type { CurrencyCode, PaidPlanId, PaymentVerification } from '../types';

const POCHI_NUMBER = '0707312715';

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
  const { user, profile } = useAuth();
  const [selectedPlan, setSelectedPlan] = useState<PaidPlanId>(initialPlan);
  const [activeTab, setActiveTab] = useState<'mpesa' | 'card'>('mpesa');
  const [mpesaCode, setMpesaCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [myPayments, setMyPayments] = useState<PaymentVerification[]>([]);

  useEffect(() => {
    setSelectedPlan(initialPlan);
  }, [initialPlan]);

  useEffect(() => {
    if (!isOpen || !user) {
      setMyPayments([]);
      return;
    }

    const q = query(
      collection(db, 'payment_verifications'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc')
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: PaymentVerification[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PaymentVerification, 'id'>),
        }));
        setMyPayments(list);
      },
      (err) => {
        console.error('Payment verifications listener error:', err);
      }
    );

    return () => unsub();
  }, [isOpen, user]);

  if (!isOpen) return null;

  const planDef = PLANS[selectedPlan];
  const amountKES = calculateKESAmount(selectedPlan);
  const formattedLocal = formatCurrencyAmount(planDef.monthlyUSD, currency);

  const handleMpesaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!user) {
      setError('Please sign in first to submit an M-Pesa payment verification.');
      return;
    }
    if (!user.emailVerified) {
      setError('Please verify your email address before submitting a payment code.');
      return;
    }

    const normalizedCode = mpesaCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(normalizedCode)) {
      setError('Enter a valid 10-character alphanumeric M-Pesa confirmation code (e.g., UBK4X92M1P).');
      return;
    }

    setSubmitting(true);
    try {
      await addDoc(collection(db, 'payment_verifications'), {
        userId: user.uid,
        email: (user.email || profile?.email || '').slice(0, 254),
        plan: selectedPlan,
        amountKES,
        mpesaCode: normalizedCode,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setMpesaCode('');
      setSuccessMsg(
        `Submitted M-Pesa code ${normalizedCode} for ${planDef.name} (KES ${amountKES.toLocaleString('en-US')}). Status is pending admin verification.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'payment_verifications');
    } finally {
      setSubmitting(false);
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
              Upgrade TrustVault AI Workspace
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Select your tier and complete payment via M-Pesa Pochi La Biashara or Corporate Card.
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
                    KES {calculateKESAmount(pid).toLocaleString('en-US')}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Payment Method Tabs */}
          <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('mpesa')}
              className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'mpesa'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Smartphone className="w-4 h-4" />
              M-Pesa Pochi La Biashara
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('card')}
              className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'card'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <CreditCard className="w-4 h-4" />
              Global Card Checkout
            </button>
          </div>

          {activeTab === 'mpesa' ? (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-[#0B1120] border border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
                  <div>
                    <div className="text-xs text-slate-400">Pochi La Biashara Number</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-white tracking-wider">
                      {POCHI_NUMBER}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-400">Exact KES Amount (1 USD = 129 KES)</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-emerald-400">
                      KES {amountKES.toLocaleString('en-US')}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                      Display equiv: {formattedLocal} (${planDef.monthlyUSD}/mo)
                    </div>
                  </div>
                </div>

                <ol className="list-decimal list-inside text-xs text-slate-300 space-y-1.5 leading-relaxed">
                  <li>Open M-Pesa on your phone and select <strong>Lipa na M-Pesa</strong> &rarr; <strong>Pochi La Biashara</strong>.</li>
                  <li>Enter Phone Number <span className="font-mono text-white font-semibold">{POCHI_NUMBER}</span>.</li>
                  <li>Enter exact amount <span className="font-mono text-emerald-400 font-semibold">KES {amountKES.toLocaleString('en-US')}</span> and confirm with your M-Pesa PIN.</li>
                  <li>Paste the 10-character M-Pesa confirmation code from your SMS below for admin activation.</li>
                </ol>
              </div>

              {!user ? (
                <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-4">
                  <p className="text-xs text-amber-200">
                    Sign in to link this M-Pesa payment code to your TrustVault account.
                  </p>
                  <Link
                    to="/login"
                    onClick={onClose}
                    className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    Sign In
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleMpesaSubmit} className="space-y-3">
                  <div>
                    <label
                      htmlFor="mpesa-code-input"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      10-Character M-Pesa Transaction Code
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        id="mpesa-code-input"
                        type="text"
                        maxLength={10}
                        value={mpesaCode}
                        onChange={(e) => setMpesaCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                        placeholder="e.g. UBK4X92M1P"
                        className="flex-1 h-10 px-3.5 rounded-lg bg-[#0B1120] border border-slate-700 text-sm font-mono uppercase tracking-widest text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        required
                      />
                      <button
                        type="submit"
                        disabled={submitting}
                        className="h-10 px-5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {submitting ? 'Submitting...' : 'Submit for Verification'}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <p className="text-xs text-rose-400" role="alert">
                      {error}
                    </p>
                  )}
                  {successMsg && (
                    <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2 text-xs text-emerald-300">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{successMsg}</span>
                    </div>
                  )}
                </form>
              )}

              {myPayments.length > 0 && (
                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <div className="text-xs font-medium text-slate-400">Your Submitted Verifications</div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {myPayments.map((pv) => (
                      <div
                        key={pv.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#0B1120] border border-slate-800/80 text-xs"
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-semibold text-white">{pv.mpesaCode}</span>
                          <span className="text-slate-400 capitalize">{pv.plan}</span>
                          <span className="font-mono tabular-nums text-slate-300">
                            KES {pv.amountKES.toLocaleString('en-US')}
                          </span>
                        </div>
                        <span
                          className={`font-medium capitalize ${
                            pv.status === 'approved'
                              ? 'text-emerald-400'
                              : pv.status === 'rejected'
                                ? 'text-rose-400'
                                : 'text-amber-400'
                          }`}
                        >
                          {pv.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="p-5 rounded-lg bg-[#0B1120] border border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Global Card Checkout — {planDef.name} ({formattedLocal}/mo)
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Visa, Mastercard, American Express &amp; Corporate Procurement Invoices
                  </p>
                </div>
                <Lock className="w-4 h-4 text-slate-400 shrink-0" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 opacity-75">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Cardholder Name</label>
                  <input
                    type="text"
                    disabled
                    value="Enterprise Billing Contact"
                    className="w-full h-9 px-3 rounded-lg bg-[#111827] border border-slate-800 text-xs text-slate-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Card Number</label>
                  <input
                    type="text"
                    disabled
                    value="•••• •••• •••• 4242"
                    className="w-full h-9 px-3 rounded-lg bg-[#111827] border border-slate-800 text-xs font-mono text-slate-400"
                  />
                </div>
              </div>

              <div className="p-3 rounded-lg bg-blue-950/40 border border-blue-800/60 text-xs text-blue-200 leading-relaxed">
                International card gateway settlement is currently queued for merchant onboarding. Use <strong>M-Pesa Pochi La Biashara ({POCHI_NUMBER})</strong> in Tab 1 for instant verification and plan activation today.
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
