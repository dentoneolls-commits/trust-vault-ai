import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isMissingTableError, supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from '../lib/supabase';
import {
  getBrowserFingerprint,
  getTrialStatus,
  normalizeEmail,
  sha256Hex,
} from '../lib/trialProtection';
import type { PaidPlanId, PlanId, SubscriptionStatus, TrialStatus, UserProfile } from '../types';

const BOOTSTRAP_ADMIN_EMAIL = 'dentoneolls@gmail.com';

interface PayPalUnlockInput {
  orderId: string;
  captureId: string;
  plan: PaidPlanId;
  amountUSD: number;
  payerEmail: string;
}

interface SignUpResult {
  needsEmailConfirmation: boolean;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  loading: boolean;
  isAdmin: boolean;
  googleProviderEnabled: boolean;
  trialStatus: TrialStatus;
  hasPaidAccess: boolean;
  hasProAccess: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<SignUpResult>;
  resendVerificationEmail: (email: string) => Promise<void>;
  startFreeTrial: () => Promise<void>;
  unlockPaidPlanFromPayPal: (input: PayPalUnlockInput) => Promise<void>;
  getAccessToken: () => Promise<string | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function buildFallbackProfile(supaUser: User): UserProfile {
  const meta = (supaUser.user_metadata || {}) as Record<string, unknown>;
  const rawPlan = typeof meta.plan === 'string' ? meta.plan : 'free';
  const plan: PlanId =
    rawPlan === 'starter' || rawPlan === 'growth' || rawPlan === 'enterprise' ? rawPlan : 'free';
  const rawSub = typeof meta.subscription_status === 'string' ? meta.subscription_status : 'inactive';
  const subscription_status: SubscriptionStatus =
    rawSub === 'active' || rawSub === 'cancelled' ? rawSub : 'inactive';

  const trialStartedAt =
    typeof meta.trial_started_at === 'string' && meta.trial_started_at
      ? meta.trial_started_at
      : supaUser.created_at || null;

  return {
    uid: supaUser.id,
    email: supaUser.email || '',
    displayName:
      typeof meta.full_name === 'string'
        ? meta.full_name
        : typeof meta.name === 'string'
          ? meta.name
          : '',
    plan,
    subscription_status,
    isAdmin: supaUser.email === BOOTSTRAP_ADMIN_EMAIL || meta.is_admin === true,
    trialStartedAt,
    trialFingerprint:
      typeof meta.trial_fingerprint === 'string' ? meta.trial_fingerprint : undefined,
    trialEmailHash:
      typeof meta.trial_email_hash === 'string' ? meta.trial_email_hash : undefined,
    normalizedEmail:
      typeof meta.normalized_email === 'string'
        ? meta.normalized_email
        : supaUser.email
          ? normalizeEmail(supaUser.email)
          : undefined,
    lastPaymentOrderId:
      typeof meta.last_payment_order_id === 'string' ? meta.last_payment_order_id : undefined,
    createdAt: supaUser.created_at || null,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [googleProviderEnabled, setGoogleProviderEnabled] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Check Supabase public auth settings quietly so we know if Google OAuth is enabled
  useEffect(() => {
    let cancelled = false;
    fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_ANON_KEY },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { external?: { google?: boolean } } | null) => {
        if (!cancelled && data?.external && typeof data.external.google === 'boolean') {
          setGoogleProviderEnabled(data.external.google);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  // Refresh countdown clock every 30s while a 24-hour trial is active
  useEffect(() => {
    if (!profile?.trialStartedAt) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(timer);
  }, [profile?.trialStartedAt]);

  const syncProfileFromSupabase = useCallback(async (supaUser: User): Promise<UserProfile> => {
    const fallback = buildFallbackProfile(supaUser);

    try {
      const { data: existingRow, error: selectErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', supaUser.id)
        .maybeSingle();

      if (selectErr) {
        if (!isMissingTableError(selectErr)) {
          console.warn('Supabase profiles lookup warning:', selectErr.message);
        }
        return fallback;
      }

      if (existingRow) {
        const row = existingRow as Record<string, unknown>;
        const rowPlan = typeof row.plan === 'string' ? row.plan : fallback.plan;
        const plan: PlanId =
          rowPlan === 'starter' || rowPlan === 'growth' || rowPlan === 'enterprise'
            ? rowPlan
            : fallback.plan;
        const rowSub =
          typeof row.subscription_status === 'string'
            ? row.subscription_status
            : fallback.subscription_status;
        const subscription_status: SubscriptionStatus =
          rowSub === 'active' || rowSub === 'cancelled' ? rowSub : fallback.subscription_status;

        return {
          uid: supaUser.id,
          email: (typeof row.email === 'string' && row.email) || fallback.email,
          displayName:
            (typeof row.display_name === 'string' && row.display_name) || fallback.displayName,
          plan,
          subscription_status,
          isAdmin:
            supaUser.email === BOOTSTRAP_ADMIN_EMAIL ||
            row.is_admin === true ||
            fallback.isAdmin,
          trialStartedAt:
            (typeof row.trial_started_at === 'string' && row.trial_started_at) ||
            fallback.trialStartedAt,
          trialFingerprint:
            (typeof row.trial_fingerprint === 'string' && row.trial_fingerprint) ||
            fallback.trialFingerprint,
          trialEmailHash:
            (typeof row.trial_email_hash === 'string' && row.trial_email_hash) ||
            fallback.trialEmailHash,
          normalizedEmail:
            (typeof row.normalized_email === 'string' && row.normalized_email) ||
            fallback.normalizedEmail,
          lastPaymentOrderId:
            (typeof row.last_payment_order_id === 'string' && row.last_payment_order_id) ||
            fallback.lastPaymentOrderId,
          createdAt:
            (typeof row.created_at === 'string' && row.created_at) || fallback.createdAt,
          updatedAt:
            typeof row.updated_at === 'string' ? row.updated_at : undefined,
        };
      }

      // Row missing in profiles table: safely attempt to insert initial profile
      const rawEmail = supaUser.email || '';
      const normalizedEmail = rawEmail ? normalizeEmail(rawEmail).slice(0, 254) : '';
      const trialEmailHash = normalizedEmail ? await sha256Hex(normalizedEmail) : undefined;
      const { fingerprintHash } = await getBrowserFingerprint().catch(() => ({
        fingerprintHash: undefined,
      }));
      const trialStartedAt =
        typeof fallback.trialStartedAt === 'string'
          ? fallback.trialStartedAt
          : supaUser.created_at || new Date().toISOString();

      const { error: upsertErr } = await supabase.from('profiles').upsert(
        {
          id: supaUser.id,
          email: rawEmail.slice(0, 254),
          display_name: (fallback.displayName || '').slice(0, 120),
          plan: fallback.plan,
          subscription_status: fallback.subscription_status,
          is_admin: supaUser.email === BOOTSTRAP_ADMIN_EMAIL,
          trial_started_at: trialStartedAt,
          normalized_email: normalizedEmail || null,
          trial_email_hash: trialEmailHash || null,
          trial_fingerprint: fingerprintHash || null,
        },
        { onConflict: 'id' }
      );

      if (upsertErr && !isMissingTableError(upsertErr)) {
        console.warn('Supabase profiles upsert warning:', upsertErr.message);
      }

      return {
        ...fallback,
        trialStartedAt,
        normalizedEmail: normalizedEmail || fallback.normalizedEmail,
        trialEmailHash: trialEmailHash || fallback.trialEmailHash,
        trialFingerprint: fingerprintHash || fallback.trialFingerprint,
      };
    } catch {
      return fallback;
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    async function hydrate(nextSession: Session | null) {
      if (!mounted) return;
      setSession(nextSession);
      const nextUser = nextSession?.user ?? null;
      setUser(nextUser);

      if (!nextUser) {
        setProfile(null);
        setLoading(false);
        return;
      }

      const immediateProfile = buildFallbackProfile(nextUser);
      setProfile(immediateProfile);
      setNowMs(Date.now());
      setLoading(false);

      const synced = await syncProfileFromSupabase(nextUser);
      if (mounted) {
        setProfile(synced);
        setNowMs(Date.now());
      }
    }

    supabase.auth
      .getSession()
      .then(({ data }) => hydrate(data.session))
      .catch(() => {
        if (mounted) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      void hydrate(nextSession);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [syncProfileFromSupabase]);

  const checkAntiAbuseClaims = useCallback(
    async (
      normalizedEmail: string,
      trialEmailHash: string,
      fingerprintHash: string,
      currentUid?: string
    ) => {
      try {
        const { data: emailClaim, error: emailErr } = await supabase
          .from('trial_email_claims')
          .select('uid')
          .eq('claim_hash', trialEmailHash)
          .maybeSingle();

        if (!emailErr && emailClaim && (!currentUid || emailClaim.uid !== currentUid)) {
          throw new Error(
            'A 24-hour free trial has already been claimed using this email address (including + or dot variations).'
          );
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('already been claimed')) {
          throw err;
        }
      }

      try {
        const { data: deviceClaim, error: deviceErr } = await supabase
          .from('trial_device_claims')
          .select('uid')
          .eq('claim_hash', fingerprintHash)
          .maybeSingle();

        if (!deviceErr && deviceClaim && (!currentUid || deviceClaim.uid !== currentUid)) {
          throw new Error(
            'A 24-hour free trial has already been claimed on this browser/device. Upgrade with PayPal to unlock full access.'
          );
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('already been claimed')) {
          throw err;
        }
      }

      try {
        const { data: existingProfile, error: profErr } = await supabase
          .from('profiles')
          .select('id, normalized_email, trial_fingerprint')
          .or(`trial_email_hash.eq.${trialEmailHash},trial_fingerprint.eq.${fingerprintHash}`)
          .limit(1)
          .maybeSingle();

        if (!profErr && existingProfile && (!currentUid || existingProfile.id !== currentUid)) {
          if (existingProfile.normalized_email === normalizedEmail) {
            throw new Error(
              'A 24-hour free trial has already been claimed using this email address (including + or dot variations).'
            );
          }
          throw new Error(
            'A 24-hour free trial has already been claimed on this device. Upgrade with PayPal to continue.'
          );
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('already been claimed')) {
          throw err;
        }
      }
    },
    []
  );

  const recordAntiAbuseClaims = useCallback(
    async (
      uid: string,
      trialEmailHash: string,
      fingerprintHash: string,
      userAgentSummary: string
    ) => {
      try {
        await supabase.from('trial_email_claims').upsert(
          { uid, claim_hash: trialEmailHash, claimed_at: new Date().toISOString() },
          { onConflict: 'claim_hash' }
        );
      } catch {
        // Table may not exist yet; ignore cleanly
      }
      try {
        await supabase.from('trial_device_claims').upsert(
          {
            uid,
            claim_hash: fingerprintHash,
            user_agent_summary: userAgentSummary,
            claimed_at: new Date().toISOString(),
          },
          { onConflict: 'claim_hash' }
        );
      } catch {
        // Table may not exist yet; ignore cleanly
      }
    },
    []
  );

  const signInWithGoogle = async () => {
    if (!googleProviderEnabled) {
      throw new Error(
        'Google Sign-In is currently unavailable. Please use Email & Password below to start your 24-hour free trial immediately.'
      );
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });

    if (error) {
      const msg = error.message || '';
      if (msg.toLowerCase().includes('unsupported provider') || msg.toLowerCase().includes('not enabled')) {
        setGoogleProviderEnabled(false);
        throw new Error(
          'Google Sign-In is currently unavailable. Please use Email & Password below to start your 24-hour free trial immediately.'
        );
      }
      throw new Error(msg || 'Google sign-in failed.');
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    const cleanEmail = email.trim();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error) {
      throw new Error(error.message);
    }
    if (data.user) {
      const synced = await syncProfileFromSupabase(data.user);
      setProfile(synced);
      setNowMs(Date.now());
    }
  };

  const signUpWithEmail = async (email: string, password: string): Promise<SignUpResult> => {
    const cleanEmail = email.trim();
    const normalizedEmail = normalizeEmail(cleanEmail).slice(0, 254);
    const trialEmailHash = await sha256Hex(normalizedEmail);
    const { fingerprintHash, userAgentSummary } = await getBrowserFingerprint();

    await checkAntiAbuseClaims(normalizedEmail, trialEmailHash, fingerprintHash);

    const trialStartedAt = new Date().toISOString();
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: {
          plan: 'free',
          subscription_status: 'inactive',
          trial_started_at: trialStartedAt,
          normalized_email: normalizedEmail,
          trial_email_hash: trialEmailHash,
          trial_fingerprint: fingerprintHash,
        },
      },
    });

    if (error) {
      throw new Error(error.message);
    }

    if (data.user && data.session) {
      await recordAntiAbuseClaims(data.user.id, trialEmailHash, fingerprintHash, userAgentSummary);
      const synced = await syncProfileFromSupabase(data.user);
      setProfile(synced);
      setNowMs(Date.now());
      return { needsEmailConfirmation: false };
    }

    return { needsEmailConfirmation: true };
  };

  const resendVerificationEmail = async (email: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail) return;
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: cleanEmail,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) {
      throw new Error(error.message);
    }
  };

  const startFreeTrial = async () => {
    if (!user) {
      throw new Error('Create a free account or sign in to start your 24-hour free trial.');
    }

    const rawEmail = user.email || '';
    const normalizedEmail = rawEmail ? normalizeEmail(rawEmail).slice(0, 254) : '';
    const trialEmailHash = normalizedEmail ? await sha256Hex(normalizedEmail) : '';
    const { fingerprintHash, userAgentSummary } = await getBrowserFingerprint();

    if (normalizedEmail && trialEmailHash) {
      await checkAntiAbuseClaims(normalizedEmail, trialEmailHash, fingerprintHash, user.id);
    }

    const trialStartedAt =
      (typeof profile?.trialStartedAt === 'string' && profile.trialStartedAt) ||
      user.created_at ||
      new Date().toISOString();

    try {
      await supabase.auth.updateUser({
        data: {
          trial_started_at: trialStartedAt,
          normalized_email: normalizedEmail,
          trial_email_hash: trialEmailHash,
          trial_fingerprint: fingerprintHash,
        },
      });
    } catch {
      // Auth metadata update best-effort
    }

    if (trialEmailHash) {
      await recordAntiAbuseClaims(user.id, trialEmailHash, fingerprintHash, userAgentSummary);
    }

    try {
      await supabase.from('profiles').upsert(
        {
          id: user.id,
          email: rawEmail.slice(0, 254),
          plan: profile?.plan || 'free',
          subscription_status: profile?.subscription_status || 'inactive',
          trial_started_at: trialStartedAt,
          normalized_email: normalizedEmail || null,
          trial_email_hash: trialEmailHash || null,
          trial_fingerprint: fingerprintHash,
        },
        { onConflict: 'id' }
      );
    } catch {
      // Safe fallback when profiles table does not exist yet
    }

    setProfile((prev) => ({
      ...(prev || buildFallbackProfile(user)),
      trialStartedAt,
      normalizedEmail: normalizedEmail || prev?.normalizedEmail,
      trialEmailHash: trialEmailHash || prev?.trialEmailHash,
      trialFingerprint: fingerprintHash,
    }));
    setNowMs(Date.now());
  };

  const unlockPaidPlanFromPayPal = async ({
    orderId,
    captureId,
    plan,
    amountUSD,
    payerEmail,
  }: PayPalUnlockInput) => {
    if (!user) {
      throw new Error('Sign in is required to record your PayPal payment.');
    }

    const cleanOrderId = orderId.trim().slice(0, 128);
    const cleanCaptureId = captureId.trim().slice(0, 128);
    const nowIso = new Date().toISOString();

    // Persist active plan directly in Supabase Auth user metadata (always available)
    const { error: authUpdateErr } = await supabase.auth.updateUser({
      data: {
        plan,
        subscription_status: 'active',
        last_payment_order_id: cleanOrderId,
      },
    });
    if (authUpdateErr) {
      console.warn('Supabase auth metadata update warning:', authUpdateErr.message);
    }

    // Safely sync to Supabase profiles & paypal_orders tables when present
    try {
      await supabase.from('paypal_orders').upsert(
        {
          id: cleanOrderId,
          user_id: user.id,
          email: (user.email || profile?.email || '').slice(0, 254),
          order_id: cleanOrderId,
          capture_id: cleanCaptureId,
          plan,
          amount_usd: amountUSD,
          currency: 'USD',
          status: 'COMPLETED',
          payer_email: payerEmail.slice(0, 254),
          created_at: nowIso,
        },
        { onConflict: 'id' }
      );
    } catch {
      // Missing paypal_orders table should never block paid unlock
    }

    try {
      await supabase.from('profiles').upsert(
        {
          id: user.id,
          email: (user.email || profile?.email || '').slice(0, 254),
          plan,
          subscription_status: 'active',
          last_payment_order_id: cleanOrderId,
          updated_at: nowIso,
        },
        { onConflict: 'id' }
      );
    } catch {
      // Missing profiles table should never block paid unlock
    }

    setProfile((prev) => ({
      ...(prev || buildFallbackProfile(user)),
      plan,
      subscription_status: 'active',
      lastPaymentOrderId: cleanOrderId,
      updatedAt: nowIso,
    }));
  };

  const getAccessToken = async (): Promise<string | null> => {
    if (session?.access_token) return session.access_token;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
  };

  const isAdmin =
    Boolean(user?.email === BOOTSTRAP_ADMIN_EMAIL) || Boolean(profile?.isAdmin === true);

  const trialStatus = useMemo(() => getTrialStatus(profile, nowMs), [profile, nowMs]);

  const hasPaidAccess = Boolean(
    profile?.subscription_status === 'active' && profile.plan !== 'free'
  );

  const hasProAccess = Boolean(hasPaidAccess || trialStatus.isTrialActive || isAdmin);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        isAdmin,
        googleProviderEnabled,
        trialStatus,
        hasPaidAccess,
        hasProAccess,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resendVerificationEmail,
        startFreeTrial,
        unlockPaidPlanFromPayPal,
        getAccessToken,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
