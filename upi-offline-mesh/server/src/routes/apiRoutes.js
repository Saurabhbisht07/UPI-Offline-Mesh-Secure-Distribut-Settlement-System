const express = require('express');
const apiController = require('../controllers/apiController');
const { requireAuth, requireAdmin } = require('../middleware/authMiddleware');
const { apiLimiter, bridgeLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

// Public health & server public key
router.get('/health', (req, res) => apiController.health(req, res));
router.get('/server-key', (req, res) => apiController.getServerKey(req, res));

// Recipient lookup (registered VPAs only; never exposes balances)
router.get('/users/recipients', requireAuth, apiLimiter, (req, res) =>
  apiController.lookupRecipients(req, res)
);

// Authenticated browser-signed payment injection & mesh simulation
router.post('/payments/inject', requireAuth, apiLimiter, (req, res) =>
  apiController.injectPayment(req, res)
);
router.get('/mesh/state', requireAuth, apiLimiter, (req, res) => apiController.meshState(req, res));
router.post('/mesh/gossip', requireAuth, apiLimiter, (req, res) => apiController.meshGossip(req, res));
router.post('/mesh/flush', requireAuth, apiLimiter, (req, res) => apiController.meshFlush(req, res));
router.post('/mesh/reset', requireAuth, requireAdmin, (req, res) => apiController.meshReset(req, res));

// Bridge ingestion endpoint
router.post('/bridge/ingest', bridgeLimiter, (req, res) => apiController.ingest(req, res));

// User-scoped transaction & stats endpoints
router.get('/transactions', requireAuth, apiLimiter, (req, res) =>
  apiController.listTransactions(req, res)
);
router.get('/transactions/:id', requireAuth, apiLimiter, (req, res) =>
  apiController.getTransaction(req, res)
);
router.get('/stats', requireAuth, apiLimiter, (req, res) => apiController.getStats(req, res));

// User-scoped interactive security demos (act on user's own signed packets)
router.post('/demo/tamper', requireAuth, apiLimiter, (req, res) => apiController.demoTamper(req, res));
router.post('/demo/replay', requireAuth, apiLimiter, (req, res) => apiController.demoReplay(req, res));
router.post('/demo/concurrent-duplicate', requireAuth, apiLimiter, (req, res) =>
  apiController.demoConcurrentDuplicate(req, res)
);

module.exports = router;
