const dns = require('dns');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');

if ((process.env.MONGO_URI || '').startsWith('mongodb+srv://')) {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
}

module.exports = async function connectDB() {
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/gatepass');
  console.log('MongoDB connected');
  const a = (process.env.ADMIN_USER || 'admin').toLowerCase();
  if (!(await User.findOne({ username: a })))
    await User.create({ name: 'Admin', username: a, role: 'admin',
      password: await bcrypt.hash(process.env.ADMIN_PASS || 'ChangeMe@123', 10) });
};
