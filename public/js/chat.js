(function () {
  const socket = io();
  let sessionId = localStorage.getItem('chatSessionId');
  let chatStarted = false;

  const panel = document.getElementById('chatPanel');
  const toggleBtn = document.getElementById('chatToggleBtn');
  const closeBtn = document.getElementById('chatCloseBtn');
  const setup = document.getElementById('chatSetup');
  const messagesEl = document.getElementById('chatMessages');
  const inputArea = document.getElementById('chatInputArea');
  const chatInput = document.getElementById('chatInput');
  const sendBtn = document.getElementById('chatSendBtn');
  const startBtn = document.getElementById('chatStartBtn');
  const nameInput = document.getElementById('chatPatientName');
  const phoneInput = document.getElementById('chatPatientPhone');

  function formatTime(iso) {
    const d = new Date(iso);
    return d.toLocaleTimeString('bn-BD', { hour: '2-digit', minute: '2-digit' });
  }

  function renderMessage(msg) {
    const isPatient = msg.sender === 'patient';
    const div = document.createElement('div');
    div.className = `flex ${isPatient ? 'justify-end' : 'justify-start'}`;
    div.innerHTML = `
      <div class="max-w-[80%] rounded-2xl px-3 py-2 text-sm ${isPatient ? 'chat-msg-patient text-slate-800' : 'chat-msg-admin'}">
        <p>${escapeHtml(msg.text)}</p>
        <p class="text-[10px] mt-1 opacity-60">${formatTime(msg.timestamp)}</p>
      </div>`;
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function escapeHtml(text) {
    const d = document.createElement('div');
    d.textContent = text;
    return d.innerHTML;
  }

  function showChatUI() {
    setup.classList.add('hidden');
    messagesEl.classList.remove('hidden');
    inputArea.classList.remove('hidden');
  }

  function joinChat(name, phone) {
    socket.emit('patient:join', { sessionId, patientName: name, patientPhone: phone });
  }

  toggleBtn.addEventListener('click', () => {
    const isOpen = !panel.classList.contains('hidden');
    if (isOpen) {
      panel.classList.add('hidden');
      panel.classList.remove('open');
    } else {
      panel.classList.remove('hidden');
      panel.classList.add('open');
      if (chatStarted && sessionId) joinChat(nameInput.value, phoneInput.value);
    }
  });

  closeBtn.addEventListener('click', () => {
    panel.classList.add('hidden');
    panel.classList.remove('open');
  });

  startBtn.addEventListener('click', () => {
    const name = nameInput.value.trim() || 'Patient';
    const phone = phoneInput.value.trim();
    if (!phone) {
      alert('Please enter your mobile number');
      return;
    }
    chatStarted = true;
    showChatUI();
    joinChat(name, phone);
  });

  function sendMessage() {
    const text = chatInput.value.trim();
    if (!text || !sessionId) return;
    socket.emit('patient:message', { sessionId, text });
    chatInput.value = '';
  }

  sendBtn.addEventListener('click', sendMessage);
  chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendMessage();
  });

  socket.on('chat:history', ({ sessionId: sid, messages, patientName }) => {
    sessionId = sid;
    localStorage.setItem('chatSessionId', sid);
    if (patientName) nameInput.value = patientName;
    messagesEl.innerHTML = '';
    messages.forEach(renderMessage);
    if (messages.length > 0 || chatStarted) showChatUI();
  });

  socket.on('chat:message', (msg) => {
    renderMessage(msg);
  });

  if (sessionId) {
    chatStarted = true;
    joinChat('', '');
  }
})();
