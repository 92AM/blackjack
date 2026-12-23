/**
 * Blackjack rules engine.
 *
 * Pure game logic with no DOM access, so it can be unit tested in Node
 * (`npm test`) and reused by the browser UI in script.js.
 *
 * House rules: one fresh 52-card deck per round, dealer stands on all 17s
 * (including soft 17), blackjack pays 3:2, double down on any first two cards.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Game = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  const SUITS = ["hearts", "diamonds", "clubs", "spades"];
  const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

  /** @returns {{rank: string, suit: string}[]} an ordered 52-card deck */
  function createDeck() {
    const deck = [];
    SUITS.forEach(suit => RANKS.forEach(rank => deck.push({ rank, suit })));
    return deck;
  }

  /**
   * Fisher-Yates shuffle. Returns a new array, the input is not changed.
   * @param {Array} cards
   * @param {() => number} rng returns a number in [0, 1), defaults to Math.random
   */
  function shuffle(cards, rng = Math.random) {
    const deck = cards.slice();
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  function cardValue(card) {
    if (card.rank === "A") return 1;
    if (["J", "Q", "K"].includes(card.rank)) return 10;
    return Number(card.rank);
  }

  /**
   * Best total for a hand. One ace counts as 11 when that doesn't bust.
   * @returns {{total: number, soft: boolean}} soft = an ace is counted as 11
   */
  function handValue(cards) {
    let total = cards.reduce((sum, card) => sum + cardValue(card), 0);
    const hasAce = cards.some(card => card.rank === "A");
    if (hasAce && total + 10 <= 21) {
      return { total: total + 10, soft: true };
    }
    return { total, soft: false };
  }

  function isBlackjack(cards) {
    return cards.length === 2 && handValue(cards).total === 21;
  }

  function isBust(cards) {
    return handValue(cards).total > 21;
  }

  /** Dealer hits on 16 or less and stands on every 17 (soft included). */
  function dealerShouldHit(cards) {
    return handValue(cards).total < 17;
  }

  /**
   * Deals a new round. Deal order: player, dealer, player, dealer.
   * If either side has blackjack the round is settled immediately.
   *
   * @param {number} bet
   * @param {{deck?: Array, rng?: () => number}} [options] `deck` lets tests stack the cards
   */
  function createRound(bet, options = {}) {
    const deck = options.deck ? options.deck.slice() : shuffle(createDeck(), options.rng);
    const round = {
      deck,
      bet,
      player: [],
      dealer: [],
      phase: "player", // "player" | "done"
      doubled: false,
      result: null
    };
    round.player.push(deck.shift());
    round.dealer.push(deck.shift());
    round.player.push(deck.shift());
    round.dealer.push(deck.shift());

    if (isBlackjack(round.player) || isBlackjack(round.dealer)) {
      finish(round);
    }
    return round;
  }

  function hit(round) {
    if (round.phase !== "player") return round;
    round.player.push(round.deck.shift());
    const { total } = handValue(round.player);
    if (total > 21) {
      finish(round);
    } else if (total === 21) {
      stand(round);
    }
    return round;
  }

  function stand(round) {
    if (round.phase !== "player") return round;
    while (dealerShouldHit(round.dealer)) {
      round.dealer.push(round.deck.shift());
    }
    finish(round);
    return round;
  }

  /** Double down is only allowed on the first two cards, with enough chips for the extra bet. */
  function canDouble(round, bankroll) {
    return round.phase === "player" && round.player.length === 2 && bankroll >= round.bet * 2;
  }

  function doubleDown(round) {
    round.bet *= 2;
    round.doubled = true;
    round.player.push(round.deck.shift());
    if (isBust(round.player)) {
      finish(round);
    } else {
      stand(round);
    }
    return round;
  }

  /** Works out the outcome and the net chip change. Blackjack pays 3:2, rounded down. */
  function finish(round) {
    const player = handValue(round.player).total;
    const dealer = handValue(round.dealer).total;
    const bet = round.bet;
    let outcome;
    let payout;

    if (isBlackjack(round.player) && isBlackjack(round.dealer)) {
      [outcome, payout] = ["push", 0];
    } else if (isBlackjack(round.player)) {
      [outcome, payout] = ["blackjack", Math.floor(bet * 1.5)];
    } else if (isBlackjack(round.dealer)) {
      [outcome, payout] = ["lose", -bet];
    } else if (player > 21) {
      [outcome, payout] = ["bust", -bet];
    } else if (dealer > 21) {
      [outcome, payout] = ["dealer-bust", bet];
    } else if (player > dealer) {
      [outcome, payout] = ["win", bet];
    } else if (player < dealer) {
      [outcome, payout] = ["lose", -bet];
    } else {
      [outcome, payout] = ["push", 0];
    }

    round.phase = "done";
    round.result = { outcome, payout };
    return round;
  }

  return {
    SUITS,
    RANKS,
    createDeck,
    shuffle,
    cardValue,
    handValue,
    isBlackjack,
    isBust,
    dealerShouldHit,
    createRound,
    hit,
    stand,
    canDouble,
    doubleDown
  };
});
