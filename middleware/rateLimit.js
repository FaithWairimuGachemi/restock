const rateLimit = require('express-rate-limit');

// the automated tests make many requests from one machine, so skip limits there
const skip = () => process.env.NODE_ENV === 'test';

const fifteenMinutes = 15 * 60 * 1000;

// wrong passwords: 20 failed tries in 15 minutes, then wait
exports.loginLimiter = rateLimit({
  windowMs: fifteenMinutes,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: { error: 'Too many attempts. Please try again in 15 minutes.' },
});

// new accounts: 20 per hour from one address
exports.registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: { error: 'Too many accounts created from this address. Please try again later.' },
});

// everything else under /api
exports.apiLimiter = rateLimit({
  windowMs: fifteenMinutes,
  limit: 600,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: { error: 'Too many requests. Please slow down and try again shortly.' },
});