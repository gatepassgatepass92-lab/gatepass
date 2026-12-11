const router = require('express').Router();
const crypto = require('crypto');
const QRCode = require('qrcode');
const Request = require('../models/Request');
const Entry = require('../models/Entry');
const { auth, wrap } = require('../middleware/auth');

function makePassCode() {
  return 'GP-' + crypto.randomBytes(16).toString('hex').toUpperCase();
}

async function sendAutoSms(phone, message) {
  if (!phone) return 'no_phone';
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const tok = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  if (sid && tok && from) {
    try {
      const body = new URLSearchParams({ To: phone, From: from, Body: message });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64') },
        body
      });
      return res.ok ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  }
  return 'manual';
}

// Public pass details for visitor QR link (?pass=GP-123456)
router.get('/pass/:code', wrap(async (req, res) => {
  const r = await Request.findOne({ passCode: req.params.code.trim().toUpperCase() })
    .select('passCode visitorName flatNo residentName purpose expectedAt status vehicleNo');
  if (!r) return res.status(404).json({ error: 'Pass not found' });
  res.json(r);
}));

// Public QR PNG image for any pass code
router.get('/qr/:code', wrap(async (req, res) => {
  const code = req.params.code.trim().toUpperCase();
  const png = await QRCode.toBuffer(code, { width: 280, margin: 2 });
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.send(png);
}));

// List requests (resident: own; guard: pending or today's; admin: all)
router.get('/', auth(), wrap(async (req, res) => {
  const f = {};
  if (req.user.role === 'resident') {
    f.residentId = req.user.id;
  } else if (req.user.role === 'guard') {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    f.$or = [{ status: 'pending' }, { createdAt: { $gte: d } }];
  }
  res.json(await Request.find(f).sort({ createdAt: -1 }).limit(200));
}));

// Resident (or Admin) raises a new visitor pass request
router.post('/', auth(['resident', 'admin']), wrap(async (req, res) => {
  const { visitorName, phone, vehicleNo, purpose, flatNo, expectedAt } = req.body;
  if (!(visitorName || '').trim()) throw new Error('Visitor name is required');
  const unit = (req.user.role === 'resident' ? req.user.flatNo : (flatNo || req.user.flatNo || '')).trim();
  if (!unit) throw new Error('Flat / Unit no. is required');
  const visitAt = expectedAt ? new Date(expectedAt) : new Date();
  if (Number.isNaN(visitAt.getTime())) throw new Error('Expected date and time is invalid');

  const passCode = makePassCode();

  const baseUrl = (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  const passUrl = `${baseUrl}/?pass=${encodeURIComponent(passCode)}`;
  const smsText = `GatePass for Flat ${unit}: Code ${passCode}. Show QR pass at gate: ${passUrl}`;
  const smsStatus = await sendAutoSms((phone || '').trim(), smsText);

  const created = await Request.create({
    passCode,
    visitorName: visitorName.trim(),
    phone: (phone || '').trim(),
    vehicleNo: (vehicleNo || '').toUpperCase().replace(/\s+/g, ''),
    purpose: (purpose || '').trim(),
    flatNo: unit,
    residentId: req.user.id,
    residentName: req.user.name,
    expectedAt: visitAt,
    smsStatus
  });
  res.json({ ...created.toObject(), passUrl, smsText });
}));

// Guard / Admin lookup by passCode (from QR scan or typed code)
router.get('/code/:code', auth(['guard', 'admin']), wrap(async (req, res) => {
  const r = await Request.findOne({ passCode: req.params.code.trim().toUpperCase() });
  if (!r) return res.status(404).json({ error: 'Invalid pass code' });
  res.json(r);
}));

// Guard / Admin checks in a pre-approved resident request
router.post('/:id/checkin', auth(['guard', 'admin']), wrap(async (req, res) => {
  const r = await Request.findOneAndUpdate(
    { _id: req.params.id, status: 'pending' },
    { $set: { status: 'checked_in' } },
    { new: true }
  );
  if (!r) {
    const existing = await Request.findById(req.params.id).select('status');
    if (!existing) return res.status(404).json({ error: 'Request not found' });
    if (existing.status === 'cancelled') throw new Error('Request was cancelled');
    throw new Error('Pass already used');
  }

  const { photo, location } = req.body || {};
  let entry;
  try {
    entry = await Entry.create({
      visitorName: r.visitorName,
      phone: r.phone,
      vehicleNo: r.vehicleNo,
      whomToMeet: r.flatNo,
      purpose: r.purpose ? `${r.purpose} (Pass ${r.passCode})` : `Pre-approved (${r.passCode})`,
      photo,
      location,
      guard: req.user.name,
      approvalStatus: 'approved',
      decisionBy: r.residentName,
      decisionAt: new Date()
    });

    const updated = await Request.findOneAndUpdate(
      { _id: r._id, status: 'checked_in', entryId: { $exists: false } },
      { $set: { entryId: entry._id } },
      { new: true }
    );
    if (!updated) throw new Error('Could not complete pass check-in');
    res.json({ request: updated, entry });
  } catch (error) {
    if (entry) await Entry.findByIdAndDelete(entry._id);
    await Request.updateOne(
      { _id: r._id, status: 'checked_in', entryId: { $exists: false } },
      { $set: { status: 'pending' } }
    );
    throw error;
  }
}));

// Resident / Admin cancels a pending request
router.put('/:id/cancel', auth(['resident', 'admin']), wrap(async (req, res) => {
  const f = { _id: req.params.id, status: 'pending' };
  if (req.user.role === 'resident') f.residentId = req.user.id;
  const r = await Request.findOneAndUpdate(f, { status: 'cancelled' }, { new: true });
  if (!r) return res.status(404).json({ error: 'Pending request not found' });
  res.json(r);
}));

module.exports = router;
