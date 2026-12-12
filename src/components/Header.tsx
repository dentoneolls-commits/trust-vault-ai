import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Download, LogOut, ShieldCheck, Smartphone, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { CURRENCIES } from '../lib/currency';
import { formatTrialRemaining } from '../lib/trialProtection';
import type { CurrencyCode } from '../types';

interface HeaderProps {
  currency: CurrencyCode;
  onCurrencyChange: (code: CurrencyCode) => void;
  onOpenUpgrade: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currency,
  onCurrencyChange,
  onOpenUpgrade,
}) => {
  const { isSignedIn, activeAccountEmail, profile, isAdmin, trialStatus, hasPaidAccess, signOut } =
    useAuth();
  const { canNativeInstall, isInstalled, isIOS, install } = usePWAInstall();
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const location = useLocation();

  const handleInstallClick = async () => {
    if (canNativeInstall) {
      const accepted = await install();
      if (!accepted) {
        setShowInstallGuide(true);
      }
      return;
    }
    setShowInstallGuide(true);
  };

  const navLinkClass = (path: string) =>
    `text-sm font-medium whitespace-nowrap shrink-0 transition-colors pb-0.5 border-b-2 ${
      location.pathname === path
        ? 'text-white border-blue-500'
        : 'text-slate-300 border-transparent hover:text-white hover:border-slate-600'
    }`;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#0B1120]/95 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand wordmark */}
          <Link
            to="/"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 font-display focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-md"
          >
            <ShieldCheck className="w-5 h-5 text-blue-500 shrink-0" />
            <span>SecurityFill</span>
          </Link>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Primary Navigation">
            <Link to="/" className={navLinkClass('/')}>
              Workspace
            </Link>
            <Link to="/pricing" className={navLinkClass('/pricing')}>
              Pricing
            </Link>
            {isAdmin && (
              <Link to="/admin" className={navLinkClass('/admin')}>
                Admin
              </Link>
            )}
          </nav>

          {/* Zone 3: Currency Converter, PWA Install, Account/Upgrade CTA */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <label htmlFor="global-currency-select" className="sr-only">
              Select display currency
            </label>
            <select
              id="global-currency-select"
              value={currency}
              onChange={(e) => onCurrencyChange(e.target.value as CurrencyCode)}
              className="h-9 px-2.5 rounded-lg bg-[#111827] border border-slate-700/80 text-xs font-mono text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer shrink-0"
              aria-label="Global currency converter"
            >
              {(Object.keys(CURRENCIES) as CurrencyCode[]).map((code) => (
                <option key={code} value={code}>
                  {CURRENCIES[code].label}
                </option>
              ))}
            </select>

            {!isInstalled && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-700 bg-[#111827] hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-blue-400" />
                <span className="hidden sm:inline">Install App</span>
              </button>
            )}

            {isSignedIn ? (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenUpgrade}
                  className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {hasPaidAccess && profile
                    ? `Plan: ${profile.plan.charAt(0).toUpperCase() + profile.plan.slice(1)}`
                    : trialStatus.isTrialActive
                      ? `24h Trial (${formatTrialRemaining(trialStatus.remainingMs)})`
                      : 'Upgrade Plan'}
                </button>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  title={`Sign out (${activeAccountEmail || 'Account'})`}
                  className="h-9 px-2.5 rounded-lg border border-slate-700/80 bg-[#111827] hover:bg-slate-800 text-slate-300 hover:text-white transition-colors inline-flex items-center gap-1.5 text-xs whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden lg:inline max-w-[140px] truncate">
                    {activeAccountEmail || 'Trial Session'}
                  </span>
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center justify-center h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
              >
                Sign Up
              </Link>
            )}
          </div>
        </div>

        {/* Mobile Secondary Nav Row */}
        <div className="md:hidden border-t border-slate-800/70 px-4 py-2 flex items-center gap-6 overflow-x-auto">
          <Link to="/" className={navLinkClass('/')}>
            Workspace
          </Link>
          <Link to="/pricing" className={navLinkClass('/pricing')}>
            Pricing
          </Link>
          {isAdmin && (
            <Link to="/admin" className={navLinkClass('/admin')}>
              Admin
            </Link>
          )}
        </div>
      </header>

      {/* PWA Install Guide Modal (iOS / Android / Desktop) */}
      {showInstallGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-xl bg-[#111827] border border-slate-800 p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-blue-400 shrink-0" />
                <h3 id="pwa-guide-title" className="text-lg font-semibold text-white">
                  Install SecurityFill
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed">
              Install SecurityFill as a standalone application for instant access and offline compliance template availability.
            </p>

            <div className="space-y-4 text-sm">
              <div className="p-3.5 rounded-lg bg-[#0B1120] border border-slate-800 space-y-1.5">
                <div className="font-semibold text-blue-400">
                  {isIOS ? 'iPhone & iPad (Safari — Recommended)' : 'iOS Safari'}
                </div>
                <ol className="list-decimal list-inside text-slate-300 space-y-1 text-xs leading-relaxed">
                  <li>Tap the Share button in the Safari toolbar.</li>
                  <li>Scroll down and select &ldquo;Add to Home Screen&rdquo;.</li>
                  <li>Tap &ldquo;Add&rdquo; in the top-right corner.</li>
                </ol>
              </div>

              <div className="p-3.5 rounded-lg bg-[#0B1120] border border-slate-800 space-y-1.5">
                <div className="font-semibold text-blue-400">Android &amp; Desktop (Chrome / Edge)</div>
                <ol className="list-decimal list-inside text-slate-300 space-y-1 text-xs leading-relaxed">
                  <li>Open the browser menu (three dots) or address bar install icon.</li>
                  <li>Select &ldquo;Install SecurityFill&rdquo; or &ldquo;Add to Home screen&rdquo;.</li>
                  <li>Confirm installation to launch in standalone mode.</li>
                </ol>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-sm font-medium text-white transition-colors cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
