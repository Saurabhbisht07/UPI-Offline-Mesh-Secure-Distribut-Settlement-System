import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowRight, Lock, Radio, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const HOW_IT_WORKS = [
  {
    num: '1',
    title: 'Create account & device key',
    desc: 'Register to get a unique @demo VPA, starting balance, and a 4-digit app PIN. Your browser generates a local ECDSA signing key whose private half stays on your device.'
  },
  {
    num: '2',
    title: 'Sign & route via mesh simulation',
    desc: 'Payments are signed locally with Web Crypto, sealed with AES-256-GCM + server RSA-OAEP, and relayed across virtual peer nodes with TTL decay until a bridge connects.'
  },
  {
    num: '3',
    title: 'Verify & settle exactly once',
    desc: 'The server verifies Redis atomic idempotency, AES-GCM integrity, ECDSA signature, PIN, and a unique MongoDB payment ID inside a single atomic transaction.'
  }
];

export default function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#050a07] text-slate-100 flex flex-col">
      <header className="border-b border-emerald-500/15 bg-[#060c08]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="text-base font-bold text-slate-100 tracking-wide">SetuPay</span>
              <span className="hidden sm:inline-block ml-2.5 text-[10px] font-mono uppercase tracking-widest text-emerald-400/80">
                Mesh Protocol
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to="/dashboard"
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950 flex items-center gap-1.5 transition-colors"
              >
                Open Dashboard <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="px-4 py-2 rounded-xl border border-emerald-500/25 hover:border-emerald-400 text-xs font-semibold text-slate-200 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950 transition-colors"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-12 sm:py-16 space-y-16">
        <section className="max-w-3xl space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px] font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            OFFLINE-FIRST MESH PAYMENT &amp; CRYPTOGRAPHIC SETTLEMENT
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-100 leading-tight">
            Sign Offline, Relay Through Mesh Nodes, Settle Atomically.
          </h1>

          <p className="text-base text-slate-400 leading-relaxed">
            SetuPay seals peer-to-peer payment instructions using browser Web Crypto signatures and
            hybrid RSA-2048 + AES-256-GCM encryption, routes packets across a virtual BLE mesh
            simulation, and enforces exactly-once settlement on the server.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              to={user ? '/dashboard' : '/register'}
              className="px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-sm font-bold text-slate-950 shadow-[0_0_24px_rgba(16,185,129,0.25)] flex items-center gap-2 transition-colors"
            >
              {user ? 'Go to Dashboard' : 'Create Account'}
              <ArrowRight className="w-4 h-4" />
            </Link>
            {!user && (
              <Link
                to="/login"
                className="px-5 py-3 rounded-xl bg-[#0a120d] hover:bg-[#0e1a13] border border-emerald-500/25 text-sm font-semibold text-slate-200 transition-colors"
              >
                Sign In to Existing Account
              </Link>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 text-xs text-slate-300">
            <div className="flex items-center gap-2.5 bg-[#0a120d] border border-emerald-500/20 rounded-xl px-3.5 py-2.5">
              <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>ECDSA + RSA-OAEP + AES-GCM</span>
            </div>
            <div className="flex items-center gap-2.5 bg-[#0a120d] border border-emerald-500/20 rounded-xl px-3.5 py-2.5">
              <Radio className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Virtual BLE Mesh Simulation</span>
            </div>
            <div className="flex items-center gap-2.5 bg-[#0a120d] border border-emerald-500/20 rounded-xl px-3.5 py-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>Redis + MongoDB Idempotency</span>
            </div>
          </div>
        </section>

        <section className="space-y-6">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-widest text-emerald-400">
              How It Works
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-100 mt-1">
              Three Layers of Cryptographic Protection
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {HOW_IT_WORKS.map((card) => (
              <div
                key={card.num}
                className="bg-[#0a120d] border border-emerald-500/20 hover:border-emerald-400/50 rounded-2xl p-6 flex flex-col justify-between transition-colors"
              >
                <div className="text-5xl font-bold bg-gradient-to-b from-emerald-300 to-emerald-900 bg-clip-text text-transparent select-none mb-6">
                  {card.num}
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-100">{card.title}</h3>
                  <p className="text-xs sm:text-sm text-slate-400 mt-2 leading-relaxed">
                    {card.desc}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
