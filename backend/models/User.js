const mongoose = require('mongoose');
module.exports = mongoose.model('User', new mongoose.Schema({
  name: String,
  username: { type: String, unique: true, required: true },
  password: String,
  role: { type: String, enum: ['admin', 'guard', 'resident'], default: 'guard' },
  flatNo: String,
  phone: String
}));
