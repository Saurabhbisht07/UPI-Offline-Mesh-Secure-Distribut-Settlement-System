const bcrypt = require('bcryptjs');
const userService = require('../services/userService');
const signatureService = require('../crypto/signatureService');
const { COOKIE_NAME, signAuthToken, getCookieOptions } = require('../middleware/authMiddleware');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PIN_REGEX = /^\d{4}$/;

class AuthController {
  async register(req, res) {
    try {
      const { name, email, password, pin, vpaHandle, publicKey } = req.body || {};

      if (!name || typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 60) {
        return res.status(400).json({ error: 'Full name must be between 2 and 60 characters.' });
      }
      if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
      }
      if (!password || typeof password !== 'string' || password.length < 6 || password.length > 128) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }
      if (!pin || !PIN_REGEX.test(String(pin))) {
        return res.status(400).json({ error: 'Demo PIN must be exactly 4 digits. Do NOT use your real UPI PIN.' });
      }

      let validatedKey = null;
      let fingerprint = null;
      if (publicKey) {
        try {
          fingerprint = signatureService.computeFingerprint(publicKey);
          validatedKey = publicKey.trim();
        } catch {
          return res.status(400).json({ error: 'Invalid ECDSA public key format.' });
        }
      }

      const vpa = await userService.generateUniqueVpa(name, vpaHandle || null);
      const [passwordHash, pinHash] = await Promise.all([
        bcrypt.hash(password, 10),
        bcrypt.hash(String(pin), 10)
      ]);

      const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
      const role = adminEmail && email.trim().toLowerCase() === adminEmail ? 'admin' : 'user';

      const user = await userService.createUser({
        name,
        email,
        passwordHash,
        pinHash,
        vpa,
        role,
        publicKey: validatedKey,
        publicKeyFingerprint: fingerprint
      });

      const token = signAuthToken(user);
      res.cookie(COOKIE_NAME, token, getCookieOptions());

      return res.status(201).json({
        user: userService.sanitizeUser(user),
        notice: 'Demo account created with demo money only. Never use your real UPI PIN.'
      });
    } catch (err) {
      const status = err.statusCode || 500;
      return res.status(status).json({ error: err.message });
    }
  }

  async login(req, res) {
    try {
      const { email, password } = req.body || {};
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }

      const user = await userService.findByEmail(email);
      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const isMatch = await bcrypt.compare(String(password), user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const token = signAuthToken(user);
      res.cookie(COOKIE_NAME, token, getCookieOptions());

      return res.json({
        user: userService.sanitizeUser(user)
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  async logout(req, res) {
    res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/'
    });
    return res.json({ message: 'Logged out successfully.' });
  }

  async me(req, res) {
    return res.json({
      user: userService.sanitizeUser(req.user)
    });
  }

  async updatePin(req, res) {
    try {
      const { currentPassword, newPin } = req.body || {};
      if (!currentPassword || !newPin) {
        return res.status(400).json({ error: 'Current password and new 4-digit demo PIN are required.' });
      }
      if (!PIN_REGEX.test(String(newPin))) {
        return res.status(400).json({ error: 'New demo PIN must be exactly 4 digits. Never use your real UPI PIN.' });
      }

      const isMatch = await bcrypt.compare(String(currentPassword), req.user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ error: 'Current password is incorrect.' });
      }

      const newPinHash = await bcrypt.hash(String(newPin), 10);
      const id = req.user._id ? req.user._id.toString() : req.user.id;
      await userService.updatePin(id, newPinHash);

      return res.json({ message: 'Demo PIN updated successfully.' });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }

  async registerPublicKey(req, res) {
    try {
      const { publicKey } = req.body || {};
      if (!publicKey || typeof publicKey !== 'string') {
        return res.status(400).json({ error: 'SPKI publicKey is required.' });
      }

      let fingerprint;
      try {
        fingerprint = signatureService.computeFingerprint(publicKey);
      } catch {
        return res.status(400).json({ error: 'Invalid SPKI ECDSA public key.' });
      }

      const id = req.user._id ? req.user._id.toString() : req.user.id;
      const updated = await userService.updatePublicKey(id, publicKey.trim(), fingerprint);

      return res.json({
        user: userService.sanitizeUser(updated),
        message: 'Device signing public key registered.'
      });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new AuthController();
