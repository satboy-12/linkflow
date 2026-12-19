import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
} from 'firebase/auth';
import { api, User } from '../lib/api';
import { firebaseAuth, isFirebaseClientConfigured } from '../lib/firebase';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, fullName: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = async () => {
    try {
      const res = await api.auth.me();
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isFirebaseClientConfigured() && firebaseAuth) {
      const unsub = onAuthStateChanged(firebaseAuth, (fbUser) => {
        if (fbUser) {
          setUser({
            id: fbUser.uid,
            email: fbUser.email || '',
            fullName: fbUser.displayName || fbUser.email || 'User',
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          });
        } else {
          setUser(null);
        }
        setLoading(false);
      });
      return () => unsub();
    }
    refreshUser();
  }, []);

  const login = async (email: string, password: string) => {
    if (isFirebaseClientConfigured() && firebaseAuth) {
      const cred = await signInWithEmailAndPassword(firebaseAuth, email, password);
      setUser({
        id: cred.user.uid,
        email: cred.user.email || email,
        fullName: cred.user.displayName || email,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      });
      return;
    }
    const res = await api.auth.login(email, password);
    setUser(res.user);
  };

  const register = async (email: string, password: string, fullName: string) => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    if (isFirebaseClientConfigured() && firebaseAuth) {
      const cred = await createUserWithEmailAndPassword(firebaseAuth, email, password);
      await updateProfile(cred.user, { displayName: fullName });
      setUser({
        id: cred.user.uid,
        email: cred.user.email || email,
        fullName,
        timezone: tz,
      });
      return;
    }
    const res = await api.auth.register(email, password, fullName, tz);
    setUser(res.user);
  };

  const logout = async () => {
    if (isFirebaseClientConfigured() && firebaseAuth) {
      await signOut(firebaseAuth);
      setUser(null);
      return;
    }
    await api.auth.logout();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
