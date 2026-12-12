import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isMissingTableError, supabase } from '../lib/supabase';
import { formatTrialRemaining, getTrialStatus } from '../lib/trialProtection';
import type { PaidPlanId, PayPalOrder, PlanId, SubscriptionStatus, UserProfile } from '../types';

export const AdminPage: React.FC = () => {
  const { user, loading, isAdmin } = useAuth();
  const [orders, setOrders] = useState<PayPalOrder[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [activeTab, setActiveTab] = useState<'orders' | 'trials'>('orders');

  useEffect(() => {
    if (!user || !isAdmin) {
      setOrders([]);
      setUsers([]);
      return;
    }

    let cancelled = false;
    async function loadAdminData() {
      try {
        const { data: orderRows, error: orderErr } = await supabase
          .from('paypal_orders')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100);

        if (!cancelled && !orderErr && Array.isArray(orderRows)) {
          setOrders(
            orderRows.map((row: Record<string, unknown>) => ({
              id: String(row.id || row.order_id || ''),
              userId: String(row.user_id || ''),
              email: String(row.email || ''),
              orderId: String(row.order_id || row.id || ''),
              captureId: String(row.capture_id || ''),
              plan: (row.plan as PaidPlanId) || 'starter',
              amountUSD: Number(row.amount_usd || 0),
              currency: 'USD',
              status: 'COMPLETED',
              payerEmail: typeof row.payer_email === 'string' ? row.payer_email : undefined,
              createdAt: typeof row.created_at === 'string' ? row.created_at : null,
            }))
          );
        } else if (orderErr && !isMissingTableError(orderErr)) {
          console.warn('Admin paypal_orders query warning:', orderErr.message);
        }
      } catch {
        // Resilient when table does not exist
      }

      try {
        const { data: profileRows, error: profileErr } = await supabase
          .from('profiles')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(100);

        if (!cancelled && !profileErr && Array.isArray(profileRows)) {
          setUsers(
            profileRows.map((row: Record<string, unknown>) => ({
              uid: String(row.id || ''),
              email: String(row.email || ''),
              displayName: typeof row.display_name === 'string' ? row.display_name : undefined,
              plan: (row.plan as PlanId) || 'free',
              subscription_status: (row.subscription_status as SubscriptionStatus) || 'inactive',
              isAdmin: row.is_admin === true,
              trialStartedAt: typeof row.trial_started_at === 'string' ? row.trial_started_at : null,
              trialFingerprint:
                typeof row.trial_fingerprint === 'string' ? row.trial_fingerprint : undefined,
              trialEmailHash:
                typeof row.trial_email_hash === 'string' ? row.trial_email_hash : undefined,
              normalizedEmail:
                typeof row.normalized_email === 'string' ? row.normalized_email : undefined,
              lastPaymentOrderId:
                typeof row.last_payment_order_id === 'string' ? row.last_payment_order_id : undefined,
              createdAt: typeof row.created_at === 'string' ? row.created_at : null,
            }))
          );
        } else if (profileErr && !isMissingTableError(profileErr)) {
          console.warn('Admin profiles query warning:', profileErr.message);
        }
      } catch {
        // Resilient when table does not exist
      }
    }

    void loadAdminData();
    return () => {
      cancelled = true;
    };
  }, [user, isAdmin]);

  const totalRevenueUSD = useMemo(
    () => orders.reduce((sum, o) => sum + (Number(o.amountUSD) || 0), 0),
    [orders]
  );

  const trialUsers = useMemo(
    () => users.filter((u) => Boolean(u.trialStartedAt)),
    [users]
  );

  if (loading) {
    return (
      <main className="max-w-[1200px] mx-auto px-4 sm:px-6 py-16 text-center text-sm text-slate-400">
        Verifying administrator permissions...
      </main>
    );
  }

  if (!user || !isAdmin) {
    return (
      <main className="max-w-lg mx-auto px-4 py-16">
        <div className="bg-[#111827] border border-slate-800 rounded-xl p-6 space-y-4 text-center">
          <Lock className="w-8 h-8 text-rose-400 mx-auto" />
          <h1 className="text-xl font-bold text-white">Administrator Access Required</h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            The SecurityFill PayPal Revenue &amp; Trial Audit console is restricted to administrator accounts.
          </p>
          <div className="pt-2">
            <Link
              to={user ? '/' : '/login'}
              className="inline-flex items-center justify-center h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
            >
              {user ? 'Return to Workspace' : 'Sign In'}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 space-y-8">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-slate-800">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-blue-400 text-xs font-medium">
            <ShieldAlert className="w-4 h-4" />
            <span>SecurityFill Admin Console</span>
          </div>
          <h1 className="text-2xl font-bold text-white">
            PayPal Orders &amp; 24-Hour Trial Audit
          </h1>
          <p className="text-xs text-slate-400">
            Completed PayPal Revenue:{' '}
            <span className="font-mono tabular-nums text-emerald-400 font-semibold">
              ${totalRevenueUSD.toLocaleString('en-US')} USD
            </span>{' '}
            &middot; {orders.length} orders &middot; {trialUsers.length} trials claimed
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#111827] border border-slate-800 rounded-lg shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            PayPal Orders ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('trials')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
              activeTab === 'trials'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            24h Trial Audit ({trialUsers.length})
          </button>
        </div>
      </section>

      {activeTab === 'orders' ? (
        <section className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
          {orders.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-400">
              No completed PayPal orders recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0B1120]/80 text-slate-400">
                    <th className="py-3 px-4">PayPal Order ID</th>
                    <th className="py-3 px-4">Account Email</th>
                    <th className="py-3 px-4">Payer Email</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4 text-right">Amount (USD)</th>
                    <th className="py-3 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {orders.map((order) => (
                    <tr key={order.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-semibold text-white">
                        {order.orderId}
                      </td>
                      <td className="py-3.5 px-4 text-slate-200">{order.email}</td>
                      <td className="py-3.5 px-4 text-slate-400">{order.payerEmail || order.email}</td>
                      <td className="py-3.5 px-4 capitalize font-medium text-blue-300">
                        {order.plan}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-400 font-semibold">
                        ${order.amountUSD.toLocaleString('en-US')}.00
                      </td>
                      <td className="py-3.5 px-4 text-right font-medium text-emerald-400">
                        {order.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
          {trialUsers.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-400">
              No 24-hour free trials recorded in Supabase profiles yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#0B1120]/80 text-slate-400">
                    <th className="py-3 px-4">Account Email</th>
                    <th className="py-3 px-4">Normalized Email</th>
                    <th className="py-3 px-4">Device Fingerprint</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4 text-right">24h Trial Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {trialUsers.map((u) => {
                    const status = getTrialStatus(u);
                    return (
                      <tr key={u.uid} className="hover:bg-slate-800/30 transition-colors">
                        <td className="py-3.5 px-4 text-slate-200">{u.email}</td>
                        <td className="py-3.5 px-4 font-mono text-slate-300">
                          {u.normalizedEmail || '—'}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-slate-400">
                          {u.trialFingerprint ? `${u.trialFingerprint.slice(0, 16)}…` : '—'}
                        </td>
                        <td className="py-3.5 px-4 capitalize text-blue-300">{u.plan}</td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          {status.isTrialActive ? (
                            <span className="text-emerald-400">
                              Active ({formatTrialRemaining(status.remainingMs)})
                            </span>
                          ) : (
                            <span className="text-amber-400">Expired</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
  );
};
