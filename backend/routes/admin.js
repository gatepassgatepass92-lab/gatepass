const router = require('express').Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User'), Entry = require('../models/Entry');
const { auth, wrap } = require('../middleware/auth');

router.get('/stats', auth(['admin']), wrap(async (req, res) => {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  res.json({ today: await Entry.countDocuments({ inTime: { $gte: d } }),
    inside: await Entry.countDocuments({ outTime: null }), total: await Entry.countDocuments() });
}));
router.get('/users', auth(['admin']), wrap(async (req, res) =>
  res.json(await User.find({ role: 'guard' }).select('-password'))));
router.post('/users', auth(['admin']), wrap(async (req, res) => {
  const { name, username, password } = req.body;
  if (!name || !username || (password || '').length < 4) throw new Error('Fill all fields (password min 4)');
  const u = await User.create({ name, username: username.trim().toLowerCase(), role: 'guard', password: await bcrypt.hash(password, 10) });
  res.json({ _id: u._id, name: u.name, username: u.username });
}));
router.delete('/users/:id', auth(['admin']), wrap(async (req, res) =>
  res.json(await User.findOneAndDelete({ _id: req.params.id, role: 'guard' }))));
module.exports = router;
