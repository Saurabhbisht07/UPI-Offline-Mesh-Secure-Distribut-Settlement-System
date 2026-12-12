const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const User = require('../models/User');

const inMemoryUsersById = new Map();
const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MINUTES = 15;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

class UserService {
  isDbReady() {
    return mongoose.connection.readyState === 1;
  }

  getStartingBalance() {
    const val = parseFloat(process.env.STARTING_BALANCE || '5000');
    return Number.isFinite(val) && val >= 0 ? val : 5000;
  }

  sanitizeUser(user) {
    if (!user) return null;
    const id = user._id ? user._id.toString() : user.id;
    return {
      id,
      name: user.name,
      email: user.email,
      vpa: user.vpa,
      balance: parseFloat(Number(user.balance).toFixed(2)),
      version: user.version || 0,
      role: user.role || 'user',
      hasPublicKey: Boolean(user.publicKey),
      publicKeyFingerprint: user.publicKeyFingerprint || null,
      publicKeyUpdatedAt: user.publicKeyUpdatedAt || null,
      createdAt: user.createdAt || new Date()
    };
  }

  normalizeHandle(input) {
    const cleaned = String(input || '')
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '')
      .replace(/^[._-]+|[._-]+$/g, '')
      .slice(0, 20);
    return cleaned.length >= 3 ? cleaned : `user${crypto.randomInt(100, 999)}`;
  }

  async generateUniqueVpa(name, requestedHandle = null) {
    if (requestedHandle) {
      const clean = String(requestedHandle).trim().toLowerCase().replace(/@demo$/i, '');
      if (!/^[a-z0-9._-]{3,24}$/.test(clean)) {
        const err = new Error('VPA handle must be 3-24 characters using letters, numbers, dots, underscores, or hyphens.');
        err.statusCode = 400;
        throw err;
      }
      const candidate = `${clean}@demo`;
      const existing = await this.findByVpa(candidate);
      if (existing) {
        const err = new Error(`VPA ${candidate} is already taken.`);
        err.statusCode = 409;
        throw err;
      }
      return candidate;
    }

    const base = this.normalizeHandle(name);
    let candidate = `${base}@demo`;
    if (!(await this.findByVpa(candidate))) {
      return candidate;
    }

    for (let i = 0; i < 10; i++) {
      const suffix = crypto.randomInt(10, 9999);
      candidate = `${base.slice(0, 18)}${suffix}@demo`;
      if (!(await this.findByVpa(candidate))) {
        return candidate;
      }
    }

    return `${base.slice(0, 14)}${crypto.randomBytes(3).toString('hex')}@demo`;
  }

  async createUser({
    name,
    email,
    passwordHash,
    pinHash,
    vpa,
    role = 'user',
    balance = null,
    publicKey = null,
    publicKeyFingerprint = null
  }) {
    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedVpa = String(vpa).trim().toLowerCase();
    const initialBalance = balance !== null ? balance : this.getStartingBalance();

    if (this.isDbReady()) {
      const existing = await User.findOne({
        $or: [{ email: normalizedEmail }, { vpa: normalizedVpa }]
      });
      if (existing) {
        const err = new Error(
          existing.email === normalizedEmail
            ? 'An account with this email already exists.'
            : `VPA ${normalizedVpa} is already taken.`
        );
        err.statusCode = 409;
        throw err;
      }

      const user = await User.create({
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        vpa: normalizedVpa,
        pinHash,
        balance: initialBalance,
        role,
        publicKey,
        publicKeyFingerprint,
        publicKeyUpdatedAt: publicKey ? new Date() : null
      });
      return user;
    }

    for (const u of inMemoryUsersById.values()) {
      if (u.email === normalizedEmail) {
        const err = new Error('An account with this email already exists.');
        err.statusCode = 409;
        throw err;
      }
      if (u.vpa === normalizedVpa) {
        const err = new Error(`VPA ${normalizedVpa} is already taken.`);
        err.statusCode = 409;
        throw err;
      }
    }

    const id = crypto.randomUUID();
    const now = new Date();
    const user = {
      _id: id,
      id,
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      vpa: normalizedVpa,
      pinHash,
      pinFailedAttempts: 0,
      pinLockedUntil: null,
      balance: initialBalance,
      version: 0,
      role,
      publicKey,
      publicKeyFingerprint,
      publicKeyUpdatedAt: publicKey ? now : null,
      createdAt: now,
      updatedAt: now
    };
    inMemoryUsersById.set(id, user);
    return user;
  }

  async findByEmail(email) {
    const normalized = String(email || '').trim().toLowerCase();
    if (!normalized) return null;
    if (this.isDbReady()) {
      return User.findOne({ email: normalized });
    }
    for (const u of inMemoryUsersById.values()) {
      if (u.email === normalized) return u;
    }
    return null;
  }

  async findByVpa(vpa) {
    const normalized = String(vpa || '').trim().toLowerCase();
    if (!normalized) return null;
    if (this.isDbReady()) {
      return User.findOne({ vpa: normalized });
    }
    for (const u of inMemoryUsersById.values()) {
      if (u.vpa === normalized) return u;
    }
    return null;
  }

  async findById(id) {
    if (!id) return null;
    if (this.isDbReady()) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      return User.findById(id);
    }
    return inMemoryUsersById.get(String(id)) || null;
  }

  async lookupRecipients(query = '', excludeVpa = '') {
    const trimmed = String(query || '').trim().toLowerCase();
    const exclude = String(excludeVpa || '').trim().toLowerCase();

    if (this.isDbReady()) {
      const filter = { vpa: { $ne: exclude } };
      if (trimmed) {
        const regex = new RegExp(escapeRegex(trimmed), 'i');
        filter.$or = [{ vpa: regex }, { name: regex }];
      }
      const docs = await User.find(filter).select('vpa name').sort({ name: 1 }).limit(15).lean();
      return docs.map((d) => ({ vpa: d.vpa, name: d.name }));
    }

    const results = [];
    for (const u of inMemoryUsersById.values()) {
      if (u.vpa === exclude) continue;
      if (!trimmed || u.vpa.includes(trimmed) || u.name.toLowerCase().includes(trimmed)) {
        results.push({ vpa: u.vpa, name: u.name });
      }
    }
    return results.slice(0, 15);
  }

  async verifyPin(user, pin) {
    if (!user) {
      return { ok: false, reason: 'user_not_found', statusCode: 404 };
    }

    if (user.pinLockedUntil && new Date(user.pinLockedUntil).getTime() > Date.now()) {
      const retryAfterSec = Math.ceil((new Date(user.pinLockedUntil).getTime() - Date.now()) / 1000);
      return {
        ok: false,
        reason: 'pin_locked',
        statusCode: 423,
        message: `Demo PIN locked due to too many failed attempts. Try again in ${retryAfterSec}s.`
      };
    }

    const isMatch = await bcrypt.compare(String(pin || ''), user.pinHash);
    if (isMatch) {
      if (user.pinFailedAttempts > 0 || user.pinLockedUntil) {
        user.pinFailedAttempts = 0;
        user.pinLockedUntil = null;
        if (this.isDbReady() && user.save) {
          await user.save();
        }
      }
      return { ok: true };
    }

    const nextAttempts = (user.pinFailedAttempts || 0) + 1;
    user.pinFailedAttempts = nextAttempts;
    if (nextAttempts >= MAX_PIN_ATTEMPTS) {
      user.pinLockedUntil = new Date(Date.now() + PIN_LOCK_MINUTES * 60 * 1000);
    }
    if (this.isDbReady() && user.save) {
      await user.save();
    }

    const remaining = Math.max(0, MAX_PIN_ATTEMPTS - nextAttempts);
    return {
      ok: false,
      reason: nextAttempts >= MAX_PIN_ATTEMPTS ? 'pin_locked' : 'invalid_pin',
      statusCode: nextAttempts >= MAX_PIN_ATTEMPTS ? 423 : 401,
      message:
        nextAttempts >= MAX_PIN_ATTEMPTS
          ? `Invalid demo PIN. Account PIN locked for ${PIN_LOCK_MINUTES} minutes.`
          : `Invalid demo PIN. ${remaining} attempt(s) remaining.`
    };
  }

  async updatePin(userId, newPinHash) {
    const user = await this.findById(userId);
    if (!user) return null;
    user.pinHash = newPinHash;
    user.pinFailedAttempts = 0;
    user.pinLockedUntil = null;
    if (this.isDbReady() && user.save) {
      await user.save();
    }
    return user;
  }

  async updatePublicKey(userId, publicKey, fingerprint) {
    const user = await this.findById(userId);
    if (!user) return null;
    user.publicKey = publicKey;
    user.publicKeyFingerprint = fingerprint;
    user.publicKeyUpdatedAt = new Date();
    if (this.isDbReady() && user.save) {
      await user.save();
    }
    return user;
  }

  getInMemoryUsers() {
    return inMemoryUsersById;
  }

  clearInMemoryUsers() {
    inMemoryUsersById.clear();
  }
}

module.exports = new UserService();
