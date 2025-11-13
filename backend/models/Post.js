import mongoose from 'mongoose';

const commentSchema = new mongoose.Schema({
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

const postSchema = new mongoose.Schema({
  author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  content: { type: String, required: true },
  // media fields: store base64 data or URLs and metadata
  mediaData: { type: String },        // base64-encoded data (without data: prefix)
  mediaType: { type: String },        // MIME type e.g. 'image/jpeg' or 'video/mp4'
  mediaFilename: { type: String },
  // legacy field retained for compatibility
  image: { type: String },
  likes: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  comments: [commentSchema]
  ,
  // moderation fields
  flaggedAbusive: { type: Boolean, default: false },
  willBeDeletedAt: { type: Date, default: null },
  abuseReason: { type: String, default: '' }
}, { timestamps: true });

// Indexes to speed up common queries (recent posts and author lookups)
postSchema.index({ createdAt: -1 });
postSchema.index({ author: 1, createdAt: -1 });

export default mongoose.model('Post', postSchema);
