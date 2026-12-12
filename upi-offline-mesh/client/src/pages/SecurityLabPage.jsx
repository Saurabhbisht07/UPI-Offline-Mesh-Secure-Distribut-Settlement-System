import React, { useMemo, useState } from 'react';
import {
  ShieldAlert,
  Copy,
  Layers,
  Eye,
  Lock,
  CheckCircle2,
  XCircle,
  Activity
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip
} from 'recharts';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import { useMeshSocket } from '../context/MeshSocketContext';
import { signAndEncryptPayment } from '../utils/webCrypto';

export default function SecurityLabPage() {
  const { user, keyStatus } = useAuth();
  const { devices, recipients, transactions, stats, refreshAll } = useMeshSocket();

  const [targetVpa, setTargetVpa] = useState('');
  const [testAmount, setTestAmount] = useState('50');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [labResults, setLabResults] = useState([]);
  const [selectedPacket, setSelectedPacket] = useState(null);

  const effectiveRecipient = targetVpa || recipients[0]?.vpa || '';

  const allMeshPackets = useMemo(() => {
    const list = [];
    devices.forEach((d) => {
      (d.packets || []).forEach((p) => {
        list.push({
          ...p,
          heldBy: d.deviceId,
          hasInternet: d.hasInternet
        });
      });
    });
    return list;
  }, [devices]);

  const activeInspectedPacket = selectedPacket || allMeshPackets[0] || null;

  const outcomeData = useMemo(() => {
    const settled = transactions.filter((t) => t.status === 'SETTLED').length;
    const pending = transactions.filter((t) => t.status === 'PENDING').length;
    const rejected = transactions.filter((t) => t.status === 'REJECTED').length;
    return [
      { name: 'Settled', value: settled, color: '#10b981' },
      { name: 'Pending', value: pending, color: '#f59e0b' },
      { name: 'Rejected', value: rejected, color: '#ef4444' }
    ].filter((d) => d.value > 0);
  }, [transactions]);

  const labRunStats = useMemo(() => {
    const counts = { Tamper: 0, Replay: 0, Concurrent: 0 };
    labResults.forEach((r) => {
      if (r.kind === 'tamper') counts.Tamper += 1;
      if (r.kind === 'replay') counts.Replay += 1;
      if (r.kind === 'concurrent') counts.Concurrent += 1;
    });
    return [
      { name: 'Tamper', runs: counts.Tamper },
      { name: 'Replay', runs: counts.Replay },
      { name: '3-Bridge', runs: counts.Concurrent }
    ];
  }, [labResults]);

  const runSecurityTest = async (kind, endpoint, label) => {
    setError('');
    if (!effectiveRecipient) {
      setError('Register at least one other user so you can sign a test transfer to them.');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      setError('Enter your 4-digit PIN to sign this test packet in your browser.');
      return;
    }
    if (!keyStatus.ready) {
      setError('Device signing key not ready. Sync it in Profile first.');
      return;
    }

    const parsedAmt = parseFloat(testAmount);
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      setError('Enter a valid positive test amount.');
      return;
    }

    setBusy(true);
    try {
      const keyRes = await api.get('/api/server-key');
      const { paymentId, ciphertext } = await signAndEncryptPayment({
        senderVpa: user.vpa,
        receiverVpa: effectiveRecipient,
        amount: parsedAmt,
        pin,
        serverPublicKeyBase64: keyRes.data.publicKey
      });

      const res = await api.post(endpoint, { ciphertext });
      const data = res.data;

      setSelectedPacket({
        packetId: data.packet?.packetId || paymentId,
        heldBy: 'security-lab',
        ttl: 5,
        createdAt: Date.now(),
        ciphertext: data.packet?.ciphertext || ciphertext
      });

      setLabResults((prev) =>
        [
          {
            id: `${Date.now()}-${Math.random()}`,
            kind,
            label,
            timestamp: new Date().toLocaleTimeString(),
            summary: data.description,
            data
          },
          ...prev
        ].slice(0, 12)
      );

      await refreshAll();
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-4 grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs font-mono">
        <div>
          <div className="text-slate-400">SIGNING IDENTITY</div>
          <div className="font-semibold text-emerald-300 mt-0.5 truncate">{user?.vpa}</div>
        </div>
        <div>
          <div className="text-slate-400">SETTLED / REJECTED</div>
          <div className="font-semibold text-slate-100 mt-0.5">
            <span className="text-emerald-400">{stats.settledTransactions || 0}</span> /{' '}
            <span className="text-rose-400">{stats.rejectedTransactions || 0}</span>
          </div>
        </div>
        <div>
          <div className="text-slate-400">REDIS KEYS</div>
          <div className="font-semibold text-amber-400 mt-0.5">
            {stats.idempotencyCacheSize || 0}
          </div>
        </div>
        <div>
          <div className="text-slate-400">MESH PACKETS</div>
          <div className="font-semibold text-slate-100 mt-0.5">
            {allMeshPackets.length}
          </div>
        </div>
      </div>

      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-400">
              Client-Signed Security Simulations
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Each test packet is signed locally with your ECDSA key before hitting the server pipeline.
            </p>
          </div>
          <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 w-max">
            USER-SCOPED LAB
          </span>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
          <div>
            <label className="block text-slate-400 mb-1">RECIPIENT VPA</label>
            <select
              value={effectiveRecipient}
              onChange={(e) => setTargetVpa(e.target.value)}
              className="w-full bg-[#050a07] border border-emerald-500/20 rounded-xl px-3 py-2.5 text-slate-200"
            >
              {recipients.length === 0 ? (
                <option value="">No other registered users</option>
              ) : (
                recipients.map((r) => (
                  <option key={r.vpa} value={r.vpa}>
                    {r.name} ({r.vpa})
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="block text-slate-400 mb-1">AMOUNT (₹)</label>
            <input
              type="number"
              min="1"
              value={testAmount}
              onChange={(e) => setTestAmount(e.target.value)}
              className="w-full bg-[#050a07] border border-emerald-500/20 rounded-xl px-3 py-2.5 text-slate-200"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">4-DIGIT APP PIN</label>
            <input
              type="password"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••"
              className="w-full bg-[#050a07] border border-emerald-500/20 rounded-xl px-3 py-2.5 text-slate-200"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => runSecurityTest('tamper', '/api/demo/tamper', 'Tamper Ciphertext')}
            className="p-3.5 rounded-xl bg-[#050a07] hover:bg-[#0e1a13] border border-rose-500/35 hover:border-rose-400 text-left transition-colors space-y-1"
          >
            <div className="flex items-center gap-2 text-xs font-mono font-semibold text-rose-300">
              <ShieldAlert className="w-4 h-4" />
              1. TAMPER CIPHERTEXT
            </div>
            <p className="text-[11px] text-slate-400">
              Flips 1 byte of encrypted packet; verifies AES-256-GCM tag failure.
            </p>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => runSecurityTest('replay', '/api/demo/replay', 'Replay Attack')}
            className="p-3.5 rounded-xl bg-[#050a07] hover:bg-[#0e1a13] border border-amber-500/35 hover:border-amber-400 text-left transition-colors space-y-1"
          >
            <div className="flex items-center gap-2 text-xs font-mono font-semibold text-amber-300">
              <Copy className="w-4 h-4" />
              2. REPLAY ATTACK
            </div>
            <p className="text-[11px] text-slate-400">
              Submits identical packet twice; verifies duplicate is dropped.
            </p>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runSecurityTest('concurrent', '/api/demo/concurrent-duplicate', '3 Concurrent Bridges')
            }
            className="p-3.5 rounded-xl bg-[#050a07] hover:bg-[#0e1a13] border border-emerald-500/35 hover:border-emerald-400 text-left transition-colors space-y-1"
          >
            <div className="flex items-center gap-2 text-xs font-mono font-semibold text-emerald-300">
              <Layers className="w-4 h-4" />
              3. 3 CONCURRENT BRIDGES
            </div>
            <p className="text-[11px] text-slate-400">
              Posts same packet from 3 bridges at once; settles exactly once.
            </p>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5">
              <h3 className="text-xs font-mono uppercase text-emerald-400 mb-3">Ledger Outcomes</h3>
              {outcomeData.length === 0 ? (
                <div className="h-44 border border-dashed border-emerald-500/20 rounded-xl flex items-center justify-center text-xs text-slate-500">
                  No settled or rejected payments yet.
                </div>
              ) : (
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={outcomeData} dataKey="value" innerRadius={44} outerRadius={64} paddingAngle={3}>
                        {outcomeData.map((e) => (
                          <Cell key={e.name} fill={e.color} stroke="none" />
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
                </div>
              )}
            </div>

            <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5">
              <h3 className="text-xs font-mono uppercase text-emerald-400 mb-3">Session Lab Runs</h3>
              {labResults.length === 0 ? (
                <div className="h-44 border border-dashed border-emerald-500/20 rounded-xl flex items-center justify-center text-xs text-slate-500">
                  Trigger a security test above to view counts.
                </div>
              ) : (
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={labRunStats}>
                      <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                      <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#07100b',
                          border: '1px solid #10b98140',
                          borderRadius: '0.75rem',
                          fontSize: '12px'
                        }}
                      />
                      <Bar dataKey="runs" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-2">
              <Activity className="w-4 h-4" />
              Execution Feed
            </h3>

            {labResults.length === 0 ? (
              <div className="p-8 border border-dashed border-emerald-500/20 rounded-xl text-center text-xs text-slate-500">
                No tests executed yet.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                {labResults.map((item) => (
                  <div
                    key={item.id}
                    className="bg-[#050a07] border border-emerald-500/15 rounded-xl p-3.5 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-100">{item.label}</span>
                      <span className="font-mono text-[11px] text-slate-500">{item.timestamp}</span>
                    </div>
                    <p className="text-slate-400">{item.summary}</p>
                    <div className="font-mono text-[11px] flex flex-wrap gap-2">
                      {item.kind === 'tamper' && (
                        <span className="px-2 py-0.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-300 flex items-center gap-1">
                          <XCircle className="w-3 h-3" /> {item.data.result?.outcome}: {item.data.result?.reason}
                        </span>
                      )}
                      {item.kind === 'replay' && (
                        <>
                          <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                            1st: {item.data.firstIngest?.outcome}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300">
                            Replay: {item.data.replayIngest?.outcome}
                          </span>
                        </>
                      )}
                      {item.kind === 'concurrent' && (
                        <>
                          <span className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Settled: {item.data.settledCount}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300">
                            Dropped: {item.data.duplicateCount}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Packet Inspector */}
        <div className="xl:col-span-5 bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-emerald-500/15 pb-3">
              <h3 className="text-xs font-mono uppercase tracking-wider text-emerald-400 flex items-center gap-2">
                <Eye className="w-4 h-4" />
                Packet Inspector
              </h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 flex items-center gap-1">
                <Lock className="w-3 h-3" /> WIRE VIEW
              </span>
            </div>

            {allMeshPackets.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {allMeshPackets.map((pkt, idx) => (
                  <button
                    type="button"
                    key={`${pkt.packetId}-${pkt.heldBy}-${idx}`}
                    onClick={() => setSelectedPacket(pkt)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono whitespace-nowrap ${
                      activeInspectedPacket?.packetId === pkt.packetId &&
                      activeInspectedPacket?.heldBy === pkt.heldBy
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-[#050a07] border-emerald-500/15 text-slate-400'
                    }`}
                  >
                    #{pkt.packetId.slice(0, 8)} ({pkt.heldBy})
                  </button>
                ))}
              </div>
            )}

            {!activeInspectedPacket ? (
              <div className="p-8 border border-dashed border-emerald-500/20 rounded-xl text-center text-xs text-slate-500">
                No packet selected. Inject a payment or run a test to inspect raw wire ciphertext.
              </div>
            ) : (
              <div className="bg-[#050a07] border border-emerald-500/15 rounded-xl p-4 space-y-3 text-xs font-mono">
                <div className="space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">PACKET ID</span>
                    <span className="text-emerald-300 truncate">{activeInspectedPacket.packetId}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">NODE</span>
                    <span className="text-slate-200">{activeInspectedPacket.heldBy}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">TTL</span>
                    <span className="text-amber-300">{activeInspectedPacket.ttl}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">CREATED</span>
                    <span className="text-slate-300">
                      {new Date(activeInspectedPacket.createdAt).toLocaleTimeString()}
                    </span>
                  </div>
                </div>

                <div>
                  <div className="text-slate-500 mb-1">OPAQUE RSA-2048 + AES-256-GCM CIPHERTEXT:</div>
                  <div className="bg-[#0a120d] border border-emerald-500/15 rounded-lg p-2.5 text-[10px] text-emerald-300/85 break-all max-h-40 overflow-y-auto leading-relaxed">
                    {activeInspectedPacket.ciphertext}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] font-sans text-emerald-200">
                  Intermediate nodes see only opaque ciphertext and TTL. VPA, amount, PIN, and signature stay hidden until server decryption.
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
