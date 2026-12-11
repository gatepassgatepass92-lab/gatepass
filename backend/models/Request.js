const mongoose = require('mongoose');

module.exports = mongoose.model('Request', new mongoose.Schema({
  passCode: { type: String, unique: true, required: true },
  visitorName: { type: String, required: true },
  phone: String,
  vehicleNo: String,
  purpose: String,
  flatNo: { type: String, required: true },
  residentId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  residentName: String,
  expectedAt: { type: Date, default: Date.now },
  status: { type: String, enum: ['pending', 'checked_in', 'checked_out', 'cancelled'], default: 'pending' },
  entryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Entry' },
  smsStatus: { type: String, default: 'manual' },
  createdAt: { type: Date, default: Date.now }
}));
