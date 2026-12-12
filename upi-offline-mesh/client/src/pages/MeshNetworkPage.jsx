import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Radio,
  RefreshCw,
  Zap,
  Trash2,
  Server,
  ArrowRight,
  Terminal
} from 'lucide-react';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useMeshSocket } from '../context/MeshSocketContext';

export default function MeshNetworkPage() {
  const { user } = useAuth();
  const { devices, logs, stats, refreshAll, addLog } = useMeshSocket();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lastFlush, setLastFlush] = useState(null);

  const getDevice = (id) =>
    devices.find((d) => d.deviceId === id) || {
      deviceId: id,
      hasInternet: id === 'phone-bridge',
      packetCount: 0,
      packetIds: [],
      packets: []
    };

  const sender = getDevice('phone-sender');
  const p1 = getDevice('phone-peer-1');
  const p2 = getDevice('phone-peer-2');
  const p3 = getDevice('phone-peer-3');
  const bridge = getDevice('phone-bridge');

  const runMeshAction = async (fn) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await refreshAll();
    } catch (err) {
      const msg = err.response?.data?.error || err.message;
      setError(msg);
      addLog('invalid', msg);
    } finally {
      setBusy(false);
    }
  };

  const handleGossip = () =>
    runMeshAction(async () => {
      await api.post('/api/mesh/gossip');
    });

  const handleFlush = () =>
    runMeshAction(async () => {
      const res = await api.post('/api/mesh/flush');
      setLastFlush(res.data);
    });

  const handleAdminReset = () =>
    runMeshAction(async () => {
      await api.post('/api/mesh/reset');
      setLastFlush(null);
    });

  const hopCards = [
    {
      title: 'HOP 0 — phone-sender',
      role: 'Originating Device (Offline)',
      node: sender,
      statusColor: 'text-cyan-400 border-cyan-500/40 bg-cyan-500/10'
    },
    {
      title: 'HOP 1 — phone-peer-1..3',
      role: '3 Virtual Peer Relays',
      node: {
        packetCount: p1.packetCount + p2.packetCount + p3.packetCount,
        packetIds: [...p1.packetIds, ...p2.packetIds, ...p3.packetIds].slice(0, 4),
        packets: [...(p1.packets || []), ...(p2.packets || []), ...(p3.packets || [])]
      },
      statusColor: 'text-amber-400 border-amber-500/40 bg-amber-500/10'
    },
    {
      title: 'HOP 2 — phone-bridge',
      role: 'Online Bridge Node',
      node: bridge,
      statusColor: 'text-emerald-400 border-emerald-500/40 bg-emerald-500/10'
    }
  ];

  const hasPacketsAnywhere =
    sender.packetCount + p1.packetCount + p2.packetCount + p3.packetCount + bridge.packetCount > 0;

  return (
    <div className="space-y-6">
      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono text-slate-300">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            <strong className="text-emerald-300">VIRTUAL BLE MESH SIMULATION:</strong> Software-simulated peer gossip and TTL decay (no physical Bluetooth hardware transfer).
          </span>
        </div>
        <Link
          to="/send"
          className="text-emerald-400 hover:text-emerald-300 font-semibold whitespace-nowrap"
        >
          + INJECT PACKET
        </Link>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-3 bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div>
              <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-400">
                Mesh Controls
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Advance encrypted packets hop-by-hop and trigger bridge ingestion.
              </p>
            </div>

            <div className="space-y-2 text-xs font-mono bg-[#050a07] border border-emerald-500/15 rounded-xl p-3.5">
              <div className="flex justify-between">
                <span className="text-slate-400">VIRTUAL NODES</span>
                <span className="text-slate-100 font-bold">{stats.virtualDevicesCount || 5}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">QUEUED PACKETS</span>
                <span className="text-amber-400 font-bold">{stats.packetsInMesh || 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">REDIS KEYS</span>
                <span className="text-emerald-400 font-bold">{stats.idempotencyCacheSize || 0}</span>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleGossip}
                disabled={busy}
                className="w-full py-2.5 px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-mono font-semibold flex items-center justify-center gap-2 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                RUN GOSSIP ROUND (TTL - 1)
              </button>

              <button
                type="button"
                onClick={handleFlush}
                disabled={busy}
                className="w-full py-2.5 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-mono font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <Zap className="w-4 h-4" />
                FLUSH BRIDGE NODE
              </button>

              {user?.role === 'admin' && (
                <button
                  type="button"
                  onClick={handleAdminReset}
                  disabled={busy}
                  className="w-full py-2 px-3.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-mono flex items-center justify-center gap-2 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  ADMIN: RESET GLOBAL MESH
                </button>
              )}
            </div>
          </div>

          {lastFlush && (
            <div className="p-3 rounded-xl bg-[#050a07] border border-emerald-500/20 text-[11px] font-mono space-y-1">
              <div className="text-slate-400">LAST FLUSH RESULT:</div>
              <div className="text-slate-200">
                Attempted: {lastFlush.uploadsAttempted} | Settled:{' '}
                <span className="text-emerald-400">
                  {(lastFlush.results || []).filter((r) => r.outcome === 'SETTLED').length}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Center Radial Node Map */}
        <div className="xl:col-span-5 bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-2">
              <Radio className="w-4 h-4" />
              Simulated Node Map
            </h2>
            <span className="text-[11px] font-mono text-slate-400">
              {hasPacketsAnywhere ? 'PACKETS ACTIVE' : 'IDLE'}
            </span>
          </div>

          <div className="relative flex-1 min-h-[300px] bg-[#050a07] border border-emerald-500/15 rounded-xl overflow-hidden flex items-center justify-center">
            <svg viewBox="0 0 420 300" className="w-full h-full max-h-[320px]">
              <circle cx="210" cy="150" r="45" fill="none" stroke="#13261c" strokeDasharray="3 3" />
              <circle cx="210" cy="150" r="90" fill="none" stroke="#13261c" strokeDasharray="4 4" />
              <circle cx="210" cy="150" r="132" fill="none" stroke="#13261c" strokeDasharray="4 4" />

              {[
                { x1: 68, y1: 150, x2: 165, y2: 75, active: p1.packetCount > 0 },
                { x1: 68, y1: 150, x2: 210, y2: 150, active: p2.packetCount > 0 },
                { x1: 68, y1: 150, x2: 165, y2: 225, active: p3.packetCount > 0 },
                { x1: 165, y1: 75, x2: 285, y2: 150, active: bridge.packetCount > 0 },
                { x1: 210, y1: 150, x2: 285, y2: 150, active: bridge.packetCount > 0 },
                { x1: 165, y1: 225, x2: 285, y2: 150, active: bridge.packetCount > 0 },
                { x1: 285, y1: 150, x2: 365, y2: 150, active: (stats.settledTransactions || 0) > 0 }
              ].map((edge, idx) => (
                <line
                  key={idx}
                  x1={edge.x1}
                  y1={edge.y1}
                  x2={edge.x2}
                  y2={edge.y2}
                  stroke={edge.active ? '#10b981' : '#1e3a2b'}
                  strokeWidth={edge.active ? 2 : 1.2}
                  strokeDasharray={edge.active ? '6 4' : '2 4'}
                >
                  {edge.active && (
                    <animate
                      attributeName="stroke-dashoffset"
                      from="20"
                      to="0"
                      dur="1.2s"
                      repeatCount="indefinite"
                    />
                  )}
                </line>
              ))}

              {[
                { x: 68, y: 150, label: 'sender', count: sender.packetCount, color: '#22d3ee' },
                { x: 165, y: 75, label: 'peer-1', count: p1.packetCount, color: '#f59e0b' },
                { x: 210, y: 150, label: 'peer-2', count: p2.packetCount, color: '#f59e0b' },
                { x: 165, y: 225, label: 'peer-3', count: p3.packetCount, color: '#f59e0b' },
                { x: 285, y: 150, label: 'bridge', count: bridge.packetCount, color: '#10b981' },
                { x: 365, y: 150, label: 'server', count: stats.settledTransactions || 0, color: '#10b981' }
              ].map((n) => (
                <g key={n.label}>
                  {n.count > 0 && (
                    <circle cx={n.x} cy={n.y} r="22" fill={n.color} opacity="0.18">
                      <animate attributeName="r" values="18;25;18" dur="2s" repeatCount="indefinite" />
                    </circle>
                  )}
                  <circle
                    cx={n.x}
                    cy={n.y}
                    r="16"
                    fill="#0a120d"
                    stroke={n.count > 0 ? n.color : '#284a36'}
                    strokeWidth="2"
                  />
                  <text
                    x={n.x}
                    y={n.y + 4}
                    textAnchor="middle"
                    fill="#f8fafc"
                    fontSize="10"
                    fontFamily="monospace"
                    fontWeight="bold"
                  >
                    {n.count}
                  </text>
                  <text
                    x={n.x}
                    y={n.y + 30}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    {n.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </div>

        {/* Live Event Log */}
        <div className="xl:col-span-4 bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-emerald-500/15">
            <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-2">
              <Terminal className="w-4 h-4" />
              Events Log
            </h2>
            <span className="text-[10px] font-mono text-emerald-400">LIVE SOCKET</span>
          </div>

          <div className="flex-1 max-h-[300px] overflow-y-auto space-y-2 pr-1 font-mono text-xs">
            {logs.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-slate-500 text-center px-4">
                No mesh events yet. Send a payment or run gossip to inspect live packet events.
              </div>
            ) : (
              logs.map((log, i) => (
                <div
                  key={i}
                  className="p-2.5 rounded-xl bg-[#050a07] border border-emerald-500/15 space-y-1"
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span
                      className={`font-bold uppercase ${
                        log.type === 'settled'
                          ? 'text-emerald-400'
                          : log.type === 'duplicate' || log.type === 'gossip'
                          ? 'text-amber-400'
                          : log.type === 'tamper' || log.type === 'invalid'
                          ? 'text-rose-400'
                          : 'text-cyan-400'
                      }`}
                    >
                      {log.type}
                    </span>
                    <span className="text-slate-500">{log.timestamp}</span>
                  </div>
                  <div className="text-[11px] text-slate-300 leading-relaxed break-words">
                    {log.message}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Hop-by-Hop Cards */}
      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5 space-y-4">
        <div>
          <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-400">
            Hop-by-Hop Simulated Delivery Flow
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">Packet counts and remaining TTL at each stage</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-7 gap-3 items-center">
          {hopCards.map((card, idx) => (
            <React.Fragment key={card.title}>
              <div className="lg:col-span-2 bg-[#050a07] border border-emerald-500/15 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono font-semibold text-slate-100">{card.title}</div>
                    <div className="text-[11px] text-slate-400">{card.role}</div>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${card.statusColor}`}>
                    {card.node.packetCount} PKT
                  </span>
                </div>

                <div className="bg-[#0a120d] border border-emerald-500/15 rounded-lg p-2.5 text-[11px] font-mono space-y-1">
                  <div className="flex justify-between text-slate-400">
                    <span>HELD PACKETS</span>
                    <span className="text-slate-200">{card.node.packetCount}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>AVG TTL</span>
                    <span className="text-emerald-400">
                      {card.node.packets && card.node.packets.length > 0
                        ? (
                            card.node.packets.reduce((s, p) => s + Number(p.ttl || 0), 0) /
                            card.node.packets.length
                          ).toFixed(1)
                        : '—'}
                    </span>
                  </div>
                </div>
              </div>

              {idx < hopCards.length - 1 && (
                <div className="hidden lg:flex justify-center text-emerald-400">
                  <ArrowRight className="w-5 h-5" />
                </div>
              )}
            </React.Fragment>
          ))}
        </div>

        <div className="bg-[#050a07] border border-emerald-500/25 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
              <Server className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-mono font-semibold text-slate-100">CENTRAL SETTLEMENT SERVER</div>
              <div className="text-[11px] font-mono text-slate-400">
                POST /api/bridge/ingest • Redis SET NX EX + RSA-2048 + ECDSA + MongoDB Tx
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono">
            <span className="text-emerald-400">SETTLED: {stats.settledTransactions || 0}</span>
            <span className="text-amber-400">PENDING: {stats.pendingTransactions || 0}</span>
            <span className="text-rose-400">REJECTED: {stats.rejectedTransactions || 0}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
