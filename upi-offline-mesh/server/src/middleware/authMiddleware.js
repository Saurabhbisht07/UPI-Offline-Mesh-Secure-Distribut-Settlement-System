const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const userService = require('../services/userService');

const COOKIE_NAME = 'upi_mesh_token';
let ephemeralTestSecret = null;

function getJwtSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  if (process.env.NODE_ENV === 'test') {
    if (!ephemeralTestSecret) {
      ephemeralTestSecret = crypto.randomBytes(32).toString('hex');
    }
    return ephemeralTestSecret;
  }
  throw new Error('JWT_SECRET must be configured in server/.env (at least 16 characters).');
}

function parseCookies(cookieHeader = '') {
  const list = {};
  if (!cookieHeader) return list;
  cookieHeader.split(';').forEach((cookie) => {
    const parts = cookie.split('=');
    const name = parts.shift().trim();
    if (!name) return;
    list[name] = decodeURIComponent(parts.join('='));
  });
  return list;
}

function signAuthToken(user) {
  const id = user._id ? user._id.toString() : user.id;
  return jwt.sign(
    {
      sub: id,
      vpa: user.vpa,
      role: user.role || 'user'
    },
    getJwtSecret(),
    { expiresIn: '7d' }
  );
}

function getCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/'
  };
}

async function resolveUserFromToken(token) {
  if (!token) return null;
  try {
    const payload = jwt.verify(token, getJwtSecret());
    const user = await userService.findById(payload.sub);
    return user || null;
  } catch {
    return null;
  }
}

async function requireAuth(req, res, next) {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }
    const user = await resolveUserFromToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
    }
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ error: 'Authentication failed.' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges required for this action.' });
  }
  return next();
}

async function authenticateSocket(socket) {
  const cookies = parseCookies(socket.handshake?.headers?.cookie || '');
  const token = cookies[COOKIE_NAME];
  return resolveUserFromToken(token);
}

module.exports = {
  COOKIE_NAME,
  signAuthToken,
  getCookieOptions,
  requireAuth,
  requireAdmin,
  authenticateSocket
};
