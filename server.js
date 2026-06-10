const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const DB_PATH = path.join(__dirname, 'data', 'db.json');
const SESSIONS = new Map();

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function loadDb() {
  if (!fs.existsSync(DB_PATH)) {
    const initial = {
      settings: {
        bkash: '01721310840',
        nagad: '01721310840',
        whatsapp: '01721310840',
        phone: '01721310840',
        email: 'mithunroyjack@gmail.com',
        address: 'বাগমারা, নবাবগঞ্জ, ঢাকা-১৩২০',
        facebook: 'https://www.facebook.com/share/1ErKCy4R7u/',
        heroTitle: 'Mithun Par',
        heroSubtitle: 'এক্স-রে ও রেডিওলজি টেকনোলজিস্ট',
        heroDescription:
          'আমি একজন প্রশিক্ষিত মেডিকেল টেকনোলজিস্ট হিসেবে ডিজিটাল এক্স-রে, ডেন্টাল এক্স-রে ও রেডিওলজি পরীক্ষায় নির্ভুল ও নিরাপদ ডায়াগনস্টিক সেবা প্রদান করি।',
      },
      admin: {
        username: 'admin',
        passwordHash: bcrypt.hashSync('admin123', 10),
      },
      appointments: [],
      payments: [],
      chats: [],
    };
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2));
    return initial;
  }
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function saveDb(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function uid() {
  return crypto.randomUUID();
}

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '');
  if (!token || !SESSIONS.has(token)) {
    return res.status(401).json({ error: 'অননুমোদিত — লগইন প্রয়োজন' });
  }
  req.adminToken = token;
  next();
}

// ─── Public API ───────────────────────────────────────────────

app.get('/api/settings', (req, res) => {
  const db = loadDb();
  res.json(db.settings);
});

app.post('/api/appointments', (req, res) => {
  const { patientName, phone, testType, date, time, notes } = req.body;
  if (!patientName || !phone || !testType || !date || !time) {
    return res.status(400).json({ error: 'সব প্রয়োজনীয় তথ্য দিন' });
  }

  const db = loadDb();
  const appointment = {
    id: uid(),
    patientName,
    phone,
    testType,
    date,
    time,
    notes: notes || '',
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  db.appointments.unshift(appointment);
  saveDb(db);
  io.to('admin-room').emit('new-appointment', appointment);
  res.json({ success: true, appointment });
});

app.post('/api/payments', (req, res) => {
  const { paymentMethod, transactionId, paymentPhone, amount } = req.body;
  if (!paymentMethod || !transactionId || !paymentPhone || !amount) {
    return res.status(400).json({ error: 'সব প্রয়োজনীয় তথ্য দিন' });
  }

  const db = loadDb();
  const payment = {
    id: uid(),
    paymentMethod,
    transactionId,
    paymentPhone,
    amount: Number(amount),
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  db.payments.unshift(payment);
  saveDb(db);
  io.to('admin-room').emit('new-payment', payment);
  res.json({ success: true, payment });
});

// ─── Admin API ────────────────────────────────────────────────

app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body;
  const db = loadDb();

  if (username !== db.admin.username || !bcrypt.compareSync(password, db.admin.passwordHash)) {
    return res.status(401).json({ error: 'ভুল ইউজারনেম বা পাসওয়ার্ড' });
  }

  const token = crypto.randomBytes(32).toString('hex');
  SESSIONS.set(token, { username, createdAt: Date.now() });
  res.json({ success: true, token, username });
});

app.post('/api/admin/logout', authMiddleware, (req, res) => {
  SESSIONS.delete(req.adminToken);
  res.json({ success: true });
});

app.post('/api/admin/change-password', authMiddleware, (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে' });
  }

  const db = loadDb();
  if (!bcrypt.compareSync(currentPassword, db.admin.passwordHash)) {
    return res.status(401).json({ error: 'বর্তমান পাসওয়ার্ড ভুল' });
  }

  db.admin.passwordHash = bcrypt.hashSync(newPassword, 10);
  saveDb(db);
  res.json({ success: true });
});

app.get('/api/admin/dashboard', authMiddleware, (req, res) => {
  const db = loadDb();
  const unreadChats = db.chats.filter((c) => c.unreadAdmin > 0).length;
  res.json({
    totalAppointments: db.appointments.length,
    pendingAppointments: db.appointments.filter((a) => a.status === 'pending').length,
    totalPayments: db.payments.length,
    pendingPayments: db.payments.filter((p) => p.status === 'pending').length,
    totalChats: db.chats.length,
    unreadChats,
  });
});

app.get('/api/admin/appointments', authMiddleware, (req, res) => {
  res.json(loadDb().appointments);
});

app.patch('/api/admin/appointments/:id', authMiddleware, (req, res) => {
  const db = loadDb();
  const item = db.appointments.find((a) => a.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'পাওয়া যায়নি' });
  if (req.body.status) item.status = req.body.status;
  saveDb(db);
  res.json(item);
});

app.delete('/api/admin/appointments/:id', authMiddleware, (req, res) => {
  const db = loadDb();
  db.appointments = db.appointments.filter((a) => a.id !== req.params.id);
  saveDb(db);
  res.json({ success: true });
});

app.get('/api/admin/payments', authMiddleware, (req, res) => {
  res.json(loadDb().payments);
});

app.patch('/api/admin/payments/:id', authMiddleware, (req, res) => {
  const db = loadDb();
  const item = db.payments.find((p) => p.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'পাওয়া যায়নি' });
  if (req.body.status) item.status = req.body.status;
  saveDb(db);
  res.json(item);
});

app.delete('/api/admin/payments/:id', authMiddleware, (req, res) => {
  const db = loadDb();
  db.payments = db.payments.filter((p) => p.id !== req.params.id);
  saveDb(db);
  res.json({ success: true });
});

app.get('/api/admin/chats', authMiddleware, (req, res) => {
  const db = loadDb();
  const chats = db.chats.map((c) => ({
    id: c.id,
    patientName: c.patientName,
    patientPhone: c.patientPhone,
    unreadAdmin: c.unreadAdmin,
    lastMessage: (c.messages[c.messages.length - 1] && c.messages[c.messages.length - 1].text) || '',
    updatedAt: c.updatedAt,
    createdAt: c.createdAt,
  }));
  chats.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  res.json(chats);
});

app.get('/api/admin/chats/:id', authMiddleware, (req, res) => {
  const db = loadDb();
  const chat = db.chats.find((c) => c.id === req.params.id);
  if (!chat) return res.status(404).json({ error: 'চ্যাট পাওয়া যায়নি' });
  chat.unreadAdmin = 0;
  saveDb(db);
  res.json(chat);
});

app.put('/api/admin/settings', authMiddleware, (req, res) => {
  const db = loadDb();
  db.settings = { ...db.settings, ...req.body };
  saveDb(db);
  io.emit('settings-updated', db.settings);
  res.json(db.settings);
});

// ─── Socket.io Live Chat ──────────────────────────────────────

function getOrCreateChat(db, sessionId, patientName, patientPhone) {
  let chat = db.chats.find((c) => c.id === sessionId);
  if (!chat) {
    chat = {
      id: sessionId || uid(),
      patientName: patientName || 'রোগী',
      patientPhone: patientPhone || '',
      messages: [],
      unreadAdmin: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.chats.push(chat);
  } else {
    if (patientName) chat.patientName = patientName;
    if (patientPhone) chat.patientPhone = patientPhone;
  }
  return chat;
}

function addMessage(chat, sender, text) {
  const msg = {
    id: uid(),
    sender,
    text,
    timestamp: new Date().toISOString(),
  };
  chat.messages.push(msg);
  chat.updatedAt = msg.timestamp;
  if (sender === 'patient') chat.unreadAdmin = (chat.unreadAdmin || 0) + 1;
  return msg;
}

io.on('connection', (socket) => {
  socket.on('patient:join', ({ sessionId, patientName, patientPhone }) => {
    const db = loadDb();
    const chat = getOrCreateChat(db, sessionId, patientName, patientPhone);
    saveDb(db);
    socket.join(`chat-${chat.id}`);
    socket.chatId = chat.id;
    socket.role = 'patient';
    socket.emit('chat:history', { sessionId: chat.id, messages: chat.messages, patientName: chat.patientName });
    io.to('admin-room').emit('chat:updated', {
      id: chat.id,
      patientName: chat.patientName,
      patientPhone: chat.patientPhone,
      unreadAdmin: chat.unreadAdmin,
      lastMessage: (chat.messages[chat.messages.length - 1] && chat.messages[chat.messages.length - 1].text) || '',
      updatedAt: chat.updatedAt,
    });
  });

  socket.on('patient:message', ({ sessionId, text }) => {
    if (!text || !text.trim()) return;
    const db = loadDb();
    const chat = db.chats.find((c) => c.id === sessionId);
    if (!chat) return;

    const msg = addMessage(chat, 'patient', text.trim());
    saveDb(db);

    io.to(`chat-${chat.id}`).emit('chat:message', msg);
    io.to('admin-room').emit('chat:updated', {
      id: chat.id,
      patientName: chat.patientName,
      patientPhone: chat.patientPhone,
      unreadAdmin: chat.unreadAdmin,
      lastMessage: msg.text,
      updatedAt: chat.updatedAt,
    });
    io.to('admin-room').emit('chat:notification', { chatId: chat.id, message: msg });
  });

  socket.on('admin:join', ({ token }) => {
    if (!token || !SESSIONS.has(token)) {
      socket.emit('admin:error', { error: 'অননুমোদিত' });
      return;
    }
    socket.join('admin-room');
    socket.role = 'admin';
    socket.adminToken = token;

    const db = loadDb();
    const chats = db.chats.map((c) => ({
      id: c.id,
      patientName: c.patientName,
      patientPhone: c.patientPhone,
      unreadAdmin: c.unreadAdmin,
      lastMessage: (c.messages[c.messages.length - 1] && c.messages[c.messages.length - 1].text) || '',
      updatedAt: c.updatedAt,
    }));
    chats.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    socket.emit('admin:chats', chats);
  });

  socket.on('admin:message', ({ chatId, text }) => {
    if (!text || !text.trim() || socket.role !== 'admin') return;
    const db = loadDb();
    const chat = db.chats.find((c) => c.id === chatId);
    if (!chat) return;

    const msg = addMessage(chat, 'admin', text.trim());
    saveDb(db);

    io.to(`chat-${chatId}`).emit('chat:message', msg);
    io.to('admin-room').emit('chat:updated', {
      id: chat.id,
      patientName: chat.patientName,
      patientPhone: chat.patientPhone,
      unreadAdmin: chat.unreadAdmin,
      lastMessage: msg.text,
      updatedAt: chat.updatedAt,
    });
  });

  socket.on('admin:read-chat', ({ chatId }) => {
    const db = loadDb();
    const chat = db.chats.find((c) => c.id === chatId);
    if (!chat) return;
    chat.unreadAdmin = 0;
    saveDb(db);
    socket.emit('chat:history', { sessionId: chat.id, messages: chat.messages, patientName: chat.patientName });
  });
});

server.listen(PORT, () => {
  loadDb();
  console.log(`\n✅ সার্ভার চালু: http://localhost:${PORT}`);
  console.log(`📋 ওয়েবসাইট:  http://localhost:${PORT}`);
  console.log(`🔐 অ্যাডমিন:    http://localhost:${PORT}/admin.html`);
  console.log(`   লগইন — ইউজারনেম: admin | পাসওয়ার্ড: admin123\n`);
});
