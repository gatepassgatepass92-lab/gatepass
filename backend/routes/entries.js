const router = require('express').Router();
const Entry = require('../models/Entry');
const Request = require('../models/Request');
const { auth, wrap } = require('../middleware/auth');

// Guard sees only today's entries; admin sees all (with date filter)
router.get('/', auth(), wrap(async (req, res) => {
  const { q, date, inside } = req.query, f = {};
  if (req.user.role === 'guard') { const d = new Date(); d.setHours(0, 0, 0, 0); f.inTime = { $gte: d }; }
  else if (date) { const s = new Date(date + 'T00:00:00'); f.inTime = { $gte: s, $lt: new Date(+s + 864e5) }; }
  if (inside === '1') f.outTime = null;
  if (q) { const r = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    f.$or = [{ visitorName: r }, { vehicleNo: r }, { whomToMeet: r }, { phone: r }]; }
  res.json(await Entry.find(f).sort({ inTime: -1 }).limit(500));
}));
router.post('/', auth(), wrap(async (req, res) => {
  const { visitorName, phone, vehicleNo, whomToMeet, purpose, photo, location } = req.body;
  res.json(await Entry.create({ visitorName, phone, whomToMeet, purpose, photo, location,
    vehicleNo: (vehicleNo || '').toUpperCase().replace(/\s+/g, ''), guard: req.user.name }));
}));
router.put('/:id/out', auth(), wrap(async (req, res) => {
  const entry = await Entry.findByIdAndUpdate(req.params.id, { outTime: new Date() }, { new: true });
  if (entry) await Request.findOneAndUpdate({ entryId: entry._id }, { status: 'checked_out' });
  res.json(entry);
}));
router.delete('/:id', auth(['admin']), wrap(async (req, res) =>
  res.json(await Entry.findByIdAndDelete(req.params.id))));
module.exports = router;
