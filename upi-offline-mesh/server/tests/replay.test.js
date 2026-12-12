const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const bridgeIngestionService = require('../src/services/bridgeIngestionService');
const idempotencyService = require('../src/services/idempotencyService');
const demoService = require('../src/services/demoService');
const userService = require('../src/services/userService');
const settlementService = require('../src/services/settlementService');
const { disconnectRedis } = require('../src/config/redis');

describe('Replay Attack Protection Tests', () => {
  let senderPrivPem;

  beforeEach(async () => {
    await idempotencyService.clear();
    userService.clearInMemoryUsers();
    settlementService.clearInMemoryTransactions();

    const senderKeys = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });
    senderPrivPem = senderKeys.privateKey;

    const pw = await bcrypt.hash('TestPass123', 4);
    const pin = await bcrypt.hash('1234', 4);

    await userService.createUser({
      name: 'Replay Sender',
      email: 'replay-s@test.local',
      passwordHash: pw,
      pinHash: pin,
      vpa: 'sender@demo',
      balance: 5000,
      publicKey: senderKeys.publicKey.toString('base64')
    });
    await userService.createUser({
      name: 'Replay Receiver',
      email: 'replay-r@test.local',
      passwordHash: pw,
      pinHash: pin,
      vpa: 'receiver@demo',
      balance: 1000
    });
  });

  afterAll(async () => {
    await disconnectRedis();
  });

  test('replayedPacketIsRejected - stale signedAt timestamp should be rejected as invalid stale_packet', async () => {
    const stalePacket = await demoService.createSignedPacketForTest(
      'sender@demo',
      'receiver@demo',
      100.0,
      '1234',
      senderPrivPem,
      5,
      { signedAt: Date.now() - 100 * 24 * 60 * 60 * 1000 }
    );

    const res = await bridgeIngestionService.ingest(stalePacket, 'bridge-stale-test', 1);

    expect(res.outcome).toBe('INVALID');
    expect(res.reason).toBe('stale_packet');
  });

  test('replayedPacketIsRejected - identical valid packet submitted twice should be caught by idempotency', async () => {
    const packet = await demoService.createSignedPacketForTest(
      'sender@demo',
      'receiver@demo',
      20.0,
      '1234',
      senderPrivPem,
      5
    );

    const res1 = await bridgeIngestionService.ingest(packet, 'bridge-node-x', 1);
    expect(res1.outcome).toBe('SETTLED');

    const res2 = await bridgeIngestionService.ingest(packet, 'bridge-node-y', 1);
    expect(res2.outcome).toBe('DUPLICATE_DROPPED');
  });
});
