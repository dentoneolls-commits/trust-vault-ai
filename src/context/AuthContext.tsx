import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isMissingTableError, supabase } from '../lib/supabase';
import {
  getBrowserFingerprint,
  getTrialStatus,
  normalizeEmail,
  sha256Hex,
} from '../lib/trialProtection';
import type { PaidPlanId, PlanId, SubscriptionStatus, TrialStatus, UserProfile } from '../types';

const BOOTSTRAP_ADMIN_EMAIL = 'dentoneolls@gmail.com';
const FALLBACK_SESSION_KEY = 'securityfill_trial_session';
const FALLBACK_LOCK_KEY = 'securityfill_trial_lock';
const PAID_SESSION_KEY = 'securityfill_paid_session';
const ENTERED_EMAIL_KEY = 'securityfill_entered_email';

interface FallbackTrialSession {
  uid: string;
  email: string;
  normalizedEmail: string;
  trialStartedAt: string;
  trialFingerprint: string;
  trialEmailHash: string;
}

interface FallbackTrialLock {
  trialStartedAt: string;
  normalizedEmail: string;
  trialFingerprint: string;
}

interface DirectPaidSession {
  uid: string;
  email: string;
  plan: PaidPlanId;
  orderId: string;
  updatedAt: string;
}

interface PayPalUnlockInput {
  orderId: string;
  captureId: string;
  plan: PaidPlanId;
  amountUSD: number;
  payerEmail: string;
}

interface SignUpResult {
  enteredImmediately: boolean;
  viaFallback: boolean;
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  loading: boolean;
  isSignedIn: boolean;
  activeAccountEmail: string | null;
  isAdmin: boolean;
  trialStatus: TrialStatus;
  hasPaidAccess: boolean;
  hasProAccess: boolean;
  signUpOrContinueWithEmail: (email: string, password: string) => Promise<SignUpResult>;
  startFreeTrial: () => Promise<void>;
  unlockPaidPlanFromPayPal: (input: PayPalUnlockInput) => Promise<void>;
  getAccessToken: () => Promise<string | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeStoredJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function removeStoredKey(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function buildFallbackProfileFromUser(supaUser: User): UserProfile {
  const meta = (supaUser.user_metadata || {}) as Record<string, unknown>;
  const rawPlan = typeof meta.plan === 'string' ? meta.plan : 'free';
  const plan: PlanId =
    rawPlan === 'starter' || rawPlan === 'growth' || rawPlan === 'enterprise' ? rawPlan : 'free';
  const rawSub = typeof meta.subscription_status === 'string' ? meta.subscription_status : 'inactive';
  const subscription_status: SubscriptionStatus =
    rawSub === 'active' || rawSub === 'cancelled' ? rawSub : 'inactive';

  let savedEmail = '';
  try {
    savedEmail = window.localStorage.getItem(ENTERED_EMAIL_KEY) || '';
  } catch {
    savedEmail = '';
  }

  const effectiveEmail =
    supaUser.email ||
    (typeof meta.entered_email === 'string' ? meta.entered_email : '') ||
    savedEmail;

  const trialStartedAt =
    typeof meta.trial_started_at === 'string' && meta.trial_started_at
      ? meta.trial_started_at
      : supaUser.created_at || null;

  return {
    uid: supaUser.id,
    email: effectiveEmail,
    displayName:
      typeof meta.full_name === 'string'
        ? meta.full_name
        : typeof meta.name === 'string'
          ? meta.name
          : '',
    plan,
    subscription_status,
    isAdmin: effectiveEmail === BOOTSTRAP_ADMIN_EMAIL || meta.is_admin === true,
    trialStartedAt,
    trialFingerprint:
      typeof meta.trial_fingerprint === 'string' ? meta.trial_fingerprint : undefined,
    trialEmailHash:
      typeof meta.trial_email_hash === 'string' ? meta.trial_email_hash : undefined,
    normalizedEmail:
      typeof meta.normalized_email === 'string'
        ? meta.normalized_email
        : effectiveEmail
          ? normalizeEmail(effectiveEmail)
          : undefined,
    lastPaymentOrderId:
      typeof meta.last_payment_order_id === 'string' ? meta.last_payment_order_id : undefined,
    createdAt: supaUser.created_at || null,
  };
}

function buildProfileFromLocalState(
  localTrial: FallbackTrialSession | null,
  directPaid: DirectPaidSession | null
): UserProfile | null {
  if (!localTrial && !directPaid) return null;
  return {
    uid: localTrial?.uid || directPaid?.uid || 'guest-paid',
    email: localTrial?.email || directPaid?.email || '',
    displayName: (localTrial?.email || directPaid?.email || 'Pro User').split('@')[0],
    plan: directPaid ? directPaid.plan : 'free',
    subscription_status: directPaid ? 'active' : 'inactive',
    isAdmin: false,
    trialStartedAt: localTrial?.trialStartedAt || null,
    trialFingerprint: localTrial?.trialFingerprint,
    trialEmailHash: localTrial?.trialEmailHash,
    normalizedEmail: localTrial?.normalizedEmail,
    lastPaymentOrderId: directPaid?.orderId,
    createdAt: localTrial?.trialStartedAt || directPaid?.updatedAt || null,
    updatedAt: directPaid?.updatedAt,
  };
}

function isRateLimitOrPendingConfirmationError(message: string, status?: number): boolean {
  const lower = message.toLowerCase();
  return (
    status === 429 ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('email rate limit') ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('email not confirmed') ||
    lower.includes('confirmation') ||
    lower.includes('sending recovery email') ||
    lower.includes('error sending confirmation')
  );
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [fallbackTrial, setFallbackTrial] = useState<FallbackTrialSession | null>(() =>
    readStoredJson<FallbackTrialSession>(FALLBACK_SESSION_KEY)
  );
  const [directPaid, setDirectPaid] = useState<DirectPaidSession | null>(() =>
    readStoredJson<DirectPaidSession>(PAID_SESSION_KEY)
  );
  const [profile, setProfile] = useState<UserProfile | null>(() => {
    const storedTrial = readStoredJson<FallbackTrialSession>(FALLBACK_SESSION_KEY);
    const storedPaid = readStoredJson<DirectPaidSession>(PAID_SESSION_KEY);
    return buildProfileFromLocalState(storedTrial, storedPaid);
  });
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Refresh countdown clock every 30s while a 24-hour trial is active
  useEffect(() => {
    if (!profile?.trialStartedAt) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => window.clearInterval(timer);
  }, [profile?.trialStartedAt]);

  const syncProfileFromSupabase = useCallback(
    async (supaUser: User, paidOverride?: DirectPaidSession | null): Promise<UserProfile> => {
      const fallback = buildFallbackProfileFromUser(supaUser);
      const effectivePaid = paidOverride ?? readStoredJson<DirectPaidSession>(PAID_SESSION_KEY);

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
          if (effectivePaid) {
            return {
              ...fallback,
              plan: effectivePaid.plan,
              subscription_status: 'active',
              lastPaymentOrderId: effectivePaid.orderId,
            };
          }
          return fallback;
        }

        if (existingRow) {
          const row = existingRow as Record<string, unknown>;
          const rowPlan = typeof row.plan === 'string' ? row.plan : fallback.plan;
          const plan: PlanId = effectivePaid
            ? effectivePaid.plan
            : rowPlan === 'starter' || rowPlan === 'growth' || rowPlan === 'enterprise'
              ? rowPlan
              : fallback.plan;
          const rowSub =
            typeof row.subscription_status === 'string'
              ? row.subscription_status
              : fallback.subscription_status;
          const subscription_status: SubscriptionStatus = effectivePaid
            ? 'active'
            : rowSub === 'active' || rowSub === 'cancelled'
              ? rowSub
              : fallback.subscription_status;

          const rowEmail = (typeof row.email === 'string' && row.email) || fallback.email;

          return {
            uid: supaUser.id,
            email: rowEmail,
            displayName:
              (typeof row.display_name === 'string' && row.display_name) || fallback.displayName,
            plan,
            subscription_status,
            isAdmin:
              rowEmail === BOOTSTRAP_ADMIN_EMAIL ||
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
              effectivePaid?.orderId ||
              (typeof row.last_payment_order_id === 'string' && row.last_payment_order_id) ||
              fallback.lastPaymentOrderId,
            createdAt:
              (typeof row.created_at === 'string' && row.created_at) || fallback.createdAt,
            updatedAt: typeof row.updated_at === 'string' ? row.updated_at : undefined,
          };
        }

        const rawEmail = fallback.email || '';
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
            plan: effectivePaid ? effectivePaid.plan : fallback.plan,
            subscription_status: effectivePaid ? 'active' : fallback.subscription_status,
            is_admin: rawEmail === BOOTSTRAP_ADMIN_EMAIL,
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
          plan: effectivePaid ? effectivePaid.plan : fallback.plan,
          subscription_status: effectivePaid ? 'active' : fallback.subscription_status,
          lastPaymentOrderId: effectivePaid?.orderId || fallback.lastPaymentOrderId,
          trialStartedAt,
          normalizedEmail: normalizedEmail || fallback.normalizedEmail,
          trialEmailHash: trialEmailHash || fallback.trialEmailHash,
          trialFingerprint: fingerprintHash || fallback.trialFingerprint,
        };
      } catch {
        return fallback;
      }
    },
    []
  );

  useEffect(() => {
    let mounted = true;

    async function hydrate(nextSession: Session | null) {
      if (!mounted) return;
      setSession(nextSession);
      const nextUser = nextSession?.user ?? null;
      setUser(nextUser);

      const storedPaid = readStoredJson<DirectPaidSession>(PAID_SESSION_KEY);
      if (mounted) setDirectPaid(storedPaid);

      if (!nextUser) {
        const storedLocal = readStoredJson<FallbackTrialSession>(FALLBACK_SESSION_KEY);
        setFallbackTrial(storedLocal);
        setProfile(buildProfileFromLocalState(storedLocal, storedPaid));
        setNowMs(Date.now());
        setLoading(false);
        return;
      }

      removeStoredKey(FALLBACK_SESSION_KEY);
      setFallbackTrial(null);
      const immediateProfile = buildFallbackProfileFromUser(nextUser);
      setProfile(
        storedPaid
          ? {
              ...immediateProfile,
              plan: storedPaid.plan,
              subscription_status: 'active',
              lastPaymentOrderId: storedPaid.orderId,
            }
          : immediateProfile
      );
      setNowMs(Date.now());
      setLoading(false);

      const synced = await syncProfileFromSupabase(nextUser, storedPaid);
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

  const activateGracefulTrialFallback = useCallback(
    async (
      cleanEmail: string,
      normalizedEmail: string,
      trialEmailHash: string,
      fingerprintHash: string,
      userAgentSummary: string,
      requestedStartedAt: string
    ): Promise<SignUpResult> => {
      try {
        window.localStorage.setItem(ENTERED_EMAIL_KEY, cleanEmail);
      } catch {
        // Ignore storage errors
      }

      const existingLock = readStoredJson<FallbackTrialLock>(FALLBACK_LOCK_KEY);
      const effectiveStartedAt = existingLock?.trialStartedAt || requestedStartedAt;

      if (!existingLock) {
        writeStoredJson(FALLBACK_LOCK_KEY, {
          trialStartedAt: effectiveStartedAt,
          normalizedEmail,
          trialFingerprint: fingerprintHash,
        });
      }

      try {
        const { data: anonData, error: anonErr } = await supabase.auth.signInAnonymously({
          options: {
            data: {
              entered_email: cleanEmail,
              plan: 'free',
              subscription_status: 'inactive',
              trial_started_at: effectiveStartedAt,
              normalized_email: normalizedEmail,
              trial_email_hash: trialEmailHash,
              trial_fingerprint: fingerprintHash,
            },
          },
        });

        if (!anonErr && anonData.user && anonData.session) {
          await recordAntiAbuseClaims(
            anonData.user.id,
            trialEmailHash,
            fingerprintHash,
            userAgentSummary
          );
          const synced = await syncProfileFromSupabase(anonData.user, directPaid);
          setSession(anonData.session);
          setUser(anonData.user);
          setFallbackTrial(null);
          removeStoredKey(FALLBACK_SESSION_KEY);
          setProfile({
            ...synced,
            email: synced.email || cleanEmail,
            trialStartedAt: effectiveStartedAt,
          });
          setNowMs(Date.now());
          return { enteredImmediately: true, viaFallback: true };
        }
      } catch {
        // Anonymous auth disabled; use local browser trial session
      }

      const localTrial: FallbackTrialSession = {
        uid: `trial-${trialEmailHash.slice(0, 16)}`,
        email: cleanEmail,
        normalizedEmail,
        trialStartedAt: effectiveStartedAt,
        trialFingerprint: fingerprintHash,
        trialEmailHash,
      };
      writeStoredJson(FALLBACK_SESSION_KEY, localTrial);
      setFallbackTrial(localTrial);
      setProfile(buildProfileFromLocalState(localTrial, directPaid));
      setNowMs(Date.now());
      return { enteredImmediately: true, viaFallback: true };
    },
    [directPaid, recordAntiAbuseClaims, syncProfileFromSupabase]
  );

  // Single unified sign-up / access option: creates trial account or seamlessly signs in existing user
  const signUpOrContinueWithEmail = async (
    email: string,
    password: string
  ): Promise<SignUpResult> => {
    const cleanEmail = email.trim();
    const normalizedEmail = normalizeEmail(cleanEmail).slice(0, 254);
    const trialEmailHash = await sha256Hex(normalizedEmail);
    const { fingerprintHash, userAgentSummary } = await getBrowserFingerprint();

    // First try password sign-in silently if they already signed up before (no confirmation emails or rate limits)
    try {
      const { data: existingLogin, error: loginErr } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (!loginErr && existingLogin.user && existingLogin.session) {
        removeStoredKey(FALLBACK_SESSION_KEY);
        setFallbackTrial(null);
        try {
          window.localStorage.setItem(ENTERED_EMAIL_KEY, cleanEmail);
        } catch {
          // Ignore
        }
        const synced = await syncProfileFromSupabase(existingLogin.user, directPaid);
        setProfile(synced);
        setNowMs(Date.now());
        return { enteredImmediately: true, viaFallback: false };
      }

      if (loginErr && isRateLimitOrPendingConfirmationError(loginErr.message)) {
        return await activateGracefulTrialFallback(
          cleanEmail,
          normalizedEmail,
          trialEmailHash,
          fingerprintHash,
          userAgentSummary,
          new Date().toISOString()
        );
      }
    } catch {
      // Continue to signup flow
    }

    await checkAntiAbuseClaims(normalizedEmail, trialEmailHash, fingerprintHash);

    const existingLock = readStoredJson<FallbackTrialLock>(FALLBACK_LOCK_KEY);
    const trialStartedAt = existingLock?.trialStartedAt || new Date().toISOString();

    try {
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
        const errStatus = (error as { status?: number }).status;
        if (isRateLimitOrPendingConfirmationError(error.message, errStatus)) {
          return await activateGracefulTrialFallback(
            cleanEmail,
            normalizedEmail,
            trialEmailHash,
            fingerprintHash,
            userAgentSummary,
            trialStartedAt
          );
        }
        if (error.message.toLowerCase().includes('already registered')) {
          throw new Error('Incorrect password for this existing email address.');
        }
        throw new Error(error.message);
      }

      if (data.user && data.session) {
        await recordAntiAbuseClaims(data.user.id, trialEmailHash, fingerprintHash, userAgentSummary);
        const synced = await syncProfileFromSupabase(data.user, directPaid);
        setProfile(synced);
        setNowMs(Date.now());
        return { enteredImmediately: true, viaFallback: false };
      }

      return await activateGracefulTrialFallback(
        cleanEmail,
        normalizedEmail,
        trialEmailHash,
        fingerprintHash,
        userAgentSummary,
        trialStartedAt
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (isRateLimitOrPendingConfirmationError(msg)) {
        return await activateGracefulTrialFallback(
          cleanEmail,
          normalizedEmail,
          trialEmailHash,
          fingerprintHash,
          userAgentSummary,
          trialStartedAt
        );
      }
      throw err;
    }
  };

  const startFreeTrial = async () => {
    if (!user && !fallbackTrial) {
      throw new Error('Enter your email and password to start your 24-hour free trial.');
    }

    if (!user && fallbackTrial) {
      setProfile(buildProfileFromLocalState(fallbackTrial, directPaid));
      setNowMs(Date.now());
      return;
    }

    const activeUser = user!;
    const rawEmail = activeUser.email || profile?.email || '';
    const normalizedEmail = rawEmail ? normalizeEmail(rawEmail).slice(0, 254) : '';
    const trialEmailHash = normalizedEmail ? await sha256Hex(normalizedEmail) : '';
    const { fingerprintHash, userAgentSummary } = await getBrowserFingerprint();

    if (normalizedEmail && trialEmailHash) {
      await checkAntiAbuseClaims(normalizedEmail, trialEmailHash, fingerprintHash, activeUser.id);
    }

    const trialStartedAt =
      (typeof profile?.trialStartedAt === 'string' && profile.trialStartedAt) ||
      activeUser.created_at ||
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
      // Best effort
    }

    if (trialEmailHash) {
      await recordAntiAbuseClaims(activeUser.id, trialEmailHash, fingerprintHash, userAgentSummary);
    }

    try {
      await supabase.from('profiles').upsert(
        {
          id: activeUser.id,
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
      // Missing table resilience
    }

    setProfile((prev) => ({
      ...(prev || buildFallbackProfileFromUser(activeUser)),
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
    const cleanOrderId = orderId.trim().slice(0, 128);
    const cleanCaptureId = captureId.trim().slice(0, 128);
    const nowIso = new Date().toISOString();

    const paidRecord: DirectPaidSession = {
      uid: user?.id || fallbackTrial?.uid || `paypal-${cleanOrderId.slice(0, 12)}`,
      email: (user?.email || profile?.email || payerEmail || '').slice(0, 254),
      plan,
      orderId: cleanOrderId,
      updatedAt: nowIso,
    };
    writeStoredJson(PAID_SESSION_KEY, paidRecord);
    setDirectPaid(paidRecord);

    if (user) {
      try {
        await supabase.auth.updateUser({
          data: {
            plan,
            subscription_status: 'active',
            last_payment_order_id: cleanOrderId,
          },
        });
      } catch {
        // Ignore metadata failure
      }

      try {
        await supabase.from('paypal_orders').upsert(
          {
            id: cleanOrderId,
            user_id: user.id,
            email: paidRecord.email,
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
            email: paidRecord.email,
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
    }

    setProfile((prev) => ({
      ...(prev ||
        buildProfileFromLocalState(fallbackTrial, paidRecord) || {
          uid: paidRecord.uid,
          email: paidRecord.email,
          plan,
          subscription_status: 'active',
          isAdmin: false,
        }),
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
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore network errors on signOut
    }
    removeStoredKey(FALLBACK_SESSION_KEY);
    removeStoredKey(PAID_SESSION_KEY);
    setSession(null);
    setUser(null);
    setFallbackTrial(null);
    setDirectPaid(null);
    setProfile(null);
  };

  const isSignedIn = Boolean(user || fallbackTrial || directPaid);
  const activeAccountEmail =
    user?.email || profile?.email || fallbackTrial?.email || directPaid?.email || null;

  const isAdmin =
    Boolean(activeAccountEmail === BOOTSTRAP_ADMIN_EMAIL && user) ||
    Boolean(profile?.isAdmin === true && user);

  const trialStatus = useMemo(() => getTrialStatus(profile, nowMs), [profile, nowMs]);

  const hasPaidAccess = Boolean(
    directPaid || (profile?.subscription_status === 'active' && profile.plan !== 'free')
  );

  const hasProAccess = Boolean(hasPaidAccess || trialStatus.isTrialActive || isAdmin);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        loading,
        isSignedIn,
        activeAccountEmail,
        isAdmin,
        trialStatus,
        hasPaidAccess,
        hasProAccess,
        signUpOrContinueWithEmail,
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
