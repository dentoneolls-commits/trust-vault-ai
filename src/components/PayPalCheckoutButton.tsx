import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadScript } from '@paypal/paypal-js';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PLANS } from '../lib/currency';
import type { PaidPlanId } from '../types';

export const PAYPAL_LIVE_CLIENT_ID =
  'BAAdigt4bbp-Pp8kCMnm0QRhv8r2mDsYYKutt5IceM2Pw8eqRIy4KaWDlaOsvGLIbOdlYNzvYB5zhuNTng';

interface PayPalCheckoutButtonProps {
  selectedPlan: PaidPlanId;
  onSuccess?: (plan: PaidPlanId, orderId: string) => void;
  onNavigateAway?: () => void;
}

export const PayPalCheckoutButton: React.FC<PayPalCheckoutButtonProps> = ({
  selectedPlan,
  onSuccess,
  onNavigateAway,
}) => {
  const { user, unlockPaidPlanFromPayPal } = useAuth();
  const containerRef = useRef<HTMLDivElement>(null);
  const [sdkLoading, setSdkLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const planDef = PLANS[selectedPlan];

  useEffect(() => {
    setError(null);
    setSuccessMsg(null);

    if (!user || !user.emailVerified) {
      setSdkLoading(false);
      return;
    }

    let cancelled = false;
    let buttonsInstance: { close?: () => Promise<void> } | null = null;

    async function mountPayPalButtons() {
      setSdkLoading(true);
      try {
        const paypal = await loadScript({
          clientId: PAYPAL_LIVE_CLIENT_ID,
          currency: 'USD',
          intent: 'capture',
        });

        if (cancelled || !containerRef.current) return;
        containerRef.current.innerHTML = '';

        if (!paypal || !paypal.Buttons) {
          throw new Error('PayPal Checkout SDK failed to initialize.');
        }

        const buttons = paypal.Buttons({
          style: {
            layout: 'vertical',
            color: 'blue',
            shape: 'rect',
            label: 'paypal',
            height: 42,
          },
          createOrder: (_data, actions) => {
            setError(null);
            return actions.order.create({
              intent: 'CAPTURE',
              purchase_units: [
                {
                  custom_id: `${user!.uid}:${selectedPlan}`,
                  description: `TrustVault AI — ${planDef.name} Monthly Subscription`,
                  amount: {
                    currency_code: 'USD',
                    value: planDef.monthlyUSD.toFixed(2),
                  },
                },
              ],
            });
          },
          onApprove: async (data, actions) => {
            if (!actions.order) {
              setError('PayPal order capture handler was unavailable.');
              return;
            }
            setProcessing(true);
            setError(null);
            try {
              const details = await actions.order.capture();
              const orderId = details.id || data.orderID;

              if (details.status !== 'COMPLETED') {
                throw new Error(
                  `PayPal returned status "${details.status}". Paid features remain locked until capture completes.`
                );
              }

              const idToken = await user!.getIdToken();
              const verifyResponse = await fetch('/api/paypal/verify-order', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({
                  orderId,
                  selectedPlan,
                }),
              });

              const verifiedPayload = (await verifyResponse.json().catch(() => ({}))) as {
                verified?: boolean;
                orderId?: string;
                captureId?: string;
                plan?: PaidPlanId;
                amountUSD?: number;
                payerEmail?: string;
                error?: string;
              };

              if (!verifyResponse.ok || !verifiedPayload.verified || !verifiedPayload.captureId) {
                throw new Error(
                  verifiedPayload.error ||
                    'Server-side PayPal payment verification failed. Paid features remain locked.'
                );
              }

              await unlockPaidPlanFromPayPal({
                orderId: verifiedPayload.orderId || orderId,
                captureId: verifiedPayload.captureId,
                plan: verifiedPayload.plan || selectedPlan,
                amountUSD: verifiedPayload.amountUSD || planDef.monthlyUSD,
                payerEmail:
                  verifiedPayload.payerEmail ||
                  details.payer?.email_address ||
                  user?.email ||
                  '',
              });

              setSuccessMsg(
                `Server-verified payment completed (${verifiedPayload.orderId || orderId}). TrustVault AI ${planDef.name} features are now unlocked.`
              );
              onSuccess?.(selectedPlan, verifiedPayload.orderId || orderId);
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : 'PayPal capture succeeded, but verification or account unlock failed.'
              );
            } finally {
              setProcessing(false);
            }
          },
          onCancel: () => {
            setError('PayPal checkout was cancelled before completion.');
          },
          onError: (err) => {
            console.error('PayPal Buttons error:', err);
            setError(
              'PayPal Checkout encountered an error loading or processing this order. Please retry.'
            );
          },
        });

        buttonsInstance = buttons as { close?: () => Promise<void> };
        if (buttons.isEligible() && containerRef.current && !cancelled) {
          await buttons.render(containerRef.current);
        } else if (!cancelled) {
          setError('PayPal Checkout is not available in this browser session.');
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to load PayPal Checkout SDK.'
          );
        }
      } finally {
        if (!cancelled) {
          setSdkLoading(false);
        }
      }
    }

    void mountPayPalButtons();

    return () => {
      cancelled = true;
      if (buttonsInstance?.close) {
        void buttonsInstance.close().catch(() => undefined);
      }
    };
  }, [selectedPlan, planDef.monthlyUSD, planDef.name, user, unlockPaidPlanFromPayPal, onSuccess]);

  if (!user) {
    return (
      <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-4">
        <p className="text-xs text-amber-200 leading-relaxed">
          Sign in with Google or Email first so PayPal unlocks paid features on your account immediately after payment.
        </p>
        <Link
          to="/login"
          onClick={onNavigateAway}
          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
        >
          Sign In
        </Link>
      </div>
    );
  }

  if (!user.emailVerified) {
    return (
      <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-4">
        <p className="text-xs text-amber-200 leading-relaxed">
          Verify your email address before completing PayPal checkout.
        </p>
        <Link
          to="/login"
          onClick={onNavigateAway}
          className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
        >
          Verify Email
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {sdkLoading && (
        <div className="h-11 rounded-lg bg-[#0B1120] border border-slate-800 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
          Loading Live PayPal Checkout (${planDef.monthlyUSD.toLocaleString('en-US')}.00 USD)...
        </div>
      )}

      {processing && (
        <div className="p-3 rounded-lg bg-blue-600/15 border border-blue-500/40 flex items-center gap-2 text-xs text-blue-200">
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>Verifying PayPal capture on server and unlocking {planDef.name} features...</span>
        </div>
      )}

      <div
        ref={containerRef}
        className={sdkLoading ? 'hidden' : 'min-h-[46px] rounded-lg bg-white/95 p-2'}
      />

      {error && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-start gap-2 text-xs text-rose-300"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2 text-xs text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}
    </div>
  );
};
