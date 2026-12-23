// UI layer. All game rules live in game.js; this file only draws state and handles input.

const STORAGE_KEY = "blackjack-save-v1";
const START_CHIPS = 1000;
const DEAL_DELAY_MS = 300; // pause between dealer cards so the draw is visible
const SUIT_SYMBOLS = { hearts: "♥", diamonds: "♦", clubs: "♣", spades: "♠" };

const MESSAGES = {
  blackjack: ["Blackjack! Pays 3:2.", "win"],
  win: ["You win!", "win"],
  "dealer-bust": ["Dealer busts - you win!", "win"],
  lose: ["Dealer wins.", "lose"],
  bust: ["Bust! You went over 21.", "lose"],
  push: ["Push - your bet is returned.", "push"]
};

const $ = id => document.getElementById(id);
const els = {
  bankroll: $("bankroll"),
  message: $("message"),
  dealerHand: $("dealer-hand"),
  playerHand: $("player-hand"),
  dealerScore: $("dealer-score"),
  playerScore: $("player-score"),
  betTag: $("bet-tag"),
  betPanel: $("bet-panel"),
  actionPanel: $("action-panel"),
  betAmount: $("bet-amount"),
  chips: document.querySelectorAll("[data-chip]"),
  clear: $("clear-bet-button"),
  deal: $("deal-button"),
  reset: $("reset-button"),
  hit: $("hit-button"),
  stand: $("stand-button"),
  double: $("double-button"),
  statRounds: $("stat-rounds"),
  statWon: $("stat-won"),
  statLost: $("stat-lost"),
  statPush: $("stat-push"),
  statRate: $("stat-rate")
};

const state = {
  bankroll: START_CHIPS,
  bet: 0,
  lastBet: 0,
  stats: { wins: 0, losses: 0, pushes: 0 },
  round: null,
  busy: false, // true while the dealer's cards are being revealed
  shown: { dealer: 0, player: 0 }
};

/* ---------- persistence ---------- */

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Number.isFinite(saved.bankroll) && saved.bankroll >= 0) {
      state.bankroll = saved.bankroll;
      state.lastBet = saved.lastBet || 0;
      state.stats = Object.assign(state.stats, saved.stats);
    }
  } catch (e) {
    // no saved game, or storage unavailable - start fresh
  }
}

function save() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ bankroll: state.bankroll, lastBet: state.lastBet, stats: state.stats })
    );
  } catch (e) {
    // storage unavailable (e.g. private mode) - game still works, just not saved
  }
}

/* ---------- rendering ---------- */

function cardElement(card, extraClass) {
  const el = document.createElement("div");
  el.className = "card" + (extraClass ? " " + extraClass : "");
  if (card === null) {
    el.classList.add("back");
    el.setAttribute("aria-label", "Face-down card");
    return el;
  }
  const symbol = SUIT_SYMBOLS[card.suit];
  if (card.suit === "hearts" || card.suit === "diamonds") el.classList.add("red");
  el.setAttribute("aria-label", card.rank + " of " + card.suit);

  const corner = document.createElement("div");
  corner.className = "corner";
  const rank = document.createElement("span");
  rank.textContent = card.rank;
  const small = document.createElement("small");
  small.textContent = symbol;
  corner.append(rank, small);

  const pip = document.createElement("div");
  pip.className = "pip";
  pip.textContent = symbol;

  el.append(corner, pip);
  return el;
}

/** Draws one hand. Only cards that weren't on screen before get the deal animation. */
function renderHand(container, cards, alreadyShown, holeHidden, revealHole) {
  container.replaceChildren();
  cards.forEach((card, i) => {
    let el;
    if (holeHidden && i === 1) {
      el = cardElement(null, i >= alreadyShown ? "deal" : "");
    } else {
      const classes = [];
      if (revealHole && i === 1) classes.push("flip");
      else if (i >= alreadyShown) classes.push("deal");
      el = cardElement(card, classes.join(" "));
    }
    if (i >= alreadyShown) {
      el.style.animationDelay = (i - alreadyShown) * DEAL_DELAY_MS + "ms";
    }
    container.appendChild(el);
  });
}

function setScore(el, cards, hidden) {
  if (!cards.length) {
    el.textContent = "";
    el.classList.remove("bust");
    return;
  }
  if (hidden) {
    el.textContent = Game.cardValue(cards[0]) > 1 ? Game.cardValue(cards[0]) : 11;
    el.classList.remove("bust");
    return;
  }
  const { total, soft } = Game.handValue(cards);
  el.textContent = total > 21 ? total + " bust" : soft ? "soft " + total : total;
  el.classList.toggle("bust", total > 21);
}

function setMessage(text, kind) {
  els.message.textContent = text;
  els.message.className = "message" + (kind ? " " + kind : "");
}

function renderStats() {
  const { wins, losses, pushes } = state.stats;
  const played = wins + losses + pushes;
  els.statRounds.textContent = played;
  els.statWon.textContent = wins;
  els.statLost.textContent = losses;
  els.statPush.textContent = pushes;
  els.statRate.textContent = played ? Math.round((wins / played) * 100) + "%" : "\u2013";
}

function renderBankroll(animate) {
  els.bankroll.textContent = state.bankroll;
  if (animate) {
    els.bankroll.classList.remove("bump");
    void els.bankroll.offsetWidth; // restart the CSS animation
    els.bankroll.classList.add("bump");
  }
}

function renderControls() {
  const round = state.round;
  const inPlay = round && round.phase === "player";

  els.betPanel.hidden = inPlay;
  els.actionPanel.hidden = !inPlay;

  const broke = state.bankroll < 10 && !inPlay;
  els.reset.hidden = !broke;
  els.deal.hidden = broke;
  els.clear.hidden = broke;

  els.betAmount.textContent = state.bet;
  els.deal.disabled = state.busy || state.bet <= 0;
  els.clear.disabled = state.busy || state.bet <= 0;
  els.chips.forEach(chip => {
    chip.disabled = state.busy || state.bet + Number(chip.dataset.chip) > state.bankroll;
  });

  els.hit.disabled = state.busy;
  els.stand.disabled = state.busy;
  els.double.disabled = state.busy || !inPlay || !Game.canDouble(round, state.bankroll);

  if (round) {
    els.betTag.hidden = false;
    els.betTag.textContent = "Bet " + round.bet;
  } else {
    els.betTag.hidden = true;
  }
}

function renderTable(revealHole) {
  const round = state.round;
  if (!round) return;
  const holeHidden = round.phase === "player";
  renderHand(els.dealerHand, round.dealer, state.shown.dealer, holeHidden, revealHole);
  renderHand(els.playerHand, round.player, state.shown.player, false, false);
  setScore(els.dealerScore, round.dealer, holeHidden);
  setScore(els.playerScore, round.player, false);
  state.shown.dealer = round.dealer.length;
  state.shown.player = round.player.length;
}

/* ---------- game flow ---------- */

function clampBet() {
  // keep the pending bet affordable and on the table after a round
  state.bet = Math.min(state.bet, Math.floor(state.bankroll / 10) * 10);
}

function startRound() {
  if (state.busy || state.bet <= 0 || state.bet > state.bankroll) return;
  state.lastBet = state.bet;
  state.round = Game.createRound(state.bet);
  state.shown = { dealer: 0, player: 0 };
  setMessage("Hit, stand or double?");
  els.dealerHand.replaceChildren();
  els.playerHand.replaceChildren();
  renderTable(false);
  afterAction();
}

/** After every player action: finish the round if it's over, otherwise just redraw. */
function afterAction() {
  const round = state.round;
  if (round.phase === "player") {
    renderControls();
    return;
  }
  finishRound();
}

function finishRound() {
  const round = state.round;
  const dealerWasShown = state.shown.dealer;
  const newDealerCards = round.dealer.length - dealerWasShown;

  state.busy = true;
  renderTable(true);
  renderControls();

  // wait for the dealer's cards to finish animating before announcing the result
  const wait = (Math.max(newDealerCards, 0) + 1) * DEAL_DELAY_MS + 200;
  setTimeout(() => {
    const { outcome, payout } = round.result;
    state.bankroll += payout;
    if (payout > 0) state.stats.wins++;
    else if (payout < 0) state.stats.losses++;
    else state.stats.pushes++;

    const [text, kind] = MESSAGES[outcome];
    const amount = payout > 0 ? " +" + payout : payout < 0 ? " -" + -payout : "";
    setMessage(text + amount, kind);

    state.busy = false;
    state.bet = state.lastBet;
    clampBet();
    save();
    renderBankroll(payout !== 0);
    renderStats();
    renderControls();
  }, wait);
}

function addChip(amount) {
  if (state.busy || (state.round && state.round.phase === "player")) return;
  if (state.bet + amount > state.bankroll) return;
  state.bet += amount;
  renderControls();
}

function resetGame() {
  state.bankroll = START_CHIPS;
  state.bet = 0;
  state.lastBet = 0;
  state.stats = { wins: 0, losses: 0, pushes: 0 };
  state.round = null;
  els.dealerHand.replaceChildren();
  els.playerHand.replaceChildren();
  els.dealerScore.textContent = "";
  els.playerScore.textContent = "";
  setMessage("Fresh start - place your bet.");
  save();
  renderBankroll(false);
  renderStats();
  renderControls();
}

/* ---------- events ---------- */

els.chips.forEach(chip => chip.addEventListener("click", () => addChip(Number(chip.dataset.chip))));
els.clear.addEventListener("click", () => {
  state.bet = 0;
  renderControls();
});
els.deal.addEventListener("click", startRound);
els.reset.addEventListener("click", resetGame);

els.hit.addEventListener("click", () => {
  if (state.busy || !state.round || state.round.phase !== "player") return;
  Game.hit(state.round);
  renderTable(false);
  afterAction();
});

els.stand.addEventListener("click", () => {
  if (state.busy || !state.round || state.round.phase !== "player") return;
  Game.stand(state.round);
  afterAction();
});

els.double.addEventListener("click", () => {
  const round = state.round;
  if (state.busy || !round || !Game.canDouble(round, state.bankroll)) return;
  Game.doubleDown(round);
  renderTable(false);
  afterAction();
});

document.addEventListener("keydown", event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const inPlay = state.round && state.round.phase === "player";
  const key = event.key.toLowerCase();
  if (inPlay) {
    if (key === "h") els.hit.click();
    else if (key === "s") els.stand.click();
    else if (key === "d") els.double.click();
  } else if (key === "enter" && document.activeElement.tagName !== "BUTTON") {
    els.deal.click();
  }
});

/* ---------- start-up ---------- */

load();
state.bet = Math.min(state.lastBet, state.bankroll);
clampBet();
renderBankroll(false);
renderStats();
renderControls();
if (state.bankroll < 10) setMessage("You're out of chips.", "lose");
