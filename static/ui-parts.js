'use strict';

/* ---------------------------------------------------------------- pieces */
function gemIcon(color) {
  const paths = {
    diamond: '<path d="M12 3l7 6-7 12L5 9l7-6z"/><path d="M5 9h14M12 3v18"/>',
    sapphire: '<path d="M3 15c3-3 6-3 9 0s6 3 9 0"/><path d="M3 19c3-3 6-3 9 0s6 3 9 0"/>',
    emerald: '<path d="M12 21c-5-3-7-7-7-11a7 7 0 0 1 14 0c0 4-2 8-7 11z"/><path d="M12 21V8"/>',
    ruby: '<path d="M12 3c3 4 5 6 5 9a5 5 0 0 1-10 0c0-3 2-5 5-9z"/>',
    onyx: '<path d="M6 21V9l6-6 6 6v12"/><path d="M10 21v-6h4v6"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true">${paths[color] || ''}</svg>`;
}

function cardHTML(card, opts = {}) {
  if (!card) return '<div class="card empty" aria-hidden="true"></div>';
  const cost = GEMS.filter((c) => card.cost[c] > 0)
    .map((c) => `<span class="cost gem-${c}">${card.cost[c]}</span>`)
    .join('');
  const cls = ['card', `tier-${card.tier}`, `tint-${card.bonus}`, opts.mini ? 'mini' : ''].join(' ');
  const me = S.data && S.data.game && S.data.game.you;
  const buyable = me && (opts.source === 'board' || opts.source === 'reserved');
  // Disabled cards cannot receive pointer events, so they fall back to a native tooltip.
  const title = buyable && opts.disabled ? cardShortfallText(card, me) : '';
  return `<button class="${cls}" data-action="open-card" data-card="${card.id}"
    data-source="${opts.source || 'board'}" ${opts.disabled ? 'disabled' : ''}
    ${title ? `title="${esc(title)}"` : ''}
    aria-label="${GEM_LABEL[card.bonus]} card, ${card.points} prestige">
    <span class="card-top">
      <span class="card-icon" aria-hidden="true">${gemIcon(card.bonus)}</span>
      <span class="card-tier">${roman(card.tier)}</span>
    </span>
    <span class="card-middle">
      <span class="card-points">${card.points || ''}</span>
      <span class="card-bonus gem-${card.bonus}" aria-hidden="true"></span>
    </span>
    <span class="card-bottom">
      <span class="card-cost">${cost}</span>
      <span class="card-no">${String(card.id + 1).padStart(2, '0')}</span>
    </span>
  </button>`;
}

/* What a card still needs after bonuses, gems, and gold. */
function cardShortfall(card, me) {
  const missing = GEMS.map((color) => ({
    color,
    count: Math.max(0, card.cost[color] - me.bonuses[color] - me.tokens[color]),
  })).filter((m) => m.count > 0);
  const needed = missing.reduce((sum, m) => sum + m.count, 0);
  const covered = Math.min(needed, me.tokens.gold);
  return { missing, needed, covered, short: needed - covered };
}

function shortText(short) {
  return `Short ${short} gem${short === 1 ? '' : 's'} to buy`;
}

function cardTipHTML(card, me) {
  const { missing, needed, covered, short } = cardShortfall(card, me);
  if (needed === 0) {
    return '<p class="tip-line tip-ok">You can afford this card.</p>';
  }
  if (short === 0) {
    return `<p class="tip-line tip-ok">Affordable with ${covered} gold.</p>`;
  }
  const items = missing.map(({ color, count }) =>
    `<span class="tip-gem gem-${color}">${count}</span>`
  ).join('');
  const note = covered > 0
    ? `<p class="tip-note">Gold covers ${covered} of ${needed}.</p>`
    : '';
  return `<p class="tip-head">${shortText(short)}</p>
    <div class="tip-row">${items}</div>${note}`;
}

function cardShortfallText(card, me) {
  const { needed, covered, short } = cardShortfall(card, me);
  if (needed === 0) return 'You can afford this card.';
  if (short === 0) return `Affordable with ${covered} gold.`;
  const note = covered > 0 ? ` Gold covers ${covered} of ${needed}.` : '';
  return `${shortText(short)}.${note}`;
}

function nobleHTML(n) {
  const req = GEMS.filter((c) => n.requirement[c] > 0)
    .map((c) => `<span class="req gem-${c}">${n.requirement[c]}</span>`)
    .join('');
  return `<div class="noble" title="${esc(n.name)}">
    <span class="noble-pts">3</span>
    <span class="noble-portrait" aria-hidden="true">
      ${esc(n.name.split(' ').slice(-2).map(word => word[0]).join(''))}
    </span>
    <span class="noble-name">${esc(n.name)}</span>
    <span class="noble-req">${req}</span>
  </div>`;
}

function playerChip(p, g, d) {
  const active = g.players[g.turn] && g.players[g.turn].id === p.id;
  const pub = d.players.find((x) => x.id === p.id);
  const gemColors = GEMS.concat('gold');
  const gems = gemColors.map((c) => gemDot(c, p.tokens[c], `${GEM_LABEL[c]} gems`)).join('');
  const bonuses = GEMS.map((c) => gemDot(c, p.bonuses[c], `${GEM_LABEL[c]} bonus`)).join('');
  const power = GEMS.map((c) =>
    gemDot(c, p.tokens[c] + p.bonuses[c], `${GEM_LABEL[c]} buying power`)
  ).join('');
  const gemsLabel = gemColors
    .map((c) => `${GEM_LABEL[c]} ${p.tokens[c]}`).join(', ');
  const bonusesLabel = GEMS
    .map((c) => `${GEM_LABEL[c]} ${p.bonuses[c]}`).join(', ');
  const powerLabel = GEMS
    .map((c) => `${GEM_LABEL[c]} ${p.tokens[c] + p.bonuses[c]}`).join(', ');
  const cards = p.cards && p.cards.length
    ? `<div class="pc-cards">${p.cards
        .slice()
        .sort((a, b) => (a.tier - b.tier) || GEMS.indexOf(a.bonus) - GEMS.indexOf(b.bonus))
        .map(pcCardHTML)
        .join('')}</div>`
    : '<span class="empty-note">No cards yet</span>';
  return `<div class="player-chip ${active ? 'active' : ''}">
    <div class="pc-head">
      <span class="pc-name">${esc(p.name)}</span>
      ${pub && pub.isHost ? `<span class="pc-host" title="Host">${icon('crown')}</span>` : ''}
      <span class="pc-points">${p.points}<span class="pts-label">pts</span></span>
    </div>
    <div class="pc-inv-row">
      <span class="pc-inv-key">Gems</span>
      <span class="pc-dots" role="img" aria-label="Gems: ${gemsLabel}">${gems}</span>
    </div>
    <div class="pc-inv-row">
      <span class="pc-inv-key">Bonus</span>
      <span class="pc-dots" role="img" aria-label="Bonuses: ${bonusesLabel}">${bonuses}</span>
    </div>
    ${S.powerOn ? `<div class="pc-inv-row pc-inv-power">
      <span class="pc-inv-key">Power</span>
      <span class="pc-dots" role="img" aria-label="Buying power: ${powerLabel}">${power}</span>
    </div>` : ''}
    <div class="pc-stats">
      <span>Reserved ${p.reservedCount}/1</span>
      <span>Nobles ${p.nobles.length}</span>
    </div>
    ${cards}
  </div>`;
}

function gemDot(color, count, label) {
  return `<span class="pc-dot gem-${color} ${count ? '' : 'zero'}" title="${label}: ${count}">${count}</span>`;
}

function pcCardHTML(card) {
  const cost = Object.entries(card.cost)
    .filter(([, n]) => n > 0)
    .map(([c, n]) => `${n} ${GEM_LABEL[c]}`)
    .join(', ');
  const label = `Tier ${card.tier} ${GEM_LABEL[card.bonus]} card, ${card.points} pts`
    + (cost ? `, cost ${cost}` : '');
  return `<span class="pc-card tier-${card.tier}" title="${esc(label)}"
    aria-label="${esc(label)}">
    <span class="pc-card-pts">${card.points || ''}</span>
    <span class="pc-card-dot gem-${card.bonus}"></span>
  </span>`;
}

function mePanel(g, myTurn, pendingMe) {
  const me = g.you;
  const mePlayer = g.players.find((p) => p.isYou);
  const tokens = GEMS.map((c) => tokenPill(c, me.tokens[c])).join('')
    + tokenPill('gold', me.tokens.gold);
  const bonuses = GEMS.map((c) => bonusPill(c, me.bonuses[c])).join('');
  const buyingPower = GEMS.map((c) => buyingPowerPill(c, me.tokens[c] + me.bonuses[c])).join('');
  const reserved = me.reserved.length
    ? me.reserved.map((c) => cardHTML(c, {
        source: 'reserved', mini: true, disabled: !myTurn || pendingMe,
      })).join('')
    : '<span class="empty-note">None</span>';
  const cardRows = me.cards.length
    ? GEMS.map((color) => {
        const group = me.cards
          .filter((c) => c.bonus === color)
          .sort((a, b) => (a.tier - b.tier) || (a.points - b.points));
        if (!group.length) return '';
        const pts = group.reduce((sum, c) => sum + c.points, 0);
        return `<div class="card-row">
          <div class="card-row-label">
            <span class="card-row-dot gem-${color}"></span>
            <span class="card-row-count">${group.length}</span>
            <span class="card-row-pts">${pts} pts</span>
          </div>
          <div class="card-row-cards">
            ${group.map((c) => cardHTML(c, { source: 'owned', mini: true, disabled: true })).join('')}
          </div>
        </div>`;
      }).join('')
    : '<span class="empty-note">None yet</span>';

  const passButton = myTurn && !pendingMe && me.canPass
    ? '<button class="btn ghost" data-action="pass">Pass</button>'
    : '';
  const skipButton = myTurn && !g.finished && !pendingMe && !me.canPass
    ? '<button class="btn ghost" data-action="skip">Skip turn</button>'
    : '';
  const actions = (passButton || skipButton)
    ? `<div class="me-actions">${passButton}${skipButton}</div>`
    : '';

  return `<div class="me-panel paper">
    <div class="me-head">
      <span class="me-name">${esc(mePlayer.name)}</span>
      <span class="me-points">${me.points}<span class="pts-label">pts</span></span>
    </div>
    <div class="me-section">
      <h3>Gems <span class="count">${tokenCount(me.tokens)}/10</span></h3>
      <div class="bonus-row">${tokens}</div>
    </div>
    <div class="me-section">
      <h3>Bonuses</h3>
      <div class="bonus-row">${bonuses}</div>
    </div>
    ${S.powerOn ? `<div class="me-section" title="Gems plus permanent card bonuses. Gold can substitute for any color.">
      <h3>Power</h3>
      <div class="bonus-row">${buyingPower}</div>
    </div>` : ''}
    ${actions}
    <div class="me-section me-block">
      <h3>Reserved <span class="count">${me.reserved.length}/1</span></h3>
      <div class="mini-cards">${reserved}</div>
    </div>
    <div class="me-section me-block">
      <h3>Your cards <span class="count">${me.cards.length}</span></h3>
      <div class="card-rows">${cardRows}</div>
    </div>
  </div>`;
}

function logPanel(g) {
  const items = [...g.log].reverse().map((line) => `<li>${esc(line)}</li>`).join('');
  return `<div class="log-panel paper">
    <h3>Daybook</h3>
    <ul class="log-list">${items || '<li>No moves yet.</li>'}</ul>
  </div>`;
}

function tokenCount(tokens) {
  return Object.values(tokens).reduce((a, b) => a + b, 0);
}

function tokenPill(color, count) {
  return `<span class="count-dot gem-${color}">${count}</span>`;
}

function bonusPill(color, count) {
  return `<span class="count-dot gem-${color}">${count}</span>`;
}

function buyingPowerPill(color, total) {
  return `<span class="count-dot power-dot gem-${color}" title="Gems + bonuses">${total}</span>`;
}

/* -------------------------------------------------------------- game over */
function gameOverHTML(g) {
  const rows = (g.scores || []).map((s) => {
    const win = g.winner && g.winner.ids.includes(s.id);
    return `<tr class="${win ? 'win' : ''}">
      <td>${esc(s.name)}</td>
      <td class="num">${s.points}</td>
      <td class="num">${s.cards}</td>
      <td class="num">${s.nobles}</td>
    </tr>`;
  }).join('');
  const names = g.winner ? g.winner.names.join(' & ') : '';
  return `<div class="overlay">
    <div class="overlay-card paper">
      ${sealHTML('S')}
      <p class="eyebrow">The ledger is closed</p>
      <h2>Game over</h2>
      <div class="winner">${esc(names)} wins</div>
      <table class="score-table">
        <thead><tr>
          <th>Player</th><th class="num">Pts</th><th class="num">Cards</th><th class="num">Nobles</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="modal-actions">
        ${S.data.you.isHost ? '<button class="btn" data-action="play-again">Play again</button>' : ''}
        ${S.data.you.isHost ? '<button class="btn ghost" data-action="open-lobby">Back to lobby</button>' : ''}
      </div>
    </div>
  </div>`;
}

/* ----------------------------------------------------------------- modals */
function modalHTML() {
  const m = S.modal;
  if (!m) return '';
  if (m.type === 'noble') return nobleModal(m);
  if (m.type === 'card') return cardModal(m);
  if (m.type === 'reserve-blind') return reserveBlindModal(m);
  if (m.type === 'stop-server') return stopServerModal();
  if (m.type === 'resume-checkpoint') return resumeCheckpointModal();
  if (m.type === 'discard-checkpoint') return discardCheckpointModal();
  return '';
}

function nobleModal(m) {
  const options = m.options.map((n) => `
    <div class="gem-choice">
      <div class="noble-choice">${nobleHTML(n)}</div>
      <button class="gc-btn on" data-action="choose-noble" data-noble="${n.id}">Choose</button>
    </div>`).join('');
  return `<div class="modal-backdrop">
    <div class="modal paper" data-stop="1">
      <h2>Choose a noble</h2>
      <p class="modal-sub">You qualify for more than one. Pick one visitor.</p>
      <div class="gem-grid">${options}</div>
    </div>
  </div>`;
}

function cardModal(m) {
  const g = S.data.game;
  const card = m.card;
  const me = g.you;
  const myTurn = g.players[g.turn] && g.players[g.turn].isYou;
  const affordable = canAfford(card, me);
  const canReserve = m.source === 'board' && me.reserved.length < 1;
  const willTakeGold = g.bank.gold > 0 && tokenCount(me.tokens) < 10;
  const bounds = goldBounds(card, me);
  const goldChoice = clampGold(m.gold, bounds);
  const pay = paymentPreview(card, me, goldChoice);
  const payPills = GEMS.filter((c) => pay.tokens[c] > 0)
    .map((c) => `<span class="cost gem-${c}">${pay.tokens[c]}</span>`)
    .join('');
  const goldPill = pay.gold > 0
    ? `<span class="cost gem-gold">${pay.gold}</span>`
    : '';
  let goldNote = '';
  if (bounds.max < bounds.min) {
    goldNote = `<p class="pay-note">You need ${bounds.min - me.tokens.gold} more gold.</p>`;
  } else if (goldChoice > bounds.min) {
    goldNote = `<p class="pay-note">Extra gold keeps ${goldChoice - bounds.min} of your gems.</p>`;
  } else if (goldChoice > 0) {
    goldNote = '<p class="pay-note">Gold covers the shortfall.</p>';
  }
  const goldPicker = bounds.max > bounds.min
    ? `<div class="gold-picker">
        <span class="gold-picker-label">Gold to spend</span>
        <button class="gold-step" data-action="gold-minus"
          ${!myTurn || goldChoice <= bounds.min ? 'disabled' : ''}
          aria-label="Spend one less gold">&minus;</button>
        <span class="gold-picker-value">${goldChoice}</span>
        <button class="gold-step" data-action="gold-plus"
          ${!myTurn || goldChoice >= bounds.max ? 'disabled' : ''}
          aria-label="Spend one more gold">+</button>
      </div>`
    : '';

  return `<div class="modal-backdrop" data-action="close-modal">
    <div class="modal paper" data-stop="1">
      <div class="modal-head">
        <h2>Card</h2>
        <button class="icon-btn" data-action="close-modal" aria-label="Close">${icon('close')}</button>
      </div>
      <p class="modal-sub">Tier ${roman(card.tier)} &middot; ${card.points} prestige</p>
      <div class="modal-card-wrap">${cardHTML(card, { disabled: true })}</div>
      <div class="pay-preview">
        <h3>You pay</h3>
        <div class="pay-row">
          ${payPills}${goldPill}
          ${pay.total === 0 ? '<span class="empty-note">Nothing — your bonuses cover it.</span>' : ''}
        </div>
        ${goldNote}
        ${goldPicker}
      </div>
      <div class="modal-actions">
        <button class="btn" data-action="buy" data-card="${card.id}" data-gold="${goldChoice}"
          ${!myTurn || !affordable ? 'disabled' : ''}>Buy</button>
        ${m.source === 'board'
          ? `<button class="btn ghost" data-action="reserve" data-card="${card.id}"
              ${!myTurn || !canReserve ? 'disabled' : ''}>Reserve <span class="mini-coin gem-gold${willTakeGold ? '' : ' off'}">+${willTakeGold ? 1 : 0}</span></button>`
          : ''}
        <button class="btn ghost" data-action="close-modal">Cancel</button>
      </div>
      ${!affordable ? '<p class="hint">You do not have enough gems for this card yet.</p>' : ''}
    </div>
  </div>`;
}

/* How much gold a purchase may use: at least the shortfall, at most the card cost. */
function goldBounds(card, me) {
  let min = 0;
  let total = 0;
  for (const c of GEMS) {
    const need = Math.max(0, card.cost[c] - me.bonuses[c]);
    min += Math.max(0, need - me.tokens[c]);
    total += need;
  }
  return { min, max: Math.min(total, me.tokens.gold) };
}

function clampGold(gold, bounds) {
  if (gold == null) return bounds.min;
  return Math.max(bounds.min, Math.min(bounds.max, gold));
}

function paymentPreview(card, me, gold) {
  const bounds = goldBounds(card, me);
  const spend = clampGold(gold, bounds);
  const tokens = {};
  for (const c of GEMS) {
    const need = Math.max(0, card.cost[c] - me.bonuses[c]);
    tokens[c] = Math.min(need, me.tokens[c]);
  }
  let extra = spend - bounds.min;
  const order = [...GEMS].sort((a, b) =>
    (tokens[b] - tokens[a]) || (GEMS.indexOf(a) - GEMS.indexOf(b)));
  for (const c of order) {
    if (extra <= 0) break;
    const take = Math.min(extra, tokens[c]);
    tokens[c] -= take;
    extra -= take;
  }
  const gems = Object.values(tokens).reduce((a, b) => a + b, 0);
  return { tokens, gold: spend, total: gems + spend, min: bounds.min, max: bounds.max };
}

function reserveBlindModal(m) {
  const g = S.data.game;
  const deck = g.decks[String(m.tier)] || 0;
  const willTakeGold = g.bank.gold > 0 && tokenCount(g.you.tokens) < 10;
  const goldLine = willTakeGold
    ? 'You also take 1 gold.'
    : 'No gold can be taken right now.';
  return `<div class="modal-backdrop" data-action="close-modal">
    <div class="modal paper" data-stop="1">
      <div class="modal-head">
        <h2>Reserve blind?</h2>
        <button class="icon-btn" data-action="close-modal" aria-label="Close">${icon('close')}</button>
      </div>
      <p class="modal-sub">Take the top card of the Tier ${roman(m.tier)} deck without seeing it. ${goldLine}</p>
      <p class="hint">${deck} card${deck === 1 ? '' : 's'} left in this deck.</p>
      <div class="modal-actions">
        <button class="btn" data-action="confirm-reserve-blind" data-tier="${m.tier}">Reserve blind</button>
        <button class="btn ghost" data-action="close-modal">Cancel</button>
      </div>
    </div>
  </div>`;
}

function stopServerModal() {
  return `<div class="modal-backdrop" data-action="close-modal">
    <div class="modal paper" data-stop="1">
      <div class="modal-head">
        <h2>Stop the server?</h2>
        <button class="icon-btn" data-action="close-modal" aria-label="Close">${icon('close')}</button>
      </div>
      <p class="modal-sub">Everyone will be disconnected and the current game will end. You'll need to run start.bat again to restart.</p>
      <div class="modal-actions">
        <button class="btn" data-action="confirm-stop-server">Stop server</button>
        <button class="btn ghost" data-action="close-modal">Cancel</button>
      </div>
    </div>
  </div>`;
}

function resumeCheckpointModal() {
  const cp = S.data && S.data.checkpoint;
  return `<div class="modal-backdrop" data-action="close-modal">
    <div class="modal paper" data-stop="1">
      <div class="modal-head">
        <h2>Resume saved game?</h2>
        <button class="icon-btn" data-action="close-modal" aria-label="Close">${icon('close')}</button>
      </div>
      <p class="modal-sub">This restores ${esc(cp ? checkpointLabel(cp) : 'the saved game')} and returns everyone to their saved seat and turn.</p>
      <div class="modal-actions">
        <button class="btn" data-action="confirm-resume-checkpoint">Resume game</button>
        <button class="btn ghost" data-action="close-modal">Cancel</button>
      </div>
    </div>
  </div>`;
}

function discardCheckpointModal() {
  return `<div class="modal-backdrop" data-action="close-modal">
    <div class="modal paper" data-stop="1">
      <div class="modal-head">
        <h2>Start fresh?</h2>
        <button class="icon-btn" data-action="close-modal" aria-label="Close">${icon('close')}</button>
      </div>
      <p class="modal-sub">The saved game will be deleted and everyone returns to the lobby. Your seats stay put.</p>
      <div class="modal-actions">
        <button class="btn" data-action="confirm-discard-checkpoint">Start fresh</button>
        <button class="btn ghost" data-action="close-modal">Cancel</button>
      </div>
    </div>
  </div>`;
}

function canAfford(card, me) {
  let gold = me.tokens.gold;
  for (const c of GEMS) {
    const need = Math.max(0, card.cost[c] - me.bonuses[c]);
    if (me.tokens[c] < need) gold -= need - me.tokens[c];
  }
  return gold >= 0;
}
