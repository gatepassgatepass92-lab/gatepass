const router = require('express').Router();
const XLSX = require('xlsx');
const Entry = require('../models/Entry');
const Profile = require('../models/Profile');
const Request = require('../models/Request');
const User = require('../models/User');
const { auth, wrap } = require('../middleware/auth');
const { sendAutoSms } = require('../utils/sms');
const { syncToGoogleSheet } = require('../utils/gsheet');

const normFlat = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Guard & Admin lookup saved visitor/delivery profile by phone number
router.get('/lookup', auth(['guard', 'admin']), wrap(async (req, res) => {
  const clean = String(req.query.phone || '').replace(/\D/g, '');
  if (clean.length < 6) return res.json(null);
  const p = await Profile.findOne({ phone: clean }).lean();
  res.json(p || null);
}));

// Guard & Admin fetch registered flats/residents for dropdown selection
router.get('/flats', auth(['guard', 'admin']), wrap(async (req, res) => {
  const list = await User.find({ role: 'resident' }).select('name flatNo phone').sort({ flatNo: 1 });
  res.json(list);
}));

// Resident sees entries matching their flat (for live gate notifications & history)
router.get('/my', auth(['resident', 'admin']), wrap(async (req, res) => {
  const flat = normFlat(req.query.flatNo || req.user.flatNo);
  if (!flat) return res.json([]);
  const recent = await Entry.find().sort({ inTime: -1 }).limit(200);
  res.json(recent.filter(e => normFlat(e.whomToMeet) === flat));
}));

function buildEntryFilter(req) {
  const { q, date, inside } = req.query, f = {};
  if (req.user.role === 'guard') { const d = new Date(); d.setHours(0, 0, 0, 0); f.inTime = { $gte: d }; }
  else if (date) { const s = new Date(date + 'T00:00:00'); f.inTime = { $gte: s, $lt: new Date(+s + 864e5) }; }
  if (inside === '1') f.outTime = null;
  if (q) {
    const r = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    f.$or = [{ visitorName: r }, { vehicleNo: r }, { whomToMeet: r }, { phone: r }];
  }
  return f;
}

// Admin Excel (.xlsx) export
router.get('/export.xlsx', auth(['admin']), wrap(async (req, res) => {
  const list = await Entry.find(buildEntryFilter(req)).select('-photo').sort({ inTime: -1 }).limit(2000).lean();
  const fmt = d => d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '-';
  const clean = v => String(v || '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').slice(0, 32000);
  const rows = list.map(e => ({
    Visitor: clean(e.visitorName),
    Type: e.entryType === 'delivery' ? 'Delivery' : 'Visitor',
    Company: clean(e.company),
    Phone: clean(e.phone),
    Vehicle: clean(e.vehicleNo),
    'Flat / Meeting': clean(e.whomToMeet),
    Purpose: clean(e.purpose),
    Status: clean(e.approvalStatus || 'pending'),
    Location: clean(e.location && e.location.address ? e.location.address : ''),
    Guard: clean(e.guard),
    'In Time': fmt(e.inTime),
    'Out Time': fmt(e.outTime)
  }));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Visitor: 'No entries' }]);
  XLSX.utils.book_append_sheet(wb, ws, 'GatePass Entries');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="gatepass-entries.xlsx"');
  res.setHeader('Content-Length', buf.length);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buf);
}));

// Guard sees only today's entries; admin sees all (with date filter)
router.get('/', auth(), wrap(async (req, res) => {
  res.json(await Entry.find(buildEntryFilter(req)).sort({ inTime: -1 }).limit(500));
}));
router.post('/', auth(), wrap(async (req, res) => {
  const { visitorName, phone, vehicleNo, whomToMeet, purpose, photo, location, entryType, company } = req.body;
  const type = entryType === 'delivery' ? 'delivery' : 'visitor';
  const comp = type === 'delivery' ? (company || '').trim() : '';
  const entry = await Entry.create({ visitorName, phone, whomToMeet, purpose, photo, location,
    entryType: type, company: comp,
    vehicleNo: (vehicleNo || '').toUpperCase().replace(/\s+/g, ''), guard: req.user.name,
    approvalStatus: 'pending' });
  const cleanPhone = String(phone || '').replace(/\D/g, '');
  if (cleanPhone.length >= 6) {
    const profUpd = { visitorName, entryType: type, company: comp, vehicleNo: entry.vehicleNo, updatedAt: new Date() };
    if (photo) profUpd.photo = photo;
    await Profile.findOneAndUpdate({ phone: cleanPhone }, { $set: profUpd }, { upsert: true });
  }
  const residents = await User.find({ role: 'resident' }).select('name flatNo phone');
  const match = residents.find(u => normFlat(u.flatNo) === normFlat(whomToMeet));
  let smsStatus = 'manual';
  if (match && match.phone) {
    const label = type === 'delivery' ? `Delivery${comp ? ' (' + comp + ')' : ''}` : 'Visitor';
    const msg = `GatePass Alert for Flat ${match.flatNo}: ${visitorName} (${label}) is at the gate. Open GatePass to Approve/Deny.`;
    smsStatus = await sendAutoSms(match.phone, msg);
  }
  syncToGoogleSheet(entry);
  res.json({ ...entry.toObject(), smsStatus, notifiedResident: match ? { name: match.name, flatNo: match.flatNo, phone: match.phone || '' } : null });
}));
router.put('/:id/decision', auth(['resident', 'admin']), wrap(async (req, res) => {
  const { decision } = req.body;
  if (!['approved', 'leave_at_gate', 'denied'].includes(decision)) throw new Error('Invalid decision');
  const entry = await Entry.findById(req.params.id);
  if (!entry) return res.status(404).json({ error: 'Entry not found' });
  if (decision === 'leave_at_gate' && entry.entryType !== 'delivery') {
    throw new Error('Leave at gate is only available for delivery entries');
  }
  if (req.user.role === 'resident' && normFlat(entry.whomToMeet) !== normFlat(req.user.flatNo)) {
    return res.status(403).json({ error: 'Not your flat' });
  }
  entry.approvalStatus = decision;
  entry.decisionBy = req.user.name;
  entry.decisionAt = new Date();
  if (decision === 'leave_at_gate' || decision === 'denied') entry.outTime = entry.outTime || new Date();
  await entry.save();
  syncToGoogleSheet(entry);
  res.json(entry);
}));
router.put('/:id/out', auth(), wrap(async (req, res) => {
  const entry = await Entry.findByIdAndUpdate(req.params.id, { outTime: new Date() }, { new: true });
  if (entry) {
    await Request.findOneAndUpdate({ entryId: entry._id }, { status: 'checked_out' });
    syncToGoogleSheet(entry);
  }
  res.json(entry);
}));
router.delete('/:id', auth(['admin']), wrap(async (req, res) =>
  res.json(await Entry.findByIdAndDelete(req.params.id))));
module.exports = router;
