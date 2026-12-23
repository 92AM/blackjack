# blackjack

A simple game of blackjack that runs in the browser. No build step and no dependencies: plain HTML, CSS and JavaScript.

## Playing

Open `index.html` in a browser (or run `npm start` and visit http://localhost:8080).

* Pick chips to place a bet, then press `Deal`
* `Hit` takes another card, `Stand` ends your turn, `Double` doubles your bet for exactly one more card
* Keyboard: `Enter` deal, `H` hit, `S` stand, `D` double
* Your chips and stats are saved in the browser. If you run out, you can start again

## Rules

* One fresh 52-card deck per round
* Dealer hides one card, hits on 16 or less and stands on all 17s
* Blackjack pays 3:2 (rounded down); a tie is a push and your bet is returned
* Double down is allowed on your first two cards if you have enough chips

## Code layout

* `game.js` - the rules engine. Pure logic, no DOM
* `script.js` - the UI: draws the state and handles clicks and keys
* `style.css` - the table, cards and chips
* `test/game.test.js` - unit tests for the rules

## Tests

Needs Node 18 or newer.

```
npm test
```
