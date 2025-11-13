# Backend (Node.js / Express)

This is a minimal Node.js backend for the Social Media Platform. It exposes an API compatible with the frontend's `src/services/api.js` paths.

Prerequisites
- Node 18+ and npm

Run locally
1. cd backend
2. npm install
3. Create a `.env` file with (optional):
   - MONGO_URI (defaults to the provided cluster URL if not set)
   - JWT_SECRET
4. Start server: `npm run dev` (uses nodemon) or `npm start`

Default server port: 8081

Notes
- The server will default to using the Mongo URL provided in the project if `MONGO_URI` is not set.
- For production use, set a strong `JWT_SECRET` and a dedicated MongoDB user.
