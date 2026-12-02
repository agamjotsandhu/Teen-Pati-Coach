/*
 * Teen Patti engine: card model, hand evaluation, hand-strength percentiles
 * and a Monte Carlo simulator that plays the rest of the hand out to estimate
 * the expected value (EV) of every legal action.
 *
 * Works in the browser (window.TP), inside a Web Worker (importScripts) and in
 * Node (module.exports) so the same code is unit-tested and shipped.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- cards
  // Card id 0..51: rank = (id >> 2) + 2  (2..14, 14 = Ace), suit = id & 3
  const SUITS = ['♠', '♥', '♦', '♣'];
  const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'];
  const RANK_LABELS = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

  const rankOf = (id) => (id >> 2) + 2;
  const suitOf = (id) => id & 3;
  const cardId = (rank, suit) => ((rank - 2) << 2) | suit;
  const rankLabel = (r) => RANK_LABELS[r] || String(r);
  const cardLabel = (id) => rankLabel(rankOf(id)) + SUITS[suitOf(id)];

  /** Parse "A♠", "As", "10h", "Td" ... into a card id. */
  function parseCard(str) {
    const s = String(str).trim();
    const m = s.match(/^(10|[2-9TJQKA])\s*([♠♥♦♣shdcSHDC])$/i);
    if (!m) throw new Error('Bad card: ' + str);
    const rk = m[1].toUpperCase();
    const rank = rk === 'A' ? 14 : rk === 'K' ? 13 : rk === 'Q' ? 12 : rk === 'J' ? 11 : rk === 'T' ? 10 : parseInt(rk, 10);
    const sc = m[2].toLowerCase();
    const suit = '♠s'.includes(sc) ? 0 : '♥h'.includes(sc) ? 1 : '♦d'.includes(sc) ? 2 : 3;
    return cardId(rank, suit);
  }

  // ----------------------------------------------------------- evaluation
  const CATEGORY = { HIGH: 1, PAIR: 2, COLOR: 3, SEQUENCE: 4, PURE_SEQUENCE: 5, TRAIL: 6 };
  const CATEGORY_NAMES = {
    1: 'High Card',
    2: 'Pair',
    3: 'Color (Flush)',
    4: 'Sequence (Run)',
    5: 'Pure Sequence',
    6: 'Trail (Trio)',
  };

  /**
   * Score a 3-card hand. Higher score wins; equal score is a tie.
   * Order: Trail > Pure Sequence > Sequence > Color > Pair > High Card.
   * Sequences: A-K-Q is the highest, A-2-3 second highest, then K-Q-J ... 4-3-2.
   */
  function evaluate(a, b, c) {
    let r0 = (a >> 2) + 2, r1 = (b >> 2) + 2, r2 = (c >> 2) + 2;
    let t;
    if (r0 < r1) { t = r0; r0 = r1; r1 = t; }
    if (r1 < r2) { t = r1; r1 = r2; r2 = t; }
    if (r0 < r1) { t = r0; r0 = r1; r1 = t; }
    const flush = (a & 3) === (b & 3) && (b & 3) === (c & 3);

    if (r0 === r2) return 600000 + r0; // trail

    let seq = 0;
    if (r0 === 14 && r1 === 3 && r2 === 2) seq = 14; // A-2-3 (second best run)
    else if (r0 === 14 && r1 === 13 && r2 === 12) seq = 15; // A-K-Q (best run)
    else if (r0 - r1 === 1 && r1 - r2 === 1) seq = r0; // K-Q-J = 13 ... 4-3-2 = 4
    if (seq) return (flush ? 500000 : 400000) + seq;

    const high = r0 * 256 + r1 * 16 + r2;
    if (flush) return 300000 + high;
    if (r0 === r1) return 200000 + r0 * 16 + r2;
    if (r1 === r2) return 200000 + r1 * 16 + r0;
    return 100000 + high;
  }

  const evalHand = (h) => evaluate(h[0], h[1], h[2]);
  const categoryOf = (score) => Math.floor(score / 100000);

  // ------------------------------------------------------ percentile table
  // Percentile of a hand = share of all 22,100 possible hands it beats
  // (ties count half). 0 = worst hand, 1 = best hand.
  const PCT = new Map();
  const CATEGORY_COUNTS = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const TOTAL_HANDS = 22100;
  (function buildPercentiles() {
    const scores = [];
    for (let a = 0; a < 52; a++)
      for (let b = a + 1; b < 52; b++)
        for (let c = b + 1; c < 52; c++) scores.push(evaluate(a, b, c));
    scores.sort((x, y) => x - y);
    let i = 0;
    while (i < scores.length) {
      let j = i;
      while (j < scores.length && scores[j] === scores[i]) j++;
      PCT.set(scores[i], (i + (j - i) / 2) / scores.length);
      CATEGORY_COUNTS[categoryOf(scores[i])] += j - i;
      i = j;
    }
  })();
  const percentile = (score) => PCT.get(score);

  // ------------------------------------------------- imagined-card variants
  // Variants played with fewer than three real cards: every player "imagines"
  // the best possible third card to complete their hand.
  //   imagine   : each player holds 2 cards, imagines the 3rd.
  //   community : each player holds 1 card, shares 1 middle card, imagines the 3rd.
  // The imagined card can be any card except the two real ones.
  const BEST2 = new Int32Array(52 * 52);
  const BEST2_CARD = new Int8Array(52 * 52).fill(-1);
  for (let a = 0; a < 52; a++)
    for (let b = 0; b < 52; b++) {
      if (a === b) continue;
      let best = -1, bestC = -1;
      for (let c = 0; c < 52; c++) {
        if (c === a || c === b) continue;
        const sc = evaluate(a, b, c);
        if (sc > best) { best = sc; bestC = c; }
      }
      BEST2[a * 52 + b] = best;
      BEST2_CARD[a * 52 + b] = bestC;
    }
  const best2 = (a, b) => BEST2[a * 52 + b];

  function percentileMap(scores) {
    scores.sort((x, y) => x - y);
    const map = new Map();
    let i = 0;
    while (i < scores.length) {
      let j = i;
      while (j < scores.length && scores[j] === scores[i]) j++;
      map.set(scores[i], (i + (j - i) / 2) / scores.length);
      i = j;
    }
    return map;
  }

  const TOTAL_PAIRS = 1326;
  const CATEGORY_COUNTS_IMAGINE = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const PCT2 = (function () {
    const scores = [];
    for (let a = 0; a < 52; a++)
      for (let b = a + 1; b < 52; b++) {
        scores.push(best2(a, b));
        CATEGORY_COUNTS_IMAGINE[categoryOf(best2(a, b))]++;
      }
    return percentileMap(scores);
  })();

  const VARIANT_NAMES = {
    classic: 'Classic (3 cards)',
    imagine: '2 cards + imagined',
    community: '1 card + middle + imagined',
  };

  const VARIANT_CLASSIC = {
    id: 'classic', n: 3, fixed: [],
    score: (h) => evaluate(h[0], h[1], h[2]),
    pct: (s) => PCT.get(s),
  };
  const VARIANT_IMAGINE = {
    id: 'imagine', n: 2, fixed: [],
    score: (h) => BEST2[h[0] * 52 + h[1]],
    pct: (s) => PCT2.get(s),
  };
  const communityCache = new Map();
  function communityVariant(middle) {
    if (communityCache.has(middle)) return communityCache.get(middle);
    const scores = [];
    for (let c = 0; c < 52; c++) if (c !== middle) scores.push(BEST2[c * 52 + middle]);
    const map = percentileMap(scores);
    const v = {
      id: 'community', n: 1, fixed: [middle], middle,
      score: (h) => BEST2[h[0] * 52 + middle],
      pct: (s) => map.get(s),
    };
    communityCache.set(middle, v);
    return v;
  }

  /** Resolve the variant from a state/options object ({variant, middle}). */
  function getVariant(o) {
    const id = (o && o.variant) || 'classic';
    if (id === 'imagine') return VARIANT_IMAGINE;
    if (id === 'community') {
      if (o.middle == null) throw new Error('The middle card is required for this variant');
      return communityVariant(o.middle);
    }
    return VARIANT_CLASSIC;
  }

  /**
   * Describe a hand. `hand` holds the player's own cards: 3 (classic),
   * 2 (imagine) or 1 (community, with opts.middle). Returns the category,
   * percentile within the variant, the imagined card and the full 3-card hand.
   */
  function describeHand(hand, opts) {
    const V = getVariant(opts);
    const score = V.score(hand);
    const cat = categoryOf(score);
    const real = V.id === 'community' ? [hand[0], V.middle] : hand.slice();
    const imagined = V.id === 'classic' ? null : BEST2_CARD[real[0] * 52 + real[1]];
    const full = imagined == null ? real : real.concat([imagined]);
    return {
      score,
      category: cat,
      name: CATEGORY_NAMES[cat],
      percentile: V.pct(score),
      label: full.map(cardLabel).join(' '),
      imagined,
      full,
      variant: V.id,
    };
  }

  /** Compare two hands: >0 if a wins, <0 if b wins, 0 tie. */
  const compareHands = (a, b) => evalHand(a) - evalHand(b);

  // ------------------------------------------------------------------ rng
  function mulberry32(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ------------------------------------------------------- opponent model
  // How tight the table plays: the minimum hand percentile a *seen* player
  // needs to keep calling at boot level. It rises as the stake climbs.
  const STYLE_BASE = { loose: 0.22, normal: 0.38, tight: 0.52 };

  function continueThreshold(stake, boot, style) {
    const base = STYLE_BASE[style] != null ? STYLE_BASE[style] : STYLE_BASE.normal;
    const pressure = Math.log2(Math.max(1, stake / boot));
    return Math.min(0.95, Math.max(0.1, base + 0.09 * pressure));
  }

  /**
   * What the hero can infer at the table: a seen player still calling holds
   * roughly the top of the range above the current threshold; a blind player
   * holds any hand. Chance to beat each is approximated from percentiles.
   */
  function heroEquityEstimate(myPct, active, stake, boot, style) {
    const floor = continueThreshold(stake * 2, boot, style) * 0.85;
    let eq = 1;
    for (const o of active) {
      if (o.seen) eq *= myPct <= floor ? 0.03 : (myPct - floor) / (1 - floor);
      else eq *= myPct;
    }
    return eq;
  }

  // ------------------------------------------------------------- dealing
  /**
   * Deal hands into `out` from a deck missing `exclude`. Seen opponents are
   * dealt from the top of the range they would still be playing with
   * (rejection sampling); blind opponents and a blind hero get random hands.
   */
  function makeDealer(exclude, V) {
    V = V || VARIANT_CLASSIC;
    const deck = [];
    for (let i = 0; i < 52; i++) if (!exclude.includes(i) && !V.fixed.includes(i)) deck.push(i);
    const n = deck.length;
    const k = V.n;
    return function deal(rng, specs) {
      // specs: array of minimum percentile per hand (0 = any hand)
      let avail = n;
      const hands = [];
      for (let s = 0; s < specs.length; s++) {
        const minPct = specs[s];
        let tries = 0;
        for (;;) {
          // partial Fisher-Yates: move k random cards to the end of the live deck
          for (let q = 0; q < k; q++) {
            const i = Math.floor(rng() * (avail - q));
            const t = deck[i]; deck[i] = deck[avail - 1 - q]; deck[avail - 1 - q] = t;
          }
          const h = deck.slice(avail - k, avail);
          const score = V.score(h);
          const pct = V.pct(score);
          if (pct >= minPct || ++tries > 40) {
            avail -= k; // commit: those cards leave the deck
            hands.push({ cards: h, pct, score });
            break;
          }
        }
      }
      return hands;
    };
  }

  // ------------------------------------------------------ game playout
  const MAX_ROUNDS = 6;

  /**
   * Play the hand out from the hero's decision point.
   * Returns { net, won } where net is chips won minus chips the hero puts in
   * from now on (chips already in the pot are sunk).
   */
  function playout(st, me, opps, action, rng) {
    let pot = st.pot;
    let stake = st.stake;
    let meSeen = st.iAmSeen;
    let invested = 0;
    const boot = st.boot;
    const potLimit = st.potLimit || Infinity;
    const stack = st.myStack || Infinity;
    const style = st.style;

    const pay = (amt) => {
      const a = Math.min(amt, stack - invested);
      invested += a; pot += a;
      return a < amt; // true = hero is all-in
    };
    const showdown = (contenders) => {
      // contenders: list of opponents still in, hero always included
      let best = me.score, tie = 1;
      for (const o of contenders) {
        if (o.score > best) return { net: -invested, won: false };
        if (o.score === best) tie++;
      }
      return { net: pot / tie - invested, won: tie === 1, split: tie > 1 };
    };
    const heroCost = () => stake * (meSeen ? 2 : 1);

    if (action === 'pack') return { net: 0, won: false };

    if (action === 'show') {
      pay(heroCost());
      return showdown(opps.filter((o) => o.active));
    }

    if (action === 'sideshow') {
      pay(heroCost());
      // compare with the previous (seen) player; loser packs
      let target = null;
      for (let k = opps.length - 1; k >= 0; k--) if (opps[k].active && opps[k].seen) { target = opps[k]; break; }
      if (target) {
        if (target.score >= me.score) return { net: -invested, won: false };
        target.active = false;
      }
    } else if (action === 'chaal') {
      if (pay(heroCost())) return showdown(opps.filter((o) => o.active));
    } else if (action === 'raise') {
      stake *= 2;
      if (pay(heroCost())) return showdown(opps.filter((o) => o.active));
    }

    for (let round = 0; round < MAX_ROUNDS; round++) {
      // ---- opponents act
      for (const o of opps) {
        if (!o.active) continue;
        let live = 0; for (const q of opps) if (q.active) live++;

        if (!o.seen && rng() < 0.3 + 0.15 * round) o.seen = true; // blind players look eventually
        if (!o.seen) {
          // blind player: chaal blind, occasionally raise
          if (rng() < 0.12) stake *= 2;
          pot += stake;
        } else {
          const thr = continueThreshold(stake * 2, boot, style);
          const bluff = rng() < 0.06;
          if (o.pct < thr && !bluff) { o.active = false; continue; }
          // heads-up and confident: ask for a show
          if (live === 1 && o.pct > thr + 0.1 && rng() < 0.35) {
            pot += stake * 2;
            // hero must call the show or pack
            if (meSeen && heroEquityEstimate(me.pct, [o], stake, boot, style) * (pot + stake * 2) < stake * 2) return { net: -invested, won: false };
            return showdown([o]);
          }
          if (o.pct > 0.88 && rng() < 0.4) stake *= 2;
          pot += stake * 2;
        }
        if (pot >= potLimit) return showdown(opps.filter((q) => q.active));
      }

      const active = opps.filter((o) => o.active);
      if (active.length === 0) return { net: pot - invested, won: true };
      if (pot >= potLimit) return showdown(active);

      // ---- hero acts (follow-up policy)
      if (!meSeen && round >= 1) meSeen = true; // look after a couple of blind rounds
      if (meSeen) {
        // continue only if estimated equity vs the players still in beats pot odds
        const cost = heroCost();
        const eq = heroEquityEstimate(me.pct, active, stake, boot, style);
        if (eq * (pot + cost) < cost) return { net: -invested, won: false };
      }
      if (active.length === 1) {
        pay(heroCost());
        return showdown(active);
      }
      if (pay(heroCost())) return showdown(active);
    }
    return showdown(opps.filter((o) => o.active));
  }

  /** Legal actions for a decision point. */
  function legalActions(st) {
    const nOpp = st.oppSeen + st.oppBlind;
    const acts = ['pack', 'chaal', 'raise'];
    if (nOpp === 1) acts.push('show');
    if (st.iAmSeen && st.oppSeen >= 1 && nOpp >= 2) acts.push('sideshow');
    return acts;
  }

  function actionCost(st, action) {
    const mult = st.iAmSeen ? 2 : 1;
    if (action === 'pack') return 0;
    if (action === 'raise') return st.stake * 2 * mult;
    return st.stake * mult;
  }

  /**
   * Monte Carlo evaluation of a decision point.
   * st = {
   *   myCards: [id,id,id] | null (null = playing blind, hand unknown),
   *   iAmSeen, boot, stake (current blind stake), pot, myStack,
   *   oppSeen, oppBlind, style: 'loose'|'normal'|'tight', potLimit,
   *   variant: 'classic' | 'imagine' | 'community', middle: id (community only)
   * }
   * myCards holds 3 cards (classic), 2 (imagine) or 1 (community).
   */
  function analyze(st, opts) {
    opts = opts || {};
    const trials = opts.trials || 20000;
    const rng = opts.rng || (opts.seed != null ? mulberry32(opts.seed) : Math.random);
    const blindHero = !st.myCards;
    const V = getVariant(st);
    const exclude = blindHero ? [] : st.myCards;
    const deal = makeDealer(exclude, V);
    const actions = opts.actions || legalActions(st);
    const nOpp = st.oppSeen + st.oppBlind;
    // seen players still calling at this stake are likely above this range floor
    const seenFloor = continueThreshold(st.stake * 2, st.boot, st.style) * 0.85;

    const myInfo = blindHero ? null : describeHand(st.myCards, st);
    const meFixed = blindHero ? null : { score: myInfo.score, pct: myInfo.percentile };

    const res = {};
    for (const a of actions) res[a] = { action: a, sum: 0, sumSq: 0, wins: 0, n: 0, cost: actionCost(st, a) };

    let rawWins = 0, rangeWins = 0;
    const specs = [];
    if (blindHero) specs.push(0);
    for (let k = 0; k < st.oppBlind; k++) specs.push(0);
    for (let k = 0; k < st.oppSeen; k++) specs.push(seenFloor);
    const rawSpecs = specs.map(() => 0);

    for (let t = 0; t < trials; t++) {
      const hands = deal(rng, specs);
      const me = blindHero ? hands.shift() : meFixed;
      // showdown equity vs the estimated ranges
      let beat = true;
      for (const h of hands) if (h.score >= me.score) { beat = false; break; }
      if (beat) rangeWins++;
      // raw equity vs random hands
      if (!blindHero) {
        const raw = deal(rng, rawSpecs);
        let ok = true;
        for (const h of raw) if (h.score >= me.score) { ok = false; break; }
        if (ok) rawWins++;
      }
      for (const a of actions) {
        const opps = hands.map((h, k) => ({ score: h.score, pct: h.pct, seen: k >= st.oppBlind, active: true }));
        const r = playout(st, me, opps, a, rng);
        const R = res[a];
        R.sum += r.net; R.sumSq += r.net * r.net; R.n++; if (r.won) R.wins++;
      }
    }

    const list = actions.map((a) => {
      const R = res[a];
      const ev = R.sum / R.n;
      const variance = Math.max(0, R.sumSq / R.n - ev * ev);
      return { action: a, ev, stderr: Math.sqrt(variance / R.n), winRate: R.wins / R.n, cost: R.cost };
    });
    list.sort((x, y) => y.ev - x.ev);

    const callCost = actionCost(st, 'chaal');
    return {
      actions: list,
      best: list[0],
      hand: myInfo,
      opponents: nOpp,
      rawEquity: blindHero ? null : rawWins / trials,
      rangeEquity: rangeWins / trials,
      potOddsNeeded: callCost / (st.pot + callCost),
      seenFloor,
      trials,
      variant: V.id,
    };
  }

  /**
   * For a blind hero: is it better to keep playing blind or to look first?
   * EV(look) = average over random hands of the best seen action.
   */
  function analyzeSeeOrBlind(st, opts) {
    opts = opts || {};
    const rng = opts.rng || (opts.seed != null ? mulberry32(opts.seed) : Math.random);
    const blind = analyze(Object.assign({}, st, { myCards: null, iAmSeen: false }), { trials: opts.trials || 20000, rng });
    const samples = opts.samples || 80;
    const per = opts.perSample || 300;
    const deal = makeDealer([], getVariant(st));
    let sum = 0;
    for (let i = 0; i < samples; i++) {
      const h = deal(rng, [0])[0].cards;
      const r = analyze(Object.assign({}, st, { myCards: h, iAmSeen: true }), { trials: per, rng });
      sum += Math.max(0, r.best.ev);
    }
    return { blind, lookEV: sum / samples };
  }

  // -------------------------------------------------- random deal helper
  function randomHand(rng, exclude, n) {
    rng = rng || Math.random;
    const deck = [];
    for (let i = 0; i < 52; i++) if (!(exclude || []).includes(i)) deck.push(i);
    const out = [];
    for (let k = 0; k < (n || 3); k++) out.push(deck.splice(Math.floor(rng() * deck.length), 1)[0]);
    return out;
  }

  const ACTION_LABELS = {
    pack: 'Pack (Fold)',
    chaal: 'Chaal (Call)',
    raise: 'Raise (2×)',
    show: 'Show',
    sideshow: 'Side Show',
    look: 'Look at cards',
  };

  const TP = {
    SUITS, SUIT_NAMES, CATEGORY, CATEGORY_NAMES, CATEGORY_COUNTS, TOTAL_HANDS, ACTION_LABELS,
    VARIANT_NAMES, CATEGORY_COUNTS_IMAGINE, TOTAL_PAIRS, getVariant, best2,
    rankOf, suitOf, cardId, rankLabel, cardLabel, parseCard,
    evaluate, evalHand, categoryOf, percentile, describeHand, compareHands,
    mulberry32, continueThreshold, legalActions, actionCost, analyze, analyzeSeeOrBlind, randomHand,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = TP;
  else root.TP = TP;
})(typeof self !== 'undefined' ? self : this);
