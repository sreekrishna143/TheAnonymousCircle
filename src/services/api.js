const API_BASE_URL = (import.meta.env && import.meta.env.VITE_API_URL) || 'http://localhost:8081/api';

// Get auth token from localStorage
const getAuthToken = () => {
  return localStorage.getItem('authToken');
};

// Set auth token in localStorage
const setAuthToken = (token) => {
  localStorage.setItem('authToken', token);
};

// Remove auth token from localStorage
const removeAuthToken = () => {
  localStorage.removeItem('authToken');
};

// Create axios-like request function
const apiRequest = async (url, options = {}) => {
  const token = getAuthToken();
  
  const config = {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { 'Authorization': `Bearer ${token}` }),
      ...options.headers,
    },
    ...(options.body && { body: JSON.stringify(options.body) }),
  };

  try {
    const fullUrl = `${API_BASE_URL}${url}`;
    console.log('[API] Request', config.method, fullUrl);
    const response = await fetch(fullUrl, config);
    
    if (!response.ok) {
      const errorText = await response.text();
      console.error('[API] Non-OK response', response.status, fullUrl, errorText);
      throw new Error(errorText || `HTTP error! status: ${response.status}`);
    }

    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      return await response.json();
    }
    
    return await response.text();
  } catch (error) {
    console.error('API Request Error:', error);
    throw error;
  }
};

// Auth API
export const authAPI = {
  login: async (credentials) => {
    try {
      const response = await apiRequest('/auth/login', {
        method: 'POST',
        body: credentials,
      });
      
      if (response.token) {
        setAuthToken(response.token);
      }
      
      return response;
    } catch (error) {
      console.error('Login API error:', error);
      throw error;
    }
  },

  signup: async (userData) => {
    try {
      console.log('Sending signup request:', userData);
      const response = await apiRequest('/auth/signup', {
        method: 'POST',
        body: userData,
      });
      
      if (response.token) {
        setAuthToken(response.token);
      }
      
      return response;
    } catch (error) {
      console.error('Signup API error:', error);
      throw error;
    }
  },

  logout: () => {
    removeAuthToken();
  },

  getCurrentUser: async () => {
    try {
      const token = getAuthToken();
      console.log('Getting current user with token:', token ? 'present' : 'missing');
      return await apiRequest('/auth/me');
    } catch (error) {
      console.error('Get current user API error:', error);
      throw error;
    }
  },
};

// Posts API
export const postsAPI = {
  getAllPosts: async ({ limit, page, summary } = {}) => {
    try {
      let qs = '';
      if (limit) qs += `?limit=${limit}`;
      if (page) qs += `${qs ? '&' : '?'}page=${page}`;
      if (summary) qs += `${qs ? '&' : '?'}summary=true`;
      const result = await apiRequest(`/posts${qs}`);
      console.log('[postsAPI] getAllPosts result:', Array.isArray(result) ? result.length : typeof result, result && result.slice ? result.slice(0,3) : result);
      return result;
    } catch (error) {
      console.error('Failed to fetch posts:', error);
      return [];
    }
  },

  createPost: async (postData) => {
    try {
      const response = await apiRequest('/posts', {
        method: 'POST',
        body: postData,
      });
      return response;
    } catch (error) {
      console.error('Failed to create post:', error);
      throw error;
    }
  },

  getPostById: async (postId) => {
    try {
      return await apiRequest(`/posts/${postId}`);
    } catch (error) {
      console.error('Failed to fetch post:', error);
      throw error;
    }
  },

  getUserPosts: async (authorEmail) => {
    try {
      return await apiRequest(`/posts/user/${encodeURIComponent(authorEmail)}`);
    } catch (error) {
      console.error('Failed to fetch user posts:', error);
      return [];
    }
  },

  likePost: async (postId) => {
    try {
      return await apiRequest(`/posts/${postId}/like`, {
        method: 'POST',
      });
    } catch (error) {
      console.error('Failed to like post:', error);
      throw error;
    }
  },

  unlikePost: async (postId) => {
    try {
      return await apiRequest(`/posts/${postId}/like`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.error('Failed to unlike post:', error);
      throw error;
    }
  },

  updatePost: async (postId, postData) => {
    try {
      return await apiRequest(`/posts/${postId}`, {
        method: 'PUT',
        body: postData,
      });
    } catch (error) {
      console.error('Failed to update post:', error);
      throw error;
    }
  },

  deletePost: async (postId) => {
    try {
      return await apiRequest(`/posts/${postId}`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.error('Failed to delete post:', error);
      throw error;
    }
  },
};

// Messages API
export const messagesAPI = {
  sendMessage: async (messageData) => {
    return await apiRequest('/messages/send', {
      method: 'POST',
      body: messageData,
    });
  },

  getConversation: async (userEmail) => {
    return await apiRequest(`/messages/conversation/${encodeURIComponent(userEmail)}`);
  },

  getAllConversations: async () => {
    return await apiRequest('/messages/conversations');
  },

  markAsRead: async (messageId) => {
    return await apiRequest(`/messages/${messageId}/read`, {
      method: 'PUT',
    });
  },

  getUnreadMessages: async () => {
    return await apiRequest('/messages/unread');
  },

  deleteMessage: async (messageId) => {
    return await apiRequest(`/messages/${messageId}`, {
      method: 'DELETE',
    });
  },
};

// Users API
export const usersAPI = {
  getAllUsers: async () => {
    return await apiRequest('/users');
  },

  getUserById: async (userId) => {
    return await apiRequest(`/users/${userId}`);
  },

  updateUser: async (userId, userData) => {
    return await apiRequest(`/users/profile`, {
      method: 'PUT',
      body: userData,
    });
  },

  followUser: async (userEmail) => {
    return await apiRequest(`/users/follow/${encodeURIComponent(userEmail)}`, {
      method: 'POST',
    });
  },

  unfollowUser: async (userEmail) => {
    return await apiRequest(`/users/follow/${encodeURIComponent(userEmail)}`, {
      method: 'DELETE',
    });
  },

  searchUsers: async (query) => {
    return await apiRequest(`/users/search?query=${encodeURIComponent(query)}`);
  },

  getUserByEmail: async (email) => {
    return await apiRequest(`/users/email/${encodeURIComponent(email)}`);
  },
  // Bookmark endpoints
  bookmarkPost: async (postId) => {
    return await apiRequest(`/users/bookmark/${postId}`, { method: 'POST' });
  },
  unbookmarkPost: async (postId) => {
    return await apiRequest(`/users/bookmark/${postId}`, { method: 'DELETE' });
  },
  getBookmarks: async () => {
    return await apiRequest('/users/bookmarks');
  },
};

export { getAuthToken, setAuthToken, removeAuthToken };