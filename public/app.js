// ─── NearChat — Client Application ──────────────────────────────────

const API_BASE = '';
let token = localStorage.getItem('nearchat_token');
let currentUser = JSON.parse(localStorage.getItem('nearchat_user') || 'null');
let socket = null;
let currentChatUser = null;
let typingTimeout = null;
let previousScreen = 'screen-nearby';

// Registration flow state
let regMobile = '';
let regUserId = '';

// ─── Init ───────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  setupOTPInputs();
  setupChatInput();

  if (token && currentUser) {
    initApp();
  } else {
    showScreen('screen-login');
  }
});

// ─── API Helpers ────────────────────────────────────────────────────

async function api(endpoint, options = {}) {
  const config = {
    headers: { 'Content-Type': 'application/json' },
    ...options
  };

  if (token) {
    config.headers['Authorization'] = `Bearer ${token}`;
  }

  if (config.body && typeof config.body === 'object') {
    config.body = JSON.stringify(config.body);
  }

  const res = await fetch(`${API_BASE}${endpoint}`, config);
  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.error || 'Something went wrong');
  }

  return data;
}

// ─── Screen Management ──────────────────────────────────────────────

function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const screen = document.getElementById(screenId);
  if (screen) screen.classList.add('active');
}

function switchTab(tab) {
  // Update nav items across all bottom navs
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  if (tab === 'nearby') {
    showScreen('screen-nearby');
    document.querySelectorAll('[id^="tab-nearby"]').forEach(n => n.classList.add('active'));
    refreshNearbyUsers();
  } else if (tab === 'chats') {
    showScreen('screen-chats');
    document.querySelectorAll('[id^="tab-chats"]').forEach(n => n.classList.add('active'));
    loadConversations();
  } else if (tab === 'profile') {
    showScreen('screen-profile');
    document.querySelectorAll('[id^="tab-profile"]').forEach(n => n.classList.add('active'));
    loadProfile();
  }
}

// ─── Toast Notifications ────────────────────────────────────────────

function showToast(message, type = 'info') {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = `toast ${type} show`;

  setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}

// ─── Auth: Login ────────────────────────────────────────────────────

async function handleLogin() {
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;

  if (!username || !password) {
    showToast('Please enter username and password', 'error');
    return;
  }

  const btn = document.getElementById('btn-login');
  btn.disabled = true;
  btn.innerHTML = '<div class="btn-spinner"></div>';

  try {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: { username, password }
    });

    token = data.token;
    currentUser = data.user;
    localStorage.setItem('nearchat_token', token);
    localStorage.setItem('nearchat_user', JSON.stringify(currentUser));

    showToast('Welcome back! 🎉', 'success');
    initApp();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<span>Sign In</span>';
  }
}

// ─── Auth: Send OTP ─────────────────────────────────────────────────

async function handleSendOTP() {
  const mobileInput = document.getElementById('reg-mobile');
  const mobile = mobileInput ? mobileInput.value.trim() : regMobile;

  if (!mobile || mobile.length < 10) {
    showToast('Please enter a valid mobile number', 'error');
    return;
  }

  regMobile = mobile;

  const btn = document.getElementById('btn-send-otp');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<div class="btn-spinner"></div>';
  }

  try {
    const data = await api('/api/auth/send-otp', {
      method: 'POST',
      body: { mobile }
    });

    // Show OTP in toast for demo
    showToast(`OTP sent! Code: ${data.otp}`, 'success');
    document.getElementById('otp-subtitle').textContent = `Enter the 6-digit code sent to ${mobile}`;

    // Clear OTP inputs
    document.querySelectorAll('.otp-input').forEach(input => {
      input.value = '';
      input.classList.remove('filled');
    });
    document.querySelector('.otp-input').focus();

    showScreen('screen-otp');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<span>Send OTP</span>';
    }
  }
}

// ─── Auth: Verify OTP ───────────────────────────────────────────────

async function handleVerifyOTP() {
  const inputs = document.querySelectorAll('.otp-input');
  const otp = Array.from(inputs).map(i => i.value).join('');

  if (otp.length !== 6) {
    showToast('Please enter the complete 6-digit OTP', 'error');
    return;
  }

  const btn = document.getElementById('btn-verify-otp');
  btn.disabled = true;
  btn.innerHTML = '<div class="btn-spinner"></div>';

  try {
    const data = await api('/api/auth/verify-otp', {
      method: 'POST',
      body: { mobile: regMobile, otp }
    });

    if (data.needsRegistration) {
      regUserId = data.userId;
      showToast('OTP verified! ✅', 'success');
      showScreen('screen-register-complete');
    } else {
      // Already registered user
      token = data.token;
      currentUser = data.user;
      localStorage.setItem('nearchat_token', token);
      localStorage.setItem('nearchat_user', JSON.stringify(currentUser));
      showToast('Welcome back! 🎉', 'success');
      initApp();
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<span>Verify Code</span>';
  }
}

// ─── Auth: Complete Registration ────────────────────────────────────

async function handleCompleteRegistration() {
  const displayName = document.getElementById('reg-display-name').value.trim();
  const username = document.getElementById('reg-username').value.trim();
  const password = document.getElementById('reg-password').value;

  if (!username || !password) {
    showToast('Username and password are required', 'error');
    return;
  }

  if (username.length < 3) {
    showToast('Username must be at least 3 characters', 'error');
    return;
  }

  if (password.length < 6) {
    showToast('Password must be at least 6 characters', 'error');
    return;
  }

  const btn = document.getElementById('btn-register');
  btn.disabled = true;
  btn.innerHTML = '<div class="btn-spinner"></div>';

  try {
    const data = await api('/api/auth/register', {
      method: 'POST',
      body: { userId: regUserId, username, password, displayName: displayName || username }
    });

    token = data.token;
    currentUser = data.user;
    localStorage.setItem('nearchat_token', token);
    localStorage.setItem('nearchat_user', JSON.stringify(currentUser));

    showToast('Account created! 🚀', 'success');
    initApp();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<span>Create Account</span>';
  }
}

// ─── Logout ─────────────────────────────────────────────────────────

function handleLogout() {
  if (socket) socket.disconnect();
  token = null;
  currentUser = null;
  localStorage.removeItem('nearchat_token');
  localStorage.removeItem('nearchat_user');
  showToast('Signed out', 'info');
  showScreen('screen-login');
}

// ─── App Initialization ────────────────────────────────────────────

function initApp() {
  connectSocket();
  requestLocationSilent();
  switchTab('nearby');
}

// ─── Socket.IO ──────────────────────────────────────────────────────

function connectSocket() {
  if (socket) socket.disconnect();

  socket = io({ auth: { token } });

  socket.on('connect', () => {
    console.log('[Socket] Connected');
  });

  socket.on('new-message', (message) => {
    // If we're in the chat with this sender, show it
    if (currentChatUser && message.sender_id === currentChatUser.id) {
      appendMessage(message);
      // Mark as read
      socket.emit('messages-read', { senderId: message.sender_id });
    } else {
      // Show notification toast
      showToast(`New message received! 💬`, 'info');
    }
    // Refresh conversations list if visible
    loadConversations();
  });

  socket.on('message-sent', (message) => {
    if (currentChatUser && message.receiver_id === currentChatUser.id) {
      appendMessage(message);
    }
  });

  socket.on('user-typing', (data) => {
    if (currentChatUser && data.userId === currentChatUser.id) {
      const indicator = document.getElementById('typing-indicator');
      if (data.isTyping) {
        indicator.classList.add('show');
        scrollChatToBottom();
      } else {
        indicator.classList.remove('show');
      }
    }
  });

  socket.on('user-status', (data) => {
    // Update online status in UI
    if (currentChatUser && data.userId === currentChatUser.id) {
      const statusEl = document.getElementById('chat-user-status');
      statusEl.textContent = data.isOnline ? 'Online' : 'Offline';
      statusEl.className = `chat-header-status ${data.isOnline ? 'online' : ''}`;
    }
  });

  socket.on('messages-read-ack', () => {
    // Could update read receipts UI here
  });

  socket.on('connect_error', (err) => {
    console.error('[Socket] Connection error:', err.message);
    if (err.message === 'Invalid token') {
      handleLogout();
    }
  });
}

// ─── Location ───────────────────────────────────────────────────────

function requestLocationSilent() {
  if (!navigator.geolocation) return;

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      try {
        await api('/api/users/location', {
          method: 'POST',
          body: { lat: pos.coords.latitude, lng: pos.coords.longitude }
        });
      } catch (e) {
        console.error('Failed to update location', e);
      }
    },
    () => {
      // Silent fail — will show prompt if needed
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

function requestLocation() {
  if (!navigator.geolocation) {
    showToast('Geolocation is not supported', 'error');
    return;
  }

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      try {
        await api('/api/users/location', {
          method: 'POST',
          body: { lat: pos.coords.latitude, lng: pos.coords.longitude }
        });
        showToast('Location updated! 📍', 'success');
        switchTab('nearby');
      } catch (e) {
        showToast('Failed to update location', 'error');
      }
    },
    (err) => {
      showToast('Location access denied. Please enable it in settings.', 'error');
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

function updateLocation() {
  requestLocation();
}

function skipLocation() {
  switchTab('nearby');
}

// ─── Nearby Users ───────────────────────────────────────────────────

async function refreshNearbyUsers() {
  const list = document.getElementById('nearby-users-list');

  try {
    const data = await api('/api/users/nearby');

    if (data.users.length === 0) {
      list.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">🔍</div>
          <h3 class="empty-state-title">No one nearby</h3>
          <p class="empty-state-text">There are no registered users within ${data.radius} km. Share NearChat with friends!</p>
        </div>
      `;
      return;
    }

    list.innerHTML = data.users.map(user => `
      <div class="user-card slide-up" onclick="openChat('${user.id}', '${escapeHtml(user.displayName || user.username)}', '${user.avatarColor}', ${user.isOnline})">
        <div class="user-avatar" style="background: ${user.avatarColor}">
          ${(user.displayName || user.username).charAt(0).toUpperCase()}
          ${user.isOnline ? '<div class="online-dot"></div>' : ''}
        </div>
        <div class="user-info">
          <div class="user-name">${escapeHtml(user.displayName || user.username)}</div>
          <div class="user-meta">
            <span>@${escapeHtml(user.username)}</span>
            <span>•</span>
            <span>${user.isOnline ? '🟢 Online' : '⚫ Offline'}</span>
          </div>
        </div>
        <div class="user-distance">${user.distance} km</div>
      </div>
    `).join('');
  } catch (err) {
    if (err.message.includes('location')) {
      list.innerHTML = `
        <div class="location-prompt">
          <div class="location-icon">📍</div>
          <h3>Enable Location</h3>
          <p>We need your location to find people nearby within 50 km.</p>
          <button class="btn btn-primary" onclick="requestLocation()" style="max-width:280px;">
            <span>Allow Location Access</span>
          </button>
        </div>
      `;
    } else {
      list.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">⚠️</div>
          <h3 class="empty-state-title">Oops!</h3>
          <p class="empty-state-text">${escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }
}

// ─── Conversations ──────────────────────────────────────────────────

async function loadConversations() {
  const list = document.getElementById('conversations-list');

  try {
    const data = await api('/api/chat/conversations');

    if (data.conversations.length === 0) {
      list.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">💬</div>
          <h3 class="empty-state-title">No conversations yet</h3>
          <p class="empty-state-text">Find people nearby and start a conversation!</p>
        </div>
      `;
      return;
    }

    list.innerHTML = data.conversations.map(conv => {
      if (!conv.user) return '';
      const initial = (conv.user.displayName || conv.user.username || '?').charAt(0).toUpperCase();
      const time = formatTime(conv.lastMessageTime);

      return `
        <div class="conv-card" onclick="openChat('${conv.user.id}', '${escapeHtml(conv.user.displayName || conv.user.username)}', '${conv.user.avatarColor}', ${conv.user.isOnline})">
          <div class="user-avatar" style="background: ${conv.user.avatarColor}">
            ${initial}
            ${conv.user.isOnline ? '<div class="online-dot"></div>' : ''}
          </div>
          <div class="conv-info">
            <div class="conv-name">${escapeHtml(conv.user.displayName || conv.user.username)}</div>
            <div class="conv-last-msg">${escapeHtml(conv.lastMessage)}</div>
          </div>
          <div class="conv-meta">
            <span class="conv-time">${time}</span>
            ${conv.unreadCount > 0 ? `<span class="conv-unread">${conv.unreadCount}</span>` : ''}
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    console.error('Failed to load conversations', err);
  }
}

// ─── Chat ───────────────────────────────────────────────────────────

async function openChat(userId, name, avatarColor, isOnline) {
  currentChatUser = { id: userId, name, avatarColor, isOnline };

  // Update chat header
  document.getElementById('chat-user-name').textContent = name;
  document.getElementById('chat-avatar').style.background = avatarColor;
  document.getElementById('chat-avatar').textContent = name.charAt(0).toUpperCase();

  const statusEl = document.getElementById('chat-user-status');
  statusEl.textContent = isOnline ? 'Online' : 'Offline';
  statusEl.className = `chat-header-status ${isOnline ? 'online' : ''}`;

  // Clear messages
  document.getElementById('chat-messages').innerHTML = `
    <div class="loading-spinner">
      <div class="spinner-ring"></div>
    </div>
  `;

  // Remember where we came from
  if (document.getElementById('screen-nearby').classList.contains('active')) {
    previousScreen = 'nearby';
  } else if (document.getElementById('screen-chats').classList.contains('active')) {
    previousScreen = 'chats';
  }

  showScreen('screen-chat');

  // Load messages
  try {
    const data = await api(`/api/chat/history/${userId}`);
    const messagesEl = document.getElementById('chat-messages');
    messagesEl.innerHTML = '';

    if (data.messages.length === 0) {
      messagesEl.innerHTML = `
        <div class="empty-state" style="padding:40px 20px;">
          <div class="empty-state-icon">👋</div>
          <h3 class="empty-state-title">Say hello!</h3>
          <p class="empty-state-text">Start a conversation with ${escapeHtml(name)}</p>
        </div>
      `;
    } else {
      data.messages.forEach(msg => appendMessage(msg, false));
    }

    scrollChatToBottom();

    // Mark as read
    if (socket) {
      socket.emit('messages-read', { senderId: userId });
    }
  } catch (err) {
    showToast('Failed to load messages', 'error');
  }

  // Focus input
  setTimeout(() => document.getElementById('chat-input').focus(), 350);
}

function goBackFromChat() {
  currentChatUser = null;
  document.getElementById('typing-indicator').classList.remove('show');
  switchTab(previousScreen);
}

function appendMessage(msg, animate = true) {
  const messagesEl = document.getElementById('chat-messages');
  const isSent = msg.sender_id === currentUser.id;

  // Remove empty state if present
  const emptyState = messagesEl.querySelector('.empty-state');
  if (emptyState) emptyState.remove();

  const bubble = document.createElement('div');
  bubble.className = `message-bubble ${isSent ? 'message-sent' : 'message-received'}`;
  if (!animate) bubble.style.animation = 'none';

  bubble.innerHTML = `
    <div>${escapeHtml(msg.content)}</div>
    <div class="message-time">${formatMessageTime(msg.timestamp)}</div>
  `;

  messagesEl.appendChild(bubble);
  scrollChatToBottom();
}

function scrollChatToBottom() {
  const messagesEl = document.getElementById('chat-messages');
  setTimeout(() => {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }, 50);
}

function sendMessage() {
  const input = document.getElementById('chat-input');
  const content = input.value.trim();

  if (!content || !currentChatUser || !socket) return;

  socket.emit('private-message', {
    receiverId: currentChatUser.id,
    content
  });

  // Stop typing indicator
  socket.emit('typing', { receiverId: currentChatUser.id, isTyping: false });

  input.value = '';
  input.focus();
}

// ─── Profile ────────────────────────────────────────────────────────

async function loadProfile() {
  try {
    const data = await api('/api/users/me');
    const user = data.user;

    document.getElementById('profile-avatar').style.background = user.avatarColor || '#6C63FF';
    document.getElementById('profile-avatar').textContent = (user.displayName || user.username || '?').charAt(0).toUpperCase();
    document.getElementById('profile-name').textContent = user.displayName || user.username;
    document.getElementById('profile-username').textContent = `@${user.username}`;
    document.getElementById('profile-mobile').textContent = user.mobile ? `📱 ${user.mobile}` : '';
  } catch (err) {
    console.error('Failed to load profile', err);
  }
}

// ─── OTP Input Handler ─────────────────────────────────────────────

function setupOTPInputs() {
  const inputs = document.querySelectorAll('.otp-input');

  inputs.forEach((input, index) => {
    input.addEventListener('input', (e) => {
      const val = e.target.value;
      if (val) {
        input.classList.add('filled');
        if (index < inputs.length - 1) {
          inputs[index + 1].focus();
        }
      } else {
        input.classList.remove('filled');
      }
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !input.value && index > 0) {
        inputs[index - 1].focus();
        inputs[index - 1].value = '';
        inputs[index - 1].classList.remove('filled');
      }
      if (e.key === 'Enter') {
        handleVerifyOTP();
      }
    });

    input.addEventListener('paste', (e) => {
      e.preventDefault();
      const pasteData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
      pasteData.split('').forEach((char, i) => {
        if (inputs[i]) {
          inputs[i].value = char;
          inputs[i].classList.add('filled');
        }
      });
      if (pasteData.length === 6) {
        inputs[5].focus();
      }
    });
  });
}

// ─── Chat Input Handler ────────────────────────────────────────────

function setupChatInput() {
  const input = document.getElementById('chat-input');

  input.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  input.addEventListener('input', () => {
    if (!socket || !currentChatUser) return;

    socket.emit('typing', { receiverId: currentChatUser.id, isTyping: true });

    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => {
      socket.emit('typing', { receiverId: currentChatUser.id, isTyping: false });
    }, 2000);
  });
}

// ─── Utilities ──────────────────────────────────────────────────────

function escapeHtml(str) {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);

  if (diffMins < 1) return 'Now';
  if (diffMins < 60) return `${diffMins}m`;
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)}h`;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function formatMessageTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  return date.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

// ─── Enter key for login ────────────────────────────────────────────

document.addEventListener('keypress', (e) => {
  if (e.key !== 'Enter') return;

  if (document.getElementById('screen-login').classList.contains('active')) {
    if (e.target.id === 'login-username' || e.target.id === 'login-password') {
      handleLogin();
    }
  }

  if (document.getElementById('screen-register-phone').classList.contains('active')) {
    if (e.target.id === 'reg-mobile') {
      handleSendOTP();
    }
  }

  if (document.getElementById('screen-register-complete').classList.contains('active')) {
    if (e.target.id === 'reg-password') {
      handleCompleteRegistration();
    }
  }
});
