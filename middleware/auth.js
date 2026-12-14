const jwt = require('jsonwebtoken');

// blocks the request unless there is a valid token in the Authorization header
module.exports = function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Please log in first.' });

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    // shopper tokens are signed with another key, but never let one through here
    if (payload.kind === 'customer') throw new Error('not a staff token');
    req.user = { id: payload.id };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired. Please log in again.' });
  }
};
