import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, XCircle, Clock, ShieldCheck } from 'lucide-react';
import api from '../utils/api';

const DEFAULT_PENDING_CHECKS = [
  {
    name: 'redis_idempotency',
    label: 'Redis Atomic Idempotency (SET NX EX)',
    passed: null,
    detail: 'Waiting for bridge upload to claim SHA-256 packet hash.'
  },
  {
    name: 'hybrid_decrypt',
    label: 'RSA-OAEP + AES-256-GCM Tag Verification',
    passed: null,
    detail: 'Ciphertext remains opaque in the mesh until server private key decryption.'
  },
  {
    name: 'freshness',
    label: 'Timestamp Freshness Window',
    passed: null,
    detail: 'Server validates signedAt against PACKET_MAX_AGE on ingestion.'
  },
  {
    name: 'signature',
    label: 'Sender ECDSA-P256 Signature',
    passed: null,
    detail: 'Verifies sender identity against the registered browser public key.'
  },
  {
    name: 'pin',
    label: 'App PIN Verification',
    passed: null,
    detail: 'Compares encrypted 4-digit PIN against bcrypt hash with attempt lockouts.'
  },
  {
    name: 'db_settlement',
    label: 'MongoDB Unique Payment ID & Atomic Ledger',
    passed: null,
    detail: 'Debits sender and credits receiver in one atomic MongoDB transaction.'
  }
];

export default function TransactionDetailPage() {
  const { id } = useParams();
  const [tx, setTx] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get(`/api/transactions/${id}`);
        setTx(res.data);
      } catch (err) {
        setError(err.response?.data?.error || 'Could not load transaction detail.');
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  if (loading) {
    return (
      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-8 text-center text-sm font-mono text-slate-400">
        Loading transaction detail...
      </div>
    );
  }

  if (error || !tx) {
    return (
      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-8 text-center space-y-3">
        <p className="text-sm text-rose-300">{error || 'Transaction not found.'}</p>
        <Link to="/transactions" className="inline-block text-xs font-mono text-emerald-400 hover:underline">
          Back to Transactions
        </Link>
      </div>
    );
  }

  const checks =
    Array.isArray(tx.verificationChecks) && tx.verificationChecks.length > 0
      ? tx.verificationChecks
      : DEFAULT_PENDING_CHECKS;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/transactions"
            className="p-2 rounded-xl bg-[#0a120d] border border-emerald-500/25 text-emerald-300 hover:border-emerald-400"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-100 font-mono">
              {tx.paymentId || tx._id}
            </h2>
            <div className="text-xs font-mono text-slate-400">
              Transactions &gt; Detail &gt; Server Verification Chain
            </div>
          </div>
        </div>

        <Link
          to={`/status/${tx._id || tx.paymentId}`}
          className="px-4 py-2 rounded-xl bg-[#0a120d] hover:bg-[#0e1a13] border border-emerald-500/25 text-xs font-mono font-semibold text-emerald-300 w-max"
        >
          VERTICAL TICK TIMELINE
        </Link>
      </div>

      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono">
        <div>
          <div className="text-slate-400">AMOUNT</div>
          <div className="text-base font-bold text-slate-100 mt-0.5">
            ₹{parseFloat(tx.amount).toFixed(2)}
          </div>
        </div>
        <div>
          <div className="text-slate-400">STATUS</div>
          <div
            className={`font-bold mt-0.5 ${
              tx.status === 'SETTLED'
                ? 'text-emerald-400'
                : tx.status === 'PENDING'
                ? 'text-amber-400'
                : 'text-rose-400'
            }`}
          >
            {tx.status}
          </div>
        </div>
        <div>
          <div className="text-slate-400">BRIDGE NODE</div>
          <div className="text-slate-200 mt-0.5">{tx.bridgeNodeId}</div>
        </div>
        <div>
          <div className="text-slate-400">HOPS</div>
          <div className="text-emerald-400 mt-0.5">{tx.hopCount || 0}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5 space-y-3 text-xs font-mono">
          <div className="text-xs uppercase tracking-wider font-semibold text-emerald-400 border-b border-emerald-500/15 pb-2">
            Packet Metadata
          </div>
          <div className="space-y-2">
            <div>
              <div className="text-slate-500">PAYMENT ID</div>
              <div className="text-slate-200 break-all">{tx.paymentId || 'N/A'}</div>
            </div>
            <div>
              <div className="text-slate-500">CIPHERTEXT SHA-256</div>
              <div className="text-emerald-300 break-all">{tx.packetHash}</div>
            </div>
            <div>
              <div className="text-slate-500">SIGNED AT</div>
              <div className="text-slate-300">{new Date(tx.signedAt).toLocaleString()}</div>
            </div>
            <div>
              <div className="text-slate-500">SETTLED / CHECKED AT</div>
              <div className="text-slate-300">
                {tx.settledAt ? new Date(tx.settledAt).toLocaleString() : 'Pending bridge upload'}
              </div>
            </div>
          </div>
        </div>

        <div className="bg-[#0a120d] border border-cyan-500/30 rounded-2xl p-5 space-y-3 text-xs font-mono">
          <div className="flex items-center justify-between border-b border-emerald-500/15 pb-2">
            <span className="uppercase tracking-wider font-semibold text-slate-100">Sender Panel</span>
            <span className="px-2 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[10px]">
              DEBIT SIDE
            </span>
          </div>
          <div className="space-y-2.5">
            <div className="flex justify-between">
              <span className="text-slate-400">SENDER VPA</span>
              <span className="text-cyan-300 font-semibold">{tx.senderVpa}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">DEBIT AMOUNT</span>
              <span className="text-slate-100">₹{parseFloat(tx.amount).toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">AUTH METHOD</span>
              <span className="text-slate-200">ECDSA-P256 + PIN</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">LEDGER IMPACT</span>
              <span className={tx.status === 'SETTLED' ? 'text-emerald-400' : 'text-amber-400'}>
                {tx.status === 'SETTLED' ? 'DEBITED ATOMICALLY' : tx.status}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-[#0a120d] border border-emerald-500/35 rounded-2xl p-5 space-y-3 text-xs font-mono">
          <div className="flex items-center justify-between border-b border-emerald-500/15 pb-2">
            <span className="uppercase tracking-wider font-semibold text-slate-100">Receiver Panel</span>
            <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/35 text-emerald-300 text-[10px]">
              CREDIT SIDE
            </span>
          </div>
          <div className="space-y-2.5">
            <div className="flex justify-between">
              <span className="text-slate-400">RECEIVER VPA</span>
              <span className="text-emerald-300 font-semibold">{tx.receiverVpa}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">CREDIT AMOUNT</span>
              <span className="text-slate-100">₹{parseFloat(tx.amount).toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">DELIVERY BRIDGE</span>
              <span className="text-slate-200">{tx.bridgeNodeId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">LEDGER IMPACT</span>
              <span className={tx.status === 'SETTLED' ? 'text-emerald-400' : 'text-amber-400'}>
                {tx.status === 'SETTLED' ? 'CREDITED ATOMICALLY' : tx.status}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Causal Server Verification Chain + Why Chain */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-xs font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              Server Verification Chain
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Sequential cryptographic and transactional checks performed by the settlement server
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {checks.map((chk, idx) => {
              const badgeStyle =
                chk.passed === true
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                  : chk.passed === false
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-400'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-400';

              return (
                <div
                  key={chk.name || idx}
                  className="bg-[#050a07] border border-emerald-500/15 rounded-xl p-4 flex flex-col justify-between space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono text-slate-500">CHECK #{idx + 1}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${badgeStyle}`}>
                      {chk.passed === true ? 'PASS' : chk.passed === false ? 'FAIL' : 'PENDING'}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-100">{chk.label}</div>
                  <div className="text-[11px] font-mono text-slate-400 flex items-center justify-between pt-1 border-t border-emerald-500/10">
                    <span>{chk.timestamp ? new Date(chk.timestamp).toLocaleTimeString() : 'Waiting'}</span>
                    {idx < checks.length - 1 && <ArrowRight className="w-3.5 h-3.5 text-emerald-500/60" />}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="xl:col-span-4 bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5 space-y-4">
          <div>
            <h3 className="text-xs font-mono uppercase tracking-wider text-emerald-400">Why Each Check Ran</h3>
            <p className="text-xs text-slate-400 mt-0.5">Decision justification</p>
          </div>

          <div className="space-y-4">
            {checks.map((chk, idx) => (
              <div key={chk.name || idx} className="flex gap-3">
                <div className="flex flex-col items-center">
                  <div
                    className={`w-2.5 h-2.5 rounded-full mt-1.5 ${
                      chk.passed === true
                        ? 'bg-emerald-400'
                        : chk.passed === false
                        ? 'bg-rose-400'
                        : 'bg-amber-400'
                    }`}
                  />
                  {idx < checks.length - 1 && <div className="w-px flex-1 bg-emerald-500/20 my-1" />}
                </div>
                <div className="bg-[#050a07] border border-emerald-500/15 rounded-xl p-3 flex-1 space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-emerald-300">
                    <span>{chk.label}</span>
                    {chk.passed === true ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : chk.passed === false ? (
                      <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{chk.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
