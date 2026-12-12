import React, { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Clock, X, Radio, FileSearch } from 'lucide-react';
import api from '../utils/api';
import { useMeshSocket } from '../context/MeshSocketContext';

export default function PaymentStatusPage() {
  const { id } = useParams();
  const { transactions } = useMeshSocket();
  const [tx, setTx] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchTx = useCallback(async () => {
    try {
      const res = await api.get(`/api/transactions/${id}`);
      setTx(res.data);
      setError('');
    } catch (err) {
      setError(err.response?.data?.error || 'Could not load payment status.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchTx();
  }, [fetchTx, transactions]);

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-8 text-center text-sm font-mono text-slate-400">
        Loading payment status...
      </div>
    );
  }

  if (error || !tx) {
    return (
      <div className="max-w-2xl mx-auto bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-8 text-center space-y-3">
        <p className="text-sm text-rose-300">{error || 'Payment not found.'}</p>
        <Link to="/transactions" className="inline-block text-xs font-mono text-emerald-400 hover:underline">
          Back to Transactions
        </Link>
      </div>
    );
  }

  const timeline =
    Array.isArray(tx.timeline) && tx.timeline.length > 0
      ? tx.timeline
      : [
          {
            step: 'initiated',
            label: 'You initiated and signed the payment',
            status: 'done',
            timestamp: tx.signedAt || tx.createdAt,
            detail: `${tx.senderVpa} → ${tx.receiverVpa}`
          },
          {
            step: 'mesh',
            label: 'Payment routed via mesh network',
            status: tx.status === 'PENDING' ? 'pending' : 'done',
            timestamp: tx.settledAt || tx.updatedAt || tx.createdAt,
            detail: tx.bridgeNodeId
          },
          {
            step: 'settlement',
            label:
              tx.status === 'SETTLED'
                ? 'Beneficiary received the payment'
                : tx.status === 'REJECTED'
                ? `Rejected (${tx.rejectionReason || 'failed'})`
                : 'Awaiting bridge settlement',
            status: tx.status === 'SETTLED' ? 'done' : tx.status === 'REJECTED' ? 'failed' : 'pending',
            timestamp: tx.settledAt,
            detail: ''
          }
        ];

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <Link
          to="/transactions"
          className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-400 hover:text-emerald-300"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> ALL TRANSACTIONS
        </Link>
        <span className="text-xs font-mono text-emerald-400">
          {tx.paymentId ? tx.paymentId.slice(0, 12) : tx._id}
        </span>
      </div>

      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-mono text-slate-400">PAYMENT AMOUNT</div>
          <div className="text-2xl font-bold font-mono text-slate-100 mt-0.5">
            ₹{parseFloat(tx.amount).toFixed(2)}
          </div>
          <div className="text-xs font-mono text-slate-400 mt-1">
            {tx.senderVpa} &rarr; <span className="text-emerald-300">{tx.receiverVpa}</span>
          </div>
        </div>
        <div
          className={`px-3.5 py-1.5 rounded border text-xs font-mono font-semibold w-max ${
            tx.status === 'SETTLED'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-400'
              : tx.status === 'PENDING'
              ? 'bg-amber-500/10 border-amber-500/35 text-amber-400'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-400'
          }`}
        >
          {tx.status}
        </div>
      </div>

      <div className="bg-[#0a120d] border border-emerald-500/20 rounded-2xl p-6 sm:p-8">
        <h2 className="text-xs font-mono uppercase tracking-wider text-emerald-400 mb-6">
          Payment Progress Timeline
        </h2>

        <div className="space-y-0">
          {timeline.map((item, idx) => {
            const isLast = idx === timeline.length - 1;
            const nodeColor =
              item.status === 'done'
                ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                : item.status === 'failed'
                ? 'bg-rose-500 text-white border-rose-400'
                : 'bg-amber-500/20 text-amber-400 border-amber-500';
            const lineColor =
              item.status === 'done'
                ? 'bg-emerald-500/70'
                : item.status === 'failed'
                ? 'bg-rose-500/50'
                : 'bg-emerald-500/15';

            return (
              <div key={item.step || idx} className="flex gap-4">
                <div className="flex flex-col items-center">
                  <div className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 ${nodeColor}`}>
                    {item.status === 'done' ? (
                      <Check className="w-4 h-4 stroke-[2.5]" />
                    ) : item.status === 'failed' ? (
                      <X className="w-4 h-4 stroke-[2.5]" />
                    ) : (
                      <Clock className="w-4 h-4" />
                    )}
                  </div>
                  {!isLast && <div className={`w-0.5 flex-1 min-h-[44px] my-1 ${lineColor}`} />}
                </div>

                <div className={`pb-7 ${isLast ? 'pb-0' : ''}`}>
                  <div className="text-sm sm:text-base font-semibold text-slate-100">{item.label}</div>
                  <div className="text-xs font-mono text-slate-400 mt-1">
                    {item.timestamp ? new Date(item.timestamp).toLocaleTimeString() : 'Waiting...'}
                  </div>
                  {item.detail && (
                    <div className="text-xs text-slate-400 mt-1">{item.detail}</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        {tx.status === 'PENDING' && (
          <Link
            to="/mesh"
            className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-slate-950 flex items-center gap-2"
          >
            <Radio className="w-4 h-4" /> Propagate &amp; Flush in Mesh Network
          </Link>
        )}
        <Link
          to={`/transactions/${tx._id || tx.paymentId}`}
          className="px-4 py-2.5 rounded-xl bg-[#0a120d] hover:bg-[#0e1a13] border border-emerald-500/25 text-xs font-semibold text-emerald-300 flex items-center gap-2"
        >
          <FileSearch className="w-4 h-4" /> View Server Verification Chain
        </Link>
      </div>
    </div>
  );
}
