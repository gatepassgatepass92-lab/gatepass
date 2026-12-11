const router = require('express').Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User'), Entry = require('../models/Entry');
const { auth, wrap } = require('../middleware/auth');

router.get('/stats', auth(['admin']), wrap(async (req, res) => {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  res.json({ today: await Entry.countDocuments({ inTime: { $gte: d } }),
    inside: await Entry.countDocuments({ outTime: null }), total: await Entry.countDocuments() });
}));
router.get('/users', auth(['admin']), wrap(async (req, res) => {
  const role = ['guard', 'resident'].includes(req.query.role) ? req.query.role : 'guard';
  res.json(await User.find({ role }).select('-password'));
}));
router.post('/users', auth(['admin']), wrap(async (req, res) => {
  const { name, username, password, role, flatNo, phone } = req.body;
  const r = ['guard', 'resident'].includes(role) ? role : 'guard';
  if (!name || !username || (password || '').length < 4) throw new Error('Fill all fields (password min 4)');
  if (r === 'resident' && !(flatNo || '').trim()) throw new Error('Flat / Unit no. is required for resident');
  const u = await User.create({
    name,
    username: username.trim().toLowerCase(),
    role: r,
    flatNo: (flatNo || '').trim(),
    phone: (phone || '').trim(),
    password: await bcrypt.hash(password, 10)
  });
  res.json({ _id: u._id, name: u.name, username: u.username, role: u.role, flatNo: u.flatNo, phone: u.phone });
}));
router.delete('/users/:id', auth(['admin']), wrap(async (req, res) =>
  res.json(await User.findOneAndDelete({ _id: req.params.id, role: { $in: ['guard', 'resident'] } }))));
module.exports = router;
