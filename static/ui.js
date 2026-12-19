'use strict';

/* --------------------------------------------------------------- helpers */
function roman(n) {
  return ['', 'I', 'II', 'III'][n] || String(n);
}

function sealHTML(label = 'S') {
  return `<span class="seal" aria-hidden="true"><span>${label}</span></span>`;
}

function icon(name) {
  const paths = {
    crown: '<path d="M3 8l4 3 5-6 5 6 4-3-2 10H5L3 8z"/><path d="M5 18h14"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    gem: '<path d="M6 3h12l3 6-9 12L3 9l3-6z"/><path d="M3 9h18M9 3l3 18M15 3l-3 18"/>',
    take3: '<circle cx="7" cy="12" r="2.4"/><circle cx="12" cy="12" r="2.4"/><circle cx="17" cy="12" r="2.4"/>',
    take2: '<circle cx="9" cy="12" r="3"/><circle cx="15" cy="12" r="3"/>',
    reserve: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v6l3-2 3 2V3"/>',
    buy: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/><circle cx="12" cy="14" r="2"/>',
    sound: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 9a4 4 0 0 1 0 6"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9l4 6M21 9l-4 6"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    'eye-off': '<path d="M3 3l18 18"/><path d="M10.6 6.2A11 11 0 0 1 12 6c6.5 0 10 6 10 6a17 17 0 0 1-3.3 3.9"/><path d="M6.4 6.4C3.6 8 2 12 2 12s3.5 6 10 6a10 10 0 0 0 4-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    bell: '<path d="M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    'bell-off': '<path d="M6 9a6 6 0 0 1 9.3-5"/><path d="M18 9c0 5 2 6 2 6H8"/><path d="M10 20a2 2 0 0 0 4 0"/><path d="M3 3l18 18"/>',
    chat: '<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4L4 21l1.1-3.5A8.4 8.4 0 1 1 21 11.5z"/>',
    send: '<path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/>',
    save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h7V3"/><path d="M8 14h8v7H8z"/>',
  };
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true">${paths[name] || ''}</svg>`;
}

/* --------------------------------------------------------------- dispatch */
function render() {
  hideCardTip();
  if (!S.data || S.data.phase !== 'playing') {
    S.selection = [];
    S.take2 = null;
  }
  const app = $('#app');
  if (S.serverStopped) {
    app.innerHTML = `<div class="join-wrap">
      <div class="calling-card paper">
        ${sealHTML('S')}
        <h1>Server stopped</h1>
        <p class="sub">You can close this tab. Run start.bat to play again.</p>
      </div>
    </div>`;
    ensureChat();
    return;
  }
  if (!S.data) {
    app.innerHTML = joinScreen();
    ensureChat();
    return;
  }
  if (S.data.phase === 'paused') {
    app.innerHTML = pausedScreen();
    app.insertAdjacentHTML('beforeend', checkpointModalHTML());
    ensureChat();
    return;
  }
  if (S.data.phase === 'lobby') {
    app.innerHTML = lobbyScreen();
    renderQRCode();
    app.insertAdjacentHTML('beforeend', checkpointModalHTML());
    ensureChat();
    return;
  }
  const g = S.data.game;
  if (g) pruneGemSelection(g);
  if (g && g.pendingNoble && g.players[g.pendingNoble.player]
      && g.players[g.pendingNoble.player].isYou) {
    if (!S.modal || S.modal.type !== 'noble') {
      S.modal = { type: 'noble', options: g.pendingNoble.options };
    }
  }
  app.innerHTML = gameScreen();
  if (S.data.game && S.data.game.finished) {
    app.insertAdjacentHTML('beforeend', gameOverHTML(S.data.game));
  }
  if (S.modal) {
    app.insertAdjacentHTML('beforeend', modalHTML());
  }
  ensureChat();
}

/* ------------------------------------------------------------ join screen */
function joinScreen() {
  if (S.lockedOut) {
    return `<div class="join-wrap">
      <div class="calling-card paper">
        ${sealHTML('S')}
        <p class="eyebrow">The guild is in session</p>
        <h1>Splendor</h1>
        <p class="sub">This game is already in progress.</p>
        <p class="error">${esc(S.joinError)}</p>
        <p class="hint">Ask the host to reopen the lobby when the current game ends.</p>
      </div>
    </div>`;
  }
  return `<div class="join-wrap">
    <div class="calling-card paper">
      ${sealHTML('S')}
      <p class="eyebrow">A game of gems &amp; influence</p>
      <h1>Splendor</h1>
      <p class="sub">Take a seat at the merchant&rsquo;s table.</p>
      <form class="join-form" id="join-form">
        <label class="field">
          <span>Your name</span>
          <input id="name-input" name="name" maxlength="20" placeholder="e.g. Lorenzo&hellip;"
            autocomplete="off" value="${esc(S.name)}" />
        </label>
        <button type="submit" class="btn">Take a seat</button>
      </form>
      <p class="error">${esc(S.joinError)}</p>
      <p class="hint">Everyone joins from their own device with the link you share.</p>
    </div>
  </div>`;
}

/* ----------------------------------------------------------- lobby screen */
function lobbyScreen() {
  const d = S.data;
  const url = S.config.lanUrl || location.origin;
  const players = d.players.map((p) => `
    <li>
      <span class="dot ${p.connected ? '' : 'off'}"></span>
      <span class="pl-name">${esc(p.name)}</span>
      ${p.isHost ? `<span class="crown" title="Host">${icon('crown')}</span>` : ''}
      ${p.id === d.you.id ? '<span class="you">you</span>' : ''}
    </li>`).join('');

  return `<div class="lobby">
    <div class="ledger-sheet paper">
      ${sealHTML('S')}
      <p class="eyebrow">The merchant&rsquo;s table</p>
      <h1>Splendor</h1>
      <p class="sub">Gather your guild. The game begins when the host says so.</p>

      <div class="share">
        <div class="share-label">Share this link</div>
        <div class="share-row">
          <div class="share-url" id="share-url">${esc(url)}</div>
          <button class="btn ghost" data-action="copy-link" aria-label="Copy invite link">
            ${icon('copy')}<span>Copy</span>
          </button>
        </div>
        <div class="qr-block">
          <div class="qr-code" id="qr-code" aria-label="QR code to join the game"></div>
          <div class="qr-caption">
            <strong>Scan to join</strong>
            <span>Point your phone camera at the code.</span>
          </div>
        </div>
      </div>

      <div class="players-box">
        <h2>At the table <span class="count">${d.players.length}/4</span></h2>
        <ul class="player-list">${players}</ul>
      </div>

      <div class="lobby-actions">
        ${d.canStart
          ? '<button class="btn" data-action="start">Start game</button>'
          : `<span class="waiting">${d.you.isHost
              ? 'Waiting for at least one more player&hellip;'
              : 'Waiting for the host to start&hellip;'}</span>`}
        <button class="btn ghost" data-action="leave">Leave</button>
        ${d.you.isHost ? '<button class="btn ghost" data-action="stop-server">Stop server</button>' : ''}
      </div>
      <p class="hint">Once the game starts, new players can no longer join.</p>
    </div>

    <div class="rules-sheet paper">
      <div class="rules-head">
        <h2>How to play</h2>
        <span class="rules-goal">First to 15 prestige wins</span>
      </div>
      <p class="rules-intro">On your turn, do one of these four things:</p>
      <div class="rules-grid">
        <div class="rule">
          <span class="rule-icon">${icon('take3')}</span>
          <div>
            <h3>Take 3 gems</h3>
            <p>Three gems of different colors.</p>
          </div>
        </div>
        <div class="rule">
          <span class="rule-icon">${icon('take2')}</span>
          <div>
            <h3>Take 2 gems</h3>
            <p>Two of the same color, only if the bank has 4 or more.</p>
          </div>
        </div>
        <div class="rule">
          <span class="rule-icon">${icon('reserve')}</span>
          <div>
            <h3>Reserve a card</h3>
            <p>Take a face-up card or blind from a deck, plus 1 gold if available. Max 3.</p>
          </div>
        </div>
        <div class="rule">
          <span class="rule-icon">${icon('buy')}</span>
          <div>
            <h3>Buy a card</h3>
            <p>Pay its cost with gems and your permanent bonuses.</p>
          </div>
        </div>
      </div>
      <div class="rules-notes">
        <h3>Good to know</h3>
        <ul>
          <li>Cards give a permanent gem bonus and sometimes prestige.</li>
          <li>Gold is wild and can replace any gem.</li>
          <li>Nobles are worth 3 prestige and visit when your bonuses qualify.</li>
          <li>You can hold at most 10 gems.</li>
          <li>At 15 prestige the round finishes, then the highest score wins.</li>
        </ul>
      </div>
    </div>
  </div>`;
}

/* ---------------------------------------------------------- paused screen */
function relativeTime(ts) {
  if (!ts) return 'earlier';
  const secs = Math.max(0, Math.round(Date.now() / 1000 - Number(ts)));
  if (secs < 60) return 'just now';
  if (secs < 3600) return `${Math.floor(secs / 60)} min ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)} h ago`;
  return `${Math.floor(secs / 86400)} d ago`;
}

function checkpointLabel(cp) {
  if (!cp) return '';
  const names = (cp.players || []).join(', ');
  return `${names ? names + ' · ' : ''}saved ${relativeTime(cp.savedAt)}`;
}

function checkpointBlock(d) {
  if (!d.checkpoint) return '';
  return `<div class="checkpoint-box">
    <div class="checkpoint-copy">
      <strong>Saved game</strong>
      <span>${esc(checkpointLabel(d.checkpoint))}</span>
    </div>
  </div>`;
}

/* Only checkpoint dialogs belong over the lobby and paused screens. */
function checkpointModalHTML() {
  const m = S.modal;
  if (!m) return '';
  if (m.type === 'resume-checkpoint' || m.type === 'discard-checkpoint') {
    return modalHTML();
  }
  return '';
}

function pausedScreen() {
  const d = S.data;
  const players = d.players.map((p) => `
    <li>
      <span class="dot ${p.connected ? '' : 'off'}"></span>
      <span class="pl-name">${esc(p.name)}</span>
      ${p.isHost ? `<span class="crown" title="Host">${icon('crown')}</span>` : ''}
      ${p.id === d.you.id ? '<span class="you">you</span>' : ''}
    </li>`).join('');

  return `<div class="lobby">
    <div class="ledger-sheet paper">
      ${sealHTML('S')}
      <p class="eyebrow">The table is set aside</p>
      <h1>Game paused</h1>
      <p class="sub">A saved game is waiting. Take your seat, then the host resumes the table.</p>

      <div class="players-box">
        <h2>At the table <span class="count">${d.players.length}/4</span></h2>
        <ul class="player-list">${players}</ul>
      </div>

      ${checkpointBlock(d)}

      <div class="lobby-actions">
        ${d.you.isHost
          ? `<button class="btn" data-action="resume-checkpoint">Resume game</button>
             <button class="btn ghost" data-action="discard-checkpoint">Start fresh</button>`
          : '<span class="waiting">Waiting for the host to resume&hellip;</span>'}
      </div>
      <p class="hint">${d.you.isHost
        ? 'Resuming returns everyone to their saved seat and turn.'
        : 'Reopen the link from the same browser to reclaim your seat.'}</p>
    </div>
  </div>`;
}

function renderQRCode() {
  const el = document.getElementById('qr-code');
  if (!el) return;
  const url = S.config.lanUrl || location.origin;
  if (typeof qrcode !== 'function') {
    el.innerHTML = `<span class="qr-fallback">${esc(url)}</span>`;
    return;
  }
  try {
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    el.innerHTML = qr.createSvgTag({
      cellSize: 4,
      margin: 2,
      scalable: true,
      alt: 'QR code to join Splendor',
      title: 'Scan to join Splendor',
    });
  } catch (err) {
    el.innerHTML = `<span class="qr-fallback">${esc(url)}</span>`;
  }
}

/* ------------------------------------------------------------ game screen */
/* Keep valid gem picks while it is still your turn; drop them when it ends. */
function pruneGemSelection(g) {
  const myIndex = g.players.findIndex((p) => p.isYou);
  const pendingMe = g.pendingNoble && g.pendingNoble.player === myIndex;
  const space = g.you ? Math.max(0, 10 - tokenCount(g.you.tokens)) : 0;
  if (g.finished || g.turn !== myIndex || pendingMe) {
    S.selection = [];
    S.take2 = null;
    return;
  }
  S.selection = S.selection
    .filter((c) => GEMS.includes(c) && g.bank[c] > 0)
    .slice(0, Math.min(3, space));
  if (S.take2 && (g.bank[S.take2] < 4 || space < 2)) S.take2 = null;
}

function gameScreen() {
  const d = S.data;
  const g = d.game;
  const myIndex = g.players.findIndex((p) => p.isYou);
  const myTurn = g.turn === myIndex;
  const current = g.players[g.turn];
  const pendingMe = g.pendingNoble && g.pendingNoble.player === myIndex;

  let turnText;
  if (g.finished) turnText = 'Game over';
  else if (pendingMe) turnText = 'Choose a noble';
  else if (myTurn) turnText = 'Your turn';
  else turnText = `Waiting for ${current.name}`;

  const opponents = g.players
    .filter((p) => !p.isYou)
    .map((p) => playerChip(p, g, d))
    .join('');

  return `<div class="game">
    <div class="reconnect-bar">Reconnecting&hellip;</div>
    <header class="topbar">
      <span class="brand">${sealHTML('S')}<span class="brand-word">Splendor</span></span>
      <span class="turn-pill ${myTurn && !g.finished ? 'mine' : ''}">${esc(turnText)}</span>
      ${g.finalRound && !g.finished ? '<span class="final-pill">Final round</span>' : ''}
      <span class="spacer"></span>
      ${d.you.isHost ? `<button class="icon-btn topbar-icon" data-action="save-checkpoint"
        title="Save checkpoint" aria-label="Save checkpoint">${icon('save')}</button>` : ''}
      ${d.you.isHost ? '<button class="btn ghost" data-action="stop-server">Stop server</button>' : ''}
      <button class="icon-btn topbar-icon" data-action="toggle-sound"
        aria-label="${S.soundOn ? 'Mute turn sound' : 'Enable turn sound'}">
        ${icon(S.soundOn ? 'sound' : 'mute')}
      </button>
      <button class="icon-btn topbar-icon" data-action="toggle-notify"
        aria-label="${S.notifyOn ? 'Disable turn notifications' : 'Enable turn notifications'}">
        ${icon(S.notifyOn ? 'bell' : 'bell-off')}
      </button>
      <button class="icon-btn topbar-icon" data-action="toggle-power"
        aria-label="${S.powerOn ? 'Hide buying power' : 'Show buying power'}"
        title="${S.powerOn ? 'Hide buying power' : 'Show buying power'}">
        ${icon(S.powerOn ? 'eye' : 'eye-off')}
      </button>
      ${skipButton(d, g)}
    </header>
    <div class="layout">
      <aside class="side side-left">
        <div class="opponents">${opponents || '<span class="empty-note">No opponents.</span>'}</div>
      </aside>
      <main class="table" id="main">
        ${noblesRow(g)}
        ${cardRows(g, myTurn && !g.finished && !pendingMe)}
        ${bankRow(g, myTurn && !g.finished && !pendingMe)}
      </main>
      <aside class="side">
        ${mePanel(g, myTurn, pendingMe)}
        ${logPanel(g)}
      </aside>
    </div>
  </div>`;
}

function skipButton(d, g) {
  if (g.finished) return '';
  const current = g.players[g.turn];
  const pub = d.players.find((p) => p.id === current.id);
  if (!d.you.isHost || !pub || pub.connected) return '';
  return `<button class="btn ghost" data-action="skip">Skip ${esc(current.name)}&rsquo;s turn</button>`;
}

/* --------------------------------------------------------------- sections */
function noblesRow(g) {
  return `<section class="nobles">
    <h2 class="sr-only">Noble patrons</h2>
    <div class="noble-row">
      ${g.nobles.map(nobleHTML).join('') || '<span class="empty-note">All nobles have been claimed.</span>'}
    </div>
  </section>`;
}

function cardRows(g, canAct) {
  return `<section class="rows">
    ${[3, 2, 1].map((tier) => {
      const cards = g.board[String(tier)] || [];
      const deck = g.decks[String(tier)] || 0;
      return `<div class="row tier-${tier}">
        <div class="row-label"><span class="tier-mark">${roman(tier)}</span><span class="tier-word">Tier</span></div>
        <div class="shelf">
          ${cards.map((c) => cardHTML(c, { source: 'board', disabled: !canAct })).join('')}
          <button class="deck-btn" data-action="reserve-blind" data-tier="${tier}"
            ${!canAct || deck === 0 ? 'disabled' : ''}
            aria-label="Reserve a card blind from tier ${tier}">
            <span class="deck-stack" aria-hidden="true"></span>
            <span class="deck-count">${deck}</span>
            <span class="deck-label">Reserve blind</span>
          </button>
        </div>
      </div>`;
    }).join('')}
  </section>`;
}

function bankRow(g, canTake) {
  const space = Math.max(0, 10 - tokenCount(g.you.tokens));
  return `<section class="bank">
    <h2 class="sr-only">The bank</h2>
    <div class="coin-row">
      ${GEMS.map((c) => bankToken(c, g.bank[c], { canTake, space })).join('')}
      ${bankToken('gold', g.bank.gold, { canTake: false })}
    </div>
    ${gemTray(g, canTake)}
  </section>`;
}

function bankToken(color, count, opts = {}) {
  const empty = count === 0 ? 'empty' : '';
  if (color === 'gold') {
    return `<div class="bank-token ${empty}">
      <span class="coin gem-gold" aria-label="Gold: ${count} in the bank">
        <span class="bt-count">${count}</span>
      </span>
    </div>`;
  }
  const selected = S.selection.includes(color);
  const take2 = S.take2 === color;
  const showTake2 = opts.canTake && count >= 4 && opts.space >= 2;
  const maxPick = Math.min(3, opts.space);
  const disabled = !opts.canTake || (!selected && (count === 0 || S.selection.length >= maxPick));
  const disabledNote = !opts.canTake
    ? 'You cannot take gems right now.'
    : count === 0
      ? `No ${GEM_LABEL[color]} left in the bank.`
      : 'You have picked the most this turn allows.';
  return `<div class="bank-token ${empty}${selected ? ' selected' : ''}${take2 ? ' take2' : ''}">
    <button type="button" class="bank-pick" data-action="bank-gem" data-color="${color}"
      aria-pressed="${selected}"
      aria-label="${GEM_LABEL[color]}: ${count} in the bank${selected ? ', selected' : ''}"
      ${disabled ? `disabled title="${disabledNote}"` : ''}>
      <span class="coin gem-${color}"><span class="bt-count">${count}</span></span>
      ${selected ? '<span class="pick-order" aria-hidden="true">&#10003;</span>' : ''}
    </button>
    ${showTake2 ? `<button type="button" class="bank-take2${take2 ? ' on' : ''}"
      data-action="take2" data-color="${color}" aria-pressed="${take2}"
      title="Take 2 ${GEM_LABEL[color]}"
      aria-label="Take 2 ${GEM_LABEL[color]}">&times;2</button>` : ''}
  </div>`;
}

/* The inline confirmation strip under the bank (never a dialog). */
function gemTray(g, canTake) {
  if (!canTake) return '';
  const space = Math.max(0, 10 - tokenCount(g.you.tokens));
  const maxPick = Math.min(3, space);
  const n = S.selection.length;
  const take2 = S.take2;
  if (!n && !take2) {
    const hint = space <= 0
      ? 'You are holding 10 gems &mdash; buy or reserve a card instead.'
      : 'Click a gem in the bank to take it. Use <b>&times;2</b> for a pair.';
    return `<p class="bank-hint">${hint}</p>`;
  }
  const picks = take2
    ? `<span class="tray-pick"><span class="bonus-dot gem-${take2}"></span>${GEM_LABEL[take2]} &times;2</span>`
    : S.selection.map((c) =>
        `<span class="tray-pick"><span class="bonus-dot gem-${c}"></span>${GEM_LABEL[c]}</span>`
      ).join('');
  const confirm = take2
    ? `<button class="btn" data-action="confirm-take2" data-color="${take2}">Take 2 ${GEM_LABEL[take2]}</button>`
    : `<button class="btn" data-action="confirm-take3"
        ${n < 1 || n > maxPick ? 'disabled' : ''}>Take ${n} gem${n === 1 ? '' : 's'}</button>`;
  return `<div class="gem-tray">
    <div class="tray-picks">${picks}</div>
    <div class="tray-actions">
      ${confirm}
      <button class="btn ghost" data-action="cancel-gems">Cancel</button>
    </div>
  </div>`;
}
