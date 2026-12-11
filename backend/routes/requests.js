const router = require('express').Router();
const crypto = require('crypto');
const QRCode = require('qrcode');
const Request = require('../models/Request');
const Entry = require('../models/Entry');
const { auth, wrap } = require('../middleware/auth');

function makePassCode() {
  return 'GP-' + crypto.randomInt(100000, 999999);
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
  const unit = (flatNo || req.user.flatNo || '').trim();
  if (!unit) throw new Error('Flat / Unit no. is required');

  let passCode = makePassCode();
  while (await Request.findOne({ passCode })) passCode = makePassCode();

  const baseUrl = `${req.protocol}://${req.get('host')}`;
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
    expectedAt: expectedAt ? new Date(expectedAt) : new Date(),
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
  const r = await Request.findById(req.params.id);
  if (!r) return res.status(404).json({ error: 'Request not found' });
  if (r.status === 'cancelled') throw new Error('Request was cancelled');
  if (r.status === 'checked_in' || r.status === 'checked_out') throw new Error('Pass already used');

  const { photo, location } = req.body || {};
  const entry = await Entry.create({
    visitorName: r.visitorName,
    phone: r.phone,
    vehicleNo: r.vehicleNo,
    whomToMeet: r.flatNo,
    purpose: r.purpose ? `${r.purpose} (Pass ${r.passCode})` : `Pre-approved (${r.passCode})`,
    photo,
    location,
    guard: req.user.name
  });

  r.status = 'checked_in';
  r.entryId = entry._id;
  await r.save();
  res.json({ request: r, entry });
}));

// Resident / Admin cancels a pending request
router.put('/:id/cancel', auth(['resident', 'admin']), wrap(async (req, res) => {
  const f = { _id: req.params.id };
  if (req.user.role === 'resident') f.residentId = req.user.id;
  const r = await Request.findOneAndUpdate(f, { status: 'cancelled' }, { new: true });
  if (!r) return res.status(404).json({ error: 'Request not found' });
  res.json(r);
}));

module.exports = router;
