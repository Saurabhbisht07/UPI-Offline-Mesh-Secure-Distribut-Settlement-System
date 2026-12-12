const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

class ServerKeyHolder {
  constructor() {
    this.publicKeyPem = null;
    this.privateKeyPem = null;
    this.publicKeyDerBase64 = null;
    this.fingerprint = null;
    this.init();
  }

  resolveKeyDir() {
    const configured = process.env.RSA_KEY_PATH || './keys';
    return path.isAbsolute(configured)
      ? configured
      : path.resolve(__dirname, '../../', configured);
  }

  init() {
    const useDisk = process.env.NODE_ENV !== 'test' || Boolean(process.env.RSA_KEY_PATH);
    const keyDir = this.resolveKeyDir();
    const privPath = path.join(keyDir, 'server_rsa_private.pem');
    const pubPath = path.join(keyDir, 'server_rsa_public.pem');

    if (useDisk && fs.existsSync(privPath) && fs.existsSync(pubPath)) {
      this.privateKeyPem = fs.readFileSync(privPath, 'utf8');
      this.publicKeyPem = fs.readFileSync(pubPath, 'utf8');
      this.computePublicDerived();
      console.log(
        `[ServerKeyHolder] Loaded stable RSA-2048 keypair from ${keyDir}. Fingerprint: ${this.fingerprint.substring(0, 16)}...`
      );
      return;
    }

    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: {
        type: 'spki',
        format: 'pem'
      },
      privateKeyEncoding: {
        type: 'pkcs8',
        format: 'pem'
      }
    });

    this.publicKeyPem = publicKey;
    this.privateKeyPem = privateKey;
    this.computePublicDerived();

    if (useDisk) {
      fs.mkdirSync(keyDir, { recursive: true });
      fs.writeFileSync(privPath, privateKey, { mode: 0o600 });
      fs.writeFileSync(pubPath, publicKey, { mode: 0o644 });
      console.log(
        `[ServerKeyHolder] Generated & persisted stable RSA-2048 keypair at ${keyDir}. Fingerprint: ${this.fingerprint.substring(0, 16)}...`
      );
    } else {
      console.log(
        `[ServerKeyHolder] Generated test RSA-2048 keypair. Fingerprint: ${this.fingerprint.substring(0, 16)}...`
      );
    }
  }

  computePublicDerived() {
    const pubKeyObject = crypto.createPublicKey(this.publicKeyPem);
    const pubKeyDer = pubKeyObject.export({ type: 'spki', format: 'der' });
    this.publicKeyDerBase64 = pubKeyDer.toString('base64');
    this.fingerprint = crypto.createHash('sha256').update(pubKeyDer).digest('hex');
  }

  getPublicKeyPem() {
    return this.publicKeyPem;
  }

  getPrivateKeyPem() {
    return this.privateKeyPem;
  }

  getPublicKeyBase64() {
    return this.publicKeyDerBase64;
  }

  getFingerprint() {
    return this.fingerprint;
  }
}

module.exports = new ServerKeyHolder();
