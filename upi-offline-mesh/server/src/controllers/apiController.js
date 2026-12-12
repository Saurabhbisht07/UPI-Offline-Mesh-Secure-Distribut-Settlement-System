const mongoose = require('mongoose');
const serverKeyHolder = require('../crypto/serverKeyHolder');
const hybridCryptoService = require('../crypto/hybridCryptoService');
const meshSimulatorService = require('../simulator/meshSimulatorService');
const bridgeIngestionService = require('../services/bridgeIngestionService');
const idempotencyService = require('../services/idempotencyService');
const settlementService = require('../services/settlementService');
const userService = require('../services/userService');
const { checkRedisAvailable } = require('../config/redis');
const { emitEvent } = require('../sockets/socketHandler');

const VPA_REGEX = /^[a-z0-9._-]{3,24}@demo$/;

function isValidBase64(str) {
  if (typeof str !== 'string' || str.length < 100 || str.length > 65536) return false;
  return /^[A-Za-z0-9+/=]+$/.test(str);
}

class ApiController {
  // GET /api/health
  async health(req, res) {
    return res.json({
      status: 'ONLINE',
      dbConnected: mongoose.connection.readyState === 1,
      redisConnected: checkRedisAvailable()
    });
  }

  // GET /api/server-key
  async getServerKey(req, res) {
    return res.json({
      publicKey: serverKeyHolder.getPublicKeyBase64(),
      fingerprint: serverKeyHolder.getFingerprint(),
      algorithm: 'RSA-2048 / OAEP-SHA256',
      hybridScheme: 'ECDSA-P256 signature + RSA-OAEP-2048 wrapped AES-256-GCM'
    });
  }

  // GET /api/users/recipients?q=...
  async lookupRecipients(req, res) {
    try {
      const q = req.query.q || '';
      const vpaParam = req.query.vpa;

      if (vpaParam) {
        const normalized = String(vpaParam).trim().toLowerCase();
        if (!VPA_REGEX.test(normalized)) {
          return res.status(400).json({ error: 'Invalid VPA format. Expected name@demo.' });
        }
        if (normalized === req.user.vpa) {
          return res.status(400).json({ error: 'Cannot send payment to your own VPA.' });
        }
        const user = await userService.findByVpa(normalized);
        if (!user) {
          return res.status(404).json({ error: `No registered user found with VPA ${normalized}` });
        }
        return res.json({ recipient: { vpa: user.vpa, name: user.name } });
      }

      const recipients = await userService.lookupRecipients(q, req.user.vpa);
      return res.json({ recipients });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // POST /api/payments/inject (Browser-signed + hybrid-encrypted packet)
  async injectPayment(req, res) {
    try {
      const { paymentId, receiverVpa, amount, ttl, startDevice, ciphertext } = req.body || {};

      if (!paymentId || !receiverVpa || !amount || !ciphertext) {
        return res.status(400).json({
          error: 'paymentId, receiverVpa, amount, and client-encrypted ciphertext are required.'
        });
      }

      if (!isValidBase64(ciphertext)) {
        return res.status(400).json({ error: 'Invalid Base64 ciphertext payload.' });
      }

      const parsedAmount = parseFloat(amount);
      const maxAmount = parseFloat(process.env.MAX_TXN_AMOUNT || '100000');
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > maxAmount) {
        return res.status(400).json({ error: `Amount must be between ₹1 and ₹${maxAmount}.` });
      }

      const normalizedReceiver = String(receiverVpa).trim().toLowerCase();
      if (!VPA_REGEX.test(normalizedReceiver)) {
        return res.status(400).json({ error: 'Invalid recipient VPA format.' });
      }
      if (normalizedReceiver === req.user.vpa) {
        return res.status(400).json({ error: 'Sender and receiver VPA cannot be the same.' });
      }

      const receiver = await userService.findByVpa(normalizedReceiver);
      if (!receiver) {
        return res.status(404).json({ error: `Recipient VPA "${normalizedReceiver}" is not registered.` });
      }

      if (!req.user.publicKey) {
        return res.status(400).json({
          error: 'Device signing key not registered. Register a Web Crypto public key first.'
        });
      }

      const defaultTtl = parseInt(process.env.DEFAULT_TTL || '5', 10);
      const safeTtl = Math.min(Math.max(parseInt(ttl || defaultTtl, 10) || defaultTtl, 1), 10);
      const targetDevice = startDevice || 'phone-sender';
      if (!meshSimulatorService.getDevice(targetDevice)) {
        return res.status(400).json({ error: `Unknown simulated mesh device: ${targetDevice}` });
      }

      const packetHash = hybridCryptoService.hashCiphertext(ciphertext);

      const pendingTx = await settlementService.createPendingTransaction({
        paymentId: String(paymentId),
        packetHash,
        senderVpa: req.user.vpa,
        receiverVpa: receiver.vpa,
        amount: parsedAmount,
        signedAt: Date.now(),
        startDevice: targetDevice
      });

      const packet = {
        packetId: String(paymentId),
        ownerVpa: req.user.vpa,
        expectedSenderVpa: req.user.vpa,
        ttl: safeTtl,
        createdAt: Date.now(),
        ciphertext
      };

      meshSimulatorService.inject(targetDevice, packet);

      emitEvent(
        'payment:injected',
        {
          packetId: packet.packetId,
          transactionId: pendingTx._id ? pendingTx._id.toString() : null,
          senderVpa: req.user.vpa,
          receiverVpa: receiver.vpa,
          amount: parsedAmount,
          startDevice: targetDevice,
          ttl: packet.ttl,
          ciphertextHash: packetHash
        },
        [req.user.vpa, receiver.vpa]
      );

      return res.status(201).json({
        packetId: packet.packetId,
        transactionId: pendingTx._id ? pendingTx._id.toString() : null,
        status: 'PENDING',
        ciphertextPreview: ciphertext.substring(0, 64) + '...',
        ttl: packet.ttl,
        injectedAt: targetDevice,
        packet
      });
    } catch (err) {
      return res.status(err.statusCode || 500).json({ error: err.message });
    }
  }

  // GET /api/mesh/state
  async meshState(req, res) {
    try {
      const ownerVpa = req.user.vpa;
      const devices = meshSimulatorService.getDevices().map((d) => {
        const userPackets = d.getHeldPackets().filter((p) => p.ownerVpa === ownerVpa);
        return {
          deviceId: d.getDeviceId(),
          hasInternet: d.hasInternet(),
          packetCount: userPackets.length,
          packetIds: userPackets.map((p) => p.packetId.substring(0, 8)),
          packets: userPackets
        };
      });

      const cacheSize = await idempotencyService.size();

      return res.json({
        devices,
        idempotencyCacheSize: cacheSize
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // POST /api/mesh/gossip
  async meshGossip(req, res) {
    try {
      const result = meshSimulatorService.gossipOnce(req.user.vpa);

      const bridgeDevice = meshSimulatorService.getDevice('phone-bridge');
      if (bridgeDevice) {
        const held = bridgeDevice.getHeldPackets().filter((p) => p.ownerVpa === req.user.vpa);
        await Promise.all(
          held.map((pkt) =>
            settlementService.addMeshHopEvent(
              pkt.packetId,
              `Reached simulated bridge node phone-bridge (TTL remaining: ${pkt.ttl})`
            )
          )
        );
      }

      emitEvent(
        'gossip:round',
        {
          transfers: result.transfers,
          deviceCounts: result.deviceCounts
        },
        [req.user.vpa]
      );

      return res.json(result);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // POST /api/mesh/flush
  async meshFlush(req, res) {
    try {
      const uploads = meshSimulatorService.collectBridgeUploads(req.user.vpa);
      const defaultTtl = parseInt(process.env.DEFAULT_TTL || '5', 10);

      const results = await Promise.all(
        uploads.map(async (up) => {
          const r = await bridgeIngestionService.ingest(
            up.packet,
            up.bridgeNodeId,
            Math.max(0, defaultTtl - up.packet.ttl),
            { expectedSenderVpa: req.user.vpa }
          );
          if (r.transaction) {
            emitEvent(
              'packet:ingested',
              {
                bridgeNodeId: up.bridgeNodeId,
                outcome: r.outcome,
                reason: r.reason,
                packetHash: r.packetHash,
                transactionId: r.transactionId
              },
              [r.transaction.senderVpa, r.transaction.receiverVpa]
            );
          } else {
            emitEvent(
              'packet:ingested',
              {
                bridgeNodeId: up.bridgeNodeId,
                outcome: r.outcome,
                reason: r.reason,
                packetHash: r.packetHash
              },
              [req.user.vpa]
            );
          }
          return {
            bridgeNode: up.bridgeNodeId,
            packetId: up.packet.packetId.substring(0, 8),
            fullPacketId: up.packet.packetId,
            outcome: r.outcome,
            reason: r.reason || '',
            transactionId: r.transactionId || null,
            packetHash: r.packetHash,
            checks: r.checks || []
          };
        })
      );

      emitEvent(
        'bridge:flush',
        {
          uploadsAttempted: uploads.length,
          results
        },
        [req.user.vpa]
      );

      return res.json({
        uploadsAttempted: uploads.length,
        results
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // POST /api/mesh/reset (Admin only)
  async meshReset(req, res) {
    try {
      meshSimulatorService.resetMesh();
      await idempotencyService.clear();

      emitEvent('mesh:reset', { status: 'mesh and idempotency cache cleared' });

      return res.json({ status: 'mesh and idempotency cache cleared' });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // POST /api/bridge/ingest (External bridge upload; verifies signature inside encrypted payload)
  async ingest(req, res) {
    try {
      const packet = req.body;
      if (!packet || !isValidBase64(packet.ciphertext)) {
        return res.status(400).json({ error: 'Valid packet with Base64 ciphertext is required.' });
      }
      const bridgeNodeId = String(req.headers['x-bridge-node-id'] || 'bridge-external').slice(0, 64);
      const hopCount = Math.max(0, Math.min(20, parseInt(req.headers['x-hop-count'] || '0', 10) || 0));

      const r = await bridgeIngestionService.ingest(packet, bridgeNodeId, hopCount);

      if (r.transaction) {
        emitEvent(
          'packet:ingested',
          {
            bridgeNodeId,
            hopCount,
            outcome: r.outcome,
            reason: r.reason,
            packetHash: r.packetHash
          },
          [r.transaction.senderVpa, r.transaction.receiverVpa]
        );
      }

      return res.json(r);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // GET /api/transactions (Scoped to authenticated user)
  async listTransactions(req, res) {
    try {
      const transactions = await settlementService.getTransactionsForUser(req.user.vpa, 50);
      return res.json(transactions);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // GET /api/transactions/:id (Scoped to authenticated user)
  async getTransaction(req, res) {
    try {
      const tx = await settlementService.getTransactionByIdForUser(req.params.id, req.user.vpa);
      if (!tx) {
        return res.status(404).json({ error: 'Transaction not found.' });
      }
      return res.json(tx);
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // POST /api/demo/tamper (Operates on user's own browser-signed packet)
  async demoTamper(req, res) {
    try {
      const { ciphertext } = req.body || {};
      if (!isValidBase64(ciphertext)) {
        return res.status(400).json({ error: 'Provide a client-signed encrypted ciphertext to tamper-test.' });
      }

      const chars = ciphertext.split('');
      const mid = Math.floor(chars.length / 2);
      chars[mid] = chars[mid] === 'A' ? 'B' : 'A';
      const tamperedPacket = {
        packetId: `tamper-${Date.now()}`,
        ciphertext: chars.join('')
      };

      const result = await bridgeIngestionService.ingest(tamperedPacket, 'bridge-tamper-demo', 2, {
        expectedSenderVpa: req.user.vpa
      });

      emitEvent(
        'demo:tamper',
        {
          packetId: tamperedPacket.packetId,
          result
        },
        [req.user.vpa]
      );

      return res.json({
        description: 'Tampered 1 byte of your encrypted packet; AES-GCM auth tag failed.',
        packet: tamperedPacket,
        result
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // POST /api/demo/replay (Operates on user's own browser-signed packet)
  async demoReplay(req, res) {
    try {
      const { ciphertext } = req.body || {};
      if (!isValidBase64(ciphertext)) {
        return res.status(400).json({ error: 'Provide a client-signed encrypted ciphertext to replay-test.' });
      }

      const packet = {
        packetId: `replay-${Date.now()}`,
        ciphertext
      };

      const firstIngest = await bridgeIngestionService.ingest(packet, 'bridge-1', 1, {
        expectedSenderVpa: req.user.vpa
      });
      const replayIngest = await bridgeIngestionService.ingest(packet, 'bridge-replay-attempt', 1, {
        expectedSenderVpa: req.user.vpa
      });

      const targets = [req.user.vpa];
      if (firstIngest.transaction?.receiverVpa) targets.push(firstIngest.transaction.receiverVpa);

      emitEvent(
        'demo:replay',
        {
          packetId: packet.packetId,
          firstIngest,
          replayIngest
        },
        targets
      );

      return res.json({
        description: 'Submitted your signed packet twice; replay was dropped.',
        firstIngest,
        replayIngest
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // POST /api/demo/concurrent-duplicate (Operates on user's own browser-signed packet)
  async demoConcurrentDuplicate(req, res) {
    try {
      const { ciphertext } = req.body || {};
      if (!isValidBase64(ciphertext)) {
        return res.status(400).json({
          error: 'Provide a client-signed encrypted ciphertext to run the 3-bridge concurrency test.'
        });
      }

      const packet = {
        packetId: `concurrent-${Date.now()}`,
        ciphertext
      };

      const bridgeNodes = ['bridge-node-alpha', 'bridge-node-beta', 'bridge-node-gamma'];
      const results = await Promise.all(
        bridgeNodes.map((nodeId) =>
          bridgeIngestionService.ingest(packet, nodeId, 3, { expectedSenderVpa: req.user.vpa })
        )
      );

      const settledCount = results.filter((r) => r.outcome === 'SETTLED').length;
      const duplicateCount = results.filter((r) => r.outcome === 'DUPLICATE_DROPPED').length;

      const settledTx = results.find((r) => r.transaction)?.transaction;
      const targets = [req.user.vpa];
      if (settledTx?.receiverVpa) targets.push(settledTx.receiverVpa);

      emitEvent(
        'demo:concurrent',
        {
          packetId: packet.packetId,
          settledCount,
          duplicateCount,
          results
        },
        targets
      );

      return res.json({
        description: 'Simulated 3 bridge nodes posting your identical signed packet simultaneously.',
        settledCount,
        duplicateCount,
        results
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  // GET /api/stats (Scoped to authenticated user)
  async getStats(req, res) {
    try {
      const devices = meshSimulatorService.getDevices();
      let totalPacketsInMesh = 0;

      devices.forEach((d) => {
        totalPacketsInMesh += d.getHeldPackets().filter((p) => p.ownerVpa === req.user.vpa).length;
      });

      const { settledCount, rejectedCount, pendingCount } = await settlementService.getStatsForUser(
        req.user.vpa
      );

      const cacheSize = await idempotencyService.size();

      return res.json({
        virtualDevicesCount: devices.length,
        packetsInMesh: totalPacketsInMesh,
        idempotencyCacheSize: cacheSize,
        settledTransactions: settledCount,
        rejectedTransactions: rejectedCount,
        pendingTransactions: pendingCount,
        dbConnected: mongoose.connection.readyState === 1,
        redisConnected: checkRedisAvailable()
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new ApiController();
