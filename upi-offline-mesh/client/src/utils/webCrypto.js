const DB_NAME = 'upi_offline_mesh_keystore';
const STORE_NAME = 'device_keys';
const DB_VERSION = 1;

function openKeyDb() {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'vpa' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return window.btoa(binary);
}

function base64ToUint8Array(base64) {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function arrayBufferToHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function canonicalPayloadString({ paymentId, senderVpa, receiverVpa, amount, nonce, signedAt }) {
  return [
    String(paymentId || ''),
    String(senderVpa || '').trim().toLowerCase(),
    String(receiverVpa || '').trim().toLowerCase(),
    Number(amount).toFixed(2),
    String(nonce || ''),
    String(Number(signedAt))
  ].join('|');
}

export async function getStoredDeviceKey(vpa) {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(String(vpa).toLowerCase());
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function generateAndStoreDeviceKey(vpa) {
  const normalizedVpa = String(vpa).toLowerCase();
  const keyPair = await window.crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    false, // Private key stays non-extractable inside device keystore
    ['sign', 'verify']
  );

  const spkiBuffer = await window.crypto.subtle.exportKey('spki', keyPair.publicKey);
  const digestBuffer = await window.crypto.subtle.digest('SHA-256', spkiBuffer);
  const publicKeySpkiBase64 = arrayBufferToBase64(spkiBuffer);
  const fingerprint = arrayBufferToHex(digestBuffer);

  const record = {
    vpa: normalizedVpa,
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
    publicKeySpkiBase64,
    fingerprint,
    createdAt: new Date().toISOString()
  };

  const db = await openKeyDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return record;
}

export async function ensureDeviceKeyForUser(vpa, serverFingerprint = null) {
  const existing = await getStoredDeviceKey(vpa);
  if (existing && (!serverFingerprint || existing.fingerprint === serverFingerprint)) {
    return { record: existing, created: false };
  }
  const record = await generateAndStoreDeviceKey(vpa);
  return { record, created: true };
}

export async function signAndEncryptPayment({
  senderVpa,
  receiverVpa,
  amount,
  pin,
  serverPublicKeyBase64,
  paymentId = null
}) {
  const keyRecord = await getStoredDeviceKey(senderVpa);
  if (!keyRecord || !keyRecord.privateKey) {
    throw new Error('No device signing key found on this browser. Generate/sync your device key in Profile first.');
  }

  const finalPaymentId = paymentId || window.crypto.randomUUID();
  const nonce = window.crypto.randomUUID();
  const signedAt = Date.now();

  const instruction = {
    paymentId: finalPaymentId,
    senderVpa: String(senderVpa).trim().toLowerCase(),
    receiverVpa: String(receiverVpa).trim().toLowerCase(),
    amount: parseFloat(Number(amount).toFixed(2)),
    pin: String(pin),
    nonce,
    signedAt
  };

  // 1. Sign canonical payload with browser's non-extractable ECDSA P-256 private key
  const canonical = canonicalPayloadString(instruction);
  const sigBuffer = await window.crypto.subtle.sign(
    { name: 'ECDSA', hash: { name: 'SHA-256' } },
    keyRecord.privateKey,
    new TextEncoder().encode(canonical)
  );
  instruction.signature = arrayBufferToBase64(sigBuffer);

  // 2. Import server's RSA-2048 OAEP public key
  const serverKeyBytes = base64ToUint8Array(serverPublicKeyBase64);
  const serverRsaKey = await window.crypto.subtle.importKey(
    'spki',
    serverKeyBytes,
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt']
  );

  // 3. Generate one-time 256-bit AES-GCM key
  const aesKey = await window.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt']
  );
  const rawAesKey = await window.crypto.subtle.exportKey('raw', aesKey);

  // 4. Encrypt payment + signature with AES-256-GCM
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const plaintextBytes = new TextEncoder().encode(JSON.stringify(instruction));
  const aesEncrypted = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, tagLength: 128 },
    aesKey,
    plaintextBytes
  );

  // 5. Wrap AES key with server RSA-OAEP public key (256 bytes)
  const wrappedKey = await window.crypto.subtle.encrypt(
    { name: 'RSA-OAEP' },
    serverRsaKey,
    rawAesKey
  );

  // 6. Pack wire format: [256B wrapped AES key][12B IV][AES ciphertext + 16B GCM tag]
  const wrappedBytes = new Uint8Array(wrappedKey);
  const encryptedBytes = new Uint8Array(aesEncrypted);
  const packed = new Uint8Array(wrappedBytes.length + iv.length + encryptedBytes.length);
  packed.set(wrappedBytes, 0);
  packed.set(iv, wrappedBytes.length);
  packed.set(encryptedBytes, wrappedBytes.length + iv.length);

  return {
    paymentId: finalPaymentId,
    signedAt,
    ciphertext: arrayBufferToBase64(packed.buffer)
  };
}
