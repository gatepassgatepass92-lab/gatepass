const mongoose = require('mongoose');

module.exports = mongoose.model('Profile', new mongoose.Schema({
  phone: { type: String, unique: true, required: true },
  visitorName: String,
  entryType: { type: String, enum: ['visitor', 'delivery'], default: 'visitor' },
  company: String,
  vehicleNo: String,
  photo: String,
  updatedAt: { type: Date, default: Date.now }
}));
