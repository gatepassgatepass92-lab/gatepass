const jwt = require('jsonwebtoken');
const SECRET = process.env.JWT_SECRET || 'change-me';
exports.SECRET = SECRET;
exports.wrap = fn => (req, res) => fn(req, res).catch(e => res.status(400).json({ error: e.message }));
exports.auth = roles => (req, res, next) => {
  try {
    const raw = (req.headers.authorization || '').replace('Bearer ', '') || (req.query.token || '');
    const u = jwt.verify(raw, SECRET);
    if (roles && !roles.includes(u.role)) return res.status(403).json({ error: 'Not allowed' });
    req.user = u; next();
  } catch { res.status(401).json({ error: 'Please login again' }); }
};
