import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { OperationType, auth, db, googleProvider, handleFirestoreError } from '../firebase';

export interface KaraiSerUser {
  id: string;
  fullName: string;
  email: string;
  username: string;
  role: string;
  password: string;
  createdAt: string;
}

export interface AuthSession {
  userId: string;
  fullName: string;
  email: string;
  username: string;
  role: string;
  signedInAt: string;
  authProvider?: 'local' | 'google';
  photoUrl?: string;
}

export interface GoogleLoginResult {
  ok: boolean;
  cancelled?: boolean;
  error?: string;
}

interface AuthContextValue {
  session: AuthSession | null;
  authReady: boolean;
  rememberedEmail: string;
  login: (params: {
    identifier: string;
    password: string;
    rememberMe: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  loginWithGoogle: (rememberMe?: boolean) => Promise<GoogleLoginResult>;
  signup: (params: {
    fullName: string;
    email: string;
    role: string;
    password: string;
    rememberMe: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  requestPasswordReset: (identifier: string) => {
    ok: boolean;
    code?: string;
    email?: string;
    error?: string;
  };
  completePasswordReset: (params: {
    identifier: string;
    code: string;
    newPassword: string;
  }) => { ok: boolean; error?: string };
  logout: () => Promise<void>;
}

const USERS_KEY = 'karaiser_users_v1';
const SESSION_KEY = 'karaiser_session_v1';
const SESSION_TEMP_KEY = 'karaiser_session_temp_v1';
const REMEMBER_EMAIL_KEY = 'karaiser_remember_email_v1';

const DEFAULT_DEMO_USER: KaraiSerUser = {
  id: 'usr-demo-01',
  fullName: 'Arjun Subramanian',
  email: 'operator@karaiser.in',
  username: 'operator',
  role: 'Chennai Flood Operations Lead',
  password: 'karaiser2026',
  createdAt: '2026-12-01T00:00:00.000Z',
};

function loadUsers(): KaraiSerUser[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (!raw) {
      localStorage.setItem(USERS_KEY, JSON.stringify([DEFAULT_DEMO_USER]));
      return [DEFAULT_DEMO_USER];
    }
    const parsed = JSON.parse(raw) as KaraiSerUser[];
    if (!Array.isArray(parsed) || parsed.length === 0) return [DEFAULT_DEMO_USER];
    return parsed;
  } catch {
    return [DEFAULT_DEMO_USER];
  }
}

function loadSession(): AuthSession | null {
  try {
    const persistent = localStorage.getItem(SESSION_KEY);
    if (persistent) return JSON.parse(persistent) as AuthSession;
    const temp = sessionStorage.getItem(SESSION_TEMP_KEY);
    if (temp) return JSON.parse(temp) as AuthSession;
    return null;
  } catch {
    return null;
  }
}

async function syncGoogleUserProfile(fbUser: FirebaseUser): Promise<string> {
  const defaultRole = 'Chennai District Operations Officer';
  if (!fbUser.email || !fbUser.emailVerified) {
    return defaultRole;
  }

  const userPath = `users/${fbUser.uid}`;
  const userRef = doc(db, 'users', fbUser.uid);

  try {
    const snap = await getDoc(userRef);
    const cleanName = (fbUser.displayName?.trim() || fbUser.email.split('@')[0] || 'KaraiSer Operator').slice(0, 120);
    const cleanEmail = fbUser.email.trim().slice(0, 180);
    const cleanPhoto = fbUser.photoURL?.trim().slice(0, 512);

    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: fbUser.uid,
        fullName: cleanName,
        email: cleanEmail,
        role: defaultRole,
        ...(cleanPhoto ? { photoUrl: cleanPhoto } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return defaultRole;
    }

    const existingData = snap.data() as { role?: string };
    const resolvedRole = existingData.role?.trim() || defaultRole;
    await updateDoc(userRef, {
      fullName: cleanName,
      ...(cleanPhoto ? { photoUrl: cleanPhoto } : {}),
      updatedAt: serverTimestamp(),
    });
    return resolvedRole;
  } catch (error) {
    // Log structured Firestore error per security diagnostics; never block verified Google session
    try {
      handleFirestoreError(error, OperationType.WRITE, userPath);
    } catch {
      // Structured error logged in console
    }
    return defaultRole;
  }
}

function buildFirebaseSession(fbUser: FirebaseUser, role: string): AuthSession {
  const email = fbUser.email ?? '';
  const username = email.includes('@') ? email.split('@')[0] : fbUser.uid.slice(0, 10);
  return {
    userId: fbUser.uid,
    fullName: fbUser.displayName?.trim() || username || 'KaraiSer Operator',
    email,
    username,
    role,
    signedInAt: new Date().toISOString(),
    authProvider: 'google',
    photoUrl: fbUser.photoURL ?? undefined,
  };
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [users, setUsers] = useState<KaraiSerUser[]>(() => loadUsers());
  const [session, setSession] = useState<AuthSession | null>(() => loadSession());
  const [authReady, setAuthReady] = useState(false);
  const [rememberedEmail, setRememberedEmail] = useState<string>(() => {
    try {
      return localStorage.getItem(REMEMBER_EMAIL_KEY) ?? 'operator@karaiser.in';
    } catch {
      return 'operator@karaiser.in';
    }
  });
  const [pendingResetCodes, setPendingResetCodes] = useState<Record<string, string>>({});

  useEffect(() => {
    try {
      localStorage.setItem(USERS_KEY, JSON.stringify(users));
    } catch {
      // Ignore storage write issues
    }
  }, [users]);

  const persistSession = useCallback(
    (nextSession: AuthSession, rememberMe: boolean, email: string) => {
      setSession(nextSession);
      try {
        if (rememberMe) {
          localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
          if (email) {
            localStorage.setItem(REMEMBER_EMAIL_KEY, email);
            setRememberedEmail(email);
          }
          sessionStorage.removeItem(SESSION_TEMP_KEY);
        } else {
          sessionStorage.setItem(SESSION_TEMP_KEY, JSON.stringify(nextSession));
          localStorage.removeItem(SESSION_KEY);
        }
      } catch {
        // Ignore storage errors
      }
    },
    []
  );

  // Sync Firebase Auth state (for Google OAuth persistence across reloads)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        const role = await syncGoogleUserProfile(fbUser);
        const nextSession = buildFirebaseSession(fbUser, role);
        setSession(nextSession);
      } else {
        setSession((prev) => (prev?.authProvider === 'google' ? null : prev));
      }
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  const login = useCallback(
    async ({
      identifier,
      password,
      rememberMe,
    }: {
      identifier: string;
      password: string;
      rememberMe: boolean;
    }) => {
      await new Promise((r) => setTimeout(r, 340));
      const cleanId = identifier.trim().toLowerCase();
      if (!cleanId || !password) {
        return { ok: false, error: 'Please enter both your email/username and password.' };
      }

      const matched = users.find(
        (u) => u.email.toLowerCase() === cleanId || u.username.toLowerCase() === cleanId
      );
      if (!matched || matched.password !== password) {
        return {
          ok: false,
          error: 'Invalid credentials. Check your email/username and password or use the demo account.',
        };
      }

      const nextSession: AuthSession = {
        userId: matched.id,
        fullName: matched.fullName,
        email: matched.email,
        username: matched.username,
        role: matched.role,
        signedInAt: new Date().toISOString(),
        authProvider: 'local',
      };
      persistSession(nextSession, rememberMe, matched.email);
      return { ok: true };
    },
    [users, persistSession]
  );

  const loginWithGoogle = useCallback(
    async (rememberMe = true): Promise<GoogleLoginResult> => {
      try {
        await setPersistence(
          auth,
          rememberMe ? browserLocalPersistence : browserSessionPersistence
        );
        const credential = await signInWithPopup(auth, googleProvider);
        const fbUser = credential.user;
        const role = await syncGoogleUserProfile(fbUser);
        const nextSession = buildFirebaseSession(fbUser, role);
        persistSession(nextSession, rememberMe, nextSession.email);
        return { ok: true };
      } catch (err: unknown) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';

        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          return {
            ok: false,
            cancelled: true,
            error: 'Google sign-in was cancelled before completion.',
          };
        }
        if (code === 'auth/popup-blocked') {
          return {
            ok: false,
            error: 'Sign-in pop-up was blocked by your browser. Please allow pop-ups and try again.',
          };
        }
        if (code === 'auth/unauthorized-domain') {
          const domain = window.location.hostname;
          return {
            ok: false,
            error: `Add "${domain}" in Firebase Console > Authentication > Settings > Authorized domains, then try Google sign-in again.`,
          };
        }
        if (code === 'auth/operation-not-allowed') {
          return {
            ok: false,
            error:
              'Google Sign-In is not enabled in the configured Firebase project yet.',
          };
        }
        if (code === 'auth/network-request-failed') {
          return {
            ok: false,
            error: 'Network connection error while contacting Google Authentication.',
          };
        }

        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to complete Google sign-in right now.';
        return { ok: false, error: message };
      }
    },
    [persistSession]
  );

  const signup = useCallback(
    async ({
      fullName,
      email,
      role,
      password,
      rememberMe,
    }: {
      fullName: string;
      email: string;
      role: string;
      password: string;
      rememberMe: boolean;
    }) => {
      await new Promise((r) => setTimeout(r, 380));
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = fullName.trim();

      if (!cleanName || !cleanEmail || password.length < 6) {
        return {
          ok: false,
          error: 'Provide your name, a valid email, and a password of at least 6 characters.',
        };
      }

      if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
        return { ok: false, error: 'An account with this email already exists. Please sign in.' };
      }

      const username = cleanEmail.split('@')[0] || cleanName.toLowerCase().replace(/\s+/g, '');
      const newUser: KaraiSerUser = {
        id: `usr-${Date.now().toString(36)}`,
        fullName: cleanName,
        email: cleanEmail,
        username,
        role: role.trim() || 'Disaster Response Coordinator',
        password,
        createdAt: new Date().toISOString(),
      };

      setUsers((prev) => [...prev, newUser]);
      const nextSession: AuthSession = {
        userId: newUser.id,
        fullName: newUser.fullName,
        email: newUser.email,
        username: newUser.username,
        role: newUser.role,
        signedInAt: new Date().toISOString(),
        authProvider: 'local',
      };
      persistSession(nextSession, rememberMe, newUser.email);
      return { ok: true };
    },
    [users, persistSession]
  );

  const requestPasswordReset = useCallback(
    (identifier: string) => {
      const cleanId = identifier.trim().toLowerCase();
      const matched = users.find(
        (u) => u.email.toLowerCase() === cleanId || u.username.toLowerCase() === cleanId
      );
      if (!matched) {
        return {
          ok: false,
          error: 'No registered KaraiSer operator matches that email or username.',
        };
      }
      const code = `KS-${Math.floor(1000 + Math.random() * 9000)}`;
      setPendingResetCodes((prev) => ({ ...prev, [matched.email.toLowerCase()]: code }));
      return { ok: true, code, email: matched.email };
    },
    [users]
  );

  const completePasswordReset = useCallback(
    ({
      identifier,
      code,
      newPassword,
    }: {
      identifier: string;
      code: string;
      newPassword: string;
    }) => {
      const cleanId = identifier.trim().toLowerCase();
      const matched = users.find(
        (u) => u.email.toLowerCase() === cleanId || u.username.toLowerCase() === cleanId
      );
      if (!matched) {
        return { ok: false, error: 'Account not found.' };
      }
      const expected = pendingResetCodes[matched.email.toLowerCase()];
      if (!expected || expected !== code.trim().toUpperCase()) {
        return { ok: false, error: 'Invalid or expired reset verification code.' };
      }
      if (newPassword.length < 6) {
        return { ok: false, error: 'New password must be at least 6 characters.' };
      }

      setUsers((prev) =>
        prev.map((u) => (u.id === matched.id ? { ...u, password: newPassword } : u))
      );
      setPendingResetCodes((prev) => {
        const next = { ...prev };
        delete next[matched.email.toLowerCase()];
        return next;
      });
      return { ok: true };
    },
    [users, pendingResetCodes]
  );

  const logout = useCallback(async () => {
    setSession(null);
    try {
      localStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(SESSION_TEMP_KEY);
    } catch {
      // Ignore storage errors
    }
    if (auth.currentUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore signOut cleanup errors
      }
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        authReady,
        rememberedEmail,
        login,
        loginWithGoogle,
        signup,
        requestPasswordReset,
        completePasswordReset,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
