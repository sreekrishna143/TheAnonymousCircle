import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  handle: { type: String, unique: true, sparse: true, lowercase: true, trim: true },
  username: { type: String, lowercase: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  bio: { type: String },
  avatarUrl: { type: String },
  followers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  following: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  bookmarks: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Post' }],
  // Track abusive posting behaviour: number of offenses and whether posting is blocked
  abuseCount: { type: Number, default: 0 },
  // When set to a future Date, the user is temporarily blocked from posting until that time.
  postingBlockedUntil: { type: Date, default: null },
}, { timestamps: true });

// Normalize and ensure a handle is set before validation to avoid inserting null into a unique index
userSchema.pre('validate', function (next) {
  // normalize email and handle if present
  if (this.email) {
    try { this.email = this.email.toString().trim().toLowerCase(); } catch (e) {}
  }

  if (!this.handle) {
    // default to email as a stable unique handle
    this.handle = this.email;
  }

  // also populate username to avoid inserting null into a possible legacy index
  if (!this.username) {
    this.username = this.handle;
  }

  if (this.handle) {
    try { this.handle = this.handle.toString().trim().toLowerCase(); } catch (e) {}
  }

  next();
});

export default mongoose.model('User', userSchema);
