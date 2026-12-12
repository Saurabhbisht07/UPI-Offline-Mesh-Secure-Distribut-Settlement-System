import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Clock,
  XCircle,
  Search,
  ArrowUpRight,
  ArrowDownLeft
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMeshSocket } from '../context/MeshSocketContext';

const FILTERS = ['ALL', 'SETTLED', 'PENDING', 'REJECTED', 'SENT', 'RECEIVED'];

export default function TransactionsPage() {
  const { user } = useAuth();
  const { transactions, dataLoading } = useMeshSocket();
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filter === 'SETTLED' && tx.status !== 'SETTLED') return false;
      if (filter === 'PENDING' && tx.status !== 'PENDING') return false;
      if (filter === 'REJECTED' && tx.status !== 'REJECTED') return false;
      if (filter === 'SENT' && tx.senderVpa !== user?.vpa) return false;
      if (filter === 'RECEIVED' && tx.receiverVpa !== user?.vpa) return false;

      if (!q) return true;
      return (
        (tx.senderVpa || '').toLowerCase().includes(q) ||
        (tx.receiverVpa || '').toLowerCase().includes(q) ||
        (tx.paymentId || '').toLowerCase().includes(q) ||
        (tx.packetHash || '').toLowerCase().includes(q)
      );
    });
  }, [transactions, filter, search, user?.vpa]);

  const flowStats = useMemo(() => {
    let sentTotal = 0;
    let receivedTotal = 0;
    const sources = new Set();
    const targets = new Set();

    filtered.forEach((tx) => {
      sources.add(tx.senderVpa);
      targets.add(tx.receiverVpa);
      if (tx.status !== 'SETTLED') return;
      if (tx.senderVpa === user?.vpa) sentTotal += Number(tx.amount || 0);
      if (tx.receiverVpa === user?.vpa) receivedTotal += Number(tx.amount || 0);
    });

    return {
      sentTotal,
      receivedTotal,
      uniqueSenders: Array.from(sources).slice(0, 2),
      uniqueReceivers: Array.from(targets).slice(0, 2)
    };
  }, [filtered, user?.vpa]);

  const getStatusBadge = (status) => {
    if (status === 'SETTLED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-mono bg-emerald-500/10 border border-emerald-500/35 text-emerald-400">
          <CheckCircle2 className="w-3 h-3" /> SETTLED
        </span>
      );
    }
    if (status === 'PENDING') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-mono bg-amber-500/10 border border-amber-500/35 text-amber-400">
          <Clock className="w-3 h-3" /> PENDING
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-mono bg-rose-500/10 border border-rose-500/35 text-rose-400">
        <XCircle className="w-3 h-3" /> REJECTED
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Flow Filters Bar */}
      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-mono text-slate-400 mr-1">FLOW FILTERS:</span>
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 py-1 rounded-full text-xs font-mono border transition-colors ${
                filter === f
                  ? 'bg-emerald-500/15 border-emerald-400 text-emerald-300 font-semibold shadow-[0_0_12px_rgba(16,185,129,0.15)]'
                  : 'bg-[#050a07] border-emerald-500/15 text-slate-400 hover:text-slate-200'
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search VPA or ID..."
              className="w-full bg-[#050a07] border border-emerald-500/20 focus:border-emerald-400 focus:outline-none rounded-xl pl-8 pr-3 py-1.5 text-xs font-mono"
            />
          </div>
          <span className="text-xs font-mono text-slate-400 whitespace-nowrap">
            {filtered.length} transaction{filtered.length === 1 ? '' : 's'}
          </span>
        </div>
      </div>

      {/* Money Flow Visual Card (from real user transactions) */}
      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-mono uppercase tracking-wider text-slate-200 font-semibold">
            MONEY FLOW SUMMARY
          </span>
          <div className="flex items-center gap-4 text-xs font-mono">
            <span className="text-cyan-400">
              OUTFLOW: ₹{flowStats.sentTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
            <span className="text-emerald-400">
              INFLOW: ₹{flowStats.receivedTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-6 text-center text-xs font-mono text-slate-500 border border-dashed border-emerald-500/15 rounded-xl">
            No flow paths to render yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-center py-2">
            <div className="space-y-2">
              <div className="text-[10px] font-mono text-slate-500 uppercase">Sources</div>
              {flowStats.uniqueSenders.map((vpa) => (
                <div
                  key={vpa}
                  className="px-3 py-2 rounded-lg bg-[#050a07] border border-emerald-500/30 text-xs font-mono text-emerald-300 truncate"
                >
                  {vpa}
                </div>
              ))}
            </div>

            <div className="md:col-span-3 flex flex-col items-center justify-center relative py-2">
              <svg viewBox="0 0 360 70" className="w-full max-w-md h-16">
                <path
                  d="M 10 20 Q 95 -10 180 35 T 350 20"
                  fill="none"
                  stroke="#34d399"
                  strokeOpacity="0.45"
                  strokeWidth="2.5"
                  strokeDasharray="6 6"
                />
                <path
                  d="M 10 50 Q 95 80 180 35 T 350 50"
                  fill="none"
                  stroke="#34d399"
                  strokeOpacity="0.3"
                  strokeWidth="2.5"
                  strokeDasharray="6 6"
                />
              </svg>
              <span className="text-[10px] font-mono text-slate-400 tracking-wider uppercase -mt-2">
                MESH BRIDGE &rarr; ATOMIC LEDGER
              </span>
            </div>

            <div className="space-y-2">
              <div className="text-[10px] font-mono text-slate-500 uppercase">Destinations</div>
              {flowStats.uniqueReceivers.map((vpa) => (
                <div
                  key={vpa}
                  className="px-3 py-2 rounded-lg bg-[#050a07] border border-emerald-500/30 text-xs font-mono text-emerald-300 truncate"
                >
                  {vpa}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Expandable Transactions Table */}
      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl overflow-hidden">
        {dataLoading && transactions.length === 0 ? (
          <div className="p-10 text-center text-xs font-mono text-slate-400">
            Loading transactions...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm text-slate-300">No transactions match this filter.</p>
            <p className="text-xs text-slate-500">
              Send a payment to view encrypted mesh settlement records here.
            </p>
            <Link
              to="/send"
              className="inline-block mt-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950"
            >
              Send Payment
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead>
                <tr className="border-b border-emerald-500/15 text-[11px] text-slate-400 bg-[#070d0a]">
                  <th className="py-3.5 px-4">TXN ID</th>
                  <th className="py-3.5 px-4">AMOUNT</th>
                  <th className="py-3.5 px-4">FROM</th>
                  <th className="py-3.5 px-4">TO</th>
                  <th className="py-3.5 px-4">TIME</th>
                  <th className="py-3.5 px-4">BRIDGE / HOPS</th>
                  <th className="py-3.5 px-4">STATUS</th>
                  <th className="py-3.5 px-4 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-500/10">
                {filtered.map((tx) => {
                  const rowId = tx._id || tx.paymentId;
                  const isExpanded = expandedId === rowId;
                  const isSent = tx.senderVpa === user?.vpa;

                  return (
                    <React.Fragment key={rowId}>
                      <tr
                        onClick={() => setExpandedId(isExpanded ? null : rowId)}
                        className="hover:bg-emerald-500/5 cursor-pointer transition-colors"
                      >
                        <td className="py-3.5 px-4 text-emerald-400 font-semibold">
                          {(tx.paymentId || tx._id || '').slice(0, 12)}...
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-100">
                          ₹{parseFloat(tx.amount).toFixed(2)}
                        </td>
                        <td className="py-3.5 px-4 text-emerald-300/90">
                          <span className="inline-flex items-center gap-1">
                            {isSent && <ArrowUpRight className="w-3 h-3 text-cyan-400" />}
                            {tx.senderVpa}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-emerald-300/90">
                          <span className="inline-flex items-center gap-1">
                            {!isSent && <ArrowDownLeft className="w-3 h-3 text-emerald-400" />}
                            {tx.receiverVpa}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-400">
                          {new Date(tx.settledAt || tx.createdAt || tx.signedAt).toLocaleTimeString()}
                        </td>
                        <td className="py-3.5 px-4 text-slate-400">
                          {tx.bridgeNodeId} ({tx.hopCount || 0})
                        </td>
                        <td className="py-3.5 px-4">{getStatusBadge(tx.status)}</td>
                        <td className="py-3.5 px-4 text-right text-slate-400">
                          {isExpanded ? <ChevronUp className="w-4 h-4 inline" /> : <ChevronDown className="w-4 h-4 inline" />}
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-[#050a07]">
                          <td colSpan={8} className="p-4">
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border border-emerald-500/20 rounded-xl p-4">
                              <div className="space-y-1.5 text-[11px]">
                                <div>
                                  <span className="text-slate-500">CIPHERTEXT SHA-256: </span>
                                  <span className="text-emerald-300 break-all">{tx.packetHash}</span>
                                </div>
                                <div>
                                  <span className="text-slate-500">SIGNED AT: </span>
                                  <span className="text-slate-300">{new Date(tx.signedAt).toLocaleString()}</span>
                                  {tx.rejectionReason && (
                                    <span className="ml-4 text-rose-400">REASON: {tx.rejectionReason}</span>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap gap-2 shrink-0">
                                <Link
                                  to={`/status/${rowId}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="px-3 py-1.5 rounded-lg bg-[#0a120d] hover:bg-[#0e1a13] border border-emerald-500/25 text-emerald-300"
                                >
                                  Status Timeline
                                </Link>
                                <Link
                                  to={`/transactions/${rowId}`}
                                  onClick={(e) => e.stopPropagation()}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold"
                                >
                                  Verification Chain
                                </Link>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
