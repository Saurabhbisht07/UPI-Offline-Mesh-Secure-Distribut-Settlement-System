const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const hybridCryptoService = require('../src/crypto/hybridCryptoService');
const signatureService = require('../src/crypto/signatureService');
const serverKeyHolder = require('../src/crypto/serverKeyHolder');
const { disconnectRedis } = require('../src/config/redis');

describe('Hybrid Cryptography & Signature Service Tests', () => {
  afterAll(async () => {
    await disconnectRedis();
  });

  test('encryptDecryptRoundTrip - should encrypt and decrypt payment instruction correctly', () => {
    const originalInstruction = {
      paymentId: 'pay-123',
      senderVpa: 'sender@demo',
      receiverVpa: 'receiver@demo',
      amount: 123.45,
      pin: '1234',
      nonce: 'test-nonce-12345',
      signedAt: Date.now()
    };

    const ciphertext = hybridCryptoService.encrypt(
      originalInstruction,
      serverKeyHolder.getPublicKeyPem()
    );

    expect(typeof ciphertext).toBe('string');
    expect(ciphertext.length).toBeGreaterThan(300);

    const decrypted = hybridCryptoService.decrypt(ciphertext);

    expect(decrypted.senderVpa).toBe(originalInstruction.senderVpa);
    expect(decrypted.receiverVpa).toBe(originalInstruction.receiverVpa);
    expect(decrypted.amount).toBe(originalInstruction.amount);
    expect(decrypted.nonce).toBe(originalInstruction.nonce);
    expect(decrypted.signedAt).toBe(originalInstruction.signedAt);
  });

  test('tamperedCiphertextIsRejected - modified ciphertext should fail AES-GCM tag authentication', () => {
    const originalInstruction = {
      paymentId: 'pay-tamper',
      senderVpa: 'sender@demo',
      receiverVpa: 'receiver@demo',
      amount: 50.0,
      pin: '1234',
      nonce: 'nonce-tamper-1',
      signedAt: Date.now()
    };

    const ciphertext = hybridCryptoService.encrypt(originalInstruction);
    const chars = ciphertext.split('');
    const mid = Math.floor(chars.length / 2);
    chars[mid] = chars[mid] === 'A' ? 'B' : 'A';
    const tamperedCiphertext = chars.join('');

    expect(() => {
      hybridCryptoService.decrypt(tamperedCiphertext);
    }).toThrow();
  });

  test('ECDSA signature verification supports Web Crypto IEEE-P1363 format and rejects tampering', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });

    const pubBase64 = publicKey.toString('base64');
    const payload = {
      paymentId: 'pay-sig-1',
      senderVpa: 'sender@demo',
      receiverVpa: 'receiver@demo',
      amount: 420,
      nonce: 'nonce-sig-1',
      signedAt: Date.now()
    };

    const canonical = signatureService.canonicalPayloadString(payload);
    const sigIeee = crypto.sign(
      'sha256',
      Buffer.from(canonical, 'utf8'),
      { key: privateKey, dsaEncoding: 'ieee-p1363' }
    );
    expect(sigIeee.length).toBe(64);

    const sigBase64 = sigIeee.toString('base64');
    expect(signatureService.verifySignature(payload, sigBase64, pubBase64)).toBe(true);

    // Modifying amount invalidates signature
    expect(signatureService.verifySignature({ ...payload, amount: 999 }, sigBase64, pubBase64)).toBe(false);

    // Different key fails verification
    const other = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      publicKeyEncoding: { type: 'spki', format: 'der' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });
    expect(signatureService.verifySignature(payload, sigBase64, other.publicKey.toString('base64'))).toBe(false);
  });

  test('serverKeyHolder persists and reloads stable RSA keypair from RSA_KEY_PATH', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rsa-key-test-'));
    const prev = process.env.RSA_KEY_PATH;
    process.env.RSA_KEY_PATH = tmpDir;

    try {
      const KeyHolderClass = serverKeyHolder.constructor;
      const first = new KeyHolderClass();
      const second = new KeyHolderClass();

      expect(first.getFingerprint()).toBe(second.getFingerprint());
      expect(first.getPublicKeyBase64()).toBe(second.getPublicKeyBase64());
    } finally {
      if (prev === undefined) delete process.env.RSA_KEY_PATH;
      else process.env.RSA_KEY_PATH = prev;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('hashCiphertext - should return consistent 64-char SHA-256 hex digest', () => {
    const text = 'test-base64-ciphertext-data';
    const hash1 = hybridCryptoService.hashCiphertext(text);
    const hash2 = hybridCryptoService.hashCiphertext(text);

    expect(hash1).toHaveLength(64);
    expect(hash1).toBe(hash2);
  });
});
