const { getRedisClient, checkRedisAvailable } = require('../config/redis');

class IdempotencyService {
  constructor() {
    this.inMemoryMap = new Map();
  }

  getTtlSeconds() {
    return parseInt(process.env.IDEMPOTENCY_TTL || process.env.IDEMPOTENCY_TTL_SECONDS || '86400', 10);
  }

  async claim(packetHash) {
    if (checkRedisAvailable()) {
      try {
        const redis = getRedisClient();
        const key = `idempotency:${packetHash}`;
        const result = await redis.set(key, 'claimed', 'EX', this.getTtlSeconds(), 'NX');
        return result === 'OK';
      } catch (err) {
        console.warn('[Idempotency] Redis error during claim, falling back to in-memory:', err.message);
      }
    }

    if (this.inMemoryMap.has(packetHash)) {
      return false;
    }
    this.inMemoryMap.set(packetHash, Date.now());
    return true;
  }

  async size() {
    if (checkRedisAvailable()) {
      try {
        const redis = getRedisClient();
        const keys = await redis.keys('idempotency:*');
        return keys.length;
      } catch {
        // Fallback
      }
    }
    return this.inMemoryMap.size;
  }

  async clear() {
    if (checkRedisAvailable()) {
      try {
        const redis = getRedisClient();
        const keys = await redis.keys('idempotency:*');
        if (keys.length > 0) {
          await redis.del(...keys);
        }
      } catch {
        // Fallback
      }
    }
    this.inMemoryMap.clear();
  }
}

module.exports = new IdempotencyService();
