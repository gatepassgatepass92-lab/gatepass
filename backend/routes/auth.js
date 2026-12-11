const router = require('express').Router();
const bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken');
const User = require('../models/User');
const { SECRET, wrap } = require('../middleware/auth');

router.post('/login', wrap(async (req, res) => {
  const u = await User.findOne({ username: (req.body.username || '').trim().toLowerCase() });
  if (!u || !(await bcrypt.compare(req.body.password || '', u.password)))
    return res.status(401).json({ error: 'Wrong username or password' });
  const token = jwt.sign({ id: u._id, name: u.name, role: u.role, flatNo: u.flatNo || '' }, SECRET, { expiresIn: '12h' });
  res.json({ token, role: u.role, name: u.name, flatNo: u.flatNo || '' });
}));
module.exports = router;
