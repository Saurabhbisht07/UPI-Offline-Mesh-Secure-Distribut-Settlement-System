const mongoose = require('mongoose');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const userService = require('./userService');

const inMemoryTransactions = [];

class SettlementService {
  getInMemoryTransactions() {
    return inMemoryTransactions;
  }

  clearInMemoryTransactions() {
    inMemoryTransactions.length = 0;
  }

  async createPendingTransaction({ paymentId, packetHash, senderVpa, receiverVpa, amount, signedAt, startDevice }) {
    const now = new Date();
    const timeline = [
      {
        step: 'initiated',
        label: 'Signed & encrypted on sender device',
        status: 'done',
        timestamp: new Date(signedAt || Date.now()),
        detail: `ECDSA-P256 signed & RSA-OAEP/AES-256-GCM encrypted by ${senderVpa}`
      },
      {
        step: 'mesh',
        label: 'Propagating through simulated BLE mesh',
        status: 'pending',
        timestamp: now,
        detail: `Injected into simulated node ${startDevice || 'phone-sender'}`
      },
      {
        step: 'settlement',
        label: 'Awaiting bridge upload & server settlement',
        status: 'pending',
        timestamp: now,
        detail: 'Pending bridge connectivity'
      }
    ];

    if (mongoose.connection.readyState === 1) {
      const existing = await Transaction.findOne({ $or: [{ paymentId }, { packetHash }] });
      if (existing) {
        const err = new Error('Duplicate paymentId or packetHash.');
        err.statusCode = 409;
        throw err;
      }

      const tx = await Transaction.create({
        paymentId,
        packetHash,
        senderVpa: String(senderVpa).toLowerCase(),
        receiverVpa: String(receiverVpa).toLowerCase(),
        amount: parseFloat(Number(amount).toFixed(2)),
        signedAt: new Date(signedAt || Date.now()),
        settledAt: null,
        bridgeNodeId: 'pending-mesh',
        hopCount: 0,
        status: 'PENDING',
        timeline,
        verificationChecks: []
      });
      return tx;
    }

    const dup = inMemoryTransactions.find(
      (t) => (paymentId && t.paymentId === paymentId) || t.packetHash === packetHash
    );
    if (dup) {
      const err = new Error('Duplicate paymentId or packetHash.');
      err.statusCode = 409;
      throw err;
    }

    const tx = {
      _id: 'in-mem-tx-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      paymentId,
      packetHash,
      senderVpa: String(senderVpa).toLowerCase(),
      receiverVpa: String(receiverVpa).toLowerCase(),
      amount: parseFloat(Number(amount).toFixed(2)),
      signedAt: new Date(signedAt || Date.now()),
      settledAt: null,
      bridgeNodeId: 'pending-mesh',
      hopCount: 0,
      status: 'PENDING',
      rejectionReason: null,
      timeline,
      verificationChecks: [],
      createdAt: now
    };
    inMemoryTransactions.unshift(tx);
    return tx;
  }

  async addMeshHopEvent(paymentId, detail) {
    if (!paymentId) return;
    if (mongoose.connection.readyState === 1) {
      await Transaction.updateOne(
        { paymentId, status: 'PENDING' },
        {
          $set: { 'timeline.$[el].detail': detail, 'timeline.$[el].timestamp': new Date() }
        },
        { arrayFilters: [{ 'el.step': 'mesh' }] }
      ).catch(() => {});
    } else {
      const tx = inMemoryTransactions.find((t) => t.paymentId === paymentId && t.status === 'PENDING');
      if (tx && tx.timeline) {
        const meshStep = tx.timeline.find((s) => s.step === 'mesh');
        if (meshStep) {
          meshStep.detail = detail;
          meshStep.timestamp = new Date();
        }
      }
    }
  }

  async getTransactionsForUser(vpa, limit = 50) {
    const normalized = String(vpa || '').trim().toLowerCase();
    if (mongoose.connection.readyState === 1) {
      return Transaction.find({
        $or: [{ senderVpa: normalized }, { receiverVpa: normalized }]
      })
        .sort({ createdAt: -1, settledAt: -1 })
        .limit(limit)
        .lean();
    }
    return inMemoryTransactions
      .filter((t) => t.senderVpa === normalized || t.receiverVpa === normalized)
      .slice(0, limit);
  }

  async getTransactionByIdForUser(id, vpa) {
    const normalized = String(vpa || '').trim().toLowerCase();
    if (mongoose.connection.readyState === 1) {
      const query = mongoose.Types.ObjectId.isValid(id)
        ? { _id: id, $or: [{ senderVpa: normalized }, { receiverVpa: normalized }] }
        : { paymentId: id, $or: [{ senderVpa: normalized }, { receiverVpa: normalized }] };
      return Transaction.findOne(query).lean();
    }
    return (
      inMemoryTransactions.find(
        (t) =>
          (t._id === id || t.paymentId === id) &&
          (t.senderVpa === normalized || t.receiverVpa === normalized)
      ) || null
    );
  }

  async getStatsForUser(vpa) {
    const normalized = String(vpa || '').trim().toLowerCase();
    if (mongoose.connection.readyState === 1) {
      const userFilter = { $or: [{ senderVpa: normalized }, { receiverVpa: normalized }] };
      const [settledCount, rejectedCount, pendingCount] = await Promise.all([
        Transaction.countDocuments({ ...userFilter, status: 'SETTLED' }),
        Transaction.countDocuments({ ...userFilter, status: 'REJECTED' }),
        Transaction.countDocuments({ ...userFilter, status: 'PENDING' })
      ]);
      return { settledCount, rejectedCount, pendingCount };
    }

    const txs = inMemoryTransactions.filter(
      (t) => t.senderVpa === normalized || t.receiverVpa === normalized
    );
    return {
      settledCount: txs.filter((t) => t.status === 'SETTLED').length,
      rejectedCount: txs.filter((t) => t.status === 'REJECTED').length,
      pendingCount: txs.filter((t) => t.status === 'PENDING').length
    };
  }

  buildFinalTimeline(existingTimeline, instruction, bridgeNodeId, hopCount, status, reason = null) {
    const now = new Date();
    const signedAtDate = new Date(instruction.signedAt || Date.now());
    const base = Array.isArray(existingTimeline) && existingTimeline.length >= 2
      ? existingTimeline.map((item) => ({ ...item }))
      : [
          {
            step: 'initiated',
            label: 'Signed & encrypted on sender device',
            status: 'done',
            timestamp: signedAtDate,
            detail: `Signed by ${instruction.senderVpa}`
          },
          {
            step: 'mesh',
            label: 'Propagated through simulated BLE mesh',
            status: 'done',
            timestamp: now,
            detail: `Uploaded by ${bridgeNodeId} (${hopCount} hop${hopCount === 1 ? '' : 's'})`
          }
        ];

    const meshNode = base.find((b) => b.step === 'mesh');
    if (meshNode) {
      meshNode.status = 'done';
      meshNode.timestamp = now;
      meshNode.detail = `Bridge ${bridgeNodeId} uploaded after ${hopCount} simulated hop(s)`;
    }

    const filtered = base.filter((b) => b.step !== 'settlement');
    filtered.push({
      step: 'settlement',
      label: status === 'SETTLED' ? 'Receiver settled & ledger updated' : `Rejected (${reason || 'failed'})`,
      status: status === 'SETTLED' ? 'done' : 'failed',
      timestamp: now,
      detail:
        status === 'SETTLED'
          ? `₹${Number(instruction.amount).toFixed(2)} debited from ${instruction.senderVpa} and credited to ${instruction.receiverVpa}`
          : `Settlement rejected: ${reason || 'verification_failed'}`
    });

    return filtered;
  }

  async settle(instruction, packetHash, bridgeNodeId, hopCount, verificationChecks = []) {
    const senderVpa = String(instruction.senderVpa || '').trim().toLowerCase();
    const receiverVpa = String(instruction.receiverVpa || '').trim().toLowerCase();
    const amount = Number(instruction.amount);
    const { signedAt, paymentId } = instruction;

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Amount must be a positive number');
    }
    if (senderVpa === receiverVpa) {
      throw new Error('Sender and receiver VPA cannot be the same');
    }

    if (mongoose.connection.readyState === 1) {
      let session = null;
      try {
        session = await mongoose.startSession();
        session.startTransaction();
      } catch {
        session = null;
      }

      const runDbSettlement = async (opts) => {
        // DB-level unique paymentId / packetHash check even if Redis was cleared
        const existingTx = await Transaction.findOne(
          paymentId ? { $or: [{ paymentId }, { packetHash }] } : { packetHash },
          null,
          opts
        );

        if (existingTx && existingTx.status !== 'PENDING') {
          return { duplicate: true, transaction: existingTx };
        }

        const sender = await User.findOne({ vpa: senderVpa }, null, opts);
        const receiver = await User.findOne({ vpa: receiverVpa }, null, opts);

        if (!sender) throw new Error(`Unknown sender VPA: ${senderVpa}`);
        if (!receiver) throw new Error(`Unknown receiver VPA: ${receiverVpa}`);

        if (sender.balance < amount) {
          const rejectedTx = await this.recordRejected(
            { ...instruction, senderVpa, receiverVpa, amount },
            packetHash,
            bridgeNodeId,
            hopCount,
            'insufficient_balance',
            verificationChecks,
            opts,
            existingTx
          );
          return { duplicate: false, transaction: rejectedTx };
        }

        const debitedSender = await User.findOneAndUpdate(
          { _id: sender._id, balance: { $gte: amount } },
          { $inc: { balance: -amount, version: 1 } },
          { new: true, ...opts }
        );

        if (!debitedSender) {
          const rejectedTx = await this.recordRejected(
            { ...instruction, senderVpa, receiverVpa, amount },
            packetHash,
            bridgeNodeId,
            hopCount,
            'insufficient_balance',
            verificationChecks,
            opts,
            existingTx
          );
          return { duplicate: false, transaction: rejectedTx };
        }

        await User.findOneAndUpdate(
          { _id: receiver._id },
          { $inc: { balance: amount, version: 1 } },
          { new: true, ...opts }
        );

        const settledAt = new Date();
        const finalTimeline = this.buildFinalTimeline(
          existingTx?.timeline,
          { ...instruction, senderVpa, receiverVpa, amount },
          bridgeNodeId,
          hopCount,
          'SETTLED'
        );

        if (existingTx) {
          existingTx.packetHash = packetHash;
          existingTx.settledAt = settledAt;
          existingTx.bridgeNodeId = bridgeNodeId;
          existingTx.hopCount = hopCount;
          existingTx.status = 'SETTLED';
          existingTx.rejectionReason = null;
          existingTx.timeline = finalTimeline;
          existingTx.verificationChecks = verificationChecks;
          await existingTx.save(opts);
          return { duplicate: false, transaction: existingTx };
        }

        const tx = new Transaction({
          paymentId: paymentId || undefined,
          packetHash,
          senderVpa,
          receiverVpa,
          amount: parseFloat(amount.toFixed(2)),
          signedAt: new Date(signedAt),
          settledAt,
          bridgeNodeId,
          hopCount,
          status: 'SETTLED',
          timeline: finalTimeline,
          verificationChecks
        });
        await tx.save(opts);
        return { duplicate: false, transaction: tx };
      };

      try {
        const opts = session ? { session } : {};
        const result = await runDbSettlement(opts);
        if (session) await session.commitTransaction();
        return result;
      } catch (err) {
        if (session) {
          await session.abortTransaction().catch(() => {});
        }
        if (err && err.code === 11000) {
          return { duplicate: true, transaction: null };
        }
        if (
          session &&
          (err.code === 20 || /Transaction numbers are only allowed on a replica set/i.test(err.message))
        ) {
          try {
            return await runDbSettlement({});
          } catch (innerErr) {
            if (innerErr && innerErr.code === 11000) {
              return { duplicate: true, transaction: null };
            }
            throw innerErr;
          }
        }
        throw err;
      } finally {
        if (session) session.endSession();
      }
    }

    // In-memory settlement fallback (also enforces unique paymentId & packetHash even if Redis cleared)
    const existingTx = inMemoryTransactions.find(
      (t) => (paymentId && t.paymentId === paymentId) || t.packetHash === packetHash
    );
    if (existingTx && existingTx.status !== 'PENDING') {
      return { duplicate: true, transaction: existingTx };
    }

    const sender = await userService.findByVpa(senderVpa);
    const receiver = await userService.findByVpa(receiverVpa);

    if (!sender) throw new Error(`Unknown sender VPA: ${senderVpa}`);
    if (!receiver) throw new Error(`Unknown receiver VPA: ${receiverVpa}`);

    if (sender.balance < amount) {
      const rejectedTx = await this.recordRejected(
        { ...instruction, senderVpa, receiverVpa, amount },
        packetHash,
        bridgeNodeId,
        hopCount,
        'insufficient_balance',
        verificationChecks,
        {},
        existingTx
      );
      return { duplicate: false, transaction: rejectedTx };
    }

    sender.balance = parseFloat((sender.balance - amount).toFixed(2));
    receiver.balance = parseFloat((receiver.balance + amount).toFixed(2));
    sender.version = (sender.version || 0) + 1;
    receiver.version = (receiver.version || 0) + 1;

    const settledAt = new Date();
    const finalTimeline = this.buildFinalTimeline(
      existingTx?.timeline,
      { ...instruction, senderVpa, receiverVpa, amount },
      bridgeNodeId,
      hopCount,
      'SETTLED'
    );

    if (existingTx) {
      existingTx.packetHash = packetHash;
      existingTx.settledAt = settledAt;
      existingTx.bridgeNodeId = bridgeNodeId;
      existingTx.hopCount = hopCount;
      existingTx.status = 'SETTLED';
      existingTx.rejectionReason = null;
      existingTx.timeline = finalTimeline;
      existingTx.verificationChecks = verificationChecks;
      return { duplicate: false, transaction: existingTx };
    }

    const tx = {
      _id: 'in-mem-tx-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      paymentId: paymentId || null,
      packetHash,
      senderVpa,
      receiverVpa,
      amount: parseFloat(amount.toFixed(2)),
      signedAt: new Date(signedAt),
      settledAt,
      bridgeNodeId,
      hopCount,
      status: 'SETTLED',
      rejectionReason: null,
      timeline: finalTimeline,
      verificationChecks,
      createdAt: new Date()
    };

    inMemoryTransactions.unshift(tx);
    return { duplicate: false, transaction: tx };
  }

  async recordRejected(
    instruction,
    packetHash,
    bridgeNodeId,
    hopCount,
    rejectionReason = 'rejected',
    verificationChecks = [],
    opts = {},
    existingTx = null
  ) {
    const settledAt = new Date();
    const finalTimeline = this.buildFinalTimeline(
      existingTx?.timeline,
      instruction,
      bridgeNodeId,
      hopCount,
      'REJECTED',
      rejectionReason
    );

    if (mongoose.connection.readyState === 1) {
      const target =
        existingTx ||
        (await Transaction.findOne(
          instruction.paymentId
            ? { $or: [{ paymentId: instruction.paymentId }, { packetHash }] }
            : { packetHash },
          null,
          opts
        ));

      if (target && target.status !== 'PENDING') {
        return target;
      }

      if (target) {
        target.packetHash = packetHash;
        target.settledAt = settledAt;
        target.bridgeNodeId = bridgeNodeId;
        target.hopCount = hopCount;
        target.status = 'REJECTED';
        target.rejectionReason = rejectionReason;
        target.timeline = finalTimeline;
        target.verificationChecks = verificationChecks;
        return await target.save(opts);
      }

      const tx = new Transaction({
        paymentId: instruction.paymentId || undefined,
        packetHash,
        senderVpa: instruction.senderVpa,
        receiverVpa: instruction.receiverVpa,
        amount: instruction.amount,
        signedAt: new Date(instruction.signedAt || Date.now()),
        settledAt,
        bridgeNodeId,
        hopCount,
        status: 'REJECTED',
        rejectionReason,
        timeline: finalTimeline,
        verificationChecks
      });
      return await tx.save(opts);
    }

    const target =
      existingTx ||
      inMemoryTransactions.find(
        (t) =>
          (instruction.paymentId && t.paymentId === instruction.paymentId) || t.packetHash === packetHash
      );

    if (target && target.status !== 'PENDING') {
      return target;
    }

    if (target) {
      target.packetHash = packetHash;
      target.settledAt = settledAt;
      target.bridgeNodeId = bridgeNodeId;
      target.hopCount = hopCount;
      target.status = 'REJECTED';
      target.rejectionReason = rejectionReason;
      target.timeline = finalTimeline;
      target.verificationChecks = verificationChecks;
      return target;
    }

    const tx = {
      _id: 'in-mem-tx-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      paymentId: instruction.paymentId || null,
      packetHash,
      senderVpa: instruction.senderVpa,
      receiverVpa: instruction.receiverVpa,
      amount: instruction.amount,
      signedAt: new Date(instruction.signedAt || Date.now()),
      settledAt,
      bridgeNodeId,
      hopCount,
      status: 'REJECTED',
      rejectionReason,
      timeline: finalTimeline,
      verificationChecks,
      createdAt: new Date()
    };
    inMemoryTransactions.unshift(tx);
    return tx;
  }
}

module.exports = new SettlementService();
