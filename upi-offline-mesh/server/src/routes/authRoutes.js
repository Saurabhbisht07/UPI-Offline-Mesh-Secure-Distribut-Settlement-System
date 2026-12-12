const express = require('express');
const authController = require('../controllers/authController');
const { requireAuth } = require('../middleware/authMiddleware');
const { authLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/register', authLimiter, (req, res) => authController.register(req, res));
router.post('/login', authLimiter, (req, res) => authController.login(req, res));
router.post('/logout', (req, res) => authController.logout(req, res));
router.get('/me', requireAuth, (req, res) => authController.me(req, res));
router.put('/pin', requireAuth, authLimiter, (req, res) => authController.updatePin(req, res));
router.put('/public-key', requireAuth, (req, res) => authController.registerPublicKey(req, res));

module.exports = router;
