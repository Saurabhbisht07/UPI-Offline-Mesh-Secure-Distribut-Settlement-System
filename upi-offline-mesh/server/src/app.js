const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const authRoutes = require('./routes/authRoutes');
const apiRoutes = require('./routes/apiRoutes');

const app = express();

const clientOrigin = process.env.CLIENT_ORIGIN || (process.env.NODE_ENV === 'test' ? true : false);

app.use(helmet());
app.use(
  cors({
    origin: clientOrigin,
    credentials: true
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '256kb' }));

// Root health check endpoint
app.get('/', (req, res) => {
  res.json({
    status: 'ONLINE',
    service: 'UPI Offline Mesh Network & Settlement Server',
    version: '2.0.0'
  });
});

app.use('/api/auth', authRoutes);
app.use('/api', apiRoutes);

// Centralized express error handler (No private key or stack trace exposure)
app.use((err, req, res, next) => {
  console.error('[Error Handler]', err);
  res.status(err.statusCode || 500).json({
    error: err.statusCode ? err.message : 'Internal Server Error',
    message: process.env.NODE_ENV === 'development' ? err.message : 'An error occurred'
  });
});

module.exports = app;
