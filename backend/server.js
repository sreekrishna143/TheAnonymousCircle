import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import authRoutes from './routes/auth.js';
import postsRoutes from './routes/posts.js';
import usersRoutes from './routes/users.js';
import Post from './models/Post.js';

dotenv.config();

const app = express();
app.use(cors());
// Simple request logger to help debugging 404s and routing issues
app.use((req, res, next) => {
  console.log(`[API] ${req.method} ${req.originalUrl}`);
  next();
});
// Increase JSON body size to allow base64 media uploads from the frontend
// Increase JSON body size to allow base64 media uploads from the frontend
// Set a generous limit for video uploads; adjust if needed in production.
app.use(express.json({ limit: '200mb' }));
app.use(express.urlencoded({ extended: true, limit: '200mb' }));

// Default Mongo URI (will be overridden by process.env.MONGO_URI if provided)
// NOTE: it's safer to set this in a local .env file and NOT commit credentials to source control.
// default database name updated to 'social_media_platform'
const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://raghuram:raghuram2006@cluster0.qhaneig.mongodb.net/social_media_platform?appName=Cluster0';
const JWT_SECRET = process.env.JWT_SECRET || 'change_this_secret';

// expose JWT secret to routes via app locals
app.locals.JWT_SECRET = JWT_SECRET;

const PORT = process.env.PORT || 8081;

app.use('/api/auth', authRoutes);
app.use('/api/posts', postsRoutes);
app.use('/api/users', usersRoutes);

app.get('/api/health', (req, res) => res.json({ ok: true }));

async function connectWithRetry(uri, options = {}, maxRetries = 5) {
  let attempt = 0;
  const baseDelay = 2000;
  while (attempt < maxRetries) {
    try {
      await mongoose.connect(uri, options);
      return;
    } catch (err) {
      attempt += 1;
      const delay = baseDelay * Math.pow(2, attempt - 1);
      console.warn(`[MONGO] Connection attempt ${attempt} failed. Retrying in ${delay}ms...`);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  // final attempt without catching so caller can see the error
  await mongoose.connect(uri, options);
}

async function start() {
  try {
    await connectWithRetry(MONGO_URI, { maxPoolSize: 20 }, 4);
    console.log('Connected to MongoDB');

    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });

    // Background cleaner: periodically remove posts marked for deletion (willBeDeletedAt in the past)
    const CLEAN_INTERVAL_MS = 15 * 1000; // run every 15 seconds
    setInterval(async () => {
      try {
        const now = new Date();
        const result = await Post.deleteMany({ willBeDeletedAt: { $lte: now } });
        if (result.deletedCount && result.deletedCount > 0) {
          console.log(`[CLEANER] Deleted ${result.deletedCount} abusive post(s) marked for deletion at or before ${now.toISOString()}`);
        }
      } catch (e) {
        console.error('[CLEANER] Failed to delete marked posts:', e);
      }
    }, CLEAN_INTERVAL_MS);
  } catch (err) {
    console.error('Failed to start server', err);
    console.error('\nHelpful troubleshooting tips:');
    console.error('- If you use MongoDB Atlas, make sure your current IP is allowed in the Atlas Network Access (IP whitelist).');
    console.error("  You can fetch your current IP with: (Invoke-WebRequest -Uri 'https://api.ipify.org').Content  in PowerShell");
    console.error("  Or temporarily allow 0.0.0.0/0 in Atlas (not recommended for production).");
    console.error("- Alternatively, run a local MongoDB for development and point MONGO_URI to 'mongodb://localhost:27017/social_media_platform'.");
    console.error("  Example (PowerShell): $env:MONGO_URI='mongodb://localhost:27017/social_media_platform'; npm run dev");
    console.error("- If your connection string contains special characters, ensure it's properly URL-encoded or placed in a .env file.");
    console.error('\nSee MongoDB Atlas docs: https://www.mongodb.com/docs/atlas/security-whitelist/');
    process.exit(1);
  }
}

start();
