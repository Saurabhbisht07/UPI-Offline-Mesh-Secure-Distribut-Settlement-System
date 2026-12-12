# UPI Offline Mesh Network & Cryptographic Settlement System

> **Demo Money & Simulated Mesh Notice:** This project uses **demo money only** (no real bank or UPI gateway) and a **simulated virtual BLE mesh** (no real Bluetooth hardware transfer).

For full architecture, API reference, and multi-page UI documentation, see [upi-offline-mesh/README.md](upi-offline-mesh/README.md).

## Quick Start (Windows)

1. Navigate into `upi-offline-mesh`:
   ```bash
   cd upi-offline-mesh
   ```
2. Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`, then paste your **MongoDB Atlas** (`MONGO_URI`) and **Redis Cloud** (`REDIS_URL`) credentials into `server/.env`.
3. Install dependencies:
   ```bash
   npm run install:all
   ```
4. Start both servers concurrently:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:5000/api`
5. Run automated tests:
   ```bash
   npm test
   ```
