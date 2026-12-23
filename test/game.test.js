const test = require("node:test");
const assert = require("node:assert");
const Game = require("../game.js");

const c = (rank, suit = "spades") => ({ rank, suit });

// Builds a rigged round by stacking the deck: cards are dealt from the front,
// in the order player, dealer, player, dealer, then any extra draws.
function rigged(cards, bet = 10) {
  return Game.createRound(bet, { deck: cards });
}

test("createDeck has 52 unique cards", () => {
  const deck = Game.createDeck();
  assert.strictEqual(deck.length, 52);
  const keys = new Set(deck.map(card => card.rank + card.suit));
  assert.strictEqual(keys.size, 52);
});

test("shuffle keeps every card and does not mutate the input", () => {
  const deck = Game.createDeck();
  const copy = deck.slice();
  const shuffled = Game.shuffle(deck);
  assert.deepStrictEqual(deck, copy);
  assert.strictEqual(shuffled.length, 52);
  assert.strictEqual(new Set(shuffled.map(x => x.rank + x.suit)).size, 52);
});

test("shuffle is a Fisher-Yates driven by the supplied rng", () => {
  const deck = [c("2"), c("3"), c("4")];
  // rng always 0 -> each step swaps with index 0
  const shuffled = Game.shuffle(deck, () => 0);
  assert.deepStrictEqual(shuffled.map(x => x.rank), ["3", "4", "2"]);
});

test("handValue counts face cards as 10 and aces as 1 or 11", () => {
  assert.strictEqual(Game.handValue([c("K"), c("Q")]).total, 20);
  assert.strictEqual(Game.handValue([c("A"), c("6")]).total, 17);
  assert.strictEqual(Game.handValue([c("A"), c("6")]).soft, true);
  assert.strictEqual(Game.handValue([c("A"), c("6"), c("10")]).total, 17);
  assert.strictEqual(Game.handValue([c("A"), c("6"), c("10")]).soft, false);
  assert.strictEqual(Game.handValue([c("A"), c("A"), c("9")]).total, 21);
  assert.strictEqual(Game.handValue([c("K"), c("Q"), c("5")]).total, 25);
});

test("isBlackjack only for a two card 21", () => {
  assert.strictEqual(Game.isBlackjack([c("A"), c("K")]), true);
  assert.strictEqual(Game.isBlackjack([c("7"), c("7"), c("7")]), false);
});

test("dealer hits below 17 and stands on soft 17", () => {
  assert.strictEqual(Game.dealerShouldHit([c("10"), c("6")]), true);
  assert.strictEqual(Game.dealerShouldHit([c("10"), c("7")]), false);
  assert.strictEqual(Game.dealerShouldHit([c("A"), c("6")]), false);
});

test("dealing gives two cards each and leaves the round in play", () => {
  const round = rigged([c("10"), c("9"), c("5"), c("8")]);
  assert.strictEqual(round.player.length, 2);
  assert.strictEqual(round.dealer.length, 2);
  assert.strictEqual(round.phase, "player");
  assert.strictEqual(round.result, null);
});

test("player blackjack pays 3:2 straight away", () => {
  const round = rigged([c("A"), c("9"), c("K"), c("8")], 10);
  assert.strictEqual(round.phase, "done");
  assert.strictEqual(round.result.outcome, "blackjack");
  assert.strictEqual(round.result.payout, 15);
});

test("both blackjack is a push", () => {
  const round = rigged([c("A"), c("A"), c("K"), c("Q")]);
  assert.strictEqual(round.result.outcome, "push");
  assert.strictEqual(round.result.payout, 0);
});

test("dealer blackjack beats a normal player hand", () => {
  const round = rigged([c("10"), c("A"), c("9"), c("K")], 10);
  assert.strictEqual(round.result.outcome, "lose");
  assert.strictEqual(round.result.payout, -10);
});

test("hit does not make the dealer draw", () => {
  const round = rigged([c("2"), c("9"), c("3"), c("8"), c("4")]);
  Game.hit(round);
  assert.strictEqual(round.player.length, 3);
  assert.strictEqual(round.dealer.length, 2);
  assert.strictEqual(round.phase, "player");
});

test("player bust loses the bet and ends the round", () => {
  const round = rigged([c("10"), c("9"), c("6"), c("8"), c("K")], 20);
  Game.hit(round);
  assert.strictEqual(round.phase, "done");
  assert.strictEqual(round.result.outcome, "bust");
  assert.strictEqual(round.result.payout, -20);
});

test("hitting to exactly 21 stands automatically", () => {
  const round = rigged([c("5"), c("10"), c("6"), c("7"), c("10"), c("2")]);
  Game.hit(round); // 5+6+10 = 21, dealer 17 stands
  assert.strictEqual(round.phase, "done");
  assert.strictEqual(round.result.outcome, "win");
});

test("dealer draws to 17 on stand and can bust", () => {
  const round = rigged([c("10"), c("10"), c("8"), c("6"), c("K")], 10);
  Game.stand(round); // dealer 16 -> draws K -> 26
  assert.strictEqual(round.dealer.length, 3);
  assert.strictEqual(round.result.outcome, "dealer-bust");
  assert.strictEqual(round.result.payout, 10);
});

test("dealer stands on 17 and higher total wins", () => {
  const round = rigged([c("10"), c("10"), c("9"), c("7")], 10);
  Game.stand(round); // 19 v 17
  assert.strictEqual(round.dealer.length, 2);
  assert.strictEqual(round.result.outcome, "win");
});

test("equal totals push, lower total loses", () => {
  const push = rigged([c("10"), c("10"), c("8"), c("8")]);
  Game.stand(push);
  assert.strictEqual(push.result.outcome, "push");

  const lose = rigged([c("10"), c("10"), c("7"), c("9")], 10);
  Game.stand(lose);
  assert.strictEqual(lose.result.outcome, "lose");
  assert.strictEqual(lose.result.payout, -10);
});

test("double down doubles the bet, gives one card then stands", () => {
  const round = rigged([c("5"), c("10"), c("6"), c("7"), c("10")], 10);
  assert.strictEqual(Game.canDouble(round, 100), true);
  Game.doubleDown(round); // 5+6+10 = 21
  assert.strictEqual(round.bet, 20);
  assert.strictEqual(round.player.length, 3);
  assert.strictEqual(round.phase, "done");
  assert.strictEqual(round.result.payout, 20);
});

test("cannot double without enough chips or after hitting", () => {
  const round = rigged([c("2"), c("10"), c("3"), c("7"), c("2")], 50);
  assert.strictEqual(Game.canDouble(round, 80), false);
  assert.strictEqual(Game.canDouble(round, 100), true);
  Game.hit(round);
  assert.strictEqual(Game.canDouble(round, 1000), false);
});

test("actions on a finished round are ignored", () => {
  const round = rigged([c("A"), c("9"), c("K"), c("8")]);
  const before = round.player.length;
  Game.hit(round);
  Game.stand(round);
  assert.strictEqual(round.player.length, before);
});
