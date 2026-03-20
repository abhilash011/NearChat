// ─── Simple JSON File Database ──────────────────────────────────────
// Pure JS, no native dependencies. Data persists to disk as JSON.

const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'data.json');

// Default schema
const DEFAULT_DATA = {
  users: [],
  otps: [],
  messages: [],
  _counters: { otp: 0, message: 0 }
};

// Load or create database
function loadDB() {
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (e) {
    console.error('Failed to load DB, using defaults:', e.message);
  }
  return JSON.parse(JSON.stringify(DEFAULT_DATA));
}

function saveDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf-8');
}

let data = loadDB();

// Auto-save periodically
setInterval(() => saveDB(data), 5000);

// Save on exit
process.on('exit', () => saveDB(data));
process.on('SIGINT', () => { saveDB(data); process.exit(); });

// ─── Database API ───────────────────────────────────────────────────

const db = {
  // ── Users ──
  findUserById(id) {
    return data.users.find(u => u.id === id) || null;
  },

  findUserByMobile(mobile) {
    return data.users.find(u => u.mobile === mobile) || null;
  },

  findUserByUsername(username) {
    return data.users.find(u => u.username === username) || null;
  },

  createUser(user) {
    data.users.push(user);
    saveDB(data);
    return user;
  },

  updateUser(id, updates) {
    const idx = data.users.findIndex(u => u.id === id);
    if (idx === -1) return null;
    Object.assign(data.users[idx], updates);
    saveDB(data);
    return data.users[idx];
  },

  getAllUsersExcept(userId) {
    return data.users.filter(u => u.id !== userId && u.username);
  },

  // ── OTPs ──
  createOTP(otp) {
    data._counters.otp++;
    otp.id = data._counters.otp;
    data.otps.push(otp);
    saveDB(data);
    return otp;
  },

  findOTP(mobile, otpCode) {
    return data.otps
      .filter(o => o.mobile === mobile && o.otp_code === otpCode && !o.verified)
      .sort((a, b) => b.id - a.id)[0] || null;
  },

  clearOTPs(mobile) {
    data.otps = data.otps.filter(o => o.mobile !== mobile);
    saveDB(data);
  },

  verifyOTP(id) {
    const otp = data.otps.find(o => o.id === id);
    if (otp) otp.verified = true;
    saveDB(data);
  },

  // ── Messages ──
  createMessage(msg) {
    data._counters.message++;
    msg.id = data._counters.message;
    data.messages.push(msg);
    saveDB(data);
    return msg;
  },

  getMessages(userId1, userId2, limit = 50, offset = 0) {
    return data.messages
      .filter(m =>
        (m.sender_id === userId1 && m.receiver_id === userId2) ||
        (m.sender_id === userId2 && m.receiver_id === userId1)
      )
      .sort((a, b) => a.id - b.id)
      .slice(-limit);
  },

  markMessagesRead(senderId, receiverId) {
    data.messages
      .filter(m => m.sender_id === senderId && m.receiver_id === receiverId && !m.is_read)
      .forEach(m => m.is_read = true);
    saveDB(data);
  },

  getConversations(userId) {
    // Find unique conversation partners
    const partners = new Map();
    
    // Go through messages in reverse to find latest
    const sorted = [...data.messages].sort((a, b) => b.id - a.id);
    
    for (const msg of sorted) {
      const partnerId = msg.sender_id === userId ? msg.receiver_id : 
                        msg.receiver_id === userId ? msg.sender_id : null;
      if (!partnerId) continue;
      
      if (!partners.has(partnerId)) {
        partners.set(partnerId, {
          other_user_id: partnerId,
          last_message: msg.content,
          last_message_time: msg.timestamp,
          max_id: msg.id
        });
      }
    }

    return Array.from(partners.values()).sort((a, b) => b.max_id - a.max_id);
  },

  getUnreadCount(senderId, receiverId) {
    return data.messages.filter(
      m => m.sender_id === senderId && m.receiver_id === receiverId && !m.is_read
    ).length;
  }
};

module.exports = db;
