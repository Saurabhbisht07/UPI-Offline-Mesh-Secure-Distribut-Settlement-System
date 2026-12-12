import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar
} from 'recharts';
import {
  Send,
  Radio,
  ArrowLeftRight,
  ShieldAlert,
  UserCheck,
  ArrowUpRight,
  ArrowDownLeft,
  CheckCircle2,
  Clock,
  XCircle,
  RefreshCw,
  KeyRound,
  Wallet
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useMeshSocket } from '../context/MeshSocketContext';

const STATUS_COLORS = {
  Settled: '#10b981',
  Pending: '#f59e0b',
  Rejected: '#ef4444'
};

function formatDayLabel(dateInput) {
  const d = new Date(dateInput);
  return d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
}

export default function DashboardPage() {
  const { user, keyStatus } = useAuth();
  const { transactions, stats, dataLoading, dataError, refreshAll } = useMeshSocket();
  const [rangeDays, setRangeDays] = useState(7);
  const navigate = useNavigate();

  const statusBreakdown = useMemo(() => {
    const settled = transactions.filter((t) => t.status === 'SETTLED').length;
    const pending = transactions.filter((t) => t.status === 'PENDING').length;
    const rejected = transactions.filter((t) => t.status === 'REJECTED').length;
    return [
      { name: 'Settled', value: settled, color: STATUS_COLORS.Settled },
      { name: 'Pending', value: pending, color: STATUS_COLORS.Pending },
      { name: 'Rejected', value: rejected, color: STATUS_COLORS.Rejected }
    ].filter((d) => d.value > 0);
  }, [transactions]);

  const totalVolume = useMemo(() => {
    return transactions
      .filter((t) => t.status === 'SETTLED')
      .reduce((sum, t) => sum + Number(t.amount || 0), 0);
  }, [transactions]);

  const activitySeries = useMemo(() => {
    const cutoff = Date.now() - rangeDays * 24 * 60 * 60 * 1000;
    const map = new Map();

    for (let i = rangeDays - 1; i >= 0; i--) {
      const dt = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const key = dt.toISOString().slice(0, 10);
      map.set(key, {
        dateKey: key,
        label: formatDayLabel(dt),
        volume: 0,
        sent: 0,
        received: 0,
        count: 0
      });
    }

    transactions.forEach((tx) => {
      const ts = new Date(tx.settledAt || tx.createdAt || tx.signedAt).getTime();
      if (Number.isNaN(ts) || ts < cutoff) return;
      const key = new Date(ts).toISOString().slice(0, 10);
      const bucket = map.get(key);
      if (!bucket) return;
      const amt = Number(tx.amount || 0);
      bucket.volume = parseFloat((bucket.volume + amt).toFixed(2));
      bucket.count += 1;
      if (tx.senderVpa === user?.vpa) {
        bucket.sent = parseFloat((bucket.sent + amt).toFixed(2));
      } else if (tx.receiverVpa === user?.vpa) {
        bucket.received = parseFloat((bucket.received + amt).toFixed(2));
      }
    });

    return Array.from(map.values());
  }, [transactions, rangeDays, user?.vpa]);

  const recentTransactions = useMemo(() => transactions.slice(0, 5), [transactions]);

  const quickActions = [
    { label: 'Send Money', icon: Send, to: '/send', ring: 'border-emerald-500/45 bg-emerald-500/15 text-emerald-300' },
    { label: 'Mesh Map', icon: Radio, to: '/mesh', ring: 'border-emerald-500/20 bg-[#050a07] text-slate-200' },
    { label: 'Transactions', icon: ArrowLeftRight, to: '/transactions', ring: 'border-emerald-500/20 bg-[#050a07] text-slate-200' },
    { label: 'Security Lab', icon: ShieldAlert, to: '/security', ring: 'border-emerald-500/20 bg-[#050a07] text-slate-200' },
    { label: 'Profile & Key', icon: UserCheck, to: '/profile', ring: 'border-emerald-500/20 bg-[#050a07] text-slate-200' }
  ];

  const getStatusPill = (status) => {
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
    <div className="space-y-6">
      {dataError && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between">
          <span>Unable to refresh latest data: {dataError}</span>
          <button
            type="button"
            onClick={refreshAll}
            className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 font-medium"
          >
            Retry
          </button>
        </div>
      )}

      {/* Top Balance & Action Strip */}
      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
            <Wallet className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-mono text-slate-400 flex items-center gap-2">
              <span>AVAILABLE BALANCE</span>
              <span className="text-emerald-400">({user?.vpa})</span>
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-slate-100 font-mono mt-0.5">
              ₹{parseFloat(user?.balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#050a07] border border-emerald-500/20 text-[11px] font-mono">
            <KeyRound className={`w-3.5 h-3.5 ${keyStatus.ready ? 'text-emerald-400' : 'text-amber-400'}`} />
            <span className="text-slate-300">
              {keyStatus.ready ? 'ECDSA KEY ACTIVE' : 'KEY SYNCING'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={refreshAll}
            disabled={dataLoading}
            className="px-3.5 py-2 rounded-xl bg-[#050a07] hover:bg-[#0e1a13] border border-emerald-500/20 text-xs font-mono text-slate-300 flex items-center gap-2 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${dataLoading ? 'animate-spin' : ''}`} />
            SYNC
          </button>
          <Link
            to="/mesh"
            className="px-4 py-2 rounded-xl bg-[#050a07] hover:bg-[#0e1a13] border border-emerald-500/25 text-xs font-mono font-semibold text-emerald-300 transition-colors"
          >
            MESH QUEUE ({stats.packetsInMesh || 0})
          </Link>
          <Link
            to="/send"
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.22)] transition-colors flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            Send Money
          </Link>
        </div>
      </div>

      {/* Round Quick-Action Buttons */}
      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
        <div className="max-w-xs">
          <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-400">Fast Actions</h2>
          <p className="text-xs text-slate-400 mt-1">
            Sign payments locally, inspect simulated mesh propagation, and audit server verification checks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-5 sm:gap-7">
          {quickActions.map((act) => {
            const Icon = act.icon;
            return (
              <Link
                key={act.to}
                to={act.to}
                className="flex flex-col items-center gap-2 group"
              >
                <div
                  className={`w-12 h-12 rounded-full border flex items-center justify-center transition-all group-hover:scale-105 group-hover:border-emerald-400 ${act.ring}`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-xs text-slate-300 group-hover:text-emerald-300 font-medium">
                  {act.label}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Payment Volume Area Chart */}
      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-400">
              Payment Volume Activity
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">Transaction totals across your VPA</p>
          </div>
          <div className="flex items-center gap-1 bg-[#050a07] p-1 rounded-xl border border-emerald-500/20 text-xs font-mono">
            <button
              type="button"
              onClick={() => setRangeDays(7)}
              className={`px-3 py-1 rounded-lg font-medium transition-colors ${
                rangeDays === 7 ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              7D
            </button>
            <button
              type="button"
              onClick={() => setRangeDays(30)}
              className={`px-3 py-1 rounded-lg font-medium transition-colors ${
                rangeDays === 30 ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              30D
            </button>
          </div>
        </div>

        {transactions.length === 0 ? (
          <div className="h-56 border border-dashed border-emerald-500/20 rounded-xl flex flex-col items-center justify-center text-center p-6">
            <p className="text-sm text-slate-300">No payment activity yet.</p>
            <p className="text-xs text-slate-500 mt-1">Send a payment to populate your real-time activity graph.</p>
            <Link
              to="/send"
              className="mt-3 px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950"
            >
              Send First Payment
            </Link>
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activitySeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="volumeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#13261c" vertical={false} />
                <XAxis dataKey="label" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `₹${v}`} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#07100b',
                    border: '1px solid #10b98140',
                    borderRadius: '0.75rem',
                    fontSize: '12px'
                  }}
                  formatter={(value) => [`₹${Number(value).toFixed(2)}`, 'Volume']}
                />
                <Area
                  type="monotone"
                  dataKey="volume"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#volumeGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Bottom 2 Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-400">
                Settlement Status
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">Distribution across your transactions</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-mono">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className="w-2 h-2 rounded-full bg-emerald-500" /> Settled
              </span>
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className="w-2 h-2 rounded-full bg-amber-500" /> Pending
              </span>
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className="w-2 h-2 rounded-full bg-rose-500" /> Rejected
              </span>
            </div>
          </div>

          {statusBreakdown.length === 0 ? (
            <div className="h-56 border border-dashed border-emerald-500/20 rounded-xl flex items-center justify-center text-xs text-slate-500">
              No transactions recorded yet.
            </div>
          ) : (
            <div className="h-56 relative flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusBreakdown}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={62}
                    outerRadius={86}
                    paddingAngle={3}
                  >
                    {statusBreakdown.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} stroke="none" />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#07100b',
                      border: '1px solid #10b98140',
                      borderRadius: '0.75rem',
                      fontSize: '12px'
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[11px] text-slate-400">Settled Volume</span>
                <span className="text-base font-bold font-mono text-emerald-300">
                  ₹{totalVolume.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-400">
                Outflow vs Inflow
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">Daily sent and received totals</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-mono">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className="w-2 h-2 rounded-full bg-cyan-400" /> Sent
              </span>
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400" /> Received
              </span>
            </div>
          </div>

          {transactions.length === 0 ? (
            <div className="h-56 border border-dashed border-emerald-500/20 rounded-xl flex items-center justify-center text-xs text-slate-500">
              Sent and received totals appear once you transact.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activitySeries.slice(-7)} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#13261c" vertical={false} />
                  <XAxis dataKey="label" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `₹${v}`} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#07100b',
                      border: '1px solid #10b98140',
                      borderRadius: '0.75rem',
                      fontSize: '12px'
                    }}
                    formatter={(value, name) => [`₹${Number(value).toFixed(2)}`, name === 'sent' ? 'Sent' : 'Received']}
                  />
                  <Bar dataKey="sent" fill="#22d3ee" radius={[4, 4, 0, 0]} maxBarSize={18} />
                  <Bar dataKey="received" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Recent Payments List */}
      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-400">
              Recent Ledger Activity
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">Latest transactions for {user?.vpa}</p>
          </div>
          <Link to="/transactions" className="text-xs font-mono text-emerald-400 hover:text-emerald-300">
            VIEW ALL &rarr;
          </Link>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="p-8 border border-dashed border-emerald-500/20 rounded-xl text-center">
            <p className="text-sm text-slate-300">No payments yet.</p>
            <p className="text-xs text-slate-500 mt-1">
              Payments remain Pending in the mesh until uploaded by a bridge node and settled by the server.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-emerald-500/10">
            {recentTransactions.map((tx) => {
              const isSent = tx.senderVpa === user?.vpa;
              const counterparty = isSent ? tx.receiverVpa : tx.senderVpa;
              const txKey = tx._id || tx.paymentId;
              return (
                <div
                  key={txKey}
                  onClick={() => navigate(`/transactions/${txKey}`)}
                  className="py-3.5 px-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-emerald-500/5 rounded-xl cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center border ${
                        isSent
                          ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400'
                          : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                      }`}
                    >
                      {isSent ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownLeft className="w-4 h-4" />}
                    </div>
                    <div>
                      <div className="text-sm font-medium text-slate-100">
                        {isSent ? `To ${counterparty}` : `From ${counterparty}`}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {new Date(tx.settledAt || tx.createdAt || tx.signedAt).toLocaleString()} • {tx.bridgeNodeId}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4">
                    {getStatusPill(tx.status)}
                    <div
                      className={`text-sm font-bold font-mono ${
                        isSent ? 'text-slate-100' : 'text-emerald-400'
                      }`}
                    >
                      {isSent ? '-' : '+'}₹{parseFloat(tx.amount).toFixed(2)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
