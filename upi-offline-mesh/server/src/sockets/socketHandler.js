const { authenticateSocket } = require('../middleware/authMiddleware');

let ioInstance = null;

const initSockets = (io) => {
  ioInstance = io;

  io.use(async (socket, next) => {
    try {
      const user = await authenticateSocket(socket);
      if (!user) {
        return next(new Error('Unauthorized'));
      }
      socket.user = { vpa: user.vpa, role: user.role };
      return next();
    } catch (err) {
      return next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const vpa = socket.user?.vpa;
    if (vpa) {
      socket.join(`user:${vpa}`);
      console.log(`[Socket.IO] Authenticated client connected: ${vpa} (${socket.id})`);
    }

    socket.on('disconnect', () => {
      console.log(`[Socket.IO] Client disconnected: ${vpa || socket.id}`);
    });
  });
};

const emitEvent = (eventName, payload, targetVpas = null) => {
  if (!ioInstance) return;
  const enriched = {
    ...payload,
    timestamp: new Date().toISOString()
  };

  if (Array.isArray(targetVpas) && targetVpas.length > 0) {
    const uniqueVpas = [...new Set(targetVpas.filter(Boolean))];
    uniqueVpas.forEach((vpa) => {
      ioInstance.to(`user:${vpa}`).emit(eventName, enriched);
    });
    return;
  }

  ioInstance.emit(eventName, enriched);
};

module.exports = {
  initSockets,
  emitEvent
};
