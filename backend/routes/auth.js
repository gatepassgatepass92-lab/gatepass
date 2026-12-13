const router = require('express').Router();
const bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken');
const User = require('../models/User');
const { SECRET, auth, wrap } = require('../middleware/auth');

router.post('/login', wrap(async (req, res) => {
  const u = await User.findOne({ username: (req.body.username || '').trim().toLowerCase() });
  if (!u || !(await bcrypt.compare(req.body.password || '', u.password)))
    return res.status(401).json({ error: 'Wrong username or password' });
  const token = jwt.sign({ id: u._id, name: u.name, role: u.role, flatNo: u.flatNo || '' }, SECRET, { expiresIn: '12h' });
  res.json({ token, role: u.role, name: u.name, flatNo: u.flatNo || '' });
}));

router.put('/change-password', auth(), wrap(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || (newPassword || '').length < 4) {
    throw new Error('New password must be at least 4 characters');
  }
  const u = await User.findById(req.user.id);
  if (!u || !(await bcrypt.compare(currentPassword, u.password))) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }
  u.password = await bcrypt.hash(newPassword, 10);
  await u.save();
  res.json({ ok: true, message: 'Password updated successfully' });
}));

module.exports = router;
