import express from 'express';
import User from '../models/User.js';
import auth from '../middleware/auth.js';
import mongoose from 'mongoose';

const router = express.Router();

router.get('/', async (req, res) => {
  try {
    // use lean() to return plain JS objects (faster and lower memory)
    const users = await User.find().select('-password').lean();
    res.json(users);
  } catch (err) {
    console.error(err);
    res.status(500).json([]);
  }
});

// NOTE: parameterized routes (/:id) are declared after more specific routes
// to avoid conflicts with literal paths like '/bookmarks' or '/search'.

// update profile
router.put('/profile', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'Not found' });
    const { name, bio, avatarUrl } = req.body;
    if (name) user.name = name;
    if (bio) user.bio = bio;
    if (avatarUrl) user.avatarUrl = avatarUrl;
    await user.save();
    res.json({ id: user._id, name: user.name, email: user.email, bio: user.bio, avatarUrl: user.avatarUrl });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// Bookmark a post
router.post('/bookmark/:postId', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    const postId = req.params.postId;
    // Validate postId is a Mongo ObjectId — if it's a temporary/local id (e.g. numeric
    // client-side id) we skip persisting to avoid cast/serialization errors.
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      console.warn('Received non-ObjectId postId for bookmark, skipping persist:', postId);
      return res.json({ success: true, persisted: false });
    }

    // compare as strings to handle ObjectId vs string comparisons
    if (!user.bookmarks.some(b => b.toString() === postId.toString())) {
      user.bookmarks.push(postId);
      await user.save();
    }
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// Remove bookmark
router.delete('/bookmark/:postId', auth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    const postId = req.params.postId;
    // if postId is not a valid ObjectId we just return success (nothing persisted)
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      return res.json({ success: true, persisted: false });
    }

    user.bookmarks = user.bookmarks.filter(b => b.toString() !== postId.toString());
    await user.save();
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get current user's bookmarks (populated)
router.get('/bookmarks', auth, async (req, res) => {
  try {
    // populate only required fields and use lean for speed
    const user = await User.findById(req.user.id)
      .populate({ path: 'bookmarks', select: 'content mediaData mediaType mediaFilename createdAt author', populate: { path: 'author', select: 'name email avatarUrl' } })
      .select('bookmarks')
      .lean();
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ bookmarks: user.bookmarks || [] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// follow/unfollow by email
router.post('/follow/:email', auth, async (req, res) => {
  try {
    const target = await User.findOne({ email: req.params.email });
    if (!target) return res.status(404).json({ message: 'User not found' });
    const me = await User.findById(req.user.id);
    if (!me.following.includes(target._id)) {
      me.following.push(target._id);
      target.followers.push(me._id);
      await me.save();
      await target.save();
    }
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

router.delete('/follow/:email', auth, async (req, res) => {
  try {
    const target = await User.findOne({ email: req.params.email });
    if (!target) return res.status(404).json({ message: 'User not found' });
    const me = await User.findById(req.user.id);
    me.following = me.following.filter(f => f.toString() !== target._id.toString());
    target.followers = target.followers.filter(f => f.toString() !== me._id.toString());
    await me.save();
    await target.save();
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

router.get('/search', async (req, res) => {
  try {
    const q = req.query.query || '';
    const users = await User.find({ name: { $regex: q, $options: 'i' } }).select('-password');
    res.json(users);
  } catch (err) {
    console.error(err);
    res.status(500).json([]);
  }
});

router.get('/email/:email', async (req, res) => {
  try {
    const user = await User.findOne({ email: req.params.email }).select('-password');
    if (!user) return res.status(404).json({ message: 'Not found' });
    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({});
  }
});

// Get user by id (placed after specific routes to avoid conflicts)
router.get('/:id', async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (!user) return res.status(404).json({ message: 'Not found' });
    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({});
  }
});

export default router;
