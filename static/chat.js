'use strict';

/* --------------------------------------------------------------- table talk */

const QUICK_PRESETS = [
  'Good luck!',
  'Nice move!',
  'Your turn',
  'Well played!',
  'So close!',
  'Good game!',
];
const QUICK_LIMIT = 8;
const CHAT_TEXT_LIMIT = 200;
const QUICK_TEXT_LIMIT = 80;

S.quickCustom = loadQuickCustom();
S.chatSeenId = S.chatSeenId || 0;

let chatSending = false;
let chatSig = '';

/* --------------------------------------------------------------- storage */
function loadQuickCustom() {
  try {
    const raw = JSON.parse(localStorage.getItem('splendor.quick') || '[]');
    if (Array.isArray(raw)) {
      return raw
        .map((value) => String(value).trim())
        .filter(Boolean)
        .slice(0, QUICK_LIMIT);
    }
  } catch (err) {
    /* ignore malformed storage */
  }
  return [];
}

function saveQuickCustom() {
  try {
    localStorage.setItem('splendor.quick', JSON.stringify(S.quickCustom));
  } catch (err) {
    /* storage may be unavailable */
  }
}

function quickMessages() {
  return QUICK_PRESETS.concat(S.quickCustom);
}

/* ---------------------------------------------------------------- markup */
function chatShellHTML() {
  return `<div class="chat" id="chat">
    <button class="chat-fab" data-action="toggle-chat" aria-label="Open chat"
      aria-expanded="false" aria-controls="chat-panel">
      ${icon('chat')}
      <span class="chat-badge" id="chat-badge" hidden>0</span>
    </button>
    <section class="chat-panel" id="chat-panel" role="dialog" aria-label="Table talk" aria-hidden="true">
      <header class="chat-head">
        <h3>Table talk</h3>
        <button class="icon-btn chat-close" data-action="close-chat" aria-label="Close chat">
          ${icon('close')}
        </button>
      </header>
      <ul class="chat-list" id="chat-list" aria-live="polite"></ul>
      <div class="chat-quick">
        <div class="chat-quick-row" id="chat-quick-row"></div>
        <button class="chat-quick-edit" data-action="toggle-quick-editor"
          aria-expanded="false">Edit</button>
      </div>
      <div class="chat-editor" id="chat-editor" hidden>
        <div class="chat-custom-list" id="chat-custom-list"></div>
        <form class="chat-add" id="chat-add-form">
          <input id="chat-add-input" maxlength="${QUICK_TEXT_LIMIT}"
            placeholder="Add a quick message" autocomplete="off" />
          <button class="btn" type="submit">Add</button>
        </form>
      </div>
      <form class="chat-form" id="chat-form">
        <input id="chat-input" maxlength="${CHAT_TEXT_LIMIT}"
          placeholder="Say something" autocomplete="off" />
        <button class="chat-send" type="submit" aria-label="Send">${icon('send')}</button>
      </form>
    </section>
  </div>`;
}

function chatBubbleHTML(msg) {
  const mine = S.data && S.data.you && msg.playerId === S.data.you.id;
  return `<li class="chat-msg ${mine ? 'mine' : ''}">
    <span class="chat-who">${mine ? 'You' : esc(msg.name)}</span>
    <span class="chat-text">${esc(msg.text)}</span>
  </li>`;
}

/* -------------------------------------------------------------- lifecycle */
function ensureChat() {
  const root = document.getElementById('chat-root');
  if (!root) return;
  const joined = !!S.data && !S.serverStopped;
  if (!joined) {
    if (root.childElementCount) {
      root.innerHTML = '';
      chatSig = '';
    }
    S.chatOpen = false;
    return;
  }
  if (!document.getElementById('chat')) {
    root.innerHTML = chatShellHTML();
    chatSig = '';
    S.chatOpen = false;
    renderQuickRow();
    renderCustomList();
    const msgs = chatMessages();
    // Treat whatever history arrived with us as already read.
    if (msgs.length) S.chatSeenId = msgs[msgs.length - 1].id;
  }
  updateChat();
}

function chatMessages() {
  return S.data && Array.isArray(S.data.chat) ? S.data.chat : [];
}

function updateChat() {
  const list = document.getElementById('chat-list');
  if (!list) return;
  const msgs = chatMessages();
  const sig = msgs.length ? `${msgs.length}:${msgs[msgs.length - 1].id}` : '0';
  if (sig !== chatSig) {
    const atBottom = isChatNearBottom(list);
    chatSig = sig;
    list.innerHTML = msgs.length
      ? msgs.map(chatBubbleHTML).join('')
      : '<li class="chat-empty">No messages yet.</li>';
    const newest = msgs.length ? msgs[msgs.length - 1] : null;
    const mine = newest && S.data && S.data.you && newest.playerId === S.data.you.id;
    if (atBottom || mine) scrollChatBottom();
  }
  if (S.chatOpen) {
    markChatSeen();
  } else {
    updateChatBadge();
  }
}

function updateChatBadge() {
  const badge = document.getElementById('chat-badge');
  if (!badge) return;
  const me = S.data && S.data.you ? S.data.you.id : null;
  const unseen = chatMessages().filter(
    (msg) => msg.id > S.chatSeenId && msg.playerId !== me
  ).length;
  badge.textContent = unseen > 9 ? '9+' : String(unseen);
  badge.hidden = unseen === 0;
}

function markChatSeen() {
  const msgs = chatMessages();
  if (msgs.length) S.chatSeenId = Math.max(S.chatSeenId, msgs[msgs.length - 1].id);
  updateChatBadge();
}

function isChatNearBottom(list) {
  return list.scrollHeight - list.scrollTop - list.clientHeight < 48;
}

function scrollChatBottom() {
  const list = document.getElementById('chat-list');
  if (list) list.scrollTop = list.scrollHeight;
}

function toggleChat(force) {
  const chat = document.getElementById('chat');
  if (!chat) return;
  const open = typeof force === 'boolean' ? force : !chat.classList.contains('open');
  chat.classList.toggle('open', open);
  S.chatOpen = open;
  const panel = document.getElementById('chat-panel');
  const fab = chat.querySelector('.chat-fab');
  if (panel) panel.setAttribute('aria-hidden', String(!open));
  if (fab) fab.setAttribute('aria-expanded', String(open));
  if (open) {
    markChatSeen();
    scrollChatBottom();
    const input = document.getElementById('chat-input');
    if (input) setTimeout(() => input.focus(), 30);
  }
}

/* ------------------------------------------------------------- quick msgs */
function renderQuickRow() {
  const row = document.getElementById('chat-quick-row');
  if (!row) return;
  row.innerHTML = quickMessages()
    .map((text) => `<button class="chat-chip" type="button" data-action="send-quick"
      data-text="${esc(text)}">${esc(text)}</button>`)
    .join('');
}

function renderCustomList() {
  const box = document.getElementById('chat-custom-list');
  if (!box) return;
  if (!S.quickCustom.length) {
    box.innerHTML = '';
    return;
  }
  box.innerHTML = S.quickCustom
    .map((text, index) => `<span class="chat-custom-item">
      <span class="chat-custom-text">${esc(text)}</span>
      <button type="button" class="chat-custom-remove" data-action="remove-quick"
        data-index="${index}" aria-label="Remove ${esc(text)}">${icon('close')}</button>
    </span>`)
    .join('');
}

function addQuickMessage(raw) {
  const text = String(raw || '').trim().slice(0, QUICK_TEXT_LIMIT);
  if (!text) return;
  if (S.quickCustom.length >= QUICK_LIMIT) {
    toast(`You can keep ${QUICK_LIMIT} custom quick messages.`);
    return;
  }
  if (quickMessages().some((msg) => msg.toLowerCase() === text.toLowerCase())) {
    toast('That quick message already exists.');
    return;
  }
  S.quickCustom.push(text);
  saveQuickCustom();
  renderQuickRow();
  renderCustomList();
}

function removeQuickMessage(index) {
  if (index < 0 || index >= S.quickCustom.length) return;
  S.quickCustom.splice(index, 1);
  saveQuickCustom();
  renderQuickRow();
  renderCustomList();
}

function toggleQuickEditor() {
  const editor = document.getElementById('chat-editor');
  if (!editor) return;
  const show = editor.hidden;
  editor.hidden = !show;
  const btn = document.querySelector('[data-action="toggle-quick-editor"]');
  if (btn) btn.setAttribute('aria-expanded', String(show));
  if (show) {
    const input = document.getElementById('chat-add-input');
    if (input) input.focus();
  }
}

/* ------------------------------------------------------------------ send */
async function sendChat(raw) {
  const text = String(raw || '').trim();
  if (!text || chatSending) return;
  chatSending = true;
  try {
    await api('/api/chat', { token: S.token, text });
    const input = document.getElementById('chat-input');
    if (input && input.value.trim() === text) input.value = '';
  } catch (err) {
    toast(err.message);
  } finally {
    chatSending = false;
  }
}

/* ----------------------------------------------------------------- events */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  switch (el.dataset.action) {
    case 'toggle-chat':
      toggleChat();
      break;
    case 'close-chat':
      toggleChat(false);
      break;
    case 'send-quick':
      sendChat(el.dataset.text);
      break;
    case 'toggle-quick-editor':
      toggleQuickEditor();
      break;
    case 'remove-quick':
      removeQuickMessage(Number(el.dataset.index));
      break;
    default:
      break;
  }
});

document.addEventListener('submit', (e) => {
  if (e.target.id === 'chat-form') {
    e.preventDefault();
    const input = document.getElementById('chat-input');
    if (input) sendChat(input.value);
  } else if (e.target.id === 'chat-add-form') {
    e.preventDefault();
    const input = document.getElementById('chat-add-input');
    if (input) {
      addQuickMessage(input.value);
      input.value = '';
      input.focus();
    }
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.chatOpen) toggleChat(false);
});
