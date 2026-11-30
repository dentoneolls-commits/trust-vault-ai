import React from 'react';
import { calculateKESAmount, CURRENCIES, formatCurrencyAmount, PLANS } from '../lib/currency';
import type { CurrencyCode, PaidPlanId } from '../types';

interface PricingPageProps {
  currency: CurrencyCode;
  onCurrencyChange: (code: CurrencyCode) => void;
  onSelectPlan: (plan: PaidPlanId) => void;
}

export const PricingPage: React.FC<PricingPageProps> = ({
  currency,
  onCurrencyChange,
  onSelectPlan,
}) => {
  const planOrder: PaidPlanId[] = ['starter', 'growth', 'enterprise'];

  return (
    <main className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12 space-y-12">
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-slate-800/80">
        <div className="space-y-3 max-w-2xl">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
            Enterprise Compliance Licensing
          </h1>
          <p className="text-base text-slate-300 leading-relaxed">
            Transparent monthly pricing with live global currency conversion and instant M-Pesa Pochi La Biashara settlement (1 USD = 129 KES).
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

      {/* Tier Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
        {planOrder.map((pid) => {
          const plan = PLANS[pid];
          const isFeatured = pid === 'growth';
          const convertedPrice = formatCurrencyAmount(plan.monthlyUSD, currency);
          const kesAmount = calculateKESAmount(pid);

          return (
            <div
              key={pid}
              className={`rounded-xl p-6 flex flex-col justify-between gap-6 border ${
                isFeatured
                  ? 'bg-[#131F36] border-blue-500/70'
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
                    USD ${plan.monthlyUSD.toLocaleString('en-US')} &middot; KES {kesAmount.toLocaleString('en-US')}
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
                onClick={() => onSelectPlan(pid)}
                className={`w-full h-10 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  isFeatured
                    ? 'bg-blue-600 hover:bg-blue-500 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                }`}
              >
                Upgrade to {plan.name}
              </button>
            </div>
          );
        })}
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
                <td className="py-3.5 px-6 font-medium text-white">M-Pesa Settlement (KES)</td>
                <td className="py-3.5 px-6 font-mono tabular-nums">KES {calculateKESAmount('starter').toLocaleString('en-US')}</td>
                <td className="py-3.5 px-6 font-mono tabular-nums">KES {calculateKESAmount('growth').toLocaleString('en-US')}</td>
                <td className="py-3.5 px-6 font-mono tabular-nums">KES {calculateKESAmount('enterprise').toLocaleString('en-US')}</td>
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
