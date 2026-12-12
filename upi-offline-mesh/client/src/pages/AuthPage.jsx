import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, ArrowLeft, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function AuthPage({ defaultMode = 'login' }) {
  const [mode, setMode] = useState(defaultMode);
  const [form, setForm] = useState({ name: '', email: '', password: '', pin: '', vpaHandle: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { login, register } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    setMode(defaultMode);
    setError('');
  }, [defaultMode]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'register') {
        await register(form);
      } else {
        await login({ email: form.email, password: form.password });
      }
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050a07] text-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-400 hover:text-emerald-300 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to overview
        </Link>

        <div className="bg-[#0a120d] border border-emerald-500/25 rounded-2xl p-6 shadow-[0_0_40px_rgba(16,185,129,0.06)] space-y-5">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-base font-bold text-slate-100">SetuPay</div>
                <div className="text-[10px] font-mono uppercase tracking-widest text-emerald-400/80">
                  Mesh Protocol
                </div>
              </div>
            </Link>
            <span className="text-[11px] font-mono text-emerald-400/80 flex items-center gap-1">
              <Lock className="w-3 h-3" /> Web Crypto
            </span>
          </div>

          <div className="flex gap-2 p-1 bg-[#050a07] rounded-xl border border-emerald-500/20">
            <Link
              to="/login"
              onClick={() => setError('')}
              className={`flex-1 py-2 rounded-lg text-sm font-semibold text-center transition-colors ${
                mode === 'login'
                  ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Login
            </Link>
            <Link
              to="/register"
              onClick={() => setError('')}
              className={`flex-1 py-2 rounded-lg text-sm font-semibold text-center transition-colors ${
                mode === 'register'
                  ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Register
            </Link>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3 text-sm">
            {mode === 'register' && (
              <>
                <input
                  type="text"
                  placeholder="Full Name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full bg-[#050a07] border border-emerald-500/20 focus:border-emerald-400 focus:outline-none rounded-xl px-3.5 py-2.5"
                  required
                />
                <input
                  type="text"
                  placeholder="Optional VPA handle (e.g. ananya -> ananya@demo)"
                  value={form.vpaHandle}
                  onChange={(e) => setForm({ ...form, vpaHandle: e.target.value })}
                  className="w-full bg-[#050a07] border border-emerald-500/20 focus:border-emerald-400 focus:outline-none rounded-xl px-3.5 py-2.5 font-mono text-xs"
                />
              </>
            )}
            <input
              type="email"
              placeholder="Email address"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full bg-[#050a07] border border-emerald-500/20 focus:border-emerald-400 focus:outline-none rounded-xl px-3.5 py-2.5"
              required
            />
            <input
              type="password"
              placeholder="Account Password (min 6 characters)"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="w-full bg-[#050a07] border border-emerald-500/20 focus:border-emerald-400 focus:outline-none rounded-xl px-3.5 py-2.5"
              required
            />
            {mode === 'register' && (
              <div className="space-y-1">
                <input
                  type="password"
                  maxLength={4}
                  placeholder="4-digit App PIN (do not use your bank UPI PIN)"
                  value={form.pin}
                  onChange={(e) => setForm({ ...form, pin: e.target.value })}
                  className="w-full bg-[#050a07] border border-emerald-500/20 focus:border-emerald-400 focus:outline-none rounded-xl px-3.5 py-2.5 font-mono"
                  required
                />
                <p className="text-[11px] text-slate-400 px-1">
                  Simulated wallet balance &amp; app PIN only — never enter your real bank UPI PIN.
                </p>
              </div>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold py-2.5 rounded-xl transition-colors"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'register'
                ? 'Create Account & Generate Key'
                : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
