const crypto = require('crypto');
const request = require('supertest');
const app = require('../src/app');
const userService = require('../src/services/userService');
const settlementService = require('../src/services/settlementService');
const meshSimulatorService = require('../src/simulator/meshSimulatorService');
const idempotencyService = require('../src/services/idempotencyService');
const hybridCryptoService = require('../src/crypto/hybridCryptoService');
const signatureService = require('../src/crypto/signatureService');
const { disconnectRedis } = require('../src/config/redis');

function buildClientSignedPacket({ senderVpa, receiverVpa, amount, pin, privateKeyPem, serverPubBase64 }) {
  const paymentId = crypto.randomUUID();
  const nonce = crypto.randomUUID();
  const signedAt = Date.now();
  const payload = {
    paymentId,
    senderVpa,
    receiverVpa,
    amount,
    pin,
    nonce,
    signedAt
  };
  const canonical = signatureService.canonicalPayloadString(payload);
  const sig = crypto.sign('sha256', Buffer.from(canonical, 'utf8'), {
    key: privateKeyPem,
    dsaEncoding: 'ieee-p1363'
  });
  payload.signature = sig.toString('base64');

  const serverPubPem = crypto
    .createPublicKey({ key: Buffer.from(serverPubBase64, 'base64'), format: 'der', type: 'spki' })
    .export({ type: 'spki', format: 'pem' });

  const ciphertext = hybridCryptoService.encrypt(payload, serverPubPem);
  return { paymentId, ciphertext };
}

describe('Phase 1 & 2: Auth, Signing, Pending Lifecycle & Isolation Tests', () => {
  beforeEach(async () => {
    userService.clearInMemoryUsers();
    settlementService.clearInMemoryTransactions();
    meshSimulatorService.resetMesh();
    await idempotencyService.clear();
  });

  afterAll(async () => {
    await disconnectRedis();
  });

  test('register, login, logout, public-key sync, pending -> settled lifecycle & user isolation', async () => {
    const senderAgent = request.agent(app);
    const receiverAgent = request.agent(app);
    const bystanderAgent = request.agent(app);

    const senderKeys = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });

    const regRes = await senderAgent.post('/api/auth/register').send({
      name: 'Priya Sharma',
      email: 'priya@example.com',
      password: 'SecretPassword1',
      pin: '4321',
      publicKey: senderKeys.publicKey.toString('base64')
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.user.vpa).toBe('priyasharma@demo');
    expect(regRes.body.user.balance).toBe(5000);
    expect(regRes.body.user.hasPublicKey).toBe(true);
    expect(regRes.headers['set-cookie'][0]).toMatch(/HttpOnly/i);

    await receiverAgent.post('/api/auth/register').send({
      name: 'Receiver One',
      email: 'receiver1@example.com',
      password: 'Password123',
      pin: '2222',
      vpaHandle: 'receiver1'
    }).expect(201);

    await bystanderAgent.post('/api/auth/register').send({
      name: 'Bystander',
      email: 'bystander@example.com',
      password: 'Password123',
      pin: '3333',
      vpaHandle: 'bystander'
    }).expect(201);

    const keyRes = await senderAgent.get('/api/server-key').expect(200);

    // 1. Inject browser-signed payment -> stays PENDING before bridge flush
    const signed = buildClientSignedPacket({
      senderVpa: 'priyasharma@demo',
      receiverVpa: 'receiver1@demo',
      amount: 350,
      pin: '4321',
      privateKeyPem: senderKeys.privateKey,
      serverPubBase64: keyRes.body.publicKey
    });

    const injectRes = await senderAgent.post('/api/payments/inject').send({
      paymentId: signed.paymentId,
      receiverVpa: 'receiver1@demo',
      amount: 350,
      ttl: 4,
      startDevice: 'phone-sender',
      ciphertext: signed.ciphertext
    });
    expect(injectRes.status).toBe(201);
    expect(injectRes.body.status).toBe('PENDING');

    const pendingList = await senderAgent.get('/api/transactions').expect(200);
    expect(pendingList.body).toHaveLength(1);
    expect(pendingList.body[0].status).toBe('PENDING');

    // 2. Gossip + Bridge flush -> settles with full verificationChecks & timeline
    await senderAgent.post('/api/mesh/gossip').expect(200);
    const flushRes = await senderAgent.post('/api/mesh/flush').expect(200);
    expect(flushRes.body.results[0].outcome).toBe('SETTLED');

    const senderTx = await senderAgent.get('/api/transactions').expect(200);
    const receiverTx = await receiverAgent.get('/api/transactions').expect(200);
    const bystanderTx = await bystanderAgent.get('/api/transactions').expect(200);

    expect(senderTx.body[0].status).toBe('SETTLED');
    expect(senderTx.body[0].verificationChecks.length).toBeGreaterThanOrEqual(6);
    expect(senderTx.body[0].timeline).toHaveLength(3);
    expect(receiverTx.body).toHaveLength(1);
    expect(bystanderTx.body).toHaveLength(0);

    // Updated balances
    const meSender = await senderAgent.get('/api/auth/me').expect(200);
    const meReceiver = await receiverAgent.get('/api/auth/me').expect(200);
    expect(meSender.body.user.balance).toBe(4650);
    expect(meReceiver.body.user.balance).toBe(5350);

    // Non-admin cannot reset global mesh
    await senderAgent.post('/api/mesh/reset').expect(403);

    // Logout clears session
    await senderAgent.post('/api/auth/logout').expect(200);
    await senderAgent.get('/api/auth/me').expect(401);
  });

  test('enforces PIN attempt limits and locks PIN after 5 wrong attempts', async () => {
    const agent = request.agent(app);
    const receiverAgent = request.agent(app);

    const keys = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });

    await agent.post('/api/auth/register').send({
      name: 'Pin Tester',
      email: 'pintester@example.com',
      password: 'Password123',
      pin: '7777',
      vpaHandle: 'pintester',
      publicKey: keys.publicKey.toString('base64')
    }).expect(201);

    await receiverAgent.post('/api/auth/register').send({
      name: 'Pin Receiver',
      email: 'pinrec@example.com',
      password: 'Password123',
      pin: '8888',
      vpaHandle: 'pinrec'
    }).expect(201);

    const keyRes = await agent.get('/api/server-key').expect(200);

    // 5 failed PIN attempts through replay demo / bridge ingest
    for (let i = 0; i < 5; i++) {
      const badPacket = buildClientSignedPacket({
        senderVpa: 'pintester@demo',
        receiverVpa: 'pinrec@demo',
        amount: 10,
        pin: '0000',
        privateKeyPem: keys.privateKey,
        serverPubBase64: keyRes.body.publicKey
      });
      const r = await agent.post('/api/bridge/ingest').send(badPacket).expect(200);
      expect(r.body.outcome).toBe('REJECTED');
    }

    // Even with correct PIN on 6th try, PIN is locked
    const validPinPacket = buildClientSignedPacket({
      senderVpa: 'pintester@demo',
      receiverVpa: 'pinrec@demo',
      amount: 10,
      pin: '7777',
      privateKeyPem: keys.privateKey,
      serverPubBase64: keyRes.body.publicKey
    });
    const lockedRes = await agent.post('/api/bridge/ingest').send(validPinPacket).expect(200);
    expect(lockedRes.body.outcome).toBe('REJECTED');
    expect(lockedRes.body.reason).toBe('pin_locked');
  });
});
