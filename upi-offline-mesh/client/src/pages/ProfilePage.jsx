import React, { useState } from 'react';
import { UserCheck, KeyRound, Lock, RefreshCw, CheckCircle2 } from 'lucide-react';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { generateAndStoreDeviceKey } from '../utils/webCrypto';

export default function ProfilePage() {
  const { user, setUser, keyStatus, syncDeviceSigningKey } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState({ type: '', text: '' });
  const [keyMsg, setKeyMsg] = useState({ type: '', text: '' });
  const [busyPin, setBusyPin] = useState(false);
  const [busyKey, setBusyKey] = useState(false);

  const handlePinUpdate = async (e) => {
    e.preventDefault();
    setPinMsg({ type: '', text: '' });
    if (!/^\d{4}$/.test(newPin)) {
      setPinMsg({ type: 'error', text: 'App PIN must be exactly 4 digits.' });
      return;
    }
    setBusyPin(true);
    try {
      const res = await api.put('/api/auth/pin', { currentPassword, newPin });
      setPinMsg({ type: 'ok', text: res.data.message || 'PIN updated.' });
      setCurrentPassword('');
      setNewPin('');
    } catch (err) {
      setPinMsg({ type: 'error', text: err.response?.data?.error || err.message });
    } finally {
      setBusyPin(false);
    }
  };

  const handleRotateKey = async () => {
    if (!user) return;
    setKeyMsg({ type: '', text: '' });
    setBusyKey(true);
    try {
      const record = await generateAndStoreDeviceKey(user.vpa);
      const res = await api.put('/api/auth/public-key', {
        publicKey: record.publicKeySpkiBase64
      });
      if (res.data?.user) setUser(res.data.user);
      await syncDeviceSigningKey(res.data?.user || user);
      setKeyMsg({
        type: 'ok',
        text: `Rotated local ECDSA-P256 keypair (${record.fingerprint.slice(0, 16)}...) and synced public key.`
      });
    } catch (err) {
      setKeyMsg({ type: 'error', text: err.response?.data?.error || err.message });
    } finally {
      setBusyKey(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-emerald-500/15 pb-3">
          <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-2">
            <UserCheck className="w-4 h-4" />
            Account &amp; VPA Identity
          </h2>
          <span className="px-2.5 py-0.5 rounded text-[11px] font-mono bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 uppercase">
            ROLE: {user?.role || 'user'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-mono">
          <div className="bg-[#050a07] border border-emerald-500/15 rounded-xl p-3.5">
            <div className="text-slate-500">FULL NAME</div>
            <div className="text-sm font-semibold text-slate-100 mt-1 font-sans">{user?.name}</div>
          </div>
          <div className="bg-[#050a07] border border-emerald-500/15 rounded-xl p-3.5">
            <div className="text-slate-500">VPA ADDRESS</div>
            <div className="text-sm font-semibold text-emerald-300 mt-1">{user?.vpa}</div>
          </div>
          <div className="bg-[#050a07] border border-emerald-500/15 rounded-xl p-3.5">
            <div className="text-slate-500">EMAIL</div>
            <div className="text-slate-200 mt-1">{user?.email}</div>
          </div>
          <div className="bg-[#050a07] border border-emerald-500/15 rounded-xl p-3.5">
            <div className="text-slate-500">AVAILABLE BALANCE</div>
            <div className="text-sm font-bold text-emerald-400 mt-1">
              ₹{parseFloat(user?.balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-2">
                <KeyRound className="w-4 h-4" />
                Device Signing Key
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded text-[11px] font-mono border ${
                  keyStatus.ready
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-400'
                    : 'bg-amber-500/10 border-amber-500/35 text-amber-400'
                }`}
              >
                {keyStatus.ready ? 'ACTIVE' : 'NEEDS SYNC'}
              </span>
            </div>

            <div className="bg-[#050a07] border border-emerald-500/15 rounded-xl p-3.5 space-y-2 text-xs font-mono">
              <div>
                <div className="text-slate-500">ALGORITHM</div>
                <div className="text-slate-200">ECDSA P-256 (SHA-256) • IndexedDB Keystore</div>
              </div>
              <div>
                <div className="text-slate-500">PUBLIC KEY FINGERPRINT</div>
                <div className="text-emerald-300 break-all">
                  {user?.publicKeyFingerprint || keyStatus.fingerprint || 'Not registered yet'}
                </div>
              </div>
              {user?.publicKeyUpdatedAt && (
                <div>
                  <div className="text-slate-500">LAST SYNCED</div>
                  <div className="text-slate-300">
                    {new Date(user.publicKeyUpdatedAt).toLocaleString()}
                  </div>
                </div>
              )}
            </div>

            {keyMsg.text && (
              <div
                className={`p-3 rounded-xl text-xs border ${
                  keyMsg.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                }`}
              >
                {keyMsg.text}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={busyKey}
            onClick={handleRotateKey}
            className="w-full py-2.5 px-4 rounded-xl bg-[#050a07] hover:bg-[#0e1a13] border border-emerald-500/30 text-xs font-mono font-semibold text-emerald-300 flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyKey ? 'animate-spin' : ''}`} />
            ROTATE &amp; RE-SYNC DEVICE KEY
          </button>
        </div>

        <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-6 space-y-4">
          <h3 className="text-xs font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-2">
            <Lock className="w-4 h-4" />
            Update 4-Digit App PIN
          </h3>

          <p className="text-xs text-slate-400">
            Stored with bcrypt separately from your login password. Never reuse your real bank UPI PIN.
          </p>

          {pinMsg.text && (
            <div
              className={`p-3 rounded-xl text-xs border flex items-center gap-2 ${
                pinMsg.type === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}
            >
              {pinMsg.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
              <span>{pinMsg.text}</span>
            </div>
          )}

          <form onSubmit={handlePinUpdate} className="space-y-3 text-sm">
            <input
              type="password"
              placeholder="Current Account Password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full bg-[#050a07] border border-emerald-500/20 focus:border-emerald-400 focus:outline-none rounded-xl px-3.5 py-2.5"
              required
            />
            <input
              type="password"
              maxLength={4}
              placeholder="New 4-Digit App PIN"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              className="w-full bg-[#050a07] border border-emerald-500/20 focus:border-emerald-400 focus:outline-none rounded-xl px-3.5 py-2.5 font-mono"
              required
            />
            <button
              type="submit"
              disabled={busyPin}
              className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold py-2.5 rounded-xl text-xs font-mono transition-colors"
            >
              {busyPin ? 'UPDATING...' : 'SAVE NEW PIN'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
