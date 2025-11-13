import express from 'express';
import Post from '../models/Post.js';
import User from '../models/User.js';
import auth from '../middleware/auth.js';

const router = express.Router();

// helper: escape regex
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Load moderation config (abusive words) with fallback
async function loadAbusiveWords() {
  try {
    const fs = await import('fs');
    const path = await import('path');
    const cfgPath = path.default.resolve(new URL('../config/moderation.json', import.meta.url).pathname);
    const raw = fs.default.readFileSync(cfgPath, 'utf8');
    const cfg = JSON.parse(raw);
    return Array.isArray(cfg.abusiveWords) ? cfg.abusiveWords : [];
  } catch (e) {
    console.warn('Failed to load moderation config, falling back to built-in list', e);
    return ['fuck','fcuk','deng','bastard','rascal'];
  }
}

// GET /api/posts - list posts (pagination)
router.get('/', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const skip = (page - 1) * limit;

    const posts = await Post.find()
      .populate('author', 'name email avatarUrl')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    // If client requested a summary (lightweight) payload, return minimal fields to speed up load
    if (req.query && req.query.summary === 'true') {
      const summarized = posts.map(p => ({
        _id: p._id,
        content: (typeof p.content === 'string' && p.content.length > 280) ? p.content.slice(0, 280) + '...' : p.content,
        author: p.author ? { name: p.author.name, email: p.author.email, avatarUrl: p.author.avatarUrl } : null,
        createdAt: p.createdAt,
        likesCount: Array.isArray(p.likes) ? p.likes.length : (typeof p.likes === 'number' ? p.likes : 0),
        commentsCount: Array.isArray(p.comments) ? p.comments.length : 0,
        flaggedAbusive: p.flaggedAbusive || false
      }));
      return res.json(summarized);
    }

    res.json(posts);
  } catch (err) {
    console.error(err);
    res.status(500).json([]);
  }
});

// POST /api/posts - create a post (auth required)
router.post('/', auth, async (req, res) => {
  try {
    const { content, image, mediaData, mediaType, mediaFilename } = req.body;
    const authorId = req.user.id;

    // fetch posting user and check temporary block
    const postingUser = await User.findById(authorId);
    if (postingUser && postingUser.postingBlockedUntil) {
      const now = new Date();
      const until = new Date(postingUser.postingBlockedUntil);
      if (until > now) {
        const msLeft = until - now;
        const minutesLeft = Math.ceil(msLeft / 1000 / 60);
        return res.status(403).json({ message: `Your account is temporarily blocked from posting for ${minutesLeft} more minute(s).`, postingBlockedUntil: postingUser.postingBlockedUntil });
      } else {
        // clear expired block
        try {
          postingUser.postingBlockedUntil = null;
          await postingUser.save();
        } catch (e) {
          console.warn('Failed to clear expired postingBlockedUntil', e);
        }
      }
    }

    // validate mediaData size if present
    if (mediaData) {
      try {
        const mediaBuffer = Buffer.from(mediaData, 'base64');
        const mediaBytes = mediaBuffer.length;
        const MAX_EMBED_BYTES = 12 * 1024 * 1024; // 12MB
        if (mediaBytes > MAX_EMBED_BYTES) {
          return res.status(413).json({ message: 'Media too large to store in post. Upload as a file or use external storage and save a URL.' });
        }
      } catch (e) {
        console.warn('Failed to decode mediaData base64', e);
        return res.status(400).json({ message: 'Invalid media data' });
      }
    }

    const textToCheck = (content || '').toString();
    const abusiveWords = await loadAbusiveWords();

    // substring (case-insensitive) matching — change from whole-word to substring per user request
    const foundAbusive = abusiveWords.some(w => {
      try {
        // match substring anywhere; escape special chars
        const pattern = escapeRegExp(w);
        const re = new RegExp(pattern, 'i');
        return re.test(textToCheck);
      } catch (e) {
        return false;
      }
    });

    // Create post object (we will persist after masking/processing)
    const post = new Post({ author: authorId, content, image, mediaData, mediaType, mediaFilename });

    if (foundAbusive) {
      // Mask each matched abusive token with '*' characters of the same length
      const maskAll = (m) => (m ? '*'.repeat(m.length) : m);
      let maskedContent = content || '';
      try {
        abusiveWords.forEach((w) => {
          // substring matching: escape then create global, case-insensitive regex
          const pattern = escapeRegExp(w);
          const re = new RegExp(pattern, 'gi');
          maskedContent = maskedContent.replace(re, (m) => maskAll(m));
        });
      } catch (e) {
        console.error('[POSTS] Masking error', e);
      }

      post.content = maskedContent;
      post.flaggedAbusive = true;
      post.abuseReason = 'contains abusive language (masked)';

      // increment abuse count and set temporary 24-hour block if threshold reached
      try {
        if (postingUser) {
          postingUser.abuseCount = (postingUser.abuseCount || 0) + 1;
          const abuseCount = postingUser.abuseCount;
          if (abuseCount >= 3) {
            const ONE_DAY_MS = 24 * 60 * 60 * 1000;
            postingUser.postingBlockedUntil = new Date(Date.now() + ONE_DAY_MS);
          }
          await postingUser.save();
        }
      } catch (e) {
        console.warn('Failed to update posting user abuseCount', e);
      }

      await post.save();
      const updated = await Post.findById(post._id).populate('author', 'name email avatarUrl').lean();

      const abuseCount = postingUser ? postingUser.abuseCount : undefined;
      const postingBlockedUntil = postingUser ? postingUser.postingBlockedUntil : undefined;
      let warnMsg = 'Your post contained abusive language and has been masked.';
      if (abuseCount === 1) warnMsg = 'First warning: Your post contained abusive language and has been masked.';
      else if (abuseCount === 2) warnMsg = 'Second warning: Your post contained abusive language and has been masked.';
      else if (abuseCount >= 3) warnMsg = 'Final warning: Your account is temporarily blocked from posting for 24 hours due to repeated abusive content.';

      return res.json({ ...updated, warning: true, message: warnMsg, abuseCount, postingBlockedUntil });
    }

    // Non-abusive: save and return
    await post.save();
    const populated = await Post.findById(post._id).populate('author', 'name email avatarUrl').lean();
    return res.json(populated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to create post' });
  }
});

// GET posts by user email
router.get('/user/:email', async (req, res) => {
  try {
    const user = await User.findOne({ email: req.params.email });
    if (!user) return res.json([]);
    const posts = await Post.find({ author: user._id }).populate('author', 'name email avatarUrl').lean();
    res.json(posts);
  } catch (err) {
    console.error(err);
    res.status(500).json([]);
  }
});

// GET single post
router.get('/:id', async (req, res) => {
  try {
    const post = await Post.findById(req.params.id).populate('author', 'name email avatarUrl').populate('comments.author', 'name email').lean();
    if (!post) return res.status(404).json({ message: 'Not found' });
    res.json(post);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

// like/unlike and other routes
router.post('/:id/like', auth, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: 'Not found' });
    const uid = req.user.id;
    if (!post.likes.includes(uid)) {
      post.likes.push(uid);
      await post.save();
    }
    res.json(post);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

router.delete('/:id/like', auth, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: 'Not found' });
    const uid = req.user.id;
    post.likes = post.likes.filter(l => l.toString() !== uid);
    await post.save();
    res.json(post);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

router.put('/:id', auth, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: 'Not found' });
    if (post.author.toString() !== req.user.id) return res.status(403).json({ message: 'Forbidden' });
    post.content = req.body.content ?? post.content;
    await post.save();
    res.json(post);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

router.delete('/:id', auth, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: 'Not found' });
    if (post.author.toString() !== req.user.id) return res.status(403).json({ message: 'Forbidden' });
    await Post.findByIdAndDelete(req.params.id);
    return res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

router.post('/:id/comments', auth, async (req, res) => {
  try {
    const post = await Post.findById(req.params.id);
    if (!post) return res.status(404).json({ message: 'Not found' });
    const comment = { author: req.user.id, text: req.body.text };
    post.comments.push(comment);
    await post.save();
    const populated = await Post.findById(post._id).populate('comments.author', 'name email').populate('author', 'name');
    res.json(populated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error' });
  }
});

export default router;
