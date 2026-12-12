const mongoose = require('mongoose');

let isConnected = false;

function isConfiguredUri(uri) {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (!trimmed) return false;
  if (trimmed.includes('<db_username>') || trimmed.includes('<db_password>') || trimmed.includes('<cluster-host>')) {
    return false;
  }
  return true;
}

const connectDB = async () => {
  if (isConnected) return;

  const mongoUri = process.env.MONGO_URI;
  if (!isConfiguredUri(mongoUri)) {
    console.warn('[MongoDB] MONGO_URI is not configured in server/.env. Running with in-memory fallback.');
    return;
  }

  try {
    const conn = await mongoose.connect(mongoUri.trim(), {
      serverSelectionTimeoutMS: 8000
    });
    isConnected = true;
    console.log(`[MongoDB] Connected to Atlas/MongoDB: ${conn.connection.host}/${conn.connection.name}`);
  } catch (error) {
    console.warn(`[MongoDB] Connection warning: ${error.message}. Running with in-memory fallback.`);
  }
};

module.exports = { connectDB };
