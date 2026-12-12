const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const demoService = require('../src/services/demoService');
const userService = require('../src/services/userService');
const settlementService = require('../src/services/settlementService');
const bridgeIngestionService = require('../src/services/bridgeIngestionService');
const idempotencyService = require('../src/services/idempotencyService');
const { disconnectRedis } = require('../src/config/redis');

describe('Idempotency, Signature, Balance & Concurrency Tests', () => {
  let senderPrivPem;
  let attackerPrivPem;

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

    const attackerKeys = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });
    attackerPrivPem = attackerKeys.privateKey;

    const pw = await bcrypt.hash('TestPass123', 4);
    const pin = await bcrypt.hash('1234', 4);

    await userService.createUser({
      name: 'Test Sender',
      email: 'sender@test.local',
      passwordHash: pw,
      pinHash: pin,
      vpa: 'sender@demo',
      balance: 5000,
      publicKey: senderKeys.publicKey.toString('base64')
    });
    await userService.createUser({
      name: 'Test Receiver',
      email: 'receiver@test.local',
      passwordHash: pw,
      pinHash: pin,
      vpa: 'receiver@demo',
      balance: 1000,
      publicKey: attackerKeys.publicKey.toString('base64')
    });
    await userService.createUser({
      name: 'Low Balance User',
      email: 'low@test.local',
      passwordHash: pw,
      pinHash: pin,
      vpa: 'lowbal@demo',
      balance: 100,
      publicKey: senderKeys.publicKey.toString('base64')
    });
  });

  afterAll(async () => {
    await disconnectRedis();
  });

  const getAccountBalance = async (vpa) => {
    const acc = await userService.findByVpa(vpa);
    return acc ? acc.balance : 0;
  };

  test('concurrentDuplicateDeliverySettlesExactlyOnce - 3 bridges posting identical packet simultaneously', async () => {
    const senderBefore = await getAccountBalance('sender@demo');
    const receiverBefore = await getAccountBalance('receiver@demo');

    const packet = await demoService.createSignedPacketForTest(
      'sender@demo',
      'receiver@demo',
      100.0,
      '1234',
      senderPrivPem,
      5
    );

    const bridgeNodes = ['bridge-node-0', 'bridge-node-1', 'bridge-node-2'];
    const results = await Promise.all(
      bridgeNodes.map((node) => bridgeIngestionService.ingest(packet, node, 3))
    );

    const settledResults = results.filter((r) => r.outcome === 'SETTLED');
    const duplicateResults = results.filter((r) => r.outcome === 'DUPLICATE_DROPPED');

    expect(settledResults).toHaveLength(1);
    expect(duplicateResults).toHaveLength(2);

    const senderAfter = await getAccountBalance('sender@demo');
    const receiverAfter = await getAccountBalance('receiver@demo');

    expect(senderAfter).toBe(parseFloat((senderBefore - 100.0).toFixed(2)));
    expect(receiverAfter).toBe(parseFloat((receiverBefore + 100.0).toFixed(2)));
  });

  test('duplicatePaymentIdNeverSettlesTwiceEvenIfRedisIsCleared', async () => {
    const sharedPaymentId = crypto.randomUUID();
    const packet1 = await demoService.createSignedPacketForTest(
      'sender@demo',
      'receiver@demo',
      200.0,
      '1234',
      senderPrivPem,
      5,
      { paymentId: sharedPaymentId }
    );

    const res1 = await bridgeIngestionService.ingest(packet1, 'bridge-a', 1);
    expect(res1.outcome).toBe('SETTLED');

    // Clear Redis/idempotency cache AND re-encrypt same paymentId with a new AES key/IV
    await idempotencyService.clear();
    const packet2 = await demoService.createSignedPacketForTest(
      'sender@demo',
      'receiver@demo',
      200.0,
      '1234',
      senderPrivPem,
      5,
      { paymentId: sharedPaymentId }
    );

    const res2 = await bridgeIngestionService.ingest(packet2, 'bridge-b', 1);
    expect(res2.outcome).toBe('DUPLICATE_DROPPED');
    expect(res2.reason).toBe('duplicate_payment_id');
    expect(await getAccountBalance('sender@demo')).toBe(4800);
    expect(await getAccountBalance('receiver@demo')).toBe(1200);
  });

  test('badSignatureIsRejected - packet signed with wrong private key fails verification', async () => {
    const packet = await demoService.createSignedPacketForTest(
      'sender@demo',
      'receiver@demo',
      150.0,
      '1234',
      attackerPrivPem,
      5
    );

    const res = await bridgeIngestionService.ingest(packet, 'bridge-bad-sig', 1);
    expect(res.outcome).toBe('INVALID');
    expect(res.reason).toBe('invalid_signature');
    expect(await getAccountBalance('sender@demo')).toBe(5000);
  });

  test('insufficientBalance - payment exceeding balance records REJECTED status', async () => {
    const packet = await demoService.createSignedPacketForTest(
      'lowbal@demo',
      'sender@demo',
      500.0,
      '1234',
      senderPrivPem,
      5
    );

    const res = await bridgeIngestionService.ingest(packet, 'bridge-c', 1);
    expect(res.outcome).toBe('REJECTED');
    expect(res.reason).toBe('insufficient_balance');
    expect(await getAccountBalance('lowbal@demo')).toBe(100);
  });
});
