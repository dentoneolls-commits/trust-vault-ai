import { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { UpgradeModal } from './components/UpgradeModal';
import { AuthProvider } from './context/AuthContext';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { AdminPage } from './pages/AdminPage';
import { LoginPage } from './pages/LoginPage';
import { PricingPage } from './pages/PricingPage';
import { WorkspacePage } from './pages/WorkspacePage';
import type { CurrencyCode, PaidPlanId } from './types';

function AppShell() {
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradePlan, setUpgradePlan] = useState<PaidPlanId>('growth');
  const isOnline = useOnlineStatus();

  const openUpgradeWithPlan = (plan: PaidPlanId = 'growth') => {
    setUpgradePlan(plan);
    setUpgradeOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col">
      <Header
        currency={currency}
        onCurrencyChange={setCurrency}
        onOpenUpgrade={() => openUpgradeWithPlan('growth')}
      />

      <div className="flex-1">
        <Routes>
          <Route path="/" element={<WorkspacePage onOpenUpgrade={openUpgradeWithPlan} />} />
          <Route
            path="/pricing"
            element={
              <PricingPage
                currency={currency}
                onCurrencyChange={setCurrency}
                onSelectPlan={(plan) => openUpgradeWithPlan(plan)}
              />
            }
          />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>

      <footer className="border-t border-slate-800/80 py-6 px-4 sm:px-6 text-xs text-slate-500">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>
            &copy; {new Date().getFullYear()} SecurityFill &middot; Enterprise Security Questionnaire &amp; Vendor Compliance
          </span>
          <div className="flex flex-wrap items-center gap-5">
            <a
              href="https://securityfill.com"
              target="_blank"
              rel="noreferrer"
              className="hover:text-slate-300 transition-colors"
            >
              securityfill.com
            </a>
            <a
              href="mailto:support@securityfill.com"
              className="hover:text-slate-300 transition-colors"
            >
              support@securityfill.com
            </a>
            <a href="/sitemap.xml" className="hover:text-slate-300 transition-colors">
              Sitemap
            </a>
            <a href="/robots.txt" className="hover:text-slate-300 transition-colors">
              Robots
            </a>
          </div>
        </div>
      </footer>

      <UpgradeModal
        isOpen={upgradeOpen}
        initialPlan={upgradePlan}
        currency={currency}
        onClose={() => setUpgradeOpen(false)}
      />

      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 px-3.5 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold shadow-lg">
          Offline Mode &mdash; Cached workspace shell active
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <BrowserRouter>
          <AppShell />
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
  );
}
