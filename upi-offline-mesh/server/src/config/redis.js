const Redis = require('ioredis');

let redisClient = null;
let isRedisAvailable = false;

function isConfiguredRedisUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.includes('<password>') || trimmed.includes('<redis-host>')) {
    return false;
  }
  return trimmed.startsWith('redis://') || trimmed.startsWith('rediss://');
}

function initRedis() {
  const redisUrl = (process.env.REDIS_URL || '').trim();
  if (!isConfiguredRedisUrl(redisUrl)) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('[Redis] REDIS_URL is not configured in server/.env. Using in-memory idempotency fallback.');
    }
    return;
  }

  const useTls = redisUrl.startsWith('rediss://') || process.env.REDIS_TLS === 'true';
  const options = {
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    connectTimeout: 5000,
    retryStrategy(times) {
      if (times > 3) return null;
      return Math.min(times * 500, 2000);
    }
  };

  if (process.env.REDIS_PASSWORD) {
    options.password = process.env.REDIS_PASSWORD;
  }

  if (useTls) {
    options.tls = {
      rejectUnauthorized: process.env.REDIS_TLS_REJECT_UNAUTHORIZED === 'true'
    };
  }

  try {
    redisClient = new Redis(redisUrl, options);

    redisClient.on('ready', () => {
      isRedisAvailable = true;
      console.log(`[Redis] Connected (${useTls ? 'TLS enabled' : 'standard'}).`);
    });

    redisClient.on('close', () => {
      isRedisAvailable = false;
    });

    redisClient.on('error', (err) => {
      isRedisAvailable = false;
      if (process.env.NODE_ENV !== 'test') {
        console.warn(`[Redis] Connection warning: ${err.message}`);
      }
    });
  } catch (err) {
    isRedisAvailable = false;
    console.warn(`[Redis] Init error: ${err.message}`);
  }
}

initRedis();

const getRedisClient = () => redisClient;
const checkRedisAvailable = () => isRedisAvailable;

const disconnectRedis = async () => {
  if (redisClient) {
    try {
      redisClient.disconnect();
    } catch {
      // Ignore disconnect errors during shutdown
    }
    isRedisAvailable = false;
  }
};

module.exports = {
  getRedisClient,
  checkRedisAvailable,
  disconnectRedis
};
