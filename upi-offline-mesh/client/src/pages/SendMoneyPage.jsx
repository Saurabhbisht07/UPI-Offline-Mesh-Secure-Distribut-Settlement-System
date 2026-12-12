import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Check,
  ChevronRight,
  Lock,
  UserCheck,
  Radio,
  Clock
} from 'lucide-react';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useMeshSocket } from '../context/MeshSocketContext';
import { signAndEncryptPayment } from '../utils/webCrypto';

const STEPS = ['Recipient', 'Amount & Mesh', 'Approve & Sign', 'Receipt'];

export default function SendMoneyPage() {
  const { user, keyStatus } = useAuth();
  const { recipients, refreshAll } = useMeshSocket();
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [receiverVpa, setReceiverVpa] = useState('');
  const [verifiedRecipient, setVerifiedRecipient] = useState(null);
  const [amount, setAmount] = useState('');
  const [ttl, setTtl] = useState(5);
  const [startDevice, setStartDevice] = useState('phone-sender');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);

  const verifyRecipientAndAdvance = async (e) => {
    e.preventDefault();
    setError('');
    const candidate = receiverVpa.trim().toLowerCase();
    if (!candidate) {
      setError('Please enter a registered recipient VPA.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.get(`/api/users/recipients?vpa=${encodeURIComponent(candidate)}`);
      setVerifiedRecipient(res.data.recipient);
      setReceiverVpa(res.data.recipient.vpa);
      setStep(1);
    } catch (err) {
      setError(err.response?.data?.error || 'Could not verify recipient VPA.');
    } finally {
      setLoading(false);
    }
  };

  const validateAmountAndAdvance = (e) => {
    e.preventDefault();
    setError('');
    const num = parseFloat(amount);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter a valid positive amount.');
      return;
    }
    setStep(2);
  };

  const handleSignAndInject = async (e) => {
    e.preventDefault();
    setError('');
    if (!/^\d{4}$/.test(pin)) {
      setError('Enter your 4-digit PIN.');
      return;
    }
    if (!keyStatus.ready) {
      setError('Browser signing key is not ready yet. Sync it in Profile first.');
      return;
    }
    setLoading(true);
    try {
      const keyRes = await api.get('/api/server-key');
      const { paymentId, ciphertext } = await signAndEncryptPayment({
        senderVpa: user.vpa,
        receiverVpa: verifiedRecipient.vpa,
        amount: parseFloat(amount),
        pin,
        serverPublicKeyBase64: keyRes.data.publicKey
      });

      const res = await api.post('/api/payments/inject', {
        paymentId,
        receiverVpa: verifiedRecipient.vpa,
        amount: parseFloat(amount),
        ttl: parseInt(ttl, 10),
        startDevice,
        ciphertext
      });

      setReceipt({
        ...res.data,
        amount: parseFloat(amount),
        receiverVpa: verifiedRecipient.vpa,
        receiverName: verifiedRecipient.name
      });
      setPin('');
      await refreshAll();
      setStep(3);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setLoading(false);
    }
  };

  const resetFlow = () => {
    setStep(0);
    setReceiverVpa('');
    setVerifiedRecipient(null);
    setAmount('');
    setPin('');
    setError('');
    setReceipt(null);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-2 text-xs font-mono text-slate-400">
        <Link to="/dashboard" className="hover:text-emerald-300">Dashboard</Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-slate-200">Send Money</span>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-emerald-400">{STEPS[step]}</span>
      </div>

      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-6 space-y-6">
        <div className="text-center space-y-1">
          <h2 className="text-xl font-bold text-slate-100">Make a Payment</h2>
          <p className="text-xs text-slate-400">
            Signed locally with Web Crypto, encrypted with RSA-OAEP + AES-GCM, and routed through the virtual mesh.
          </p>
        </div>

        <div className="flex items-center justify-between max-w-xl mx-auto px-2">
          {STEPS.map((label, idx) => {
            const done = idx < step || (idx === 3 && step === 3);
            const active = idx === step && step < 3;
            return (
              <React.Fragment key={label}>
                <div className="flex flex-col items-center gap-1.5">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold border transition-colors ${
                      done
                        ? 'bg-emerald-500/20 border-emerald-500 text-emerald-400'
                        : active
                        ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                        : 'bg-[#050a07] border-emerald-500/20 text-slate-500'
                    }`}
                  >
                    {done ? <Check className="w-4 h-4" /> : idx + 1}
                  </div>
                  <span className={`text-[11px] font-medium ${active || done ? 'text-slate-200' : 'text-slate-500'}`}>
                    {label}
                  </span>
                </div>
                {idx < STEPS.length - 1 && (
                  <div
                    className={`flex-1 h-0.5 mx-2 mb-5 ${
                      idx < step ? 'bg-emerald-500/70' : 'bg-emerald-500/15'
                    }`}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
            {error}
          </div>
        )}

        {step === 0 && (
          <form onSubmit={verifyRecipientAndAdvance} className="space-y-4 max-w-lg mx-auto pt-2">
            <div>
              <label className="block text-xs font-mono text-slate-300 mb-1.5">
                RECIPIENT VPA
              </label>
              <input
                type="text"
                value={receiverVpa}
                onChange={(e) => setReceiverVpa(e.target.value)}
                placeholder="e.g. ananya@demo"
                className="w-full bg-[#050a07] border border-emerald-500/25 focus:border-emerald-400 focus:outline-none rounded-xl px-4 py-3 text-sm font-mono"
                required
              />
            </div>

            {recipients.length > 0 ? (
              <div className="space-y-2">
                <div className="text-[11px] font-mono text-slate-400">REGISTERED RECIPIENTS:</div>
                <div className="flex flex-wrap gap-2">
                  {recipients.map((r) => (
                    <button
                      type="button"
                      key={r.vpa}
                      onClick={() => setReceiverVpa(r.vpa)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-mono transition-colors ${
                        receiverVpa.toLowerCase() === r.vpa
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                          : 'bg-[#050a07] border-emerald-500/20 text-slate-300 hover:border-emerald-400/50'
                      }`}
                    >
                      {r.name} ({r.vpa})
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-[#050a07] border border-emerald-500/15 text-xs text-slate-400">
                No other users registered yet. Register a second account in another browser window to test transfers.
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold py-3 rounded-xl text-sm transition-colors"
            >
              {loading ? 'Verifying VPA...' : 'Continue to Amount'}
            </button>
          </form>
        )}

        {step === 1 && (
          <form onSubmit={validateAmountAndAdvance} className="space-y-4 max-w-lg mx-auto pt-2">
            <div className="p-3.5 rounded-xl bg-[#050a07] border border-emerald-500/25 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                <UserCheck className="w-4 h-4 text-emerald-400" />
                <span>Paying <strong className="text-white">{verifiedRecipient?.name}</strong></span>
              </div>
              <span className="font-mono text-emerald-300">{verifiedRecipient?.vpa}</span>
            </div>

            <div>
              <label className="block text-xs font-mono text-slate-300 mb-1.5">
                AMOUNT (₹) — AVAILABLE: ₹{parseFloat(user?.balance || 0).toFixed(2)}
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="500.00"
                className="w-full bg-[#050a07] border border-emerald-500/25 focus:border-emerald-400 focus:outline-none rounded-xl px-4 py-3 text-lg font-mono font-bold text-slate-100"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-mono text-slate-300 mb-1.5">
                  MAX HOPS (TTL)
                </label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={ttl}
                  onChange={(e) => setTtl(e.target.value)}
                  className="w-full bg-[#050a07] border border-emerald-500/25 rounded-xl px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-mono text-slate-300 mb-1.5">
                  ORIGINATING NODE
                </label>
                <select
                  value={startDevice}
                  onChange={(e) => setStartDevice(e.target.value)}
                  className="w-full bg-[#050a07] border border-emerald-500/25 rounded-xl px-3.5 py-2.5 text-sm font-mono"
                >
                  <option value="phone-sender">phone-sender (Offline)</option>
                  <option value="phone-peer-1">phone-peer-1 (Offline)</option>
                  <option value="phone-bridge">phone-bridge (Online)</option>
                </select>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(0)}
                className="px-4 py-3 rounded-xl border border-emerald-500/25 text-sm text-slate-300 hover:text-white"
              >
                Back
              </button>
              <button
                type="submit"
                className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-3 rounded-xl text-sm"
              >
                Review &amp; Approve
              </button>
            </div>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleSignAndInject} className="space-y-4 max-w-lg mx-auto pt-2">
            <div className="bg-[#050a07] border border-emerald-500/20 rounded-xl p-4 space-y-2.5 text-xs font-mono">
              <div className="flex justify-between">
                <span className="text-slate-400">FROM</span>
                <span className="text-slate-200">{user?.vpa}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">TO</span>
                <span className="text-emerald-300">{verifiedRecipient?.vpa}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">AMOUNT</span>
                <span className="font-bold text-base text-slate-100">
                  ₹{parseFloat(amount).toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">INJECTION NODE</span>
                <span className="text-slate-300">{startDevice} (TTL {ttl})</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-200 text-xs">
              Signed locally with your ECDSA key and encrypted with AES-256-GCM. Status remains{' '}
              <strong>Pending</strong> until a bridge node uploads it for settlement.
            </div>

            <div>
              <label className="block text-xs font-mono text-slate-300 mb-1.5">
                ENTER 4-DIGIT APP PIN
              </label>
              <input
                type="password"
                maxLength={4}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="••••"
                className="w-full bg-[#050a07] border border-emerald-500/25 focus:border-emerald-400 focus:outline-none rounded-xl px-4 py-3 text-center tracking-[0.5em] text-lg font-mono"
                required
              />
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-4 py-3 rounded-xl border border-emerald-500/25 text-sm text-slate-300 hover:text-white"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold py-3 rounded-xl text-sm flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" />
                {loading ? 'Signing & Encrypting...' : 'Sign, Encrypt & Send'}
              </button>
            </div>
          </form>
        )}

        {step === 3 && receipt && (
          <div className="max-w-md mx-auto bg-[#050a07] border border-emerald-500/25 rounded-2xl p-6 text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <Clock className="w-7 h-7" />
            </div>

            <div>
              <span className="inline-block px-3 py-1 rounded text-[11px] font-mono bg-amber-500/10 border border-amber-500/30 text-amber-300 mb-2">
                STATUS: PENDING SETTLEMENT
              </span>
              <h3 className="text-lg font-bold text-slate-100">Payment Encrypted &amp; Queued</h3>
              <p className="text-xs text-slate-400 mt-1.5">
                Signed <strong className="text-slate-200">₹{receipt.amount.toFixed(2)}</strong> to{' '}
                <span className="font-mono text-emerald-300">{receipt.receiverVpa}</span>. Awaiting
                bridge upload to the settlement server.
              </p>
            </div>

            <div className="bg-[#0a120d] border border-emerald-500/20 rounded-xl p-3.5 text-left text-xs font-mono space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">PAYMENT ID</span>
                <span className="text-slate-300">{receipt.packetId.slice(0, 18)}...</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">NODE</span>
                <span className="text-slate-300">{receipt.injectedAt} (TTL {receipt.ttl})</span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              {receipt.transactionId && (
                <button
                  type="button"
                  onClick={() => navigate(`/status/${receipt.transactionId}`)}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950"
                >
                  Track Status
                </button>
              )}
              <Link
                to="/mesh"
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#0a120d] hover:bg-[#0e1a13] border border-emerald-500/25 text-xs font-semibold text-emerald-300 flex items-center justify-center gap-1.5"
              >
                <Radio className="w-3.5 h-3.5" /> Open Mesh
              </Link>
            </div>

            <button
              type="button"
              onClick={resetFlow}
              className="text-xs font-mono text-slate-400 hover:text-emerald-300 underline"
            >
              Send another payment
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
