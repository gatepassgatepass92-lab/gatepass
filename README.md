# GatePass
- frontend/  -> screens (HTML/JS): login, guard entry, admin panel
- backend/   -> Node + Express API (routes, auth, models, config/db.js)
- Database   -> MongoDB (models/User.js, models/Entry.js; admin auto-created on first run)

## Run
cd backend
cp .env.example .env   (edit Mongo link, JWT_SECRET, admin user/password)
npm install
npm start
Open http://localhost:3000
