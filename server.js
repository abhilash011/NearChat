const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const db = require('./db');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const JWT_SECRET = 'nearchat_secret_key_2024_change_in_production';
const OTP_EXPIRY_MINUTES = 5;
const NEARBY_RADIUS_KM = 50;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── Helper Functions ───────────────────────────────────────────────

function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function generateToken(userId) {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: '7d' });
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'Access token required' });

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.userId = decoded.userId;
    next();
  } catch (err) {
    return res.status(403).json({ error: 'Invalid or expired token' });
  }
}

// Haversine distance in km
function haversineDistance(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLng / 2) *
    Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

const AVATAR_COLORS = [
  '#6C63FF', '#FF6584', '#43E97B', '#F7971E', '#00C9FF',
  '#FC5C7D', '#6A82FB', '#38F9D7', '#F953C6', '#B721FF'
];

function randomAvatarColor() {
  return AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
}

// ─── Auth Routes ────────────────────────────────────────────────────

// Send OTP
app.post('/api/auth/send-otp', (req, res) => {
  const { mobile } = req.body;
  if (!mobile || mobile.length < 10) {
    return res.status(400).json({ error: 'Valid mobile number required' });
  }

  const otpCode = generateOTP();
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60000).toISOString();

  // Clear old OTPs for this mobile
  db.clearOTPs(mobile);

  // Insert new OTP
  db.createOTP({ mobile, otp_code: otpCode, expires_at: expiresAt, verified: false });

  console.log(`[OTP] Mobile: ${mobile} => OTP: ${otpCode}`);

  res.json({
    success: true,
    message: 'OTP sent successfully',
    otp: otpCode, // REMOVE IN PRODUCTION
    expiresIn: OTP_EXPIRY_MINUTES * 60
  });
});

// Verify OTP
app.post('/api/auth/verify-otp', (req, res) => {
  const { mobile, otp } = req.body;
  if (!mobile || !otp) {
    return res.status(400).json({ error: 'Mobile and OTP required' });
  }

  const otpRecord = db.findOTP(mobile, otp);

  if (!otpRecord) {
    return res.status(400).json({ error: 'Invalid OTP' });
  }

  if (new Date(otpRecord.expires_at) < new Date()) {
    return res.status(400).json({ error: 'OTP has expired' });
  }

  // Mark OTP as verified
  db.verifyOTP(otpRecord.id);

  // Check if user already exists
  const existingUser = db.findUserByMobile(mobile);

  if (existingUser && existingUser.username) {
    const token = generateToken(existingUser.id);
    return res.json({
      success: true,
      message: 'OTP verified. User already registered.',
      token,
      user: {
        id: existingUser.id,
        mobile: existingUser.mobile,
        username: existingUser.username,
        displayName: existingUser.display_name
      },
      needsRegistration: false
    });
  }

  // Create or get user record
  let userId;
  if (existingUser) {
    userId = existingUser.id;
  } else {
    userId = uuidv4();
    db.createUser({
      id: userId,
      mobile,
      username: null,
      password_hash: null,
      display_name: null,
      avatar_color: randomAvatarColor(),
      lat: 0,
      lng: 0,
      is_online: false,
      last_seen: null,
      created_at: new Date().toISOString()
    });
  }

  res.json({
    success: true,
    message: 'OTP verified. Please complete registration.',
    userId,
    mobile,
    needsRegistration: true
  });
});

// Complete Registration
app.post('/api/auth/register', (req, res) => {
  const { userId, username, password, displayName } = req.body;

  if (!userId || !username || !password) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  if (username.length < 3) {
    return res.status(400).json({ error: 'Username must be at least 3 characters' });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  // Check username uniqueness
  const existingUsername = db.findUserByUsername(username);
  if (existingUsername && existingUsername.id !== userId) {
    return res.status(400).json({ error: 'Username already taken' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const name = displayName || username;

  db.updateUser(userId, {
    username,
    password_hash: passwordHash,
    display_name: name
  });

  const token = generateToken(userId);

  res.json({
    success: true,
    message: 'Registration complete!',
    token,
    user: { id: userId, username, displayName: name }
  });
});

// Login
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }

  const user = db.findUserByUsername(username);

  if (!user) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  if (!bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }

  const token = generateToken(user.id);

  res.json({
    success: true,
    token,
    user: {
      id: user.id,
      mobile: user.mobile,
      username: user.username,
      displayName: user.display_name
    }
  });
});

// ─── User Routes ────────────────────────────────────────────────────

// Update location
app.post('/api/users/location', authenticateToken, (req, res) => {
  const { lat, lng } = req.body;

  if (lat === undefined || lng === undefined) {
    return res.status(400).json({ error: 'Latitude and longitude required' });
  }

  db.updateUser(req.userId, { lat, lng });

  res.json({ success: true, message: 'Location updated' });
});

// Get nearby users
app.get('/api/users/nearby', authenticateToken, (req, res) => {
  const currentUser = db.findUserById(req.userId);

  if (!currentUser) {
    return res.status(404).json({ error: 'User not found' });
  }

  if (!currentUser.lat && !currentUser.lng) {
    return res.status(400).json({ error: 'Please update your location first' });
  }

  const allUsers = db.getAllUsersExcept(req.userId)
    .filter(u => u.lat !== 0 || u.lng !== 0);

  const nearbyUsers = allUsers
    .map((user) => {
      const distance = haversineDistance(
        currentUser.lat,
        currentUser.lng,
        user.lat,
        user.lng
      );
      return {
        id: user.id,
        username: user.username,
        displayName: user.display_name,
        avatarColor: user.avatar_color,
        distance: Math.round(distance * 10) / 10,
        isOnline: !!user.is_online,
        lastSeen: user.last_seen
      };
    })
    .filter((user) => user.distance <= NEARBY_RADIUS_KM)
    .sort((a, b) => a.distance - b.distance);

  res.json({ success: true, users: nearbyUsers, radius: NEARBY_RADIUS_KM });
});

// Get user profile
app.get('/api/users/me', authenticateToken, (req, res) => {
  const user = db.findUserById(req.userId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  res.json({
    success: true,
    user: {
      id: user.id,
      mobile: user.mobile,
      username: user.username,
      displayName: user.display_name,
      avatarColor: user.avatar_color,
      lat: user.lat,
      lng: user.lng
    }
  });
});

// ─── Chat Routes ────────────────────────────────────────────────────

// Get chat history
app.get('/api/chat/history/:otherUserId', authenticateToken, (req, res) => {
  const { otherUserId } = req.params;
  const limit = parseInt(req.query.limit) || 50;

  const messages = db.getMessages(req.userId, otherUserId, limit);

  // Mark messages as read
  db.markMessagesRead(otherUserId, req.userId);

  res.json({ success: true, messages });
});

// Get recent conversations
app.get('/api/chat/conversations', authenticateToken, (req, res) => {
  const conversations = db.getConversations(req.userId);

  const enriched = conversations.map((conv) => {
    const otherUser = db.findUserById(conv.other_user_id);
    const unreadCount = db.getUnreadCount(conv.other_user_id, req.userId);

    return {
      user: otherUser
        ? {
          id: otherUser.id,
          username: otherUser.username,
          displayName: otherUser.display_name,
          avatarColor: otherUser.avatar_color,
          isOnline: !!otherUser.is_online
        }
        : null,
      lastMessage: conv.last_message,
      lastMessageTime: conv.last_message_time,
      unreadCount
    };
  });

  res.json({ success: true, conversations: enriched });
});

// ─── Socket.IO ──────────────────────────────────────────────────────

const onlineUsers = new Map();

io.use((socket, next) => {
  const token = socket.handshake.auth.token;
  if (!token) return next(new Error('Authentication required'));

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    socket.userId = decoded.userId;
    next();
  } catch (err) {
    next(new Error('Invalid token'));
  }
});

io.on('connection', (socket) => {
  const userId = socket.userId;
  console.log(`[Socket] User connected: ${userId}`);

  // Mark user online
  onlineUsers.set(userId, socket.id);
  db.updateUser(userId, { is_online: true, last_seen: new Date().toISOString() });

  // Join personal room
  socket.join(userId);

  // Broadcast online status
  socket.broadcast.emit('user-status', { userId, isOnline: true });

  // Handle private message
  socket.on('private-message', (data) => {
    const { receiverId, content } = data;
    if (!receiverId || !content) return;

    const timestamp = new Date().toISOString();

    // Save to database
    const message = db.createMessage({
      sender_id: userId,
      receiver_id: receiverId,
      content,
      timestamp,
      is_read: false
    });

    // Send to receiver
    io.to(receiverId).emit('new-message', message);

    // Confirm to sender
    socket.emit('message-sent', message);
  });

  // Handle typing indicator
  socket.on('typing', (data) => {
    io.to(data.receiverId).emit('user-typing', {
      userId,
      isTyping: data.isTyping
    });
  });

  // Handle message read
  socket.on('messages-read', (data) => {
    const { senderId } = data;
    db.markMessagesRead(senderId, userId);
    io.to(senderId).emit('messages-read-ack', { readBy: userId });
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    console.log(`[Socket] User disconnected: ${userId}`);
    onlineUsers.delete(userId);
    db.updateUser(userId, { is_online: false, last_seen: new Date().toISOString() });
    socket.broadcast.emit('user-status', { userId, isOnline: false });
  });
});

// ─── Serve SPA ──────────────────────────────────────────────────────

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ─── Start Server ───────────────────────────────────────────────────

const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0'; // Listen on all interfaces so mobile devices can connect

server.listen(PORT, HOST, () => {
  // Find local IP for mobile access
  const os = require('os');
  const nets = os.networkInterfaces();
  let localIP = 'localhost';
  for (const iface of Object.values(nets)) {
    for (const cfg of iface) {
      if (cfg.family === 'IPv4' && !cfg.internal) {
        localIP = cfg.address;
        break;
      }
    }
  }
  console.log(`\n🚀 NearChat server running!`);
  console.log(`   Local:   http://localhost:${PORT}`);
  console.log(`   Network: http://${localIP}:${PORT}  ← Open this on your phone!\n`);
});
