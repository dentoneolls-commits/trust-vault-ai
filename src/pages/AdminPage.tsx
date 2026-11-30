import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Lock, ShieldAlert, XCircle } from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { PaymentVerification } from '../types';

type StatusFilter = 'pending' | 'all' | 'approved' | 'rejected';

export const AdminPage: React.FC = () => {
  const { user, loading, isAdmin } = useAuth();
  const [verifications, setVerifications] = useState<PaymentVerification[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !isAdmin) {
      setVerifications([]);
      return;
    }

    const q = query(
      collection(db, 'payment_verifications'),
      orderBy('createdAt', 'desc')
    );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const items: PaymentVerification[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PaymentVerification, 'id'>),
        }));
        setVerifications(items);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'payment_verifications');
      }
    );

    return () => unsub();
  }, [user, isAdmin]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return verifications;
    return verifications.filter((v) => v.status === statusFilter);
  }, [verifications, statusFilter]);

  const pendingCount = useMemo(
    () => verifications.filter((v) => v.status === 'pending').length,
    [verifications]
  );

  const handleApprove = async (item: PaymentVerification) => {
    setBusyId(item.id);
    setFeedback(null);
    try {
      const batch = writeBatch(db);
      const pvRef = doc(db, 'payment_verifications', item.id);
      const userRef = doc(db, 'users', item.userId);

      batch.update(pvRef, {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      batch.update(userRef, {
        plan: item.plan,
        subscription_status: 'active',
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setFeedback(
        `Approved M-Pesa ${item.mpesaCode} and activated ${item.plan.toUpperCase()} for ${item.email}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `payment_verifications/${item.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (item: PaymentVerification) => {
    setBusyId(item.id);
    setFeedback(null);
    try {
      await updateDoc(doc(db, 'payment_verifications', item.id), {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
      setFeedback(`Rejected M-Pesa verification ${item.mpesaCode}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `payment_verifications/${item.id}`);
    } finally {
      setBusyId(null);
    }
  };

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
            The M-Pesa Pochi La Biashara verification console is restricted to accounts with <span className="font-mono text-slate-200">isAdmin == true</span>.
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
            <span>Protected Admin Console</span>
          </div>
          <h1 className="text-2xl font-bold text-white">
            M-Pesa Pochi La Biashara (0707312715) Verifications
          </h1>
          <p className="text-xs text-slate-400">
            Review incoming M-Pesa confirmation codes and activate subscriber plans in one click.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#111827] border border-slate-800 rounded-lg shrink-0">
          {(['pending', 'approved', 'rejected', 'all'] as StatusFilter[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors cursor-pointer ${
                statusFilter === tab
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab}
              {tab === 'pending' ? ` (${pendingCount})` : ''}
            </button>
          ))}
        </div>
      </section>

      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <section className="bg-[#111827] border border-slate-800 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-400">
            No {statusFilter === 'all' ? '' : statusFilter} M-Pesa payment verifications found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0B1120]/80 text-slate-400">
                  <th className="py-3 px-4">M-Pesa Code</th>
                  <th className="py-3 px-4">Subscriber Email</th>
                  <th className="py-3 px-4">Requested Plan</th>
                  <th className="py-3 px-4 text-right">Amount (KES)</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filtered.map((item) => {
                  const isPending = item.status === 'pending';
                  const isBusy = busyId === item.id;
                  return (
                    <tr key={item.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-semibold text-white tracking-wider">
                        {item.mpesaCode}
                      </td>
                      <td className="py-3.5 px-4 text-slate-200">{item.email}</td>
                      <td className="py-3.5 px-4 capitalize font-medium text-blue-300">
                        {item.plan}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-400 font-semibold">
                        KES {item.amountKES.toLocaleString('en-US')}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`capitalize font-medium ${
                            item.status === 'approved'
                              ? 'text-emerald-400'
                              : item.status === 'rejected'
                                ? 'text-rose-400'
                                : 'text-amber-400'
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {isPending ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleApprove(item)}
                              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-semibold text-white transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {isBusy ? 'Activating...' : 'Approve & Activate Pro'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleReject(item)}
                              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0B1120] border border-slate-700 hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-50 text-xs font-medium text-slate-300 transition-colors cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-500">Processed</span>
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
    </main>
  );
};
