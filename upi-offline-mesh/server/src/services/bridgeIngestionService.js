const cryptoService = require('../crypto/hybridCryptoService');
const signatureService = require('../crypto/signatureService');
const idempotencyService = require('./idempotencyService');
const settlementService = require('./settlementService');
const userService = require('./userService');

class BridgeIngestionService {
  getMaxAgeSeconds() {
    return parseInt(process.env.PACKET_MAX_AGE || process.env.PACKET_MAX_AGE_SECONDS || '86400', 10);
  }

  getMaxTxnAmount() {
    return parseFloat(process.env.MAX_TXN_AMOUNT || '100000');
  }

  addCheck(checks, name, label, passed, detail) {
    checks.push({
      name,
      label,
      passed,
      timestamp: new Date(),
      detail
    });
  }

  async ingest(packet, bridgeNodeId = 'unknown', hopCount = 0, options = {}) {
    const checks = [];

    try {
      if (!packet || typeof packet.ciphertext !== 'string' || !packet.ciphertext.trim()) {
        this.addCheck(checks, 'envelope', 'Packet Envelope Check', false, 'Missing Base64 ciphertext');
        return {
          outcome: 'INVALID',
          packetHash: '?',
          reason: 'missing_ciphertext',
          transactionId: null,
          checks
        };
      }

      // 1. Hash the ciphertext
      const packetHash = cryptoService.hashCiphertext(packet.ciphertext);

      // 2. Atomic Redis Idempotency Claim Gate
      const isClaimed = await idempotencyService.claim(packetHash);
      if (!isClaimed) {
        this.addCheck(
          checks,
          'redis_idempotency',
          'Redis Atomic Idempotency (SET NX EX)',
          false,
          `Duplicate ciphertext hash ${packetHash.substring(0, 12)}... dropped`
        );
        console.log(
          `[Ingestion] DUPLICATE packet ${packetHash.substring(0, 12)}... from bridge ${bridgeNodeId} — dropped`
        );
        return {
          outcome: 'DUPLICATE_DROPPED',
          packetHash,
          reason: 'duplicate_claimed',
          transactionId: null,
          checks
        };
      }
      this.addCheck(
        checks,
        'redis_idempotency',
        'Redis Atomic Idempotency (SET NX EX)',
        true,
        `First claim on SHA-256 hash ${packetHash.substring(0, 12)}...`
      );

      // 3. Hybrid RSA-OAEP + AES-256-GCM Decryption & Auth Tag Verification
      let instruction;
      try {
        instruction = cryptoService.decrypt(packet.ciphertext);
        this.addCheck(
          checks,
          'hybrid_decrypt',
          'RSA-OAEP + AES-256-GCM Tag Verification',
          true,
          '128-bit GCM authentication tag verified; payload decrypted'
        );
      } catch (err) {
        this.addCheck(
          checks,
          'hybrid_decrypt',
          'RSA-OAEP + AES-256-GCM Tag Verification',
          false,
          `Ciphertext tampered or malformed: ${err.message}`
        );
        console.warn(
          `[Ingestion] Decryption failed for packet ${packetHash.substring(0, 12)}...: ${err.message}`
        );
        return {
          outcome: 'INVALID',
          packetHash,
          reason: 'decryption_failed',
          transactionId: null,
          checks
        };
      }

      // 4. Payload field validation
      const amount = Number(instruction.amount);
      const maxAmount = this.getMaxTxnAmount();
      if (
        !instruction.paymentId ||
        !instruction.senderVpa ||
        !instruction.receiverVpa ||
        !instruction.nonce ||
        !instruction.signedAt ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount > maxAmount
      ) {
        this.addCheck(checks, 'payload_schema', 'Instruction Schema & Limits', false, 'Invalid payload fields or amount out of bounds');
        return {
          outcome: 'INVALID',
          packetHash,
          reason: 'invalid_payload',
          transactionId: null,
          checks
        };
      }
      this.addCheck(
        checks,
        'payload_schema',
        'Instruction Schema & Limits',
        true,
        `Valid paymentId ${String(instruction.paymentId).substring(0, 8)}..., amount ₹${amount.toFixed(2)}`
      );

      // 5. Freshness Window (Replay Attack Protection)
      const now = Date.now();
      const ageSeconds = (now - Number(instruction.signedAt)) / 1000;
      const maxAgeSeconds = this.getMaxAgeSeconds();

      if (ageSeconds > maxAgeSeconds) {
        this.addCheck(
          checks,
          'freshness',
          'Timestamp Freshness Window',
          false,
          `Packet age ${Math.round(ageSeconds)}s exceeds max ${maxAgeSeconds}s`
        );
        await settlementService.recordRejected(instruction, packetHash, bridgeNodeId, hopCount, 'stale_packet', checks);
        return {
          outcome: 'INVALID',
          packetHash,
          reason: 'stale_packet',
          transactionId: null,
          checks
        };
      }
      if (ageSeconds < -300) {
        this.addCheck(checks, 'freshness', 'Timestamp Freshness Window', false, 'Packet timestamp is in the future');
        await settlementService.recordRejected(instruction, packetHash, bridgeNodeId, hopCount, 'future_dated', checks);
        return {
          outcome: 'INVALID',
          packetHash,
          reason: 'future_dated',
          transactionId: null,
          checks
        };
      }
      this.addCheck(
        checks,
        'freshness',
        'Timestamp Freshness Window',
        true,
        `Age ${Math.max(0, Math.round(ageSeconds))}s within ${maxAgeSeconds}s window`
      );

      // 6. Sender Identity & ECDSA Signature Verification
      const senderVpa = String(instruction.senderVpa).trim().toLowerCase();
      if (options.expectedSenderVpa && options.expectedSenderVpa.toLowerCase() !== senderVpa) {
        this.addCheck(
          checks,
          'signature',
          'Sender ECDSA-P256 Signature',
          false,
          'Signed senderVpa does not match authenticated user'
        );
        return {
          outcome: 'INVALID',
          packetHash,
          reason: 'sender_mismatch',
          transactionId: null,
          checks
        };
      }

      const sender = await userService.findByVpa(senderVpa);
      if (!sender) {
        this.addCheck(checks, 'signature', 'Sender ECDSA-P256 Signature', false, `Unknown sender ${senderVpa}`);
        return {
          outcome: 'INVALID',
          packetHash,
          reason: 'unknown_sender',
          transactionId: null,
          checks
        };
      }

      if (!sender.publicKey) {
        this.addCheck(
          checks,
          'signature',
          'Sender ECDSA-P256 Signature',
          false,
          'Sender has not registered a device signing public key'
        );
        await settlementService.recordRejected(instruction, packetHash, bridgeNodeId, hopCount, 'missing_public_key', checks);
        return {
          outcome: 'INVALID',
          packetHash,
          reason: 'missing_public_key',
          transactionId: null,
          checks
        };
      }

      const sigValid = signatureService.verifySignature(instruction, instruction.signature, sender.publicKey);
      if (!sigValid) {
        this.addCheck(
          checks,
          'signature',
          'Sender ECDSA-P256 Signature',
          false,
          `Signature verification failed against ${senderVpa}'s registered public key`
        );
        await settlementService.recordRejected(instruction, packetHash, bridgeNodeId, hopCount, 'invalid_signature', checks);
        return {
          outcome: 'INVALID',
          packetHash,
          reason: 'invalid_signature',
          transactionId: null,
          checks
        };
      }
      this.addCheck(
        checks,
        'signature',
        'Sender ECDSA-P256 Signature',
        true,
        `Verified sender identity ${senderVpa} using registered ECDSA public key`
      );

      // 7. Demo PIN Verification (with attempt limits)
      if (!instruction.pin) {
        this.addCheck(checks, 'pin', 'Demo PIN Verification', false, 'Missing 4-digit demo PIN in signed payload');
        await settlementService.recordRejected(instruction, packetHash, bridgeNodeId, hopCount, 'missing_pin', checks);
        return {
          outcome: 'INVALID',
          packetHash,
          reason: 'missing_pin',
          transactionId: null,
          checks
        };
      }

      const pinCheck = await userService.verifyPin(sender, instruction.pin);
      if (!pinCheck.ok) {
        this.addCheck(checks, 'pin', 'Demo PIN Verification', false, pinCheck.message || pinCheck.reason);
        const tx = await settlementService.recordRejected(
          instruction,
          packetHash,
          bridgeNodeId,
          hopCount,
          pinCheck.reason,
          checks
        );
        return {
          outcome: 'REJECTED',
          packetHash,
          reason: pinCheck.reason,
          transactionId: tx._id ? tx._id.toString() : null,
          transaction: tx,
          checks
        };
      }
      this.addCheck(checks, 'pin', 'Demo PIN Verification', true, '4-digit demo PIN matched bcrypt hash');

      // 8. Unique Payment ID + Atomic MongoDB Settlement
      const settlementResult = await settlementService.settle(
        instruction,
        packetHash,
        bridgeNodeId,
        hopCount,
        checks
      );

      if (settlementResult.duplicate) {
        this.addCheck(
          checks,
          'db_settlement',
          'MongoDB Unique Payment ID & Atomic Ledger',
          false,
          'Payment ID already settled in MongoDB (Redis fallback defense)'
        );
        return {
          outcome: 'DUPLICATE_DROPPED',
          packetHash,
          reason: 'duplicate_payment_id',
          transactionId: settlementResult.transaction?._id
            ? settlementResult.transaction._id.toString()
            : null,
          checks
        };
      }

      const tx = settlementResult.transaction;
      if (tx.status === 'REJECTED') {
        this.addCheck(
          checks,
          'db_settlement',
          'MongoDB Unique Payment ID & Atomic Ledger',
          false,
          `Rejected: ${tx.rejectionReason || 'insufficient_balance'}`
        );
      } else {
        this.addCheck(
          checks,
          'db_settlement',
          'MongoDB Unique Payment ID & Atomic Ledger',
          true,
          `Settled ₹${tx.amount} from ${tx.senderVpa} to ${tx.receiverVpa} in atomic transaction`
        );
      }

      return {
        outcome: tx.status === 'REJECTED' ? 'REJECTED' : 'SETTLED',
        packetHash,
        reason: tx.status === 'REJECTED' ? tx.rejectionReason || 'insufficient_balance' : null,
        transactionId: tx._id ? tx._id.toString() : null,
        transaction: tx,
        checks
      };
    } catch (err) {
      console.error(`[Ingestion] Ingestion error:`, err);
      return {
        outcome: 'INVALID',
        packetHash: '?',
        reason: `internal_error: ${err.message}`,
        transactionId: null,
        checks
      };
    }
  }
}

module.exports = new BridgeIngestionService();
