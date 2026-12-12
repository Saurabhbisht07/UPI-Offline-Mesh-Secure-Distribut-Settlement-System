const crypto = require('crypto');

class SignatureService {
  canonicalPayloadString({ paymentId, senderVpa, receiverVpa, amount, nonce, signedAt }) {
    return [
      String(paymentId || ''),
      String(senderVpa || '').trim().toLowerCase(),
      String(receiverVpa || '').trim().toLowerCase(),
      Number(amount).toFixed(2),
      String(nonce || ''),
      String(Number(signedAt))
    ].join('|');
  }

  parsePublicKey(publicKeyInput) {
    if (!publicKeyInput || typeof publicKeyInput !== 'string') {
      throw new Error('Missing public key');
    }
    const trimmed = publicKeyInput.trim();
    if (trimmed.includes('BEGIN PUBLIC KEY')) {
      return crypto.createPublicKey(trimmed);
    }
    const der = Buffer.from(trimmed, 'base64');
    return crypto.createPublicKey({ key: der, format: 'der', type: 'spki' });
  }

  computeFingerprint(publicKeyInput) {
    const keyObj = this.parsePublicKey(publicKeyInput);
    const der = keyObj.export({ type: 'spki', format: 'der' });
    return crypto.createHash('sha256').update(der).digest('hex');
  }

  verifySignature(payloadObj, signatureBase64, publicKeyInput) {
    try {
      if (!signatureBase64 || typeof signatureBase64 !== 'string' || !publicKeyInput) {
        return false;
      }
      const keyObj = this.parsePublicKey(publicKeyInput);
      const canonical = this.canonicalPayloadString(payloadObj);
      const sigBuf = Buffer.from(signatureBase64, 'base64');
      const dataBuf = Buffer.from(canonical, 'utf8');

      // Web Crypto ECDSA P-256 produces 64-byte IEEE P1363 (r || s) signatures
      if (sigBuf.length === 64) {
        return crypto.verify('sha256', dataBuf, { key: keyObj, dsaEncoding: 'ieee-p1363' }, sigBuf);
      }

      return crypto.verify('sha256', dataBuf, keyObj, sigBuf);
    } catch {
      return false;
    }
  }
}

module.exports = new SignatureService();
