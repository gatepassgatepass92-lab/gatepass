const mongoose = require('mongoose');
module.exports = mongoose.model('Entry', new mongoose.Schema({
  visitorName: { type: String, required: true },
  phone: String,
  vehicleNo: String,
  whomToMeet: { type: String, required: true },
  purpose: String,
  photo: String,
  location: {
    lat: Number,
    lng: Number,
    address: String
  },
  guard: String,
  inTime: { type: Date, default: Date.now },
  outTime: Date
}));
