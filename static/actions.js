'use strict';

/* --------------------------------------------------------------- requests */
async function sendAction(action) {
  if (S.busy) return;
  S.busy = true;
  try {
    await api('/api/action', { token: S.token, action });
    S.modal = null;
    S.selection = [];
    S.take2 = null;
    render();
  } catch (err) {
    toast(err.message);
  } finally {
    S.busy = false;
  }
}

async function post(path) {
  if (S.busy) return null;
  S.busy = true;
  try {
    const result = await api(path, { token: S.token });
    S.modal = null;
    render();
    return result;
  } catch (err) {
    toast(err.message);
    return null;
  } finally {
    S.busy = false;
  }
}

async function saveCheckpoint() {
  if (S.busy) return;
  S.busy = true;
  try {
    await api('/api/save-checkpoint', { token: S.token });
    toast('Checkpoint saved.');
  } catch (err) {
    toast(err.message);
  } finally {
    S.busy = false;
  }
}

async function stopServer() {
  try {
    await api('/api/shutdown', { token: S.token });
  } catch (err) {
    /* the server may close the connection before responding */
  }
  S.serverStopped = true;
  S.data = null;
  S.modal = null;
  disconnect();
  render();
}

/* ---------------------------------------------------------------- helpers */
function focusBank(selector) {
  // The board is rebuilt on every render, so restore focus to the bank control.
  requestAnimationFrame(() => {
    const el = document.querySelector(selector);
    if (el && !el.disabled) el.focus({ preventScroll: true });
  });
}

function toggleColor(color) {
  // Choosing different colors switches away from the take-2 option.
  S.take2 = null;
  const g = S.data && S.data.game;
  if (!g) return;
  const i = S.selection.indexOf(color);
  if (i >= 0) {
    S.selection.splice(i, 1);
  } else {
    // You may take 1–3 different gems, but never above the 10-gem limit.
    const space = Math.max(0, 10 - tokenCount(g.you.tokens));
    const maxPick = Math.min(3, space);
    if (g.bank[color] < 1) {
      toast(`No ${GEM_LABEL[color]} gems left in the bank.`);
    } else if (S.selection.length >= maxPick) {
      if (space <= 0) {
        toast('You are holding 10 gems — buy or reserve instead.');
      } else if (maxPick < 3) {
        toast(`You can only take ${maxPick} gem${maxPick === 1 ? '' : 's'} without going over 10.`);
      } else {
        toast('You can select at most 3 different colors.');
      }
    } else {
      S.selection.push(color);
    }
  }
  render();
  focusBank(`.bank-pick[data-color="${color}"]`);
}

function findCard(cardId, source) {
  const g = S.data && S.data.game;
  if (!g) return null;
  if (source === 'reserved') {
    return g.you.reserved.find((c) => c.id === cardId) || null;
  }
  for (const tier of ['1', '2', '3']) {
    const card = (g.board[tier] || []).find((c) => c && c.id === cardId);
    if (card) return card;
  }
  return null;
}

function openCard(cardId, source) {
  if (source !== 'board' && source !== 'reserved') return;
  const card = findCard(cardId, source);
  if (!card) return;
  S.modal = { type: 'card', card, source };
  render();
}

/* ----------------------------------------------------------- card tooltip */
let cardTipEl = null;

function getCardTip() {
  if (!cardTipEl || !cardTipEl.isConnected) {
    cardTipEl = document.createElement('div');
    cardTipEl.className = 'card-tip';
    cardTipEl.setAttribute('role', 'tooltip');
    document.body.appendChild(cardTipEl);
  }
  return cardTipEl;
}

function positionCardTip(tip, cardEl) {
  const r = cardEl.getBoundingClientRect();
  tip.style.left = '0px';
  tip.style.top = '0px';
  const tw = tip.offsetWidth;
  const th = tip.offsetHeight;
  const pad = 8;
  let left = r.left + r.width / 2 - tw / 2;
  left = Math.max(pad, Math.min(left, window.innerWidth - tw - pad));
  let top = r.top - th - 10;
  let below = false;
  if (top < pad) {
    top = r.bottom + 10;
    below = true;
  }
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
  tip.classList.toggle('below', below);
  const arrowX = Math.max(12, Math.min(tw - 12, r.left + r.width / 2 - left));
  tip.style.setProperty('--arrow-x', `${Math.round(arrowX)}px`);
}

function showCardTip(cardEl) {
  const g = S.data && S.data.game;
  if (!g || g.finished || S.modal || cardEl.disabled) return;
  const source = cardEl.dataset.source;
  if (source !== 'board' && source !== 'reserved') return;
  const card = findCard(Number(cardEl.dataset.card), source);
  if (!card) return;
  const tip = getCardTip();
  tip.innerHTML = cardTipHTML(card, g.you);
  tip.classList.add('show');
  positionCardTip(tip, cardEl);
}

function hideCardTip() {
  if (cardTipEl) cardTipEl.classList.remove('show');
}

async function copyLink() {
  const url = S.config.lanUrl || location.origin;
  try {
    await navigator.clipboard.writeText(url);
    toast('Link copied. Share it with your group.');
  } catch (err) {
    const input = document.createElement('input');
    input.value = url;
    document.body.appendChild(input);
    input.select();
    try {
      document.execCommand('copy');
      toast('Link copied.');
    } catch (e) {
      toast(url);
    }
    document.body.removeChild(input);
  }
}

async function leaveGame() {
  try {
    await api('/api/leave', { token: S.token });
  } catch (err) {
    /* ignore */
  }
  localStorage.removeItem('splendor.token');
  S.token = '';
  S.data = null;
  S.modal = null;
  disconnect();
  render();
}

/* ---------------------------------------------------------------- events */
document.addEventListener('submit', (e) => {
  if (e.target.id === 'join-form') {
    e.preventDefault();
    doJoin($('#name-input').value);
  }
});

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') return;
  const action = el.dataset.action;
  if (S.busy && action !== 'close-modal' && action !== 'toggle-sound'
      && action !== 'toggle-notify' && action !== 'toggle-power') return;

  // Only ignore a backdrop click that lands inside the modal body.
  if (action === 'close-modal' && el.classList.contains('modal-backdrop')
      && e.target.closest('[data-stop]')) return;

  switch (action) {
    case 'copy-link':
      copyLink();
      break;
    case 'start':
      post('/api/start');
      break;
    case 'leave':
      leaveGame();
      break;
    case 'bank-gem':
      toggleColor(el.dataset.color);
      break;
    case 'take2': {
      // Choose the color now; the tray's confirm button sends the move.
      const color = el.dataset.color;
      const g = S.data && S.data.game;
      if (!g) break;
      const space = Math.max(0, 10 - tokenCount(g.you.tokens));
      if (S.take2 === color) {
        S.take2 = null;
      } else if (g.bank[color] < 4) {
        toast(`Take 2 needs at least 4 ${GEM_LABEL[color]} in the bank.`);
      } else if (space < 2) {
        toast('You are holding 10 gems — buy or reserve instead.');
      } else {
        S.selection = [];
        S.take2 = color;
      }
      render();
      focusBank(`.bank-take2[data-color="${color}"]`);
      break;
    }
    case 'cancel-gems':
      S.selection = [];
      S.take2 = null;
      render();
      focusBank('.bank-pick:not(:disabled)');
      break;
    case 'confirm-take2':
      sendAction({ type: 'take2', color: el.dataset.color });
      break;
    case 'pass':
      sendAction({ type: 'pass' });
      break;
    case 'confirm-take3':
      if (S.selection.length >= 1) {
        sendAction({ type: 'take3', colors: [...S.selection] });
      }
      break;
    case 'open-card':
      openCard(Number(el.dataset.card), el.dataset.source);
      break;
    case 'buy':
      sendAction({
        type: 'buy',
        card: Number(el.dataset.card),
        gold: Number(el.dataset.gold),
      });
      break;
    case 'gold-minus':
    case 'gold-plus': {
      const m = S.modal;
      if (!m || m.type !== 'card') break;
      const bounds = goldBounds(m.card, S.data.game.you);
      const current = clampGold(m.gold, bounds);
      const step = el.dataset.action === 'gold-plus' ? 1 : -1;
      m.gold = Math.max(bounds.min, Math.min(bounds.max, current + step));
      render();
      break;
    }
    case 'reserve':
      sendAction({ type: 'reserve', card: Number(el.dataset.card) });
      break;
    case 'reserve-blind':
      S.modal = { type: 'reserve-blind', tier: Number(el.dataset.tier) };
      render();
      break;
    case 'confirm-reserve-blind':
      sendAction({ type: 'reserve', tier: Number(el.dataset.tier) });
      break;
    case 'choose-noble':
      sendAction({ type: 'choose_noble', noble: Number(el.dataset.noble) });
      break;
    case 'skip':
      post('/api/skip');
      break;
    case 'stop-server':
      S.modal = { type: 'stop-server' };
      render();
      break;
    case 'confirm-stop-server':
      stopServer();
      break;
    case 'toggle-sound':
      S.soundOn = !S.soundOn;
      localStorage.setItem('splendor.sound', S.soundOn ? 'on' : 'off');
      if (S.soundOn) playChime();
      render();
      break;
    case 'toggle-notify':
      S.notifyOn = !S.notifyOn;
      localStorage.setItem('splendor.notify', S.notifyOn ? 'on' : 'off');
      if (S.notifyOn) {
        requestNotifyPermission().then((ok) => {
          if (!ok) toast('Notifications are blocked in your browser settings.');
        });
      }
      render();
      break;
    case 'toggle-power':
      S.powerOn = !S.powerOn;
      localStorage.setItem('splendor.power', S.powerOn ? 'on' : 'off');
      render();
      break;
    case 'play-again':
      post('/api/play-again');
      break;
    case 'open-lobby':
      post('/api/open-lobby');
      break;
    case 'save-checkpoint':
      saveCheckpoint();
      break;
    case 'resume-checkpoint':
      S.modal = { type: 'resume-checkpoint' };
      render();
      break;
    case 'confirm-resume-checkpoint':
      post('/api/resume-checkpoint').then((result) => {
        if (result) toast('Resumed from the saved game.');
      });
      break;
    case 'discard-checkpoint':
      S.modal = { type: 'discard-checkpoint' };
      render();
      break;
    case 'confirm-discard-checkpoint':
      post('/api/discard-checkpoint').then((result) => {
        if (result) toast('Saved game discarded.');
      });
      break;
    case 'close-modal':
      S.modal = null;
      render();
      break;
    default:
      break;
  }
});

/* ------------------------------------------------------ card tip triggers */
document.addEventListener('pointerover', (e) => {
  if (e.pointerType && e.pointerType !== 'mouse') return;
  const cardEl = e.target && e.target.closest ? e.target.closest('.card[data-source]') : null;
  if (!cardEl) return;
  if (e.relatedTarget && cardEl.contains(e.relatedTarget)) return;
  showCardTip(cardEl);
});

document.addEventListener('pointerout', (e) => {
  const cardEl = e.target && e.target.closest ? e.target.closest('.card[data-source]') : null;
  if (!cardEl) return;
  if (e.relatedTarget && cardEl.contains(e.relatedTarget)) return;
  hideCardTip();
});

window.addEventListener('scroll', hideCardTip, true);
window.addEventListener('resize', hideCardTip);
