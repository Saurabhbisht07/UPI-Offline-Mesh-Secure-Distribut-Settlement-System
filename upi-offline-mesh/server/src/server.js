const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = require('./app');
const { connectDB } = require('./config/db');
const { initSockets } = require('./sockets/socketHandler');

const PORT = parseInt(process.env.PORT || '5000', 10);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN;

if (!CLIENT_ORIGIN) {
  console.warn('[Config] CLIENT_ORIGIN not set in server/.env; CORS origin check will reject browser origins.');
}

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: CLIENT_ORIGIN || false,
    methods: ['GET', 'POST'],
    credentials: true
  }
});

initSockets(io);

async function startServer() {
  await connectDB();

  server.listen(PORT, () => {
    console.log('=======================================================');
    console.log(`UPI Offline Mesh Server listening on port ${PORT}`);
    console.log(`Allowed Client Origin: ${CLIENT_ORIGIN || '(not configured)'}`);
    console.log('=======================================================');
  });
}

startServer();

module.exports = server;
