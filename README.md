# Teen Patti Guru

A pixel-art Teen Patti coach. Enter your three cards (or say you're playing blind) and describe the table. The Guru runs a **Monte Carlo simulation** of the rest of the hand and tells you the best move (pack, chaal, raise, show or side show) and how much to bet.

## Features

- **Coach mode**
  - Pick your hand from a card grid, or play blind. In blind mode the Guru also weighs *look at your cards* against *chaal blind*.
  - Set the boot, current stake, pot, your stack, how many opponents are seen or blind, and the table style (loose / normal / tight).
  - For every legal move you get its expected value (EV) in chips and its win rate, plus hand percentile, equity against random hands and against likely holdings, and the pot odds you need.
  - Bet-sizing guidance: cost of each move as a share of your stack, raise vs call value, and short-stack warnings.
- **Quiz mode**
  - *Best Move*: random table situations, graded against the simulator. A move within the noise of the best one still counts.
  - *Which Hand Wins?*: showdown duels, often within the same category.
  - *Name the Hand*: learn the six ranks and how often each is dealt.
  - Score, streak, accuracy and best streak (the best streak is saved in your browser).
- **Imagined-card variants**: a game switch under the tabs covers all modes.
  - *2 cards + imagine*: each player holds two cards and imagines the best third card.
  - *1 card + middle*: each player holds one card, shares a face-up middle card, and imagines the best third card.
  - The coach shows your imagined card. Percentiles and opponent ranges are recomputed for the variant (exactly, per middle card). Every quiz mode works in these variants too.
- **Rules**: hand rankings with exact odds, betting terms, and how the model works.

## How the simulation works

`js/engine.js` holds the whole model:

1. **Hand evaluation**: Trail > Pure Sequence > Sequence > Color > Pair > High Card. A-K-Q is the top run and A-2-3 is second.
2. **Percentiles**: all 22,100 three-card hands are ranked, so every hand gets a strength from 0 to 1.
3. **Opponent ranges**: blind opponents can hold anything. Seen opponents who are still calling are dealt from the top of the range they'd keep playing at this stake. That range narrows at tight tables and at higher stakes.
4. **Playout**: for each candidate move the rest of the hand is played out thousands of times. Opponents look at their cards, fold weak hands as the stake rises, raise strong ones, bluff now and then, and ask for shows. After your move you keep playing sensibly: you continue only while your estimated equity beats the pot odds. The pot limit forces a show.
5. **EV**: the average chips won or lost from now on. Chips already in the pot are sunk. The move with the highest EV is recommended, and close calls are flagged.

The simulation runs in a Web Worker (`js/worker.js`) so the page stays responsive. 20k simulations take about 0.1 s per move.

## Run locally

Plain static files with no build step. Serve the folder over HTTP so the Web Worker can load:

```bash
npm start            # npx http-server on http://localhost:8080
# or
python3 -m http.server 8080
```

If you open `index.html` directly from disk, the simulation falls back to the main thread.

## Tests

```bash
npm test
```

The tests cover hand ordering, sequence edge cases, exact category counts (52 / 48 / 720 / 1096 / 3744 / 16440) and sanity checks on the Monte Carlo decisions.

## Deploy

To publish with GitHub Pages: open **Settings → Pages**, choose *Deploy from a branch*, then pick your branch and the `/ (root)` folder.

## Art

The original pixel sprites (the Guru, the Rani and the villagers) and the procedurally drawn desert-palace backdrop are in `js/sprites.js`.
