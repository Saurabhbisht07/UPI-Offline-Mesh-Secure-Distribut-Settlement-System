import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api from '../utils/api';
import { ensureDeviceKeyForUser } from '../utils/webCrypto';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [keyStatus, setKeyStatus] = useState({ ready: false, fingerprint: null, error: null });

  const syncDeviceSigningKey = useCallback(async (loggedInUser) => {
    if (!loggedInUser) {
      setKeyStatus({ ready: false, fingerprint: null, error: null });
      return;
    }
    try {
      const { record, created } = await ensureDeviceKeyForUser(
        loggedInUser.vpa,
        loggedInUser.publicKeyFingerprint
      );
      if (created || !loggedInUser.hasPublicKey || loggedInUser.publicKeyFingerprint !== record.fingerprint) {
        const res = await api.put('/api/auth/public-key', {
          publicKey: record.publicKeySpkiBase64
        });
        if (res.data?.user) setUser(res.data.user);
      }
      setKeyStatus({ ready: true, fingerprint: record.fingerprint, error: null });
    } catch (err) {
      setKeyStatus({ ready: false, fingerprint: null, error: err.message });
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.get('/api/auth/me');
      setUser(res.data.user);
      return res.data.user;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get('/api/auth/me');
        setUser(res.data.user);
        await syncDeviceSigningKey(res.data.user);
      } catch {
        setUser(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [syncDeviceSigningKey]);

  const login = async (credentials) => {
    const res = await api.post('/api/auth/login', credentials);
    setUser(res.data.user);
    await syncDeviceSigningKey(res.data.user);
    return res.data.user;
  };

  const register = async (payload) => {
    const res = await api.post('/api/auth/register', payload);
    setUser(res.data.user);
    await syncDeviceSigningKey(res.data.user);
    return res.data.user;
  };

  const logout = async () => {
    await api.post('/api/auth/logout');
    setUser(null);
    setKeyStatus({ ready: false, fingerprint: null, error: null });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        keyStatus,
        syncDeviceSigningKey,
        refreshUser,
        login,
        register,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
