const crypto = require('crypto');
const hybridCryptoService = require('../crypto/hybridCryptoService');
const signatureService = require('../crypto/signatureService');
const serverKeyHolder = require('../crypto/serverKeyHolder');

class DemoService {
  /**
   * Used by automated tests to simulate a browser-signed + encrypted packet.
   */
  async createSignedPacketForTest(senderVpa, receiverVpa, amount, pin = '1234', privateKeyPem, ttl = 5, overrides = {}) {
    const paymentId = overrides.paymentId || crypto.randomUUID();
    const nonce = overrides.nonce || crypto.randomUUID();
    const signedAt = overrides.signedAt !== undefined ? overrides.signedAt : Date.now();

    const payload = {
      paymentId,
      senderVpa: String(senderVpa).trim().toLowerCase(),
      receiverVpa: String(receiverVpa).trim().toLowerCase(),
      amount: parseFloat(amount),
      pin: String(pin),
      nonce,
      signedAt
    };

    const canonical = signatureService.canonicalPayloadString(payload);
    const sigBuf = crypto.sign('sha256', Buffer.from(canonical, 'utf8'), privateKeyPem);
    payload.signature = overrides.signature !== undefined ? overrides.signature : sigBuf.toString('base64');

    const ciphertext = hybridCryptoService.encrypt(payload, serverKeyHolder.getPublicKeyPem());

    return {
      packetId: paymentId,
      ownerVpa: payload.senderVpa,
      ttl: parseInt(ttl, 10),
      createdAt: Date.now(),
      ciphertext
    };
  }
}

module.exports = new DemoService();
