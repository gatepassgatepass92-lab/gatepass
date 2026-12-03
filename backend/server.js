require('dotenv').config();
const express = require('express'), cors = require('cors'), path = require('path');
const connectDB = require('./config/db');
const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use('/api', require('./routes/auth'));
app.use('/api/entries', require('./routes/entries'));
app.use('/api', require('./routes/admin'));
app.use(express.static(path.join(__dirname, '../frontend'))); // serves the frontend too

connectDB().then(() => app.listen(process.env.PORT || 3000, () =>
  console.log('GatePass running: http://localhost:' + (process.env.PORT || 3000))))
  .catch(e => console.error('MongoDB connection failed:', e.message));
