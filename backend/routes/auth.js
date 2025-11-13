import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';

const router = express.Router();

// signup
router.post('/signup', async (req, res) => {
  try {
    // Accept multiple possible name fields coming from the frontend
    const { name, displayName, username, email, password } = req.body;
    const finalName = (name || displayName || username || '').toString().trim();
    const emailRaw = (email || '').toString().trim();
    if (!finalName || !emailRaw || !password) return res.status(400).json({ message: 'Missing fields' });

    // normalize values to avoid case/whitespace duplicates
    const emailNormalized = emailRaw.toLowerCase();
    const usernameRaw = (username || '').toString().trim();
    const handle = (usernameRaw || emailNormalized).toLowerCase();

    // Check for existing user by email or handle and return clear errors
    const existing = await User.findOne({ $or: [{ email: emailNormalized }, { handle }] });
    if (existing) {
      if (existing.email === emailNormalized) return res.status(400).json({ message: 'Email already registered' });
      if (existing.handle === handle) return res.status(400).json({ message: 'Username already taken' });
      return res.status(400).json({ message: 'Account already exists' });
    }

    const hashed = await bcrypt.hash(password, 10);
    // Prefer username (if provided), otherwise use the email as handle
  const user = new User({ name: finalName, handle, username: usernameRaw || handle, email: emailNormalized, password: hashed });
    await user.save();
    const token = jwt.sign({ id: user._id, email: user.email }, req.app.locals.JWT_SECRET || 'change_this_secret', { expiresIn: '7d' });
    return res.json({ token, user: { id: user._id, name: user.name, email: user.email, handle: user.handle } });
  } catch (err) {
    console.error(err);
    // Duplicate key error (e.g., unique index violation)
    if (err && err.code === 11000) {
      const dupKey = Object.keys(err.keyValue || {})[0] || 'field';
      // map common index names to friendlier messages
      const friendly = dupKey === 'handle' ? 'Username' : dupKey === 'email' ? 'Email' : dupKey;
      return res.status(400).json({ message: `${friendly} already in use` });
    }
    return res.status(500).json({ message: 'Server error' });
  }
});

// login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: 'Missing fields' });

    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: 'Invalid credentials' });

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(400).json({ message: 'Invalid credentials' });

    const token = jwt.sign({ id: user._id, email: user.email }, req.app.locals.JWT_SECRET || 'change_this_secret', { expiresIn: '7d' });
    return res.json({ token, user: { id: user._id, name: user.name, email: user.email } });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Server error' });
  }
});

// me
router.get('/me', async (req, res) => {
  try {
    const auth = req.headers.authorization;
    if (!auth) return res.status(200).json(null);
    const token = auth.split(' ')[1];
    if (!token) return res.status(200).json(null);

    const payload = jwt.verify(token, req.app.locals.JWT_SECRET || 'change_this_secret');
    const user = await User.findById(payload.id).select('-password');
    return res.json(user);
  } catch (err) {
    console.error(err);
    return res.status(200).json(null);
  }
});

export default router;
