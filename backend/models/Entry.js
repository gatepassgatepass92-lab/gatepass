const mongoose = require('mongoose');
module.exports = mongoose.model('Entry', new mongoose.Schema({
  visitorName: { type: String, required: true },
  phone: String,
  vehicleNo: String,
  whomToMeet: { type: String, required: true },
  entryType: { type: String, enum: ['visitor', 'delivery'], default: 'visitor' },
  company: String,
  purpose: String,
  photo: String,
  location: {
    lat: Number,
    lng: Number,
    address: String
  },
  guard: String,
  approvalStatus: {
    type: String,
    enum: ['pending', 'approved', 'leave_at_gate', 'denied'],
    default: 'pending'
  },
  decisionBy: String,
  decisionAt: Date,
  inTime: { type: Date, default: Date.now },
  outTime: Date
}));
