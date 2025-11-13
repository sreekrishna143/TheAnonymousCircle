import React, { useState, useEffect } from 'react';
import LoginPage from './components/Auth/LoginPage';
import SignupPage from './components/Auth/SignupPage';
import Navbar from './components/Navigation/Navbar';
import HomePage from './components/Feed/HomePage';
import ProfilePage from './components/Profile/ProfilePage';
import MessagesPage from './components/Messages/MessagesPage';
import BookmarksPage from './components/Bookmarks/BookmarksPage';
import SettingsPage from './components/Settings/SettingsPage';
import { authAPI, usersAPI, messagesAPI, postsAPI } from './services/api';

function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [viewingUser, setViewingUser] = useState(null); // user profile being viewed (from search)
  const [currentPage, setCurrentPage] = useState('home');
  const [authMode, setAuthMode] = useState('login');
  const [bookmarkedPosts, setBookmarkedPosts] = useState([]);
  const [bookmarkedPostsData, setBookmarkedPostsData] = useState([]); // full post objects returned from backend for bookmarks page
  const [users, setUsers] = useState([]);
  const [posts, setPosts] = useState([]); // Keep for dummy posts
  const [postsPage, setPostsPage] = useState(1);
  const [postsHasMore, setPostsHasMore] = useState(true);
  const [notifications, setNotifications] = useState([]);
  const [messages, setMessages] = useState([]);
  const [conversations, setConversations] = useState({});
  const [likedPosts, setLikedPosts] = useState(new Set());
  const [isLoadingPosts, setIsLoadingPosts] = useState(false);
  const [deletingPosts, setDeletingPosts] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [appLoading, setAppLoading] = useState(false);

  const addToast = (message, type = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts(prev => [...prev, { id, message, type }]);
    // auto remove after 4s
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  };

  const removeToast = (id) => setToasts(prev => prev.filter(t => t.id !== id));

  // Check for existing auth token on app load
  useEffect(() => {
    const token = localStorage.getItem('authToken');
    const storedUser = localStorage.getItem('currentUser');
    if (token) {
      // If we have a stored user, use it immediately for instant UI; refresh in background
      if (storedUser) {
        try {
          const parsed = JSON.parse(storedUser);
          setCurrentUser(parsed);
        } catch (e) {
          // ignore parse errors
        }
      }
      // Refresh current user in background; do not clear token on transient failures
      (async () => {
        try {
          await loadCurrentUser();
        } catch (e) {
          console.warn('Background refresh of current user failed:', e);
        }
      })();
    }
  }, []);

  // Load data when user is authenticated
  useEffect(() => {
    if (currentUser) {
      // Run background loads in parallel to improve perceived speed
      (async () => {
        setAppLoading(true);
        try {
          await Promise.allSettled([
            loadUsers(),
            loadConversations(),
            loadBookmarks(),
            // loadPosts is intentionally kicked off here so feed is available fast (summary=true returns lightweight posts)
            loadPosts({ limit: 20, page: 1, summary: true })
          ]);
          // generateNotification is cheap and can run after
          generateNotifications();
        } finally {
          setAppLoading(false);
        }
      })();
    }
  }, [currentUser]);

  // Load posts when users are available
  // Load posts as soon as the current user is available (don't wait for users list)
  useEffect(() => {
    if (currentUser) {
      // request the lightweight summary view on initial load to speed up homepage rendering
      loadPosts({ limit: 20, page: 1, summary: true });
    }
  }, [currentUser]);

  const loadCurrentUser = async () => {
    try {
      const token = localStorage.getItem('authToken');
      if (!token) {
        console.log('No auth token found');
        return;
      }
      
      console.log('Loading current user...');
      const userData = await authAPI.getCurrentUser();
      console.log('Current user loaded:', userData);
      if (!userData) {
        // nothing to do; keep any previously-set local user (persisted) and avoid forcing logout
        console.warn('No user returned from /auth/me; skipping overwrite of currentUser.');
        return;
      }

      // normalize backend user shape to frontend expectations
      const normalized = {
        id: userData._id || userData.id,
        displayName: userData.name,
        username: userData.handle || userData.username || (userData.email ? userData.email.split('@')[0] : ''),
        email: userData.email,
        avatar: userData.avatarUrl || userData.avatar || null,
        followers: userData.followers || [],
        following: userData.following || [],
        bio: userData.bio || userData.description || '',
        location: userData.location || '',
        website: userData.website || '',
        birthDate: userData.birthDate || userData.dob || '',
        profession: userData.profession || '',
        joinDate: userData.joinDate || (userData.createdAt ? new Date(userData.createdAt).toLocaleDateString() : null)
      };
      setCurrentUser(normalized);
      try { localStorage.setItem('currentUser', JSON.stringify(normalized)); } catch (e) {}
      // load user's bookmarks as soon as we have the current user
      loadBookmarks();
    } catch (error) {
      console.error('Failed to load current user:', error);
      // On transient failures, do not clear token immediately to avoid forcing login on refresh.
      // If token is invalid, subsequent API calls should return 401 and can trigger logout.
    }
  };

  const loadBookmarks = async () => {
    try {
      const res = await usersAPI.getBookmarks();
      // backend returns { bookmarks: [postObj, ...] }
      const bookmarks = (res && res.bookmarks) || res || [];
      const ids = (bookmarks || []).map(b => (b._id || b.id));
      setBookmarkedPosts(ids);
      // Also keep the full post objects for rendering the bookmarks page directly
      const mapped = (bookmarks || []).map(p => ({
        id: p._id || p.id,
        userId: p.author && (p.author._id || p.author.id) ? (p.author._id || p.author.id) : null,
        authorEmail: p.author && (p.author.email) ? p.author.email : null,
        content: p.content,
        hashtags: p.hashtags || [],
        mediaData: p.mediaData || p.image || null,
        mediaType: p.mediaType || null,
        mediaUrls: p.mediaUrls || [],
        likes: Array.isArray(p.likes) ? p.likes.length : (p.likes || 0),
        comments: Array.isArray(p.comments) ? p.comments.length : (p.comments || 0),
        likedBy: p.likes && Array.isArray(p.likes) ? p.likes : [],
        timestamp: p.createdAt ? new Date(p.createdAt).toLocaleString() : 'now',
        createdAt: p.createdAt ? new Date(p.createdAt) : new Date()
      }));
      setBookmarkedPostsData(mapped);
    } catch (err) {
      console.error('Failed to load bookmarks:', err);
    }
  };

  const loadUsers = async () => {
    try {
      const usersData = await usersAPI.getAllUsers();
      // normalize users to frontend shape
      const normalized = (usersData || []).map(u => ({
        id: u._id || u.id,
        displayName: u.name,
        username: u.handle || u.username || (u.email ? u.email.split('@')[0] : ''),
        email: u.email,
        avatar: u.avatarUrl || u.avatar || null,
        followers: u.followers || [],
        following: u.following || []
      }));
      setUsers(normalized);
    } catch (error) {
      console.error('Failed to load users:', error);
    }
  };

  const loadPosts = async ({ limit = 20, page = 1, append = false } = {}) => {
    setIsLoadingPosts(true);
    try {
      const backendPosts = await postsAPI.getAllPosts({ limit, page });
      console.log('Loaded backend posts:', backendPosts);
      
      // Map backend posts to frontend format
      const mappedPosts = (backendPosts || []).map(p => {
        // backend returns populated `author` object (with email) or legacy `authorEmail` string
        const authorEmail = p?.author?.email || p.authorEmail;
        const user = users.find(u => u.email === authorEmail);

        return {
          // use Mongo's _id when available
          id: p._id || p.id,
          userId: user?.id || null,
          authorEmail: authorEmail,
          content: p.content,
          hashtags: p.hashtags || [],
          // support media stored under mediaData/mediaUrls or legacy `image` field
          mediaData: p.mediaData || p.image || null,
          mediaType: p.mediaType || null,
          mediaUrls: p.mediaUrls || [],
          // likes may be an array of userIds or a number depending on backend
          likes: typeof p.likesCount === 'number' ? p.likesCount : (Array.isArray(p.likes) ? p.likes.length : (p.likes || 0)),
          comments: typeof p.commentsCount === 'number' ? p.commentsCount : (Array.isArray(p.comments) ? p.comments.length : (p.comments || 0)),
          likedBy: p.likes && Array.isArray(p.likes) ? p.likes : [],
          timestamp: p.createdAt ? new Date(p.createdAt).toLocaleString() : 'now',
          createdAt: p.createdAt ? new Date(p.createdAt) : new Date()
        };
      });
      
      // Sort posts by creation date (newest first)
      const sortedPosts = mappedPosts.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      console.log('Mapped posts:', sortedPosts);
      if (append) {
        setPosts(prev => {
          const merged = [...(prev || []), ...sortedPosts];
          // dedupe by id
          const seen = new Set();
          return merged.filter(p => {
            if (seen.has(p.id)) return false;
            seen.add(p.id);
            return true;
          }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        });
      } else {
        setPosts(sortedPosts);
      }

      // whether there are more posts available
      setPostsHasMore((backendPosts || []).length >= limit);
      setPostsPage(page);
    } catch (error) {
      console.error('Failed to load posts from backend, using dummy data:', error);
      // Use dummy posts with images when backend is not available
      const dummyPostsWithImages = [
        {
          id: 9999,
          userId: 999,
          authorEmail: 'rahul@example.com',
          content: 'Just finished building an amazing React component! 🚀 The new hooks are incredible.',
          hashtags: ['react', 'javascript', 'webdev'],
          timestamp: '2 hours ago',
          likes: 24,
          comments: 5,
          likedBy: [],
          mediaUrls: ['https://images.pexels.com/photos/1040880/pexels-photo-1040880.jpeg?auto=compress&cs=tinysrgb&w=400'],
          mediaData: null,
          mediaType: null,
          createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000) // 2 hours ago
        },
        {
          id: 9998,
          userId: 998,
          authorEmail: 'praveen@example.com',
          content: 'Working on a new project with Node.js and MongoDB. Excited to share the results soon! 💻',
          hashtags: ['nodejs', 'mongodb', 'backend'],
          timestamp: '4 hours ago',
          likes: 18,
          comments: 3,
          likedBy: [],
          mediaUrls: ['https://images.pexels.com/photos/1043471/pexels-photo-1043471.jpeg?auto=compress&cs=tinysrgb&w=400'],
          mediaData: null,
          mediaType: null,
          createdAt: new Date(Date.now() - 4 * 60 * 60 * 1000) // 4 hours ago
        },
        {
          id: 9997,
          userId: 997,
          authorEmail: 'sarah@example.com',
          content: 'New design system is ready! Clean, modern, and accessible. What do you think? ✨',
          hashtags: ['design', 'ui', 'ux'],
          timestamp: '6 hours ago',
          likes: 42,
          comments: 8,
          likedBy: [],
          mediaUrls: ['https://images.pexels.com/photos/1036623/pexels-photo-1036623.jpeg?auto=compress&cs=tinysrgb&w=400'],
          mediaData: null,
          mediaType: null,
          createdAt: new Date(Date.now() - 6 * 60 * 60 * 1000) // 6 hours ago
        }
      ];
      
      // Sort dummy posts by creation date (newest first)
      const sortedDummyPosts = dummyPostsWithImages.sort((a, b) => {
        return new Date(b.createdAt) - new Date(a.createdAt);
      });
      
      setPosts(sortedDummyPosts);
    } finally {
      setIsLoadingPosts(false);
    }
  };


  const loadConversations = async () => {
    try {
      const conversationsData = await messagesAPI.getAllConversations();
      if (conversationsData.conversations) {
        const convMap = {};
        conversationsData.conversations.forEach(conv => {
          convMap[conv.partner.id] = conv.messages || [];
        });
        setConversations(convMap);
      }
    } catch (error) {
      console.error('Failed to load conversations:', error);
    }
  };

  const generateNotifications = () => {
    const sampleNotifications = [
      {
        id: 1,
        type: 'like',
        fromUserId: 2,
        message: 'liked your post',
        timestamp: '2 minutes ago',
        read: false,
        postId: 1
      },
      {
        id: 2,
        type: 'follow',
        fromUserId: 3,
        message: 'started following you',
        timestamp: '1 hour ago',
        read: false
      },
      {
        id: 3,
        type: 'comment',
        fromUserId: 4,
        message: 'commented on your post',
        timestamp: '3 hours ago',
        read: true,
        postId: 2
      }
    ];
    setNotifications(sampleNotifications);
  };

  const handleLogin = (userData) => {
    setCurrentUser(userData.user);
    localStorage.setItem('authToken', userData.token);
    // persist minimal user for instant restore on refresh
    try { localStorage.setItem('currentUser', JSON.stringify(userData.user)); } catch (e) {}
  };

  const handleSignup = (userData) => {
    setCurrentUser(userData.user);
    localStorage.setItem('authToken', userData.token);
    try { localStorage.setItem('currentUser', JSON.stringify(userData.user)); } catch (e) {}
  };

  const handleLogout = () => {
    authAPI.logout();
    setCurrentUser(null);
    setCurrentPage('home');
    setUsers([]);
    setPosts([]);
    setNotifications([]);
    setMessages([]);
    setConversations({});
    setBookmarkedPosts([]);
    // clear persisted user
    try { localStorage.removeItem('currentUser'); } catch (e) {}
  };

  const handleCreatePost = async (newPost) => {
    try {
      const payload = { 
        content: newPost.content, 
        authorEmail: currentUser.email,
        hashtags: newPost.hashtags || []
      };
      
      // Add media data if present
      if (newPost.media && newPost.media.length > 0) {
        const media = newPost.media[0]; // Take first media item
        if (typeof media === 'string' && media.startsWith('data:')) {
          const [header, data] = media.split(',');
          payload.mediaData = data;
          payload.mediaType = header.split(';')[0].split(':')[1];
        } else if (media.type && media.url) {
          payload.mediaData = media.url;
          payload.mediaType = media.type;
        }
      }
      
  const created = await postsAPI.createPost(payload);
  console.log('Created post:', created);

      // Fast path: instead of re-fetching all posts (which is slow),
      // prepend the created post to local state so the homepage updates immediately.
      // Backend may return the created post object; normalize it to our frontend shape.
      if (created) {
        // If server indicates the created post was deleted (abusive short post), show warning and don't append
        if (created.deleted) {
          addToast(created.message || 'Your post was removed due to policy.', 'error');
          if (created.postingBlockedUntil) {
            try {
              const until = new Date(created.postingBlockedUntil);
              const now = new Date();
              const minutes = Math.ceil((until - now) / 1000 / 60);
              addToast(`Your account is temporarily blocked from posting for ${minutes} more minute(s).`, 'error');
            } catch (e) {
              // ignore
            }
          }
          return;
        }
        const p = created;
        const mapped = {
          id: p._id || p.id || Date.now(),
          userId: currentUser.id,
          authorEmail: p?.author?.email || p.authorEmail || currentUser.email,
          content: p.content || payload.content,
          hashtags: p.hashtags || payload.hashtags || [],
          mediaData: p.mediaData || p.image || null,
          mediaType: p.mediaType || null,
          mediaUrls: p.mediaUrls || [],
          likes: Array.isArray(p.likes) ? p.likes.length : (p.likes || 0),
          comments: Array.isArray(p.comments) ? p.comments.length : (p.comments || 0),
          likedBy: p.likes && Array.isArray(p.likes) ? p.likes : [],
          timestamp: p.createdAt ? new Date(p.createdAt).toLocaleString() : 'now',
          createdAt: p.createdAt ? new Date(p.createdAt) : new Date()
        };

        setPosts(prev => {
          const updated = [mapped, ...(prev || [])];
          // dedupe
          const seen = new Set();
          return updated.filter(p => {
            if (seen.has(p.id)) return false;
            seen.add(p.id);
            return true;
          }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        });
        // If backend indicated the post contains abusive language and will be deleted or warned, show a warning
        if (created.warning || created.willBeDeleted) {
          addToast(created.message || 'Your post will be removed due to policy.', 'error');
        }
        // If posting is blocked temporarily as a result of this offense, notify the user
        if (created.postingBlockedUntil) {
          try {
            const until = new Date(created.postingBlockedUntil);
            const now = new Date();
            const minutes = Math.ceil((until - now) / 1000 / 60);
            addToast(`Your account is temporarily blocked from posting for ${minutes} more minute(s).`, 'error');
          } catch (e) {
            addToast('Your account is temporarily blocked from posting due to repeated abusive content.', 'error');
          }
        }

        return;
      }

  // If backend didn't return created post for some reason, fall back to reloading posts
      await loadPosts({ limit: 20, page: 1 });
    } catch (error) {
      console.error('Failed to create post, adding locally:', error);
      const msg = (error && error.message) ? error.message : '';
      // If server explicitly blocked the user from posting, show a clear message and do not add a local post
      if (msg.includes('blocked') || msg.toLowerCase().includes('blocked')) {
        addToast(msg || 'Your account is blocked from posting.', 'error');
        return;
      }
      // Fallback to local append so user sees it immediately
      const localPost = {
        ...newPost,
        id: Date.now(),
        userId: currentUser.id,
        authorEmail: currentUser.email,
        timestamp: 'now',
        likes: 0,
        comments: 0,
        likedBy: [],
        mediaUrls: newPost.mediaUrls || (newPost.media ? newPost.media.map(m => (typeof m === 'string' ? m : m.url)) : []),
        createdAt: new Date()
      };
      setPosts(prev => {
        const updatedPosts = [localPost, ...prev];
        // Sort to maintain chronological order (newest first)
        return updatedPosts.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      });
    }
  };

  const loadMorePosts = async () => {
    if (!postsHasMore || isLoadingPosts) return;
    const nextPage = postsPage + 1;
    await loadPosts({ limit: 20, page: nextPage, append: true });
  };

  const handleLikePost = (postId) => {
    const isLiked = likedPosts.has(postId);
    
    // Update UI immediately
    setLikedPosts(prev => {
      const newSet = new Set(prev);
      if (isLiked) {
        newSet.delete(postId);
      } else {
        newSet.add(postId);
      }
      return newSet;
    });
    
    // Update posts array
    setPosts(prev => prev.map(post => {
      if (post.id === postId) {
        return {
          ...post,
          likes: isLiked ? Math.max(0, (post.likes || 0) - 1) : (post.likes || 0) + 1,
          likedBy: isLiked 
            ? (post.likedBy || []).filter(id => id !== currentUser.id)
            : [...(post.likedBy || []), currentUser.id]
        };
      }
      return post;
    }));
    
    // Only local updates now
  };

  const handleBookmarkPost = (postId) => {
    (async () => {
      const isBookmarked = bookmarkedPosts.includes(postId);

      // If postId is not a Mongo ObjectId (temporary/local post), only update locally.
      const isObjectId = typeof postId === 'string' && /^[0-9a-fA-F]{24}$/.test(postId);
      if (!isObjectId) {
        setBookmarkedPosts(prev => {
          if (isBookmarked) return prev.filter(id => id !== postId);
          return [...prev, postId];
        });
        return;
      }

      try {
        if (isBookmarked) {
          await usersAPI.unbookmarkPost(postId);
          setBookmarkedPosts(prev => prev.filter(id => id !== postId));
          // also remove from full bookmarked posts data
          setBookmarkedPostsData(prev => prev.filter(p => p.id !== postId));
        } else {
          await usersAPI.bookmarkPost(postId);
          setBookmarkedPosts(prev => [...prev, postId]);
          // Try to add full post object to bookmarkedPostsData if we have it locally
          const localPost = posts.find(p => p.id === postId);
          if (localPost) {
            setBookmarkedPostsData(prev => {
              // avoid duplicates
              if (prev.some(x => x.id === localPost.id)) return prev;
              return [localPost, ...prev];
            });
          }
        }
      } catch (err) {
        console.error('Failed to update bookmark on backend, updating locally:', err);
        // fallback local update
        setBookmarkedPosts(prev => {
          if (isBookmarked) return prev.filter(id => id !== postId);
          return [...prev, postId];
        });
      }
    })();
  };

  const handleDeletePost = async (postId) => {
    // Optimistic delete: remove locally first, indicate in-flight, then call backend when appropriate.
    const prevPosts = posts;

    // mark as deleting
    setDeletingPosts(prev => [...prev, postId]);

    // Optimistically remove from UI
    setPosts(prev => prev.filter(p => p.id !== postId));

    const isObjectId = typeof postId === 'string' && /^[0-9a-fA-F]{24}$/.test(postId);
    if (!isObjectId) {
      // local-only post, no backend call required
      // clear deleting state
      setDeletingPosts(prev => prev.filter(id => id !== postId));
      addToast('Post removed locally', 'info');
      return;
    }

    try {
      await postsAPI.deletePost(postId);
      // success: remove deleting marker
      setDeletingPosts(prev => prev.filter(id => id !== postId));
      addToast('Post deleted', 'info');
    } catch (error) {
      console.error('Failed to delete post on backend:', error);
      // rollback UI change
      setPosts(prevPosts);
      setDeletingPosts(prev => prev.filter(id => id !== postId));
      // Show a helpful toast depending on error
      const msg = (error && error.message) ? error.message : '';
      if (msg.includes('Forbidden') || msg.includes('403')) {
        addToast('You can only delete your own post.', 'error');
      } else if (msg.includes('Not found') || msg.includes('404')) {
        addToast('Post not found on server. It may have already been deleted.', 'error');
      } else {
        addToast('Failed to delete post. Please try again.', 'error');
      }
    }
  };

  const handleSendMessage = async (recipientId, messageText) => {
    try {
      const message = await messagesAPI.sendMessage({
        recipientId: recipientId.toString(),
        content: messageText
      });
      
      // Update conversations
      setConversations(prev => ({
        ...prev,
        [recipientId]: [...(prev[recipientId] || []), message]
      }));
      
      return message;
    } catch (error) {
      console.error('Failed to send message:', error);
      throw error;
    }
  };

  const handleFollowUser = async (userEmail) => {
    try {
      await usersAPI.followUser(userEmail);
      
      // Find user by email
      const user = users.find(u => u.email === userEmail);
      if (!user) return;
      
      // Update users list
      setUsers(prev => prev.map(user => 
        user.email === userEmail 
          ? { ...user, followers: user.followers + 1 }
          : user
      ));
      
      // Update current user's following list
      setCurrentUser(prev => ({
        ...prev,
        following: [...(prev.following || []), user.id]
      }));
      
      // Add notification
      const newNotification = {
        id: Date.now(),
        type: 'follow',
        fromUserId: currentUser.id,
        message: 'started following you',
        timestamp: 'now',
        read: false
      };
      setNotifications(prev => [newNotification, ...prev]);
    } catch (error) {
      console.error('Failed to follow user:', error);
    }
  };

  const handleUnfollowUser = async (userEmail) => {
    try {
      await usersAPI.unfollowUser(userEmail);
      
      // Find user by email
      const user = users.find(u => u.email === userEmail);
      if (!user) return;
      
      // Update users list
      setUsers(prev => prev.map(user => 
        user.email === userEmail 
          ? { ...user, followers: Math.max(0, user.followers - 1) }
          : user
      ));
      
      // Update current user's following list
      setCurrentUser(prev => ({
        ...prev,
        following: (prev.following || []).filter(id => id !== user.id)
      }));
    } catch (error) {
      console.error('Failed to unfollow user:', error);
    }
  };

  const handleUpdateProfile = async (updatedData) => {
    try {
      // Update locally first
      const updatedUser = { ...currentUser, ...updatedData };
      setCurrentUser(updatedUser);
      
      // Try to update on backend
      try {
        // map frontend fields to backend expected fields
        const payload = { ...updatedData };
        if (updatedData.displayName) payload.name = updatedData.displayName;
        if (updatedData.avatar) payload.avatarUrl = updatedData.avatar;
        // backend only expects name, bio, avatarUrl for now; other fields are passed if present
        const backendUser = await usersAPI.updateUser(currentUser.id, payload);
        // normalize backend user shape before applying
        const normalizedBackendUser = {
          id: backendUser._id || backendUser.id,
          displayName: backendUser.name || backendUser.displayName,
          username: backendUser.handle || backendUser.username || (backendUser.email ? backendUser.email.split('@')[0] : ''),
          email: backendUser.email,
          avatar: backendUser.avatarUrl || backendUser.avatar || null,
          followers: backendUser.followers || [],
          following: backendUser.following || [],
          bio: backendUser.bio || '',
          location: backendUser.location || '',
          website: backendUser.website || '',
          birthDate: backendUser.birthDate || '',
          profession: backendUser.profession || '',
          joinDate: backendUser.joinDate || (backendUser.createdAt ? new Date(backendUser.createdAt).toLocaleDateString() : null)
        };
        setCurrentUser(normalizedBackendUser);
        setUsers(prev => prev.map(user => 
          user.email === currentUser.email ? normalizedBackendUser : user
        ));
      } catch (backendError) {
        console.error('Backend update failed, keeping local changes:', backendError);
      }
    } catch (error) {
      console.error('Failed to update profile:', error);
      throw error;
    }
  };

  const markNotificationAsRead = (notificationId) => {
    setNotifications(prev => prev.map(notification =>
      notification.id === notificationId
        ? { ...notification, read: true }
        : notification
    ));
  };

  const markAllNotificationsAsRead = () => {
    setNotifications(prev => prev.map(notification => ({ ...notification, read: true })));
  };

  // If not logged in, show auth pages
  if (!currentUser) {
    return authMode === 'login' ? (
      <LoginPage 
        onLogin={handleLogin}
        switchToSignup={() => setAuthMode('signup')}
      />
    ) : (
      <SignupPage 
        onSignup={handleSignup}
        switchToLogin={() => setAuthMode('login')}
      />
    );
  }

  const renderPage = () => {
    switch (currentPage) {
      case 'home':
        return (
          <HomePage
            currentUser={currentUser}
            users={users}
            posts={posts}
            isLoadingPosts={isLoadingPosts}
            onCreatePost={handleCreatePost}
            onLikePost={handleLikePost}
            onBookmarkPost={handleBookmarkPost}
            bookmarkedPosts={bookmarkedPosts}
            onFollowUser={handleFollowUser}
            onUnfollowUser={handleUnfollowUser}
            onDeletePost={handleDeletePost}
            onLoadMore={loadMorePosts}
            hasMore={postsHasMore}
            deletingPosts={deletingPosts}
          />
        );
      case 'profile':
        return (
          <ProfilePage
            currentUser={currentUser}
            users={users}
            posts={posts}
            onUpdateProfile={handleUpdateProfile}
            onFollowUser={handleFollowUser}
            onUnfollowUser={handleUnfollowUser}
            setCurrentPage={setCurrentPage}
            onDeletePost={handleDeletePost}
            deletingPosts={deletingPosts}
            viewUser={viewingUser}
          />
        );
      case 'messages':
        return (
          <MessagesPage
            currentUser={currentUser}
            users={users}
            messages={messages}
            onSendMessage={handleSendMessage}
            conversations={conversations}
          />
        );
      case 'bookmarks':
        // Prefer server-provided bookmarked post objects if available; otherwise derive from global posts
        const derivedBookmarkedPosts = (bookmarkedPostsData && bookmarkedPostsData.length > 0)
          ? bookmarkedPostsData
          : posts.filter(post => bookmarkedPosts.includes(post.id));
        return (
          <BookmarksPage
            currentUser={currentUser}
            users={users}
            posts={derivedBookmarkedPosts}
            onLikePost={handleLikePost}
            onBookmarkPost={handleBookmarkPost}
            bookmarkedPosts={bookmarkedPosts}
            onDeletePost={handleDeletePost}
            deletingPosts={deletingPosts}
          />
        );
      case 'settings':
        return (
          <SettingsPage
            currentUser={currentUser}
            onUpdateProfile={handleUpdateProfile}
            onLogout={handleLogout}
          />
        );
      default:
        return (
          <HomePage
            currentUser={currentUser}
            users={users}
            posts={posts}
            isLoadingPosts={isLoadingPosts}
            onCreatePost={handleCreatePost}
            onLikePost={handleLikePost}
            onBookmarkPost={handleBookmarkPost}
            bookmarkedPosts={bookmarkedPosts}
            onFollowUser={handleFollowUser}
            onUnfollowUser={handleUnfollowUser}
            onDeletePost={handleDeletePost}
            onLoadMore={loadMorePosts}
            hasMore={postsHasMore}
            deletingPosts={deletingPosts}
          />
        );
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      
      {/* Left-side Navbar */}
      <Navbar
        currentUser={currentUser}
        currentPage={currentPage}
        setCurrentPage={setCurrentPage}
        notifications={notifications}
        markNotificationAsRead={markNotificationAsRead}
        markAllNotificationsAsRead={markAllNotificationsAsRead}
        users={users}
        posts={posts}
        onLogout={handleLogout}
        setViewingUser={setViewingUser}
      />

      {/* Main Content */}
      <div className="pl-24 p-6">
        {renderPage()}
      </div>

      {/* Toasts */}
      {toasts && toasts.length > 0 && (
        <div className="fixed top-4 right-4 z-50 space-y-2">
          {toasts.map(t => (
            <div key={t.id} className={`max-w-sm w-full bg-white shadow-md rounded-md p-3 border ${t.type === 'error' ? 'border-red-200' : 'border-gray-200'}`}>
              <div className="flex items-start space-x-2">
                <div className="flex-1">
                  <div className="text-sm text-gray-800">{t.message}</div>
                </div>
                <button className="text-gray-400 hover:text-gray-600" onClick={() => removeToast(t.id)}>×</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;