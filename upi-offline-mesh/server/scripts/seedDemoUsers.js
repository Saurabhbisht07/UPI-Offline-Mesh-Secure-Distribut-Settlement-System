/**
 * Optional demo seed script.
 * Creates Alice, Bob, Carol, and Dave demo users ONLY when explicitly run:
 *   npm --prefix server run seed
 */
const path = require('path');
const dotenv = require('dotenv');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { connectDB } = require('../src/config/db');
const User = require('../src/models/User');

const DEMO_USERS = [
  {
    name: 'Alice',
    email: 'alice@demo.local',
    vpa: 'alice@demo',
    password: 'Password123!',
    pin: '1234',
    balance: 5000,
    role: 'admin'
  },
  {
    name: 'Bob',
    email: 'bob@demo.local',
    vpa: 'bob@demo',
    password: 'Password123!',
    pin: '1234',
    balance: 1000,
    role: 'user'
  },
  {
    name: 'Carol',
    email: 'carol@demo.local',
    vpa: 'carol@demo',
    password: 'Password123!',
    pin: '1234',
    balance: 2500,
    role: 'user'
  },
  {
    name: 'Dave',
    email: 'dave@demo.local',
    vpa: 'dave@demo',
    password: 'Password123!',
    pin: '1234',
    balance: 500,
    role: 'user'
  }
];

async function runSeed() {
  await connectDB();
  if (mongoose.connection.readyState !== 1) {
    console.error('[Seed] MongoDB is not connected. Configure MONGO_URI in server/.env first.');
    process.exit(1);
  }

  for (const item of DEMO_USERS) {
    const existing = await User.findOne({ $or: [{ email: item.email }, { vpa: item.vpa }] });
    if (existing) {
      console.log(`[Seed] Skipping existing user ${item.vpa}`);
      continue;
    }
    const [passwordHash, pinHash] = await Promise.all([
      bcrypt.hash(item.password, 10),
      bcrypt.hash(item.pin, 10)
    ]);
    await User.create({
      name: item.name,
      email: item.email,
      vpa: item.vpa,
      passwordHash,
      pinHash,
      balance: item.balance,
      role: item.role
    });
    console.log(`[Seed] Created ${item.vpa} (email: ${item.email}, password: ${item.password}, demo PIN: ${item.pin})`);
  }

  await mongoose.disconnect();
  console.log('[Seed] Done.');
}

runSeed().catch((err) => {
  console.error('[Seed] Failed:', err);
  process.exit(1);
});
