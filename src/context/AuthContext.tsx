import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, testConnection } from '../lib/firebase';
import {
  ensureUserProfileDoc,
  logActivitySafe,
  updateOwnUserProfileDoc,
  type FirestoreUserRecord,
} from '../lib/firestoreService';
import {
  canAccessAdminArea,
  mapFirebaseAuthError,
  normalizeEmail,
  normalizePhone,
  type UserRole,
} from '../lib/authValidation';

export interface ServerAuthVerification {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  isAdmin: boolean;
  authSource: 'custom_claim' | 'admin_emails' | 'customer';
}

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  userRecord: FirestoreUserRecord | null;
  serverAuth: ServerAuthVerification | null;
  isAuthenticated: boolean;
  isEmailVerified: boolean;
  isAdmin: boolean;
  authBusy: boolean;
  authError: string | null;
  clearAuthError: () => void;
  getIdTokenHeader: () => Promise<Record<string, string>>;
  registerWithEmail: (params: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string; role?: UserRole }>;
  loginWithEmail: (params: {
    email: string;
    password: string;
    rememberSession: boolean;
  }) => Promise<{ ok: boolean; error?: string; role?: UserRole }>;
  loginWithGoogle: (rememberSession?: boolean) => Promise<{ ok: boolean; error?: string; role?: UserRole }>;
  sendPasswordReset: (email: string) => Promise<{ ok: boolean; error?: string }>;
  resendVerificationEmail: () => Promise<{ ok: boolean; error?: string }>;
  refreshAuthUser: () => Promise<{ verified: boolean; isAdmin: boolean }>;
  updateAccountProfile: (params: {
    fullName: string;
    phone: string;
    profileImage?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchServerAuthMe(user: User): Promise<ServerAuthVerification | null> {
  try {
    const token = await user.getIdToken();
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: ServerAuthVerification };
    return data.user ?? null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userRecord, setUserRecord] = useState<FirestoreUserRecord | null>(null);
  const [serverAuth, setServerAuth] = useState<ServerAuthVerification | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const hydrateUser = useCallback(async (user: User | null): Promise<{ record: FirestoreUserRecord | null; server: ServerAuthVerification | null }> => {
    if (!user) {
      setFirebaseUser(null);
      setUserRecord(null);
      setServerAuth(null);
      return { record: null, server: null };
    }

    setFirebaseUser(user);
    const [server, record] = await Promise.all([
      fetchServerAuthMe(user),
      ensureUserProfileDoc({
        uid: user.uid,
        fullName: user.displayName || (user.email ? user.email.split('@')[0] : 'GRUHABUDDY Member'),
        email: user.email || '',
        phone: user.phoneNumber || '',
        profileImage: user.photoURL && user.photoURL.startsWith('https://') ? user.photoURL : '',
        emailVerified: user.emailVerified,
      }).catch((err) => {
        console.warn('Profile hydration warning:', err);
        return null;
      }),
    ]);

    setServerAuth(server);
    setUserRecord(record);
    return { record, server };
  }, []);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      try {
        await hydrateUser(user);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [hydrateUser]);

  const getIdTokenHeader = useCallback(async (): Promise<Record<string, string>> => {
    const current = auth.currentUser;
    if (!current) return {};
    const token = await current.getIdToken();
    return { Authorization: `Bearer ${token}` };
  }, []);

  const registerWithEmail = useCallback(
    async (params: { fullName: string; email: string; phone: string; password: string }) => {
      setAuthBusy(true);
      setAuthError(null);
      try {
        await setPersistence(auth, browserLocalPersistence);
        const cred = await createUserWithEmailAndPassword(
          auth,
          normalizeEmail(params.email),
          params.password
        );
        await updateProfile(cred.user, {
          displayName: params.fullName.trim(),
        });
        await ensureUserProfileDoc({
          uid: cred.user.uid,
          fullName: params.fullName.trim(),
          email: normalizeEmail(params.email),
          phone: normalizePhone(params.phone),
          profileImage: '',
          emailVerified: cred.user.emailVerified,
        });
        try {
          await sendEmailVerification(cred.user);
        } catch (verifyErr) {
          console.warn('Verification email could not be sent:', verifyErr);
        }
        const { record, server } = await hydrateUser(cred.user);
        const effectiveRole: UserRole =
          server?.isAdmin || (record?.role === 'ADMIN' && cred.user.emailVerified) ? 'ADMIN' : 'CUSTOMER';
        return { ok: true, role: effectiveRole };
      } catch (err) {
        const message = mapFirebaseAuthError(err);
        setAuthError(message);
        return { ok: false, error: message };
      } finally {
        setAuthBusy(false);
      }
    },
    [hydrateUser]
  );

  const loginWithEmail = useCallback(
    async (params: { email: string; password: string; rememberSession: boolean }) => {
      setAuthBusy(true);
      setAuthError(null);
      try {
        await setPersistence(
          auth,
          params.rememberSession ? browserLocalPersistence : browserSessionPersistence
        );
        const cred = await signInWithEmailAndPassword(
          auth,
          normalizeEmail(params.email),
          params.password
        );
        const { record, server } = await hydrateUser(cred.user);
        if (record?.accountStatus === 'SUSPENDED') {
          await signOut(auth);
          setUserRecord(null);
          setServerAuth(null);
          const msg = 'Your account is currently suspended. Please contact a GRUHABUDDY administrator.';
          setAuthError(msg);
          return { ok: false, error: msg };
        }
        if (cred.user.emailVerified) {
          void logActivitySafe({
            actorUid: cred.user.uid,
            actorEmail: cred.user.email || '',
            action: 'user_signed_in',
            targetType: 'auth',
            targetId: cred.user.uid,
            summary: 'Signed in via email and password',
          });
        }
        const isResolvedAdmin = Boolean(
          cred.user.emailVerified && (server?.isAdmin || record?.role === 'ADMIN')
        );
        return { ok: true, role: (isResolvedAdmin ? 'ADMIN' : 'CUSTOMER') as UserRole };
      } catch (err) {
        const message = mapFirebaseAuthError(err);
        setAuthError(message);
        return { ok: false, error: message };
      } finally {
        setAuthBusy(false);
      }
    },
    [hydrateUser]
  );

  const loginWithGoogle = useCallback(
    async (rememberSession = true) => {
      setAuthBusy(true);
      setAuthError(null);
      try {
        await setPersistence(
          auth,
          rememberSession ? browserLocalPersistence : browserSessionPersistence
        );
        const cred = await signInWithPopup(auth, googleProvider);
        const { record, server } = await hydrateUser(cred.user);
        if (record?.accountStatus === 'SUSPENDED') {
          await signOut(auth);
          setUserRecord(null);
          setServerAuth(null);
          const msg = 'Your account is currently suspended. Please contact a GRUHABUDDY administrator.';
          setAuthError(msg);
          return { ok: false, error: msg };
        }
        if (cred.user.emailVerified) {
          void logActivitySafe({
            actorUid: cred.user.uid,
            actorEmail: cred.user.email || '',
            action: 'user_signed_in_google',
            targetType: 'auth',
            targetId: cred.user.uid,
            summary: 'Signed in via Google',
          });
        }
        const isResolvedAdmin = Boolean(
          cred.user.emailVerified && (server?.isAdmin || record?.role === 'ADMIN')
        );
        return { ok: true, role: (isResolvedAdmin ? 'ADMIN' : 'CUSTOMER') as UserRole };
      } catch (err) {
        const message = mapFirebaseAuthError(err);
        setAuthError(message);
        return { ok: false, error: message };
      } finally {
        setAuthBusy(false);
      }
    },
    [hydrateUser]
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, normalizeEmail(email));
      return { ok: true };
    } catch (err) {
      const message = mapFirebaseAuthError(err);
      setAuthError(message);
      return { ok: false, error: message };
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return { ok: false, error: 'You are not signed in.' };
    try {
      await sendEmailVerification(current);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapFirebaseAuthError(err) };
    }
  }, []);

  const refreshAuthUser = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return { verified: false, isAdmin: false };
    await current.reload();
    await current.getIdToken(true);
    const { record, server } = await hydrateUser(auth.currentUser);
    const verified = Boolean(auth.currentUser?.emailVerified);
    const admin = Boolean(verified && (server?.isAdmin || record?.role === 'ADMIN'));
    return { verified, isAdmin: admin };
  }, [hydrateUser]);

  const updateAccountProfile = useCallback(
    async (params: { fullName: string; phone: string; profileImage?: string }) => {
      const current = auth.currentUser;
      if (!current) return { ok: false, error: 'Please sign in first.' };
      try {
        await updateProfile(current, { displayName: params.fullName.trim() });
        await updateOwnUserProfileDoc({
          uid: current.uid,
          fullName: params.fullName,
          phone: params.phone,
          profileImage: params.profileImage,
          emailVerified: current.emailVerified,
        });
        await hydrateUser(current);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err) };
      }
    },
    [hydrateUser]
  );

  const logout = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signOut(auth);
      setFirebaseUser(null);
      setUserRecord(null);
      setServerAuth(null);
      setAuthError(null);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const isEmailVerified = Boolean(firebaseUser?.emailVerified);
  const resolvedRole: UserRole =
    isEmailVerified && (serverAuth?.isAdmin || userRecord?.role === 'ADMIN') ? 'ADMIN' : 'CUSTOMER';
  const isAdmin = canAccessAdminArea({
    role: resolvedRole,
    emailVerified: isEmailVerified,
    accountStatus: userRecord?.accountStatus ?? 'ACTIVE',
  });

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
        userRecord,
        serverAuth,
        isAuthenticated: Boolean(firebaseUser),
        isEmailVerified,
        isAdmin,
        authBusy,
        authError,
        clearAuthError,
        getIdTokenHeader,
        registerWithEmail,
        loginWithEmail,
        loginWithGoogle,
        sendPasswordReset,
        resendVerificationEmail,
        refreshAuthUser,
        updateAccountProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
