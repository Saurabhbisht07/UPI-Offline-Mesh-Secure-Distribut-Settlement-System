# UPI Offline Mesh Network & Cryptographic Settlement System (MERN Stack)

> **Demo Money & Simulated Mesh Notice:** This application uses **demo money only** (no real bank, UPI, or payment gateway) and a **simulated virtual BLE mesh** (no real Bluetooth hardware transfer). Payments stay **Pending** until uploaded by a simulated bridge node and verified by the settlement server.

---

## Executive Summary

**UPI MeshPay** is a multi-user MERN application demonstrating offline payment signing, hybrid authenticated encryption, simulated mesh gossip routing, and exactly-once transactional settlement:

1. **Multi-User Auth & Demo VPA Ledger**: Anyone can register and log in (`bcryptjs` + JWT in `httpOnly` cookies). Each account receives a unique `@demo` VPA, starting demo balance, and a separate bcrypt-hashed 4-digit demo PIN (with lockout after 5 wrong attempts).
2. **Device-Local Web Crypto Signing + Hybrid Encryption**: Each browser generates a non-extractable **ECDSA P-256** signing keypair stored in IndexedDB (`privateKey` never leaves the device). Payments are signed locally, encrypted with **AES-256-GCM**, and the AES key is wrapped with the server's **RSA-2048-OAEP** public key.
3. **Simulated BLE Mesh Network**: Encrypted packets are queued on simulated offline nodes (`phone-sender`, `phone-peer-1..3`) and propagated with TTL decay until reaching `phone-bridge`.
4. **Exactly-Once Settlement**: The server checks atomic **Redis `SET NX EX`** idempotency on ciphertext SHA-256, verifies AES-GCM tag, timestamp freshness, ECDSA signature, and demo PIN, and settles sender debit + receiver credit inside a **MongoDB transaction** with a unique `paymentId` index (preventing double-settlement even if Redis is cleared).

---

## Architecture

```
[ Sender Browser ] (Web Crypto ECDSA-P256 Sign + RSA-OAEP/AES-256-GCM Encrypt)
         │
         │ POST /api/payments/inject  (Status: PENDING)
         ▼
[ Simulated Mesh: phone-sender -> phone-peer-1..3 -> phone-bridge ]
         │
         │ POST /api/mesh/flush  /  POST /api/bridge/ingest
         ▼
┌─────────────────────────────────────────────────────────────┐
│ Central Settlement Server (Node.js / Express)               │
│                                                             │
│ 1. Hash Ciphertext -> SHA-256                               │
│ 2. Redis Atomic Idempotency (SET NX EX)                     │
│ 3. RSA-2048-OAEP Unwrap + AES-256-GCM Auth Tag Check        │
│ 4. Freshness Window Check (PACKET_MAX_AGE)                  │
│ 5. Verify ECDSA-P256 Signature (Sender Public Key)          │
│ 6. Verify 4-Digit Demo PIN (bcrypt + Attempt Lockout)       │
│ 7. Unique paymentId + Atomic MongoDB Debit/Credit Tx        │
└─────────────────────────────────────────────────────────────┘
```

---

## Multi-Page UI (React Router)

1. **Landing (`/`)**: Overview and numbered "How it works" cards.
2. **Register & Login (`/register`, `/login`)**: Account creation with demo PIN warning and automatic Web Crypto keypair setup.
3. **Dashboard (`/dashboard`)**: Real demo balance, round quick-action buttons, real-data Recharts analytics (activity area chart, status donut, sent vs received bar chart), and recent payments.
4. **Send Money (`/send`)**: Step-by-step flow (Recipient → Amount & Mesh → Approve & Sign → Pending Receipt).
5. **Payment Status (`/status/:id`)**: Vertical tick timeline with real server/mesh timestamps.
6. **Mesh Network (`/mesh`)**: Animated simulated node map, live Socket.IO event log, and hop-by-hop device cards.
7. **Transactions (`/transactions`)**: Filter chips, search, real inflow/outflow summary, and expandable table.
8. **Transaction Detail (`/transactions/:id`)**: Sender/Receiver panels and causal server verification chain explaining every check.
9. **Security Lab (`/security`)**: Scoped tamper, replay, and 3-concurrent-bridge tests using your own signed packets, plus live Packet Inspector.
10. **Profile (`/profile`)**: Unique VPA, demo PIN update, and Web Crypto device key status/rotation.

---

## Tech Stack

- **Frontend**: React 18, React Router, Vite, Tailwind CSS, Recharts, Lucide React, Socket.IO Client, Axios, Web Crypto API + IndexedDB
- **Backend**: Node.js, Express.js, Socket.IO, Mongoose, ioredis, Node.js `crypto`, bcryptjs, jsonwebtoken, cookie-parser, express-rate-limit
- **Databases & Caching**: MongoDB Atlas & Redis Cloud (password + `rediss://` TLS support)
- **Testing**: Jest, Supertest

---

## Folder Structure

```
upi-offline-mesh/
├── client/
│   ├── src/
│   │   ├── components/layout/   # AppLayout (responsive sidebar + top bar)
│   │   ├── context/             # AuthContext, MeshSocketContext
│   │   ├── pages/               # Landing, Auth, Dashboard, SendMoney, PaymentStatus,
│   │   │                        # MeshNetwork, Transactions, TransactionDetail, SecurityLab, Profile
│   │   ├── utils/               # api.js, webCrypto.js
│   │   └── App.jsx
│   ├── .env.example
│   └── package.json
├── server/
│   ├── scripts/                 # seedDemoUsers.js (optional demo accounts)
│   ├── src/
│   │   ├── config/              # db.js (MongoDB Atlas), redis.js (Redis Cloud TLS/Auth)
│   │   ├── controllers/         # authController.js, apiController.js
│   │   ├── crypto/              # serverKeyHolder.js, hybridCryptoService.js, signatureService.js
│   │   ├── middleware/          # authMiddleware.js, rateLimiter.js
│   │   ├── models/              # User.js, Transaction.js
│   │   ├── routes/              # authRoutes.js, apiRoutes.js
│   │   ├── services/            # userService.js, idempotencyService.js, settlementService.js, bridgeIngestionService.js
│   │   ├── simulator/           # VirtualDevice.js, meshSimulatorService.js
│   │   ├── sockets/             # socketHandler.js
│   │   ├── app.js
│   │   └── server.js
│   ├── tests/                   # auth.test.js, crypto.test.js, idempotencyConcurrency.test.js, mesh.test.js, replay.test.js
│   ├── .env.example
│   └── package.json
└── package.json
```

---

## Quick Start (Windows / Local Development)

1. Navigate to `upi-offline-mesh`:
   ```bash
   cd upi-offline-mesh
   ```

2. Configure environment files:
   - Copy `server/.env.example` to `server/.env` and set your **MongoDB Atlas** (`MONGO_URI`), **Redis Cloud** (`REDIS_URL`), and `JWT_SECRET`.
   - Copy `client/.env.example` to `client/.env` (`VITE_API_URL`, `VITE_SOCKET_URL`).

3. Install all dependencies:
   ```bash
   npm run install:all
   ```

4. *(Optional)* Seed sample demo users (`alice@demo`, `bob@demo`, `carol@demo`, `dave@demo`) if desired:
   ```bash
   npm --prefix server run seed
   ```

5. Start backend and frontend concurrently:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:5000/api`

---

## API Reference

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/health` | Public | Server, MongoDB, and Redis health status |
| GET | `/api/server-key` | Public | Server RSA-2048 public key (SPKI Base64) & fingerprint |
| POST | `/api/auth/register` | Public | Register account (`@demo` VPA, bcrypt password + PIN, `httpOnly` cookie) |
| POST | `/api/auth/login` | Public | Log in with email + password |
| POST | `/api/auth/logout` | Public | Clear session cookie |
| GET | `/api/auth/me` | User | Get authenticated user profile & balance |
| PUT | `/api/auth/pin` | User | Update 4-digit demo PIN |
| PUT | `/api/auth/public-key` | User | Register/rotate browser ECDSA-P256 public key |
| GET | `/api/users/recipients` | User | Look up registered recipients (`vpa`, `name` only) |
| POST | `/api/payments/inject` | User | Queue browser-signed/encrypted packet (`PENDING`) |
| GET | `/api/mesh/state` | User | User-scoped simulated mesh device state |
| POST | `/api/mesh/gossip` | User | Advance simulated mesh gossip round (`TTL - 1`) |
| POST | `/api/mesh/flush` | User | Upload packets held on `phone-bridge` for settlement |
| POST | `/api/mesh/reset` | Admin | Reset global simulated mesh and idempotency cache |
| POST | `/api/bridge/ingest` | Bridge | Verify & settle encrypted payment packet |
| GET | `/api/transactions` | User | List authenticated user's transactions |
| GET | `/api/transactions/:id` | User | Get transaction detail, timeline & verification checks |
| GET | `/api/stats` | User | User-scoped transaction & mesh metrics |
| POST | `/api/demo/tamper` | User | Tamper 1 byte of user's signed packet (AES-GCM test) |
| POST | `/api/demo/replay` | User | Submit user's signed packet twice (replay drop test) |
| POST | `/api/demo/concurrent-duplicate` | User | 3 simultaneous bridge uploads of user's signed packet |

---

## Automated Testing

Run the full Jest + Supertest suite from `upi-offline-mesh`:

```bash
npm test
```

Covers authentication & multi-tenant isolation, `PENDING` → `SETTLED` lifecycle, PIN attempt lockout, bad ECDSA signature rejection, AES-GCM tamper failure, duplicate `paymentId` protection even when Redis is cleared, 3-bridge concurrency, replay freshness window, stable RSA key persistence, and mesh TTL decay.
