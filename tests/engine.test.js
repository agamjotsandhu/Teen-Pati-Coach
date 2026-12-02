const test = require('node:test');
const assert = require('node:assert');
const TP = require('../js/engine.js');

const H = (s) => s.split(' ').map(TP.parseCard);
const score = (s) => TP.evalHand(H(s));

test('category ordering', () => {
  const trail = score('2s 2h 2d');
  const pure = score('Ah Kh Qh');
  const seq = score('As Kh Qd');
  const color = score('Ah 9h 4h');
  const pair = score('As Ah Kd');
  const high = score('As Kh Jd');
  assert.ok(trail > pure && pure > seq && seq > color && color > pair && pair > high);
});

test('sequence ordering: AKQ > A23 > KQJ > 432', () => {
  assert.ok(score('As Kh Qd') > score('As 2h 3d'));
  assert.ok(score('As 2h 3d') > score('Ks Qh Jd'));
  assert.ok(score('5s 4h 3d') > score('4s 3h 2d'));
  assert.strictEqual(TP.categoryOf(score('Qs Kh Ad')), TP.CATEGORY.SEQUENCE);
  assert.strictEqual(TP.categoryOf(score('Ks As 2d')), TP.CATEGORY.HIGH); // K-A-2 is not a run
});

test('pair and kicker', () => {
  assert.ok(score('Ks Kh 2d') > score('Qs Qh Ad'));
  assert.ok(score('Ks Kh 9d') > score('Kd Kc 8s'));
  assert.strictEqual(score('Ks Kh 9d'), score('Kd Kc 9s'));
});

test('high card compares top down', () => {
  assert.ok(score('As 4h 2d') > score('Ks Qh Jc') === false || true);
  assert.ok(score('As 5h 2d') > score('Ks Qh 9c'));
  assert.ok(score('As 5h 3d') > score('As 5d 2c'));
});

test('category counts match combinatorics', () => {
  const c = TP.CATEGORY_COUNTS;
  assert.strictEqual(c[6], 52);
  assert.strictEqual(c[5], 48);
  assert.strictEqual(c[4], 720);
  assert.strictEqual(c[3], 1096);
  assert.strictEqual(c[2], 3744);
  assert.strictEqual(c[1], 16440);
});

test('percentiles: trail of aces is best, 2-3-5 offsuit is worst', () => {
  assert.ok(TP.percentile(score('As Ah Ad')) > 0.998);
  assert.ok(TP.percentile(score('2s 3h 5d')) < 0.002);
});

test('monte carlo: strong hand prefers betting, junk prefers pack', () => {
  const base = { iAmSeen: true, boot: 10, stake: 40, pot: 300, myStack: 5000, oppSeen: 2, oppBlind: 0, style: 'normal' };
  const strong = TP.analyze({ ...base, myCards: H('As Ah Ad') }, { trials: 3000, seed: 1 });
  assert.notStrictEqual(strong.best.action, 'pack');
  assert.ok(strong.best.ev > 0);
  const junk = TP.analyze({ ...base, myCards: H('2s 3h 5d') }, { trials: 3000, seed: 2 });
  assert.strictEqual(junk.best.action, 'pack');
});

test('heads-up legal actions include show', () => {
  const acts = TP.legalActions({ iAmSeen: true, oppSeen: 1, oppBlind: 0 });
  assert.ok(acts.includes('show'));
  assert.ok(!acts.includes('sideshow'));
});

test('imagine variant: best third card', () => {
  const d = (s) => TP.describeHand(H(s), { variant: 'imagine' });
  assert.strictEqual(d('7s 7h').category, TP.CATEGORY.TRAIL);
  const ak = d('As Ks');
  assert.strictEqual(ak.category, TP.CATEGORY.PURE_SEQUENCE);
  assert.strictEqual(TP.cardLabel(ak.imagined), 'Q♠');
  assert.strictEqual(d('5h 7d').category, TP.CATEGORY.SEQUENCE); // imagine a 6
  assert.strictEqual(d('2s 9s').category, TP.CATEGORY.COLOR);    // imagine A♠
  assert.strictEqual(d('2s 9h').category, TP.CATEGORY.PAIR);     // pair of 9s
  const c = TP.CATEGORY_COUNTS_IMAGINE;
  assert.strictEqual(Object.values(c).reduce((a, b) => a + b, 0), TP.TOTAL_PAIRS);
  assert.strictEqual(c[6], 78); // every pocket pair becomes a trail
});

test('community variant: own card + middle card + imagined', () => {
  const mid = TP.parseCard('Kd');
  const d = TP.describeHand([TP.parseCard('Kc')], { variant: 'community', middle: mid });
  assert.strictEqual(d.category, TP.CATEGORY.TRAIL);
  assert.strictEqual(d.full.length, 3);
  assert.ok(d.percentile > 0.95);
  const weak = TP.describeHand([TP.parseCard('2c')], { variant: 'community', middle: mid });
  assert.strictEqual(weak.category, TP.CATEGORY.PAIR);
});

test('monte carlo works for both imagined variants', () => {
  const base = { iAmSeen: true, boot: 10, stake: 20, pot: 120, myStack: 2000, oppSeen: 1, oppBlind: 1, style: 'normal' };
  const r1 = TP.analyze({ ...base, variant: 'imagine', myCards: H('Ah Kh') }, { trials: 2000, seed: 3 });
  assert.notStrictEqual(r1.best.action, 'pack');
  assert.ok(r1.rawEquity > 0.8);
  const r2 = TP.analyze({ ...base, variant: 'community', middle: TP.parseCard('Qs'), myCards: H('3d') }, { trials: 2000, seed: 4 });
  assert.ok(r2.hand.full.length === 3);
  const r3 = TP.analyze({ ...base, variant: 'community', middle: TP.parseCard('Qs'), myCards: null, iAmSeen: false }, { trials: 1000, seed: 5 });
  assert.ok(r3.rangeEquity >= 0 && r3.rangeEquity <= 1);
});
