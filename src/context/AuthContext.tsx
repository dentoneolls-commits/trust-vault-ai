import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  getBrowserFingerprint,
  getTrialStatus,
  normalizeEmail,
  sha256Hex,
} from '../lib/trialProtection';
import type { PaidPlanId, TrialStatus, UserProfile } from '../types';

const BOOTSTRAP_ADMIN_EMAIL = 'dentoneolls@gmail.com';

interface PayPalUnlockInput {
  orderId: string;
  captureId: string;
  plan: PaidPlanId;
  amountUSD: number;
  payerEmail: string;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  isAdmin: boolean;
  isGoogleUser: boolean;
  trialStatus: TrialStatus;
  hasPaidAccess: boolean;
  hasProAccess: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshUserVerification: () => Promise<boolean>;
  startFreeTrial: () => Promise<void>;
  unlockPaidPlanFromPayPal: (input: PayPalUnlockInput) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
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

  const ensureUserDocument = useCallback(async (firebaseUser: User) => {
    if (!firebaseUser.emailVerified) {
      return;
    }
    const userPath = `users/${firebaseUser.uid}`;
    const userRef = doc(db, 'users', firebaseUser.uid);
    try {
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        const newUserPayload = {
          uid: firebaseUser.uid,
          email: (firebaseUser.email || '').slice(0, 254),
          displayName: (firebaseUser.displayName || '').slice(0, 120),
          plan: 'free',
          subscription_status: 'inactive',
          isAdmin: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userRef, newUserPayload);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    }
  }, []);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      setUser(firebaseUser);

      if (!firebaseUser) {
        setProfile(null);
        setLoading(false);
        return;
      }

      if (firebaseUser.emailVerified) {
        try {
          await ensureUserDocument(firebaseUser);
        } catch {
          // Error logged by handleFirestoreError; keep UI functional
        }
      }

      const userPath = `users/${firebaseUser.uid}`;
      const userRef = doc(db, 'users', firebaseUser.uid);
      unsubProfile = onSnapshot(
        userRef,
        (snapshot) => {
          if (snapshot.exists()) {
            setProfile(snapshot.data() as UserProfile);
          } else {
            setProfile({
              uid: firebaseUser.uid,
              email: firebaseUser.email || '',
              displayName: firebaseUser.displayName || '',
              plan: 'free',
              subscription_status: 'inactive',
              isAdmin: false,
            });
          }
          setNowMs(Date.now());
          setLoading(false);
        },
        (error) => {
          setLoading(false);
          if (firebaseUser.emailVerified) {
            handleFirestoreError(error, OperationType.GET, userPath);
          }
        }
      );
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, [ensureUserDocument]);

  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const signInWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const signUpWithEmail = async (email: string, password: string) => {
    const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (credential.user && !credential.user.emailVerified) {
      await sendEmailVerification(credential.user);
    }
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshUserVerification = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    setUser({ ...refreshed } as User);
    if (refreshed.emailVerified) {
      await ensureUserDocument(refreshed);
      return true;
    }
    return false;
  };

  const isGoogleUser = Boolean(
    user?.emailVerified && user.providerData.some((p) => p.providerId === 'google.com')
  );

  const isAdmin =
    Boolean(user?.emailVerified && user.email === BOOTSTRAP_ADMIN_EMAIL) ||
    Boolean(user?.emailVerified && profile?.isAdmin === true);

  const trialStatus = useMemo(() => getTrialStatus(profile, nowMs), [profile, nowMs]);

  const hasPaidAccess = Boolean(
    profile?.subscription_status === 'active' &&
      profile.plan !== 'free'
  );

  const hasProAccess = Boolean(hasPaidAccess || trialStatus.isTrialActive || isAdmin);

  const startFreeTrial = async () => {
    if (!user) {
      throw new Error('Sign in with Google to start your 24-hour free trial.');
    }
    if (!user.emailVerified || !user.providerData.some((p) => p.providerId === 'google.com')) {
      throw new Error('Google Sign-In is required before starting a 24-hour free trial.');
    }
    if (profile?.trialStartedAt) {
      throw new Error('This account has already claimed its 24-hour free trial.');
    }

    const rawEmail = user.email || '';
    if (!rawEmail) {
      throw new Error('A verified Google email address is required.');
    }

    const normalizedEmail = normalizeEmail(rawEmail).slice(0, 254);
    const trialEmailHash = await sha256Hex(normalizedEmail);
    const { fingerprintHash, userAgentSummary } = await getBrowserFingerprint();

    // Pre-check immutable claim collections for clear user feedback
    const emailClaimRef = doc(db, 'trial_email_claims', trialEmailHash);
    const deviceClaimRef = doc(db, 'trial_device_claims', fingerprintHash);

    const [emailClaimSnap, deviceClaimSnap] = await Promise.all([
      getDoc(emailClaimRef),
      getDoc(deviceClaimRef),
    ]);

    if (emailClaimSnap.exists()) {
      throw new Error(
        'A 24-hour free trial has already been claimed using this email address (including + or dot variations).'
      );
    }
    if (deviceClaimSnap.exists()) {
      throw new Error(
        'A 24-hour free trial has already been claimed on this browser/device. Upgrade with PayPal to unlock full access.'
      );
    }

    const batch = writeBatch(db);
    batch.set(emailClaimRef, {
      uid: user.uid,
      claimHash: trialEmailHash,
      claimedAt: serverTimestamp(),
    });
    batch.set(deviceClaimRef, {
      uid: user.uid,
      claimHash: fingerprintHash,
      userAgentSummary,
      claimedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', user.uid), {
      trialStartedAt: serverTimestamp(),
      trialFingerprint: fingerprintHash,
      trialEmailHash,
      normalizedEmail,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      setNowMs(Date.now());
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
        throw new Error(
          'Unable to start trial: this normalized email or device has already claimed a 24-hour free trial.'
        );
      }
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  };

  const unlockPaidPlanFromPayPal = async ({
    orderId,
    captureId,
    plan,
    amountUSD,
    payerEmail,
  }: PayPalUnlockInput) => {
    if (!user || !user.emailVerified) {
      throw new Error('Verified sign-in is required to record your PayPal payment.');
    }

    const cleanOrderId = orderId.trim().slice(0, 128);
    const orderRef = doc(db, 'paypal_orders', cleanOrderId);
    const userRef = doc(db, 'users', user.uid);

    const batch = writeBatch(db);
    batch.set(orderRef, {
      userId: user.uid,
      email: (user.email || profile?.email || '').slice(0, 254),
      orderId: cleanOrderId,
      captureId: captureId.trim().slice(0, 128),
      plan,
      amountUSD,
      currency: 'USD',
      status: 'COMPLETED',
      payerEmail: payerEmail.slice(0, 254),
      createdAt: serverTimestamp(),
    });
    batch.update(userRef, {
      plan,
      subscription_status: 'active',
      lastPaymentOrderId: cleanOrderId,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `paypal_orders/${cleanOrderId}`);
    }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isAdmin,
        isGoogleUser,
        trialStatus,
        hasPaidAccess,
        hasProAccess,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resendVerificationEmail,
        refreshUserVerification,
        startFreeTrial,
        unlockPaidPlanFromPayPal,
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
